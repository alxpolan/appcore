import { postHogAppFilter, queryPostHogHogQL } from "./posthog";

export const MATURITY_DAYS = 14;
export const MAX_USERS = 20000;

export function parseBucketBoundaries(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;

  const seconds = value.map((n) => Number(n));

  if (seconds.some((n) => !Number.isFinite(n) || n <= 0)) return null;
  if (seconds.length === 0) return null;

  return seconds.map((n) => Math.round(n));
}

export interface TimingBucket {
  key: string;
  label: string;
  maxSeconds: number | null;
  users: number;
  subscribed: number;
  directSubs: number;
  trialConversions: number;
  trialsStarted: number;
  cancelled: number;
}

export interface PaywallTimingRow extends TimingBucket {
  conversionRate: number | null;
  cancelRate: number | null;
  adjustedConversionRate: number | null;
}

export interface TimingBucketDef {
  key: string;
  label: string;
  maxSeconds: number | null;
}

export const DEFAULT_BUCKET_BOUNDARIES_SECONDS = [60, 300, 900, 3600];

function formatUnit(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${formatUnit(seconds / 60)}m`;
  if (seconds < 86400) return `${formatUnit(seconds / 3600)}h`;

  return `${formatUnit(seconds / 86400)}d`;
}

export function buildBucketDefs(boundariesSeconds: number[]): TimingBucketDef[] {
  const sorted = [...new Set(boundariesSeconds.filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
  const defs: TimingBucketDef[] = [];
  let prev = 0;

  for (const boundary of sorted) {
    const label = prev === 0 ? `under ${formatSeconds(boundary)}` : `${formatSeconds(prev)}–${formatSeconds(boundary)}`;

    defs.push({ key: `b${defs.length}`, label, maxSeconds: boundary });
    prev = boundary;
  }

  defs.push({ key: `b${defs.length}`, label: `over ${formatSeconds(prev)}`, maxSeconds: null });

  return defs;
}

export function bucketKeyFor(buckets: TimingBucketDef[], secondsToPaywall: number | null): string {
  if (secondsToPaywall == null) return "none";

  for (const bucket of buckets) {
    if (bucket.maxSeconds == null || secondsToPaywall < bucket.maxSeconds) return bucket.key;
  }

  return buckets[buckets.length - 1]?.key ?? "none";
}

export interface SubscriptionStatus {
  autoRenewalStatus: string | null;
  givesAccess: boolean;
  currentPeriodEndsAt: Date | null;
  endsAt: Date | null;
}

export interface UserOutcome {
  distinctId: string;
  secondsToPaywall: number | null;
  trialStarted: boolean;
  converted: boolean;
  trialStartAt: Date | null;
  subscription: SubscriptionStatus | null;
}

export function trialCancelled(
  outcome: Pick<UserOutcome, "trialStarted" | "converted" | "trialStartAt" | "subscription">,
  now = new Date(),
  maturityDays: number = MATURITY_DAYS,
): boolean {
  if (!outcome.trialStarted || outcome.converted || !outcome.trialStartAt) return false;

  if (outcome.subscription) {
    if (outcome.subscription.autoRenewalStatus === "will_not_renew") return true;

    const periodEnd = outcome.subscription.currentPeriodEndsAt ?? outcome.subscription.endsAt;

    return !outcome.subscription.givesAccess && periodEnd != null && now.getTime() > periodEnd.getTime();
  }

  const ageMs = now.getTime() - outcome.trialStartAt.getTime();

  return ageMs > maturityDays * 24 * 60 * 60 * 1000;
}

export function summarizeBuckets(
  buckets: TimingBucketDef[],
  outcomes: UserOutcome[],
  now = new Date(),
  maturityDays: number = MATURITY_DAYS,
): PaywallTimingRow[] {
  const keys = [...buckets.map((b) => b.key), "none"];
  const rows = new Map<string, TimingBucket>(
    keys.map((key) => [
      key,
      {
        key,
        label: key === "none" ? "No paywall seen" : buckets.find((b) => b.key === key)!.label,
        maxSeconds: buckets.find((b) => b.key === key)?.maxSeconds ?? null,
        users: 0,
        subscribed: 0,
        directSubs: 0,
        trialConversions: 0,
        trialsStarted: 0,
        cancelled: 0,
      },
    ]),
  );

  for (const outcome of outcomes) {
    const row = rows.get(bucketKeyFor(buckets, outcome.secondsToPaywall))!;

    row.users += 1;

    if (outcome.converted) {
      row.subscribed += 1;

      if (outcome.trialStarted) row.trialConversions += 1;
      else row.directSubs += 1;
    }

    if (outcome.trialStarted) row.trialsStarted += 1;
    if (trialCancelled(outcome, now, maturityDays)) row.cancelled += 1;
  }

  return [...rows.values()]
    .filter((row) => row.users > 0 || row.key === "none")
    .map((row) => ({
      ...row,
      conversionRate: row.users > 0 ? (row.trialsStarted + row.directSubs) / row.users : null,
      cancelRate: row.trialsStarted > 0 ? row.cancelled / row.trialsStarted : null,
      adjustedConversionRate:
        row.users > 0 ? (row.trialsStarted - row.cancelled + row.directSubs) / row.users : null,
    }));
}

export interface RawTimingEntry {
  distinctId: string;
  type: "trial" | "direct_sub";
  secondsToPaywall: number | null;
  trialStartAt: string | null;
  converted: boolean;
  cancelled: boolean;
}

export function buildRawEntries(
  outcomes: UserOutcome[],
  now = new Date(),
  maturityDays: number = MATURITY_DAYS,
): RawTimingEntry[] {
  const entries: RawTimingEntry[] = [];

  for (const outcome of outcomes) {
    if (outcome.trialStarted) {
      entries.push({
        distinctId: outcome.distinctId,
        type: "trial",
        secondsToPaywall: outcome.secondsToPaywall,
        trialStartAt: outcome.trialStartAt ? outcome.trialStartAt.toISOString() : null,
        converted: outcome.converted,
        cancelled: trialCancelled(outcome, now, maturityDays),
      });
    } else if (outcome.converted) {
      entries.push({
        distinctId: outcome.distinctId,
        type: "direct_sub",
        secondsToPaywall: outcome.secondsToPaywall,
        trialStartAt: null,
        converted: true,
        cancelled: false,
      });
    }
  }

  return entries.sort((a, b) => (a.secondsToPaywall ?? Infinity) - (b.secondsToPaywall ?? Infinity));
}

export interface SubscriptionRow {
  customerId: string;
  autoRenewalStatus: string | null;
  givesAccess: boolean;
  currentPeriodEndsAt: Date | null;
  endsAt: Date | null;
  startsAt: Date | null;
}

export function latestSubscriptionByUser(rows: SubscriptionRow[]): Map<string, SubscriptionStatus> {
  const latestByUser = new Map<string, SubscriptionRow>();

  for (const row of rows) {
    const existing = latestByUser.get(row.customerId);

    if (!existing || (row.startsAt?.getTime() ?? 0) > (existing.startsAt?.getTime() ?? 0)) {
      latestByUser.set(row.customerId, row);
    }
  }

  return new Map(
    [...latestByUser.entries()].map(([customerId, row]) => [
      customerId,
      {
        autoRenewalStatus: row.autoRenewalStatus,
        givesAccess: row.givesAccess,
        currentPeriodEndsAt: row.currentPeriodEndsAt,
        endsAt: row.endsAt,
      },
    ]),
  );
}

export interface CustomerTx {
  customerId: string;
  eventType: string;
  periodType: string;
  proceedsUsd: number;
  isTrialConversion: boolean;
  occurredAt: Date;
}

export function buildUserOutcomes(
  anchorByUser: Map<string, Date | null>,
  firstPaywallByUser: Map<string, Date | null>,
  transactionsByUser: Map<string, CustomerTx[]>,
  subscriptionByUser: Map<string, SubscriptionStatus> = new Map(),
): UserOutcome[] {
  const outcomes: UserOutcome[] = [];

  for (const [distinctId, anchorAt] of anchorByUser) {
    if (!anchorAt) continue;

    const firstPaywall = firstPaywallByUser.get(distinctId) ?? null;
    const secondsToPaywall =
      firstPaywall && firstPaywall.getTime() >= anchorAt.getTime()
        ? (firstPaywall.getTime() - anchorAt.getTime()) / 1000
        : null;
    const txs = transactionsByUser.get(distinctId) ?? [];
    const trialTxs = txs.filter((t) => t.eventType === "INITIAL_PURCHASE" && t.periodType === "TRIAL");
    const converted = txs.some((t) => t.isTrialConversion || t.proceedsUsd > 0);
    const trialStartAt = trialTxs.length > 0 ? new Date(Math.min(...trialTxs.map((t) => t.occurredAt.getTime()))) : null;
    const subscription = subscriptionByUser.get(distinctId) ?? null;

    outcomes.push({
      distinctId,
      secondsToPaywall,
      trialStarted: trialTxs.length > 0,
      converted,
      trialStartAt,
      subscription,
    });
  }

  return outcomes;
}

export async function computePaywallTiming(
  host: string,
  apiKey: string,
  projectId: string,
  distinctIds: string[],
  anchorEvent?: string | null,
  paywallSource?: string | null,
  appName: string | null = null,
): Promise<Array<{ distinctId: string; firstSeen: Date | null; firstPaywall: Date | null; anchorAt: Date | null }>> {
  const appFilter = postHogAppFilter(appName);

  const paywallCondition = paywallSource
    ? "event = 'paywall_shown' AND properties.source = {paywallSource}"
    : "event = 'paywall_shown'";

  const { results } = await queryPostHogHogQL(
    host,
    apiKey,
    projectId,
    `SELECT distinct_id, min(timestamp) AS first_seen, minIf(timestamp, ${paywallCondition}) AS first_paywall, minIf(timestamp, event = {anchorEvent}) AS anchor_at FROM events WHERE distinct_id IN {distinctIds}${appFilter.clause} GROUP BY distinct_id HAVING countIf(NOT startsWith(event, 'rc_')) > 0 LIMIT 100000`,
    { distinctIds, anchorEvent: anchorEvent ?? "", ...(paywallSource ? { paywallSource } : {}), ...appFilter.values },
  );

  const useFirstSeenAsAnchor = !anchorEvent || anchorEvent === "$first_event";

  return results.map((row) => {
    const [distinctId, firstSeen, firstPaywall, anchorAt] = row as [string, string | null, string | null, string | null];
    const seen = firstSeen ? new Date(firstSeen) : null;
    const paywallTime = firstPaywall ? new Date(firstPaywall).getTime() : NaN;
    const paywall = !Number.isNaN(paywallTime) && paywallTime > 0 ? new Date(paywallTime) : null;
    const anchorTime = anchorAt ? new Date(anchorAt).getTime() : NaN;
    const anchorEventTime = !Number.isNaN(anchorTime) && anchorTime > 0 ? new Date(anchorTime) : null;
    const anchor = useFirstSeenAsAnchor ? seen : anchorEventTime;

    return { distinctId, firstSeen: seen, firstPaywall: paywall, anchorAt: anchor };
  });
}
