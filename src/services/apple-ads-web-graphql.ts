import axios from "./utils/http";
import { env } from "../config";
import { WebSessionExpiredError } from "./asc-web-analytics";
import { DESKTOP_CHROME_USER_AGENT } from "./utils/browser-ua";
import { getAppleAdsSessionCookies } from "./apple-ads-web-session";
import { withAppleSessionRefresh } from "./apple-session-refresh";

const GRAPHQL_URL = "https://app-ads.apple.com/booking/graphql";
const MAX_TERMS_PER_REQUEST = 100;
const CHUNK_DELAY_MS = 4000;

const KEYWORD_POPULARITIES_QUERY = `query getKeywordPopularitiesGql($adamId: String!, $storefronts: [String!]!, $keywordTerms: [String!]!) {
  recommendationV2 {
    getKeywordPopularities(
      adamId: $adamId
      storefronts: $storefronts
      keywordTerms: $keywordTerms
    ) {
      id
      name
      popularity
      matchType
      __typename
    }
    __typename
  }
}`;

export interface WebKeywordPopularity {
  term: string;
  popularity: number;
  matchType: string;
}

export function probeAppleAdsWebSession(): Promise<WebKeywordPopularity[]> {
  return fetchWebKeywordPopularitiesOnce(getAppleAdsSessionCookies(), env.APPLE_ADS_POPULARITY_ADAM_ID, ["probe"], []);
}

async function fetchWebKeywordPopularitiesBatch(
  adamId: string,
  keywordTerms: string[],
  storefronts: string[],
): Promise<WebKeywordPopularity[]> {
  if (keywordTerms.length === 0) return [];

  return withAppleSessionRefresh("appleAds", getAppleAdsSessionCookies(), (cookies) =>
    fetchWebKeywordPopularitiesOnce(cookies, adamId, keywordTerms, storefronts),
  );
}

async function fetchWebKeywordPopularitiesOnce(
  cookies: string,
  adamId: string,
  keywordTerms: string[],
  storefronts: string[],
): Promise<WebKeywordPopularity[]> {
  if (!cookies) {
    throw new WebSessionExpiredError("No Apple Ads web session configured");
  }

  let res;

  try {
    res = await axios.post(
      GRAPHQL_URL,
      {
        operationName: "getKeywordPopularitiesGql",
        variables: { adamId, storefronts, keywordTerms },
        query: KEYWORD_POPULARITIES_QUERY,
      },
      {
        headers: {
          cookie: cookies,
          "Content-Type": "application/json",
          "User-Agent": DESKTOP_CHROME_USER_AGENT,
          Referer: `https://app-ads.apple.com/cm/app/${adamId}/campaign`,
        },
        timeout: 30_000,
      },
    );
  } catch (err: any) {
    if (err?.response?.status === 401 || err?.response?.status === 403) {
      throw new WebSessionExpiredError(`Apple Ads web session rejected (${err.response.status})`);
    }

    throw err;
  }

  if (typeof res.data === "string") {
    throw new WebSessionExpiredError("Apple Ads web session returned a login page instead of JSON");
  }

  if (res.data?.errors) {
    throw new Error(`Apple Ads keyword popularity GraphQL error: ${JSON.stringify(res.data.errors)}`);
  }

  const entries: any[] = res.data?.data?.recommendationV2?.getKeywordPopularities ?? [];

  return entries.map((e) => ({ term: e.name, popularity: e.popularity, matchType: e.matchType }));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWebKeywordPopularities(
  keywordTerms: string[],
  storefronts: string[] = [],
): Promise<WebKeywordPopularity[]> {
  const adamId = env.APPLE_ADS_POPULARITY_ADAM_ID;
  const chunks: string[][] = [];

  for (let i = 0; i < keywordTerms.length; i += MAX_TERMS_PER_REQUEST) {
    chunks.push(keywordTerms.slice(i, i + MAX_TERMS_PER_REQUEST));
  }

  const results: WebKeywordPopularity[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunkResults = await fetchWebKeywordPopularitiesBatch(adamId, chunks[i], storefronts);

    results.push(...chunkResults);

    if (i + 1 < chunks.length) await sleep(CHUNK_DELAY_MS);
  }

  return results;
}
