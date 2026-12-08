import { logger } from "../config";
import { runConcurrent } from "./utils/concurrency";
import type { AppStoreConnectClient } from "./appstore-connect";

const USD_TERRITORY = "USA";
const BULK_APPLY_CONCURRENCY = 2;
const BULK_APPLY_CHUNK_DELAY_MS = 500;
const RATE_LIMIT_MAX_RETRIES = 5;
const RATE_LIMIT_DEFAULT_BACKOFF_MS = 3000;
const OVERRIDE_LOOKUP_CONCURRENCY = 2;
const SUBSCRIPTION_PRICES_MAX_PAGES = 10;

export interface SubscriptionPriceApplyItem {
  territory: string;
  pricePointId: string;
}

export interface SubscriptionPriceApplyResult {
  territory: string;
  ok: boolean;
  error?: string;
}

export interface SubscriptionPriceOverrideResult {
  key: string;
  resolvedTerritories: string[];
  failedTerritories: { territory: string; error: string }[];
  error?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function rateLimitWaitMs(err: any): number | null {
  if (typeof err?.ascRetryAfterMs === "number") return err.ascRetryAfterMs;
  if (/^ASC 429:/.test(err?.message ?? "")) return RATE_LIMIT_DEFAULT_BACKOFF_MS;

  return null;
}

export interface SubscriptionPrice {
  id: string;
  territory: string | null;
  currency: string | null;
  customerPrice: string | null;
  proceeds: string | null;
  proceedsUsd: string | null;
  pricePointId: string | null;
  startDate: string | null;
  preserved: boolean;
}

export interface EqualizedPricePoint {
  id: string;
  customerPrice: string | null;
  proceeds: string | null;
  territory: string | null;
  currency: string | null;
}

export async function fetchSubscriptionPriceEqualizations(
  asc: AppStoreConnectClient,
  pricePointId: string,
): Promise<EqualizedPricePoint[]> {
  const { data: resp } = await asc.client.get(`/subscriptionPricePoints/${pricePointId}/equalizations`, {
    params: {
      include: "territory",
      "fields[subscriptionPricePoints]": "customerPrice,proceeds,territory",
      "fields[territories]": "currency",
      limit: 8000,
    },
  });

  const included: any[] = resp.included ?? [];
  const terrMap = new Map<string, any>(
    included.filter((i: any) => i.type === "territories").map((t: any) => [t.id, t]),
  );

  return (resp.data ?? []).map((pp: any) => {
    const terrId = pp.relationships?.territory?.data?.id ?? null;

    return {
      id: pp.id,
      customerPrice: pp.attributes?.customerPrice ?? null,
      proceeds: pp.attributes?.proceeds ?? null,
      territory: terrId,
      currency: terrId ? (terrMap.get(terrId)?.attributes?.currency ?? null) : null,
    };
  });
}

async function fetchUsdProceeds(asc: AppStoreConnectClient, pricePointId: string): Promise<string | null> {
  const equalizations = await fetchSubscriptionPriceEqualizations(asc, pricePointId);

  return equalizations.find((p) => p.territory === USD_TERRITORY)?.proceeds ?? null;
}

export async function fetchSubscriptionPrices(
  asc: AppStoreConnectClient,
  subscriptionId: string,
  opts: { territory?: string } = {},
): Promise<SubscriptionPrice[]> {
  const allData: any[] = [];
  const allIncluded: any[] = [];

  let cursor: string | null = null;

  for (let page = 0; page < SUBSCRIPTION_PRICES_MAX_PAGES; page++) {
    const params: Record<string, unknown> = {
      include: "territory,subscriptionPricePoint",
      "fields[subscriptionPrices]": "startDate,preserved,territory,subscriptionPricePoint",
      "fields[territories]": "currency",
      "fields[subscriptionPricePoints]": "customerPrice,proceeds,territory",
      limit: 200,
      ...(opts.territory ? { "filter[territory]": opts.territory } : {}),
      ...(cursor ? { cursor } : {}),
    };

    const { data: resp } = await asc.client.get(`/subscriptions/${subscriptionId}/prices`, { params });
    const pageItems: any[] = resp.data ?? [];

    allData.push(...pageItems);
    allIncluded.push(...(resp.included ?? []));

    const nextLink = resp.links?.next;

    if (!nextLink || pageItems.length === 0) break;

    try {
      cursor = new URL(nextLink).searchParams.get("cursor");
    } catch {
      break;
    }

    if (!cursor) break;
  }

  const terrMap = new Map<string, any>(
    allIncluded.filter((i: any) => i.type === "territories").map((t: any) => [t.id, t]),
  );

  const ppMap = new Map<string, any>(
    allIncluded.filter((i: any) => i.type === "subscriptionPricePoints").map((pp: any) => [pp.id, pp]),
  );

  const prices = allData.map((p: any) => {
    const terrId = p.relationships?.territory?.data?.id ?? null;
    const ppId = p.relationships?.subscriptionPricePoint?.data?.id ?? null;
    const terr = terrId ? terrMap.get(terrId) : null;
    const pp = ppId ? ppMap.get(ppId) : null;

    return {
      id: p.id,
      territory: terrId,
      currency: terr?.attributes?.currency ?? null,
      customerPrice: pp?.attributes?.customerPrice ?? null,
      proceeds: pp?.attributes?.proceeds ?? null,
      pricePointId: ppId,
      startDate: p.attributes?.startDate ?? null,
      preserved: p.attributes?.preserved ?? false,
    };
  });

  const usdByPricePointId = new Map<string, string | null>();
  const pricePointIdsNeedingUsd = [...new Set(prices.filter((p) => p.territory !== USD_TERRITORY && p.pricePointId).map((p) => p.pricePointId as string))];
  await Promise.all(
    pricePointIdsNeedingUsd.map(async (ppId) => {
      try {
        usdByPricePointId.set(ppId, await fetchUsdProceeds(asc, ppId));
      } catch {
        usdByPricePointId.set(ppId, null);
      }
    }),
  );

  return prices.map((p) => ({
    ...p,
    proceedsUsd: p.territory === USD_TERRITORY ? p.proceeds : (p.pricePointId ? usdByPricePointId.get(p.pricePointId) ?? null : null),
  }));
}

export async function bulkApplySubscriptionPrices(
  asc: AppStoreConnectClient,
  subscriptionId: string,
  items: SubscriptionPriceApplyItem[],
  opts: { startDate?: string; preserveCurrentPrice?: boolean; onProgress?: (done: number, total: number) => void } = {},
): Promise<SubscriptionPriceApplyResult[]> {
  const daysFromNow = (n: number) => {
    const d = new Date();

    d.setUTCDate(d.getUTCDate() + n);

    return d.toISOString().slice(0, 10);
  };

  const defaultStartDate = opts.startDate ?? daysFromNow(2);

  const postPriceOnce = (item: SubscriptionPriceApplyItem, start: string) =>
    asc.client.post("/subscriptionPrices", {
      data: {
        type: "subscriptionPrices",
        attributes: {
          startDate: start,
          ...(opts.preserveCurrentPrice !== undefined ? { preserveCurrentPrice: opts.preserveCurrentPrice } : {}),
        },
        relationships: {
          subscription: { data: { type: "subscriptions", id: subscriptionId } },
          subscriptionPricePoint: { data: { type: "subscriptionPricePoints", id: item.pricePointId } },
          territory: { data: { type: "territories", id: item.territory } },
        },
      },
    });

  const postPrice = async (item: SubscriptionPriceApplyItem, start: string) => {
    for (let attempt = 0; ; attempt++) {
      try {
        await postPriceOnce(item, start);

        return;
      } catch (err: any) {
        const waitMs = rateLimitWaitMs(err);

        if (waitMs == null || attempt >= RATE_LIMIT_MAX_RETRIES) throw err;

        logger.warn(
          `[asc-subscription-prices] rate limited for ${item.territory}, waiting ${waitMs}ms (attempt ${attempt + 1}/${RATE_LIMIT_MAX_RETRIES})`,
        );
        await sleep(waitMs);
      }
    }
  };

  const results: SubscriptionPriceApplyResult[] = [];

  for (let i = 0; i < items.length; i += BULK_APPLY_CONCURRENCY) {
    const chunk = items.slice(i, i + BULK_APPLY_CONCURRENCY);
    const chunkResults = await Promise.all(
      chunk.map(async (item) => {
        try {
          await postPrice(item, defaultStartDate);

          return { territory: item.territory, ok: true };
        } catch (err: any) {
          const detail = err?.response?.data?.errors?.[0]?.detail ?? err?.message ?? "Unknown error";
          const requiredDate = /on or after (\d{4}-\d{2}-\d{2})/.exec(detail)?.[1];

          if (requiredDate && requiredDate !== defaultStartDate) {
            try {
              await postPrice(item, requiredDate);

              return { territory: item.territory, ok: true };
            } catch (retryErr: any) {
              const retryDetail = retryErr?.response?.data?.errors?.[0]?.detail ?? retryErr?.message ?? "Unknown error";

              logger.error(`[asc-subscription-prices] bulk apply retry failed for ${item.territory}`, retryErr?.response?.data?.errors ?? retryErr);

              return { territory: item.territory, ok: false, error: retryDetail };
            }
          }

          logger.error(`[asc-subscription-prices] bulk apply failed for ${item.territory}`, err?.response?.data?.errors ?? err);

          return { territory: item.territory, ok: false, error: detail };
        }
      }),
    );

    results.push(...chunkResults);
    opts.onProgress?.(results.length, items.length);

    if (i + BULK_APPLY_CONCURRENCY < items.length) await sleep(BULK_APPLY_CHUNK_DELAY_MS);
  }

  return results;
}

async function findSubscriptionPricePointByCustomerPrice(
  asc: AppStoreConnectClient,
  subscriptionId: string,
  territory: string,
  customerPrice: string,
): Promise<{ id: string; customerPrice: string } | null> {
  const { data: resp } = await asc.client.get(`/subscriptions/${subscriptionId}/pricePoints`, {
    params: {
      "fields[subscriptionPricePoints]": "customerPrice",
      "filter[territory]": territory,
      limit: 8000,
    },
  });

  const match = (resp.data ?? []).find((pp: any) => pp.attributes?.customerPrice === customerPrice);

  return match ? { id: match.id, customerPrice: match.attributes.customerPrice } : null;
}

async function applySubscriptionPriceOverrides(
  asc: AppStoreConnectClient,
  subscriptionId: string,
  equalizations: EqualizedPricePoint[],
  overrides: Record<string, string>,
  items: Map<string, SubscriptionPriceApplyItem>,
): Promise<SubscriptionPriceOverrideResult[]> {
  const overrideResults: SubscriptionPriceOverrideResult[] = [];

  for (const [key, customerPrice] of Object.entries(overrides)) {
    const upperKey = key.toUpperCase();
    const isBaseAlias = upperKey === USD_TERRITORY || upperKey === "USD";
    const byTerritory = isBaseAlias ? [USD_TERRITORY] : equalizations.filter((p) => p.territory === upperKey).map((p) => p.territory!);
    const byCurrency = equalizations.filter((p) => p.currency === upperKey).map((p) => p.territory!);
    const matchedTerritories = [...new Set(byTerritory.length > 0 ? byTerritory : byCurrency)];

    if (matchedTerritories.length === 0) {
      overrideResults.push({
        key,
        resolvedTerritories: [],
        failedTerritories: [],
        error: `"${key}" doesn't match any territory or currency among this subscription's price points.`,
      });
      continue;
    }

    const resolvedTerritories: string[] = [];
    const failedTerritories: { territory: string; error: string }[] = [];

    await runConcurrent(matchedTerritories, OVERRIDE_LOOKUP_CONCURRENCY, async (territory) => {
      try {
        const point = await findSubscriptionPricePointByCustomerPrice(asc, subscriptionId, territory, customerPrice);

        if (!point) {
          failedTerritories.push({ territory, error: `No price point with customerPrice "${customerPrice}" in territory ${territory}.` });

          return;
        }

        items.set(territory, { territory, pricePointId: point.id });
        resolvedTerritories.push(territory);
      } catch (err: any) {
        failedTerritories.push({ territory, error: err?.message ?? "Unknown error" });
      }
    });

    overrideResults.push({ key, resolvedTerritories, failedTerritories });
  }

  return overrideResults;
}

export async function equalizeSubscriptionPrices(
  asc: AppStoreConnectClient,
  subscriptionId: string,
  basePricePointId: string,
  opts: {
    startDate?: string;
    preserveCurrentPrice?: boolean;
    overrides?: Record<string, string>;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<{
  equalizations: EqualizedPricePoint[];
  overrides: SubscriptionPriceOverrideResult[];
  results: SubscriptionPriceApplyResult[];
}> {
  const equalizations = await fetchSubscriptionPriceEqualizations(asc, basePricePointId);

  const items = new Map<string, SubscriptionPriceApplyItem>();

  for (const point of equalizations) {
    if (!point.territory) continue;

    items.set(point.territory, { territory: point.territory, pricePointId: point.id });
  }

  items.set(USD_TERRITORY, { territory: USD_TERRITORY, pricePointId: basePricePointId });

  const overrideResults = opts.overrides
    ? await applySubscriptionPriceOverrides(asc, subscriptionId, equalizations, opts.overrides, items)
    : [];

  const results = await bulkApplySubscriptionPrices(asc, subscriptionId, [...items.values()], opts);

  return { equalizations, overrides: overrideResults, results };
}
