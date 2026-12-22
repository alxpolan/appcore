import { prisma } from "../config";
import { postHogAppFilter, queryPostHogHogQL } from "./posthog";

const MAX_CUSTOMERS = 20000;
const PAGE_SIZE = 50;
const ACTIVITY_EVENT_LIMIT = 300;
const TOP_EVENTS_LIMIT = 15;

export type CustomerLifecycle = "subscriber" | "trial" | "churned" | "trial_ended" | "one_time" | "free";

export const CUSTOMER_LIFECYCLES: CustomerLifecycle[] = [
  "subscriber",
  "trial",
  "churned",
  "trial_ended",
  "one_time",
  "free",
];

export interface CustomerListItem {
  customerId: string;
  country: string | null;
  platform: string | null;
  appVersion: string | null;
  firstSeenAt: Date | null;
  lifecycle: CustomerLifecycle;
  proceedsUsd: number;
  transactions: number;
  lastTransactionAt: Date | null;
}

interface SubscriptionState {
  status: string;
  givesAccess: boolean;
}

interface TransactionTotals {
  proceedsUsd: number;
  count: number;
  paidCount: number;
  oneTimeCount: number;
  lastAt: Date | null;
}

export function deriveLifecycle(subscriptions: SubscriptionState[], totals: TransactionTotals | undefined): CustomerLifecycle {
  const active = subscriptions.filter((s) => s.givesAccess);

  if (active.some((s) => s.status !== "trialing")) return "subscriber";

  if (active.length > 0) return "trial";

  if (subscriptions.length > 0) {
    return totals && totals.paidCount > totals.oneTimeCount ? "churned" : "trial_ended";
  }

  if (totals && totals.oneTimeCount > 0) return "one_time";

  return "free";
}

async function loadTransactionTotals(bundleId: string): Promise<Map<string, TransactionTotals>> {
  const rows = await prisma.revenueCatTransaction.findMany({
    where: { bundleId },
    select: { customerId: true, proceedsUsd: true, eventType: true, occurredAt: true },
  });
  const totals = new Map<string, TransactionTotals>();

  for (const row of rows) {
    const entry = totals.get(row.customerId) ?? { proceedsUsd: 0, count: 0, paidCount: 0, oneTimeCount: 0, lastAt: null };

    entry.proceedsUsd += row.proceedsUsd;
    entry.count++;

    if (row.proceedsUsd > 0) entry.paidCount++;

    if (row.eventType === "NON_RENEWING_PURCHASE") entry.oneTimeCount++;

    if (!entry.lastAt || row.occurredAt > entry.lastAt) entry.lastAt = row.occurredAt;

    totals.set(row.customerId, entry);
  }

  return totals;
}

async function loadSubscriptionStates(bundleId: string): Promise<Map<string, SubscriptionState[]>> {
  const rows = await prisma.revenueCatSubscription.findMany({
    where: { bundleId },
    select: { customerId: true, status: true, givesAccess: true },
  });
  const byCustomer = new Map<string, SubscriptionState[]>();

  for (const row of rows) {
    const list = byCustomer.get(row.customerId) ?? [];

    list.push({ status: row.status, givesAccess: row.givesAccess });
    byCustomer.set(row.customerId, list);
  }

  return byCustomer;
}

export async function listCustomers(
  bundleId: string,
  opts: { search?: string; lifecycle?: CustomerLifecycle; page: number },
) {
  const [customers, subscriptions, totals] = await Promise.all([
    prisma.revenueCatCustomer.findMany({
      where: { bundleId, isFamilyShared: false },
      orderBy: { firstSeenAt: "desc" },
      take: MAX_CUSTOMERS,
      select: { customerId: true, country: true, platform: true, appVersion: true, firstSeenAt: true },
    }),
    loadSubscriptionStates(bundleId),
    loadTransactionTotals(bundleId),
  ]);

  const items: CustomerListItem[] = customers.map((c) => {
    const total = totals.get(c.customerId);

    return {
      ...c,
      lifecycle: deriveLifecycle(subscriptions.get(c.customerId) ?? [], total),
      proceedsUsd: total?.proceedsUsd ?? 0,
      transactions: total?.count ?? 0,
      lastTransactionAt: total?.lastAt ?? null,
    };
  });

  const counts = Object.fromEntries(CUSTOMER_LIFECYCLES.map((l) => [l, 0])) as Record<CustomerLifecycle, number>;

  items.forEach((item) => counts[item.lifecycle]++);

  const search = opts.search?.trim().toLowerCase();
  const filtered = items.filter(
    (item) =>
      (!opts.lifecycle || item.lifecycle === opts.lifecycle) &&
      (!search || item.customerId.toLowerCase().includes(search)),
  );
  const start = opts.page * PAGE_SIZE;

  return {
    total: items.length,
    capped: customers.length === MAX_CUSTOMERS,
    counts,
    filteredTotal: filtered.length,
    page: opts.page,
    pageSize: PAGE_SIZE,
    customers: filtered.slice(start, start + PAGE_SIZE),
  };
}

