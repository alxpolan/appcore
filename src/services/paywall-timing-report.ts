import { prisma } from "../config";
import {
  buildBucketDefs,
  buildRawEntries,
  buildUserOutcomes,
  computePaywallTiming,
  latestSubscriptionByUser,
  MATURITY_DAYS,
  summarizeBuckets,
} from "./paywall-timing";
import { loadAudience, type AudienceFilters } from "./posthog-audience";

export interface PaywallTimingQueryParams {
  bundleId: string;
  posthogHost: string;
  posthogApiKey: string;
  posthogProjectId: string;
  anchorEvent: string;
  paywallSource: string | null;
  since: Date | null;
  until: Date | null;
  audienceFilters: AudienceFilters;
}

async function loadPaywallTimingOutcomes(params: PaywallTimingQueryParams) {
  const { bundleId, posthogHost, posthogApiKey, posthogProjectId, anchorEvent, paywallSource, since, until, audienceFilters } =
    params;

  const [{ distinctIds, filterOptions, capped, excludedFamilyShared }, app] = await Promise.all([
    loadAudience(bundleId, since, until, audienceFilters),
    prisma.app.findUnique({ where: { bundleId }, select: { postHogAppName: true } }),
  ]);

  const timings = await computePaywallTiming(
    posthogHost,
    posthogApiKey,
    posthogProjectId,
    distinctIds,
    anchorEvent,
    paywallSource,
    app?.postHogAppName ?? null,
  );

  const anchorByUser = new Map(
    timings.filter((t) => t.anchorAt != null).map((t) => [t.distinctId, t.anchorAt as Date] as const),
  );
  const excludedNoAnchor = timings.filter((t) => t.anchorAt == null).length;
  const excludedNoActivity = Math.max(0, distinctIds.length - timings.length);
  const paywallByUser = new Map(timings.map((t) => [t.distinctId, t.firstPaywall] as const));

  const transactions = await prisma.revenueCatTransaction.findMany({
    where: { bundleId, customerId: { in: distinctIds } },
    select: {
      customerId: true,
      eventType: true,
      periodType: true,
      proceedsUsd: true,
      isTrialConversion: true,
      occurredAt: true,
    },
  });
  const txByUser = new Map<string, typeof transactions>();

  for (const tx of transactions) {
    const list = txByUser.get(tx.customerId) ?? [];

    list.push(tx);
    txByUser.set(tx.customerId, list);
  }

  const subscriptionRows = await prisma.revenueCatSubscription.findMany({
    where: { bundleId, customerId: { in: distinctIds } },
    select: {
      customerId: true,
      autoRenewalStatus: true,
      givesAccess: true,
      currentPeriodEndsAt: true,
      endsAt: true,
      startsAt: true,
    },
  });
  const subscriptionByUser = latestSubscriptionByUser(subscriptionRows);

  const outcomes = buildUserOutcomes(anchorByUser, paywallByUser, txByUser, subscriptionByUser);

  return { outcomes, filterOptions, capped, excludedFamilyShared, excludedNoAnchor, excludedNoActivity };
}

export interface PaywallTimingReportParams extends PaywallTimingQueryParams {
  bucketBoundariesSeconds: number[];
  maturityDays?: number;
}

export async function runPaywallTimingReport(params: PaywallTimingReportParams) {
  const { bucketBoundariesSeconds, maturityDays = MATURITY_DAYS, anchorEvent, paywallSource, ...rest } = params;
  const { outcomes, filterOptions, capped, excludedFamilyShared, excludedNoAnchor, excludedNoActivity } =
    await loadPaywallTimingOutcomes({ ...rest, anchorEvent, paywallSource });

  const bucketDefs = buildBucketDefs(bucketBoundariesSeconds);
  const buckets = summarizeBuckets(bucketDefs, outcomes, new Date(), maturityDays);

  return {
    buckets,
    totalUsers: outcomes.length,
    excludedNoAnchor,
    excludedNoActivity,
    excludedFamilyShared,
    capped,
    maturityDays,
    anchorEvent,
    paywallSource,
    bucketBoundariesSeconds,
    filterOptions,
  };
}

export interface PaywallTimingRawReportParams extends PaywallTimingQueryParams {
  maturityDays?: number;
}

export async function runPaywallTimingRawReport(params: PaywallTimingRawReportParams) {
  const { maturityDays = MATURITY_DAYS, anchorEvent, paywallSource, ...rest } = params;
  const { outcomes, filterOptions, capped, excludedFamilyShared, excludedNoAnchor, excludedNoActivity } =
    await loadPaywallTimingOutcomes({ ...rest, anchorEvent, paywallSource });

  const entries = buildRawEntries(outcomes, new Date(), maturityDays);

  return {
    entries,
    totalUsers: outcomes.length,
    excludedNoAnchor,
    excludedNoActivity,
    excludedFamilyShared,
    capped,
    maturityDays,
    anchorEvent,
    paywallSource,
    filterOptions,
  };
}
