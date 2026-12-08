import axios from "./utils/http";
import { fetchAppleAdsAccessToken } from "./apple-ads-auth";
import type { AppleAdsCredentials } from "./apple-ads-types";

export const PLATFORM_API_BASE = process.env.APPLE_ADS_PLATFORM_API_BASE ?? "https://api.ads.apple.com/v1";

export interface SearchTermPopularity {
  term: string;
  country: string;
  popularity: number;
  rankInGenre: number | null;
  genre: string | null;
}

function recentCompletedWeeklyRange(): { start: string; end: string } {
  const end = new Date();

  end.setUTCDate(end.getUTCDate() - 7);

  const start = new Date(end);

  start.setUTCDate(start.getUTCDate() - 14);

  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

export async function querySearchTermPopularity(
  creds: AppleAdsCredentials,
  terms: string[],
  countriesOrRegions: string[],
): Promise<SearchTermPopularity[]> {
  if (terms.length === 0 || countriesOrRegions.length === 0) return [];

  const accessToken = await fetchAppleAdsAccessToken(creds);
  const { start, end } = recentCompletedWeeklyRange();

  const res = await axios.post<any>(
    `${PLATFORM_API_BASE}/insights/apps/search-term-popularity/query`,
    {
      timeRange: { start, end, granularity: "WEEKLY_SUN_SAT" },
      filters: [
        { field: "countryOrRegion", operator: "IN", value: countriesOrRegions },
        { field: "searchTerm", operator: "IN", value: terms },
      ],
      pagination: { offset: 0, pageSize: 5000 },
    },
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "X-Ap-Context": `orgId=${creds.orgId}`,
        "Content-Type": "application/json",
      },
    },
  );

  if (res.data?.error) {
    throw new Error(`Apple Ads Platform API search term popularity error: ${res.data.error.message ?? JSON.stringify(res.data.error)}`);
  }

  const rows: any[] = res.data?.result?.rows ?? [];
  const latestByKey = new Map<string, any>();

  for (const row of rows) {
    const key = `${row.countryOrRegion}:${String(row.searchTerm).toLowerCase()}`;
    const existing = latestByKey.get(key);

    if (!existing || row.week > existing.week) latestByKey.set(key, row);
  }

  return [...latestByKey.values()].map((row) => ({
    term: row.searchTerm,
    country: String(row.countryOrRegion).toLowerCase(),
    popularity: row.searchPopularity1to100 ?? 0,
    rankInGenre: row.rankInGenre ?? null,
    genre: row.genre ?? null,
  }));
}