export async function getCustomerDetail(bundleId: string, customerId: string) {
  const customer = await prisma.revenueCatCustomer.findUnique({
    where: { revenueCatCustomerKey: { bundleId, customerId } },
  });

  if (!customer) return null;

  const [subscriptions, transactions] = await Promise.all([
    prisma.revenueCatSubscription.findMany({ where: { bundleId, customerId }, orderBy: { startsAt: "desc" } }),
    prisma.revenueCatTransaction.findMany({ where: { bundleId, customerId }, orderBy: { occurredAt: "desc" } }),
  ]);
  const totals: TransactionTotals = {
    proceedsUsd: transactions.reduce((sum, t) => sum + t.proceedsUsd, 0),
    count: transactions.length,
    paidCount: transactions.filter((t) => t.proceedsUsd > 0).length,
    oneTimeCount: transactions.filter((t) => t.eventType === "NON_RENEWING_PURCHASE").length,
    lastAt: transactions[0]?.occurredAt ?? null,
  };

  return {
    customer,
    lifecycle: deriveLifecycle(subscriptions, totals),
    proceedsUsd: totals.proceedsUsd,
    subscriptions,
    transactions,
  };
}

export interface PostHogConnection {
  host: string;
  apiKey: string;
  projectId: string;
}

function asString(value: unknown, column: string): string {
  if (typeof value !== "string") {
    throw new Error(`PostHog returned a non-string ${column}`);
  }

  return value;
}

function asNumber(value: unknown, column: string): number {
  if (typeof value !== "number") {
    throw new Error(`PostHog returned a non-numeric ${column}`);
  }

  return value;
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

export async function getCustomerActivity(connection: PostHogConnection, customerId: string, appName: string | null) {
  const appFilter = postHogAppFilter(appName);
  const values = { distinctId: customerId, ...appFilter.values };
  const [summary, topEvents, events] = await Promise.all([
    queryPostHogHogQL(
      connection.host,
      connection.apiKey,
      connection.projectId,
      `SELECT count(), min(timestamp), max(timestamp), uniq(properties.$session_id) FROM events WHERE distinct_id = {distinctId}${appFilter.clause}`,
      values,
    ),
    queryPostHogHogQL(
      connection.host,
      connection.apiKey,
      connection.projectId,
      `SELECT event, count() AS cnt FROM events WHERE distinct_id = {distinctId}${appFilter.clause} GROUP BY event ORDER BY cnt DESC LIMIT ${TOP_EVENTS_LIMIT}`,
      values,
    ),
    queryPostHogHogQL(
      connection.host,
      connection.apiKey,
      connection.projectId,
      `SELECT event, timestamp, properties.$screen_name, properties.$session_id, properties.$app_version FROM events WHERE distinct_id = {distinctId}${appFilter.clause} ORDER BY timestamp DESC LIMIT ${ACTIVITY_EVENT_LIMIT}`,
      values,
    ),
  ]);

  const [summaryRow] = summary.results;
  const eventCount = summaryRow ? asNumber(summaryRow[0], "count") : 0;

  return {
    eventCount,
    firstSeenAt: eventCount > 0 ? asString(summaryRow[1], "first timestamp") : null,
    lastSeenAt: eventCount > 0 ? asString(summaryRow[2], "last timestamp") : null,
    sessions: eventCount > 0 ? asNumber(summaryRow[3], "session count") : 0,
    topEvents: topEvents.results.map((row) => ({ event: asString(row[0], "event"), count: asNumber(row[1], "count") })),
    events: events.results.map((row) => ({
      event: asString(row[0], "event"),
      timestamp: asString(row[1], "timestamp"),
      screen: optionalString(row[2]),
      sessionId: optionalString(row[3]),
      appVersion: optionalString(row[4]),
    })),
    limit: ACTIVITY_EVENT_LIMIT,
  };
}
