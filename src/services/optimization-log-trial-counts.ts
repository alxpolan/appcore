import { prisma } from "../config";
import { latestSubscriptionByUser, trialCancelled } from "./paywall-timing";

export interface OptimizationLogDayCounts {
  date: string;
  trials: number;
  lifetimes: number;
  subscriptions: number;
  newUsers: number;
  totalConv: number;
  adjustedConv: number;
}

interface MutableDayCounts {
  trials: number;
  lifetimes: number;
  subscriptions: number;
  newUsers: number;
  totalConv: number;
  adjustedConv: number;
}

function emptyDayCounts(): MutableDayCounts {
  return { trials: 0, lifetimes: 0, subscriptions: 0, newUsers: 0, totalConv: 0, adjustedConv: 0 };
}

interface CohortTransaction {
  eventType: string;
  periodType: string;
  isTrialConversion: boolean;
  proceedsUsd: number;
  occurredAt: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function seedEmptyDays(countsByDay: Map<string, MutableDayCounts>, startDate: Date, endDate: Date): void {
  const start = new Date(startDate.toISOString().slice(0, 10));
  const end = new Date(endDate.toISOString().slice(0, 10));

  for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
    const day = new Date(t).toISOString().slice(0, 10);

    if (!countsByDay.has(day)) countsByDay.set(day, emptyDayCounts());
  }
}

export async function computeOptimizationLogTrialCounts(
  bundleId: string,
  startDate: Date,
  endDate: Date,
  countries: string[] | null,
): Promise<OptimizationLogDayCounts[]> {
  const countsByDay = new Map<string, MutableDayCounts>();

  seedEmptyDays(countsByDay, startDate, endDate);

  const familySharedCustomers = await prisma.revenueCatCustomer.findMany({
    where: { bundleId, isFamilyShared: true },
    select: { customerId: true },
  });

  const familySharedIds = familySharedCustomers.map((c) => c.customerId);

  const transactions = await prisma.revenueCatTransaction.findMany({
    where: {
      bundleId,
      eventType: { in: ["INITIAL_PURCHASE", "NON_RENEWING_PURCHASE"] },
      occurredAt: { gte: startDate, lte: endDate },
      ...(familySharedIds.length ? { customerId: { notIn: familySharedIds } } : {}),
      ...(countries?.length ? { country: { in: countries } } : {}),
    },
    select: { occurredAt: true, eventType: true, periodType: true },
  });

  for (const tx of transactions) {
    const day = tx.occurredAt.toISOString().slice(0, 10);
    const dayCounts = countsByDay.get(day) ?? emptyDayCounts();

    if (tx.eventType === "NON_RENEWING_PURCHASE") {
      dayCounts.lifetimes += 1;
    } else if (tx.periodType === "TRIAL") {
      dayCounts.trials += 1;
    } else {
      dayCounts.subscriptions += 1;
    }

    countsByDay.set(day, dayCounts);
  }

  const newUserRows = await prisma.revenueCatCustomer.findMany({
    where: {
      bundleId,
      isFamilyShared: false,
      firstSeenAt: { gte: startDate, lte: endDate },
      ...(countries?.length ? { country: { in: countries } } : {}),
    },
    select: { customerId: true, firstSeenAt: true },
  });

  const cohortDayByCustomer = new Map<string, string>();

  for (const row of newUserRows) {
    if (!row.firstSeenAt) continue;

    const day = row.firstSeenAt.toISOString().slice(0, 10);
    const dayCounts = countsByDay.get(day) ?? emptyDayCounts();

    dayCounts.newUsers += 1;
    countsByDay.set(day, dayCounts);
    cohortDayByCustomer.set(row.customerId, day);
  }

  const cohortCustomerIds = [...cohortDayByCustomer.keys()];

  const [cohortTxs, subscriptionRows] = await Promise.all([
    prisma.revenueCatTransaction.findMany({
      where: { bundleId, customerId: { in: cohortCustomerIds } },
      select: { customerId: true, eventType: true, periodType: true, isTrialConversion: true, proceedsUsd: true, occurredAt: true },
    }),
    prisma.revenueCatSubscription.findMany({
      where: { bundleId, customerId: { in: cohortCustomerIds } },
      select: {
        customerId: true,
        autoRenewalStatus: true,
        givesAccess: true,
        currentPeriodEndsAt: true,
        endsAt: true,
        startsAt: true,
      },
    }),
  ]);

  const txsByCustomer = new Map<string, CohortTransaction[]>();

  for (const tx of cohortTxs) {
    const list = txsByCustomer.get(tx.customerId) ?? [];

    list.push(tx);
    txsByCustomer.set(tx.customerId, list);
  }

  const subscriptionByCustomer = latestSubscriptionByUser(subscriptionRows);

  for (const customerId of cohortCustomerIds) {
    const txs = txsByCustomer.get(customerId) ?? [];
    const trialTx = txs.find((tx) => tx.eventType === "INITIAL_PURCHASE" && tx.periodType === "TRIAL");
    const trialStarted = trialTx !== undefined;
    const converted = txs.some((tx) => tx.isTrialConversion || tx.proceedsUsd > 0);
    const directSubConverted = converted && !trialStarted;

    if (!trialStarted && !directSubConverted) continue;

    const cancelled = trialStarted
      ? trialCancelled({
          trialStarted: true,
          converted,
          trialStartAt: trialTx!.occurredAt,
          subscription: subscriptionByCustomer.get(customerId) ?? null,
        })
      : false;

    const day = cohortDayByCustomer.get(customerId)!;
    const dayCounts = countsByDay.get(day)!;

    dayCounts.totalConv += 1;
    if (!cancelled) dayCounts.adjustedConv += 1;
  }

  return Array.from(countsByDay.entries())
    .map(([date, dayCounts]) => ({ date, ...dayCounts }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
