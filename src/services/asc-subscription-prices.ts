import { logger } from "../config";
import type { AppStoreConnectClient } from "./appstore-connect";

const USD_TERRITORY = "USA";
const BULK_APPLY_CONCURRENCY = 4;

export interface SubscriptionPriceApplyItem {
  territory: string;
  pricePointId: string;
}

export interface SubscriptionPriceApplyResult {
  territory: string;
  ok: boolean;
  error?: string;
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

export async function fetchSubscriptionPrices(asc: AppStoreConnectClient, subscriptionId: string): Promise<SubscriptionPrice[]> {
  const { data: resp } = await asc.client.get(`/subscriptions/${subscriptionId}/prices`, {
    params: {
      include: "territory,subscriptionPricePoint",
      "fields[subscriptionPrices]": "startDate,preserved,territory,subscriptionPricePoint",
      "fields[territories]": "currency",
      "fields[subscriptionPricePoints]": "customerPrice,proceeds,territory",
      limit: 200,
    },
  });

  const included: any[] = resp.included ?? [];
  const terrMap = new Map<string, any>(
    included.filter((i: any) => i.type === "territories").map((t: any) => [t.id, t]),
  );

  const ppMap = new Map<string, any>(
    included.filter((i: any) => i.type === "subscriptionPricePoints").map((pp: any) => [pp.id, pp]),
  );

  const prices = (resp.data ?? []).map((p: any) => {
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
  opts: { startDate?: string; preserveCurrentPrice?: boolean } = {},
): Promise<SubscriptionPriceApplyResult[]> {
  const daysFromNow = (n: number) => {
    const d = new Date();

    d.setUTCDate(d.getUTCDate() + n);

    return d.toISOString().slice(0, 10);
  };

  const defaultStartDate = opts.startDate ?? daysFromNow(2);

  const postPrice = (item: SubscriptionPriceApplyItem, start: string) =>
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
  }

  return results;
}

export async function equalizeSubscriptionPrices(
  asc: AppStoreConnectClient,
  subscriptionId: string,
  basePricePointId: string,
  opts: { startDate?: string; preserveCurrentPrice?: boolean } = {},
): Promise<{ equalizations: EqualizedPricePoint[]; results: SubscriptionPriceApplyResult[] }> {
  const equalizations = await fetchSubscriptionPriceEqualizations(asc, basePricePointId);

  const items = new Map<string, SubscriptionPriceApplyItem>();

  for (const point of equalizations) {
    if (!point.territory) continue;

    items.set(point.territory, { territory: point.territory, pricePointId: point.id });
  }

  items.set(USD_TERRITORY, { territory: USD_TERRITORY, pricePointId: basePricePointId });

  const results = await bulkApplySubscriptionPrices(asc, subscriptionId, [...items.values()], opts);

  return { equalizations, results };
}
