import type { AppStoreConnectClient } from "./appstore-connect";
import { ASC_API_ROOT, fetchAllAscPages } from "./asc-paging";

const PAGE_LIMIT = 200;

export interface AppPricePoint {
  id: string;
  territory: string;
  currency: string;
  customerPrice: string;
  proceeds: string;
}

export interface TerritoryAppPrice extends AppPricePoint {
  manual: boolean;
}

export interface AppPriceOverview {
  baseTerritory: string;
  prices: TerritoryAppPrice[];
}

export interface ManualAppPriceInput {
  territory: string;
  pricePointId: string;
}

function currencyByTerritory(included: any[]): Map<string, string> {
  return new Map(
    included.filter((entry) => entry.type === "territories").map((entry) => [entry.id, entry.attributes.currency]),
  );
}

function toPricePoint(pp: any, currencies: Map<string, string>): AppPricePoint {
  const territory = pp.relationships.territory.data.id;
  const currency = currencies.get(territory);

  if (!currency) {
    throw new Error(`App price point ${pp.id} references territory ${territory} without currency`);
  }

  return {
    id: pp.id,
    territory,
    currency,
    customerPrice: pp.attributes.customerPrice,
    proceeds: pp.attributes.proceeds,
  };
}

export async function listAppPricePoints(
  asc: AppStoreConnectClient,
  appId: string,
  territory: string,
): Promise<AppPricePoint[]> {
  const { data, included } = await fetchAllAscPages(asc, `/apps/${appId}/appPricePoints`, {
    include: "territory",
    "fields[appPricePoints]": "customerPrice,proceeds,territory",
    "fields[territories]": "currency",
    "filter[territory]": territory.toUpperCase(),
    limit: PAGE_LIMIT,
  });
  const currencies = currencyByTerritory(included);

  return data.map((pp) => toPricePoint(pp, currencies));
}

export async function fetchAppPriceEqualizations(
  asc: AppStoreConnectClient,
  pricePointId: string,
): Promise<AppPricePoint[]> {
  const { data, included } = await fetchAllAscPages(
    asc,
    `${ASC_API_ROOT}/v3/appPricePoints/${pricePointId}/equalizations`,
    {
      include: "territory",
      "fields[appPricePoints]": "customerPrice,proceeds,territory",
      "fields[territories]": "currency",
      limit: PAGE_LIMIT,
    },
  );
  const currencies = currencyByTerritory(included);

  return data.map((pp) => toPricePoint(pp, currencies));
}

function isCurrent(price: any, today: string): boolean {
  const { startDate, endDate } = price.attributes;

  return (startDate === null || startDate <= today) && (endDate === null || endDate > today);
}

async function fetchSchedulePrices(
  asc: AppStoreConnectClient,
  scheduleId: string,
  kind: "manualPrices" | "automaticPrices",
): Promise<TerritoryAppPrice[]> {
  const { data, included } = await fetchAllAscPages(asc, `/appPriceSchedules/${scheduleId}/${kind}`, {
    include: "appPricePoint,territory",
    "fields[appPrices]": "manual,startDate,endDate,appPricePoint,territory",
    "fields[appPricePoints]": "customerPrice,proceeds,territory",
    "fields[territories]": "currency",
    limit: PAGE_LIMIT,
  });
  const currencies = currencyByTerritory(included);
  const pricePoints = new Map(
    included.filter((entry) => entry.type === "appPricePoints").map((entry) => [entry.id, entry]),
  );
  const today = new Date().toISOString().slice(0, 10);

  return data
    .filter((price) => isCurrent(price, today))
    .map((price) => {
      const territory = price.relationships.territory.data.id;
      const pricePointId = price.relationships.appPricePoint.data.id;
      const pricePoint = pricePoints.get(pricePointId);
      const currency = currencies.get(territory);

      if (!pricePoint || !currency) {
        throw new Error(`App price ${price.id} is missing its price point or territory`);
      }

      return {
        id: pricePointId,
        territory,
        currency,
        customerPrice: pricePoint.attributes.customerPrice,
        proceeds: pricePoint.attributes.proceeds,
        manual: price.attributes.manual === true,
      };
    });
}

export async function getAppPriceOverview(
  asc: AppStoreConnectClient,
  appId: string,
): Promise<AppPriceOverview | null> {
  let schedule: any;

  try {
    const { data } = await asc.client.get(`/apps/${appId}/appPriceSchedule`, { params: { include: "baseTerritory" } });

    schedule = data.data;
  } catch (err: any) {
    if (err?.response?.status === 404) return null;

    throw err;
  }

  let manual: TerritoryAppPrice[];

  try {
    manual = await fetchSchedulePrices(asc, schedule.id, "manualPrices");
  } catch (err: any) {
    if (err?.response?.status === 404) return null;

    throw err;
  }

  const automatic = await fetchSchedulePrices(asc, schedule.id, "automaticPrices");
  const manualTerritories = new Set(manual.map((p) => p.territory));
  const prices = [...manual, ...automatic.filter((p) => !manualTerritories.has(p.territory))];

  return {
    baseTerritory: schedule.relationships.baseTerritory.data.id,
    prices: prices.sort((a, b) => a.territory.localeCompare(b.territory)),
  };
}

export async function setAppPrices(
  asc: AppStoreConnectClient,
  appId: string,
  baseTerritory: string,
  manualPrices: ManualAppPriceInput[],
): Promise<AppPriceOverview> {
  const base = baseTerritory.toUpperCase();
  const territories = manualPrices.map((p) => p.territory.toUpperCase());

  if (!territories.includes(base)) {
    throw new Error(`A manual price for the base territory ${base} is required`);
  }

  if (new Set(territories).size !== territories.length) {
    throw new Error("Each territory can only have one manual price");
  }

  const inlineIds = manualPrices.map((_, index) => `\${P${index + 1}}`);

  await asc.client.post("/appPriceSchedules", {
    data: {
      type: "appPriceSchedules",
      relationships: {
        app: { data: { type: "apps", id: appId } },
        baseTerritory: { data: { type: "territories", id: base } },
        manualPrices: { data: inlineIds.map((id) => ({ type: "appPrices", id })) },
      },
    },
    included: manualPrices.map((price, index) => ({
      type: "appPrices",
      id: inlineIds[index],
      relationships: {
        appPricePoint: { data: { type: "appPricePoints", id: price.pricePointId } },
      },
    })),
  });

  const overview = await getAppPriceOverview(asc, appId);

  if (!overview) {
    throw new Error("App Store Connect accepted the price schedule but returned no prices");
  }

  return overview;
}
