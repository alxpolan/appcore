import type { AppStoreConnectClient } from "./appstore-connect";

const PRICE_POINTS_PAGE_LIMIT = 200;
const USD_TERRITORY = "USA";
const ASC_V3 = "https://api.appstoreconnect.apple.com/v3";

export interface AppPricePoint {
  id: string;
  territory: string | null;
  currency: string | null;
  customerPrice: string | null;
  proceeds: string | null;
}

export interface AppManualPrice {
  id: string;
  startDate: string | null;
  endDate: string | null;
}

export interface AppPriceSchedule {
  id: string;
  baseTerritory: string | null;
  manualPrices: AppManualPrice[];
}

export async function listAppPricePoints(
  asc: AppStoreConnectClient,
  appId: string,
  territory?: string,
): Promise<AppPricePoint[]> {
  const { data } = await asc.client.get(`/apps/${appId}/appPricePoints`, {
    params: {
      include: "territory",
      "fields[appPricePoints]": "customerPrice,proceeds,territory",
      "fields[territories]": "currency",
      ...(territory ? { "filter[territory]": territory } : {}),
      limit: PRICE_POINTS_PAGE_LIMIT,
    },
  });

  const included: any[] = data.included ?? [];
  const terrMap = new Map<string, any>(included.map((t: any) => [t.id, t]));

  return (data.data ?? []).map((pp: any) => {
    const terrId = pp.relationships?.territory?.data?.id ?? null;
    const terr = terrId ? terrMap.get(terrId) : null;

    return {
      id: pp.id,
      territory: terrId,
      currency: terr?.attributes?.currency ?? null,
      customerPrice: pp.attributes?.customerPrice ?? null,
      proceeds: pp.attributes?.proceeds ?? null,
    };
  });
}

export async function fetchAppPriceEqualizations(
  asc: AppStoreConnectClient,
  pricePointId: string,
): Promise<AppPricePoint[]> {
  const { data } = await asc.client.get(`${ASC_V3}/appPricePoints/${pricePointId}/equalizations`, {
    params: {
      include: "territory",
      "fields[appPricePoints]": "customerPrice,proceeds,territory",
      "fields[territories]": "currency",
      limit: PRICE_POINTS_PAGE_LIMIT,
    },
  });

  const included: any[] = data.included ?? [];
  const terrMap = new Map<string, any>(included.map((t: any) => [t.id, t]));

  return (data.data ?? []).map((pp: any) => {
    const terrId = pp.relationships?.territory?.data?.id ?? null;
    const terr = terrId ? terrMap.get(terrId) : null;

    return {
      id: pp.id,
      territory: terrId,
      currency: terr?.attributes?.currency ?? null,
      customerPrice: pp.attributes?.customerPrice ?? null,
      proceeds: pp.attributes?.proceeds ?? null,
    };
  });
}

export async function getAppPriceSchedule(
  asc: AppStoreConnectClient,
  appId: string,
): Promise<AppPriceSchedule | null> {
  try {
    const { data } = await asc.client.get(`/apps/${appId}/appPriceSchedule`, {
      params: {
        include: "manualPrices,baseTerritory",
        "fields[appPrices]": "manual,startDate,endDate",
      },
    });

    const manualPrices: AppManualPrice[] = (data.included ?? [])
      .filter((entry: any) => entry.type === "appPrices")
      .map((entry: any) => ({
        id: entry.id,
        startDate: entry.attributes?.startDate ?? null,
        endDate: entry.attributes?.endDate ?? null,
      }));

    return {
      id: data.data.id,
      baseTerritory: data.data.relationships?.baseTerritory?.data?.id ?? null,
      manualPrices,
    };
  } catch (err: any) {
    if (err?.response?.status === 404) return null;

    throw err;
  }
}

export async function setAppPrice(
  asc: AppStoreConnectClient,
  appId: string,
  pricePointId: string,
  baseTerritory = USD_TERRITORY,
): Promise<AppPriceSchedule> {
  await asc.client.post("/appPriceSchedules", {
    data: {
      type: "appPriceSchedules",
      relationships: {
        app: { data: { type: "apps", id: appId } },
        baseTerritory: { data: { type: "territories", id: baseTerritory } },
        manualPrices: { data: [{ type: "appPrices", id: "${P1}" }] },
      },
    },
    included: [
      {
        type: "appPrices",
        id: "${P1}",
        relationships: {
          appPricePoint: { data: { type: "appPricePoints", id: pricePointId } },
        },
      },
    ],
  });

  return (await getAppPriceSchedule(asc, appId)) as AppPriceSchedule;
}
