import type { AppStoreConnectClient } from "./appstore-connect";

const MAX_PAGES = 20;

export const ASC_API_ROOT = "https://api.appstoreconnect.apple.com";

export interface AscPagedResult {
  data: any[];
  included: any[];
}

export async function fetchAllAscPages(
  asc: AppStoreConnectClient,
  url: string,
  params: Record<string, unknown>,
): Promise<AscPagedResult> {
  const data: any[] = [];
  const included: any[] = [];

  let cursor: string | null = null;

  for (let page = 0; page < MAX_PAGES; page++) {
    const { data: resp } = await asc.client.get(url, { params: { ...params, ...(cursor ? { cursor } : {}) } });

    data.push(...resp.data);

    if (resp.included) {
      included.push(...resp.included);
    }

    if (!resp.links.next) {
      return { data, included };
    }

    cursor = new URL(resp.links.next).searchParams.get("cursor");

    if (!cursor) {
      throw new Error(`App Store Connect returned a next link without a cursor: ${resp.links.next}`);
    }
  }

  throw new Error(`App Store Connect paging for ${url} exceeded ${MAX_PAGES} pages`);
}
