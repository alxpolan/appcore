import { prisma } from "../config";
import { MAX_USERS } from "./paywall-timing";

export const UNKNOWN_FILTER_VALUE = "__unknown";

export interface AudienceFilters {
  country?: string;
  platform?: string;
  appVersion?: string;
}

export function parseAudienceFilters(q: Record<string, string | undefined>): AudienceFilters {
  return {
    country: typeof q.country === "string" && q.country ? q.country : undefined,
    platform: typeof q.platform === "string" && q.platform ? q.platform : undefined,
    appVersion: typeof q.appVersion === "string" && q.appVersion ? q.appVersion : undefined,
  };
}

export type DateRangeResult = { error: string } | { since: Date | null; until: Date | null };

export function resolveDateRange(q: Record<string, string | undefined>, now: Date): DateRangeResult {
  let since: Date | null = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  let until: Date | null = null;

  if (typeof q.days === "string" && /^\d+$/.test(q.days)) {
    since = new Date(now.getTime() - parseInt(q.days, 10) * 24 * 60 * 60 * 1000);
  } else if (q.period === "all") {
    since = null;
  } else if (q.period === "ytd") {
    since = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  } else if (q.startDate) {
    const parsed = new Date(`${q.startDate}T00:00:00Z`);

    if (Number.isNaN(parsed.getTime())) {
      return { error: "Invalid startDate, expected YYYY-MM-DD" };
    }

    since = parsed;

    if (q.endDate) {
      const parsedEnd = new Date(`${q.endDate}T00:00:00Z`);

      if (Number.isNaN(parsedEnd.getTime())) {
        return { error: "Invalid endDate, expected YYYY-MM-DD" };
      }

      until = new Date(parsedEnd.getTime() + 24 * 60 * 60 * 1000);
    }
  }

  return { since, until };
}

export function buildFilterOptions(
  customers: { country: string | null; platform: string | null; appVersion: string | null }[],
) {
  const countryCounts = new Map<string, number>();
  const platformCounts = new Map<string, number>();
  const appVersionCounts = new Map<string, number>();

  for (const c of customers) {
    const country = c.country ?? UNKNOWN_FILTER_VALUE;
    const platform = c.platform ?? UNKNOWN_FILTER_VALUE;
    const appVersion = c.appVersion ?? UNKNOWN_FILTER_VALUE;

    countryCounts.set(country, (countryCounts.get(country) ?? 0) + 1);
    platformCounts.set(platform, (platformCounts.get(platform) ?? 0) + 1);
    appVersionCounts.set(appVersion, (appVersionCounts.get(appVersion) ?? 0) + 1);
  }

  const toSortedOptions = (counts: Map<string, number>) =>
    [...counts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);

  return {
    countries: toSortedOptions(countryCounts),
    platforms: toSortedOptions(platformCounts),
    appVersions: toSortedOptions(appVersionCounts),
  };
}

export function matchesAudienceFilters(
  customer: { country: string | null; platform: string | null; appVersion: string | null },
  filters: AudienceFilters,
): boolean {
  return (
    (!filters.country || (customer.country ?? UNKNOWN_FILTER_VALUE) === filters.country) &&
    (!filters.platform || (customer.platform ?? UNKNOWN_FILTER_VALUE) === filters.platform) &&
    (!filters.appVersion || (customer.appVersion ?? UNKNOWN_FILTER_VALUE) === filters.appVersion)
  );
}

export async function loadAudience(
  bundleId: string,
  since: Date | null,
  until: Date | null,
  filters: AudienceFilters,
) {
  const dateWhere = since ? { firstSeenAt: { gte: since, ...(until ? { lt: until } : {}) } } : {};

  const [customers, excludedFamilyShared] = await Promise.all([
    prisma.revenueCatCustomer.findMany({
      where: { bundleId, isFamilyShared: false, ...dateWhere },
      orderBy: { firstSeenAt: "desc" },
      take: MAX_USERS + 1,
      select: { customerId: true, country: true, platform: true, appVersion: true },
    }),
    prisma.revenueCatCustomer.count({ where: { bundleId, isFamilyShared: true, ...dateWhere } }),
  ]);

  const capped = customers.length > MAX_USERS;
  const scoped = customers.slice(0, MAX_USERS);
  const filterOptions = buildFilterOptions(scoped);
  const distinctIds = [...new Set(scoped.filter((c) => matchesAudienceFilters(c, filters)).map((c) => c.customerId))];

  return { distinctIds, filterOptions, capped, excludedFamilyShared };
}
