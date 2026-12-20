import axios from "./utils/http";
import { prisma, logger } from "../config";
import { getAppleSessionCookies } from "./apple-web-session";
import { withAppleSessionRefresh } from "./apple-session-refresh";
import { WebSessionExpiredError } from "./asc-web-analytics";
import { allReviewStorefronts } from "./utils/asc-storefronts";
import { DESKTOP_CHROME_USER_AGENT } from "./utils/browser-ua";

const RATINGS_BASE = "https://appstoreconnect.apple.com/WebObjects/iTunesConnect.woa/ra";

export interface AppRatingSummary {
  storefront: string;
  reviewCount: number;
  ratingCount: number;
  ratingOneCount: number;
  ratingTwoCount: number;
  ratingThreeCount: number;
  ratingFourCount: number;
  ratingFiveCount: number;
  averageRating: number;
}

function toRatingSummary(storefront: string, raw: any): AppRatingSummary {
  const data = raw?.data;
  const fields = [
    "reviewCount",
    "ratingCount",
    "ratingOneCount",
    "ratingTwoCount",
    "ratingThreeCount",
    "ratingFourCount",
    "ratingFiveCount",
    "averageRating",
  ] as const;

  for (const field of fields) {
    if (typeof data?.[field] !== "number") {
      throw new Error(`ASC rating summary response missing numeric "${field}" for storefront ${storefront}`);
    }
  }

  return {
    storefront,
    reviewCount: data.reviewCount,
    ratingCount: data.ratingCount,
    ratingOneCount: data.ratingOneCount,
    ratingTwoCount: data.ratingTwoCount,
    ratingThreeCount: data.ratingThreeCount,
    ratingFourCount: data.ratingFourCount,
    ratingFiveCount: data.ratingFiveCount,
    averageRating: data.averageRating,
  };
}

async function fetchRatingSummaryRaw(adamId: string, storefront?: string): Promise<any> {
  const cookies = getAppleSessionCookies();

  if (!cookies) {
    throw new Error("ASC web session is not configured");
  }

  return withAppleSessionRefresh("asc", cookies, (fresh) => fetchRatingSummaryRawOnce(fresh, adamId, storefront));
}

async function fetchRatingSummaryRawOnce(cookies: string, adamId: string, storefront?: string): Promise<any> {
  let res;

  try {
    res = await axios.get<any>(`${RATINGS_BASE}/apps/${adamId}/platforms/ios/reviews/summary`, {
      params: storefront ? { storefront } : undefined,
      headers: {
        accept: "application/vnd.api+json, application/json, text/csv",
        "content-type": "application/json",
        "x-csrf-itc": "[asc-ui]",
        Referer: `https://appstoreconnect.apple.com/apps/${adamId}/distribution/ratings/ios`,
        Cookie: cookies,
        "User-Agent": DESKTOP_CHROME_USER_AGENT,
      },
      timeout: 30_000,
    });
  } catch (err: any) {
    if (err?.response?.status === 401 || err?.response?.status === 403) {
      throw new WebSessionExpiredError(`ASC web session rejected (${err.response.status})`);
    }

    throw err;
  }

  if (typeof res.data === "string") {
    throw new WebSessionExpiredError("ASC web session returned a non-JSON response for rating summary");
  }

  if (res.data?.statusCode !== "SUCCESS") {
    const scope = storefront ? `storefront ${storefront}` : "overview";

    throw new Error(`ASC rating summary request failed for ${scope}: ${JSON.stringify(res.data?.messages ?? res.data)}`);
  }

  return res.data;
}

export async function fetchAppRatingSummary(adamId: string, storefront: string): Promise<AppRatingSummary> {
  const raw = await fetchRatingSummaryRaw(adamId, storefront);

  return toRatingSummary(storefront, raw);
}

export async function fetchAppRatingOverviewCount(adamId: string): Promise<number> {
  const raw = await fetchRatingSummaryRaw(adamId);
  const count = raw?.data?.ratingCount;

  if (typeof count !== "number") {
    throw new Error("ASC rating overview response missing numeric ratingCount");
  }

  return count;
}

export async function syncAppRatingSummaries(bundleId: string, adamId: string): Promise<number> {
  const previousTotal = await prisma.appRatingSummary.aggregate({
    where: { bundleId },
    _sum: { ratingCount: true },
  });

  const overviewCount = await fetchAppRatingOverviewCount(adamId);

  if (overviewCount <= (previousTotal._sum.ratingCount ?? 0)) {
    return 0;
  }

  const storefronts = allReviewStorefronts();
  let synced = 0;

  for (const storefront of storefronts) {
    let summary: AppRatingSummary;

    try {
      summary = await fetchAppRatingSummary(adamId, storefront);
    } catch (err: any) {
      if (err instanceof WebSessionExpiredError) throw err;

      logger.warn(`Rating summary fetch failed for storefront ${storefront}: ${err?.message ?? err}`);
      continue;
    }

    if (summary.ratingCount === 0) {
      await prisma.appRatingSummary.deleteMany({ where: { bundleId, storefront } });
      continue;
    }

    await prisma.appRatingSummary.upsert({
      where: { bundleId_storefront: { bundleId, storefront } },
      create: { bundleId, ...summary, syncedAt: new Date() },
      update: { ...summary, syncedAt: new Date() },
    });
    synced++;
  }

  return synced;
}
