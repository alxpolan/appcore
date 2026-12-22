import type { AppStoreConnectClient } from "./appstore-connect";
import { ASC_API_ROOT, fetchAllAscPages } from "./asc-paging";

const PAGE_LIMIT = 200;
const PATCH_CONCURRENCY = 10;

export interface TerritoryAvailabilityEntry {
  id: string;
  territory: string;
  available: boolean;
  releaseDate: string | null;
  contentStatuses: string[];
}

export interface AppAvailability {
  id: string;
  availableInNewTerritories: boolean;
  territories: TerritoryAvailabilityEntry[];
}

export async function listAllTerritories(asc: AppStoreConnectClient): Promise<string[]> {
  const { data } = await fetchAllAscPages(asc, "/territories", {
    "fields[territories]": "currency",
    limit: PAGE_LIMIT,
  });

  return data.map((t: any) => t.id);
}

function toTerritoryAvailability(entry: any): TerritoryAvailabilityEntry {
  const territory = entry.relationships.territory.data.id;

  if (typeof territory !== "string") {
    throw new Error(`Territory availability ${entry.id} has no territory`);
  }

  return {
    id: entry.id,
    territory,
    available: entry.attributes.available === true,
    releaseDate: entry.attributes.releaseDate,
    contentStatuses: entry.attributes.contentStatuses,
  };
}

export async function getAppAvailability(asc: AppStoreConnectClient, appId: string): Promise<AppAvailability | null> {
  let availability: any;

  try {
    const { data } = await asc.client.get(`/apps/${appId}/appAvailabilityV2`, {
      params: { "fields[appAvailabilities]": "availableInNewTerritories" },
    });

    availability = data.data;
  } catch (err: any) {
    if (err?.response?.status === 404) return null;

    throw err;
  }

  const { data: entries } = await fetchAllAscPages(
    asc,
    `${ASC_API_ROOT}/v2/appAvailabilities/${availability.id}/territoryAvailabilities`,
    {
      include: "territory",
      "fields[territoryAvailabilities]": "available,releaseDate,contentStatuses,territory",
      "fields[territories]": "currency",
      limit: PAGE_LIMIT,
    },
  );

  return {
    id: availability.id,
    availableInNewTerritories: availability.attributes.availableInNewTerritories === true,
    territories: entries.map(toTerritoryAvailability).sort((a, b) => a.territory.localeCompare(b.territory)),
  };
}

async function createAppAvailability(
  asc: AppStoreConnectClient,
  appId: string,
  wanted: Set<string> | null,
  availableInNewTerritories: boolean,
): Promise<void> {
  const allTerritories = await listAllTerritories(asc);
  const unknown = wanted ? [...wanted].filter((code) => !allTerritories.includes(code)) : [];

  if (unknown.length > 0) {
    throw new Error(`Unknown territory codes: ${unknown.join(", ")}`);
  }

  const inlineIds = allTerritories.map((code) => `\${TA_${code}}`);

  await asc.client.post(`${ASC_API_ROOT}/v2/appAvailabilities`, {
    data: {
      type: "appAvailabilities",
      attributes: { availableInNewTerritories },
      relationships: {
        app: { data: { type: "apps", id: appId } },
        territoryAvailabilities: {
          data: inlineIds.map((id) => ({ type: "territoryAvailabilities", id })),
        },
      },
    },
    included: allTerritories.map((code, index) => ({
      type: "territoryAvailabilities",
      id: inlineIds[index],
      attributes: { available: wanted ? wanted.has(code) : true },
      relationships: { territory: { data: { type: "territories", id: code } } },
    })),
  });
}

export async function configureAppAvailability(
  asc: AppStoreConnectClient,
  appId: string,
  territories?: string[],
  availableInNewTerritories = true,
): Promise<AppAvailability> {
  const wanted = territories ? new Set(territories.map((code) => code.toUpperCase())) : null;
  const existing = await getAppAvailability(asc, appId);

  if (!existing) {
    await createAppAvailability(asc, appId, wanted, availableInNewTerritories);

    return (await getAppAvailability(asc, appId)) as AppAvailability;
  }

  const known = new Set(existing.territories.map((t) => t.territory));
  const unknown = wanted ? [...wanted].filter((code) => !known.has(code)) : [];

  if (unknown.length > 0) {
    throw new Error(`Unknown territory codes for this app: ${unknown.join(", ")}`);
  }

  const changes = existing.territories.filter((t) => t.available !== (wanted ? wanted.has(t.territory) : true));

  for (let start = 0; start < changes.length; start += PATCH_CONCURRENCY) {
    await Promise.all(
      changes.slice(start, start + PATCH_CONCURRENCY).map((t) =>
        asc.client.patch(`/territoryAvailabilities/${t.id}`, {
          data: {
            type: "territoryAvailabilities",
            id: t.id,
            attributes: { available: wanted ? wanted.has(t.territory) : true },
          },
        }),
      ),
    );
  }

  return (await getAppAvailability(asc, appId)) as AppAvailability;
}
