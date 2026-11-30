import type { AppStoreConnectClient } from "./appstore-connect";

const TERRITORIES_PAGE_LIMIT = 200;

export interface TerritoryAvailabilityEntry {
  id: string;
  territory: string | null;
  available: boolean;
}

export interface AppAvailability {
  id: string;
  availableInNewTerritories: boolean;
  territories: TerritoryAvailabilityEntry[];
}

export async function listAllTerritories(asc: AppStoreConnectClient): Promise<string[]> {
  const { data } = await asc.client.get("/territories", { params: { limit: TERRITORIES_PAGE_LIMIT } });

  return (data.data ?? []).map((t: any) => t.id);
}

function territoryFromOpaqueId(id: string): string | null {
  try {
    const decoded = JSON.parse(Buffer.from(id, "base64").toString("utf8"));

    return typeof decoded?.t === "string" ? decoded.t : null;
  } catch {
    return null;
  }
}

export async function getAppAvailability(asc: AppStoreConnectClient, appId: string): Promise<AppAvailability | null> {
  try {
    const { data } = await asc.client.get(`/apps/${appId}/appAvailabilityV2`, {
      params: {
        include: "territoryAvailabilities",
        "fields[territoryAvailabilities]": "available",
      },
    });

    const territories: TerritoryAvailabilityEntry[] = (data.included ?? [])
      .filter((entry: any) => entry.type === "territoryAvailabilities")
      .map((entry: any) => ({
        id: entry.id,
        territory: territoryFromOpaqueId(entry.id),
        available: entry.attributes?.available ?? false,
      }));

    return {
      id: data.data.id,
      availableInNewTerritories: data.data.attributes?.availableInNewTerritories ?? false,
      territories,
    };
  } catch (err: any) {
    if (err?.response?.status === 404) return null;

    throw err;
  }
}

export const NO_AVAILABILITY_REASON =
  "This app has no App Availability set up yet. Open the app in App Store Connect once (App " +
  "Availability tab) to let Apple provision it, then this tool can manage which of the provisioned " +
  "territories it's sold in.";

export async function configureAppAvailability(
  asc: AppStoreConnectClient,
  appId: string,
  territories?: string[],
): Promise<AppAvailability> {
  const existing = await getAppAvailability(asc, appId);

  if (!existing) {
    throw new Error(NO_AVAILABILITY_REASON);
  }

  const known = new Set(existing.territories.map((t) => t.territory));
  const unknown = territories?.filter((code) => !known.has(code)) ?? [];

  if (unknown.length > 0) {
    throw new Error(
      `App Availability only covers territories Apple has already provisioned for this app. Not provisioned: ${unknown.join(", ")}. Provisioned: ${[...known].join(", ")}.`,
    );
  }

  const wanted = territories ? new Set(territories) : null;
  const changes = existing.territories.filter((t) => {
    const shouldBeAvailable = wanted ? wanted.has(t.territory ?? "") : true;

    return t.available !== shouldBeAvailable;
  });

  await Promise.all(
    changes.map((t) =>
      asc.client.patch(`/territoryAvailabilities/${t.id}`, {
        data: {
          type: "territoryAvailabilities",
          id: t.id,
          attributes: { available: wanted ? wanted.has(t.territory ?? "") : true },
        },
      }),
    ),
  );

  return (await getAppAvailability(asc, appId)) as AppAvailability;
}
