import { randomUUID } from "node:crypto";
import http from "./utils/http";
import { IRIS_BASE_URL } from "./asc-privacy";
import { WebSessionExpiredError } from "./asc-web-analytics";

const IRIS_CREATE_CSRF_TOKEN = "[asc-ui]";
const IRIS_APPS_REFERER = "https://appstoreconnect.apple.com/apps";
const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

export class AppNameTakenError extends Error {}

export interface CreateAppInput {
  name: string;
  bundleId: string;
  sku: string;
  primaryLocale: string;
}

export interface CreatedApp {
  id: string;
  name: string;
  bundleId: string;
  sku: string;
  primaryLocale: string;
  storeUrl: string | null;
}

function localId(): string {
  return "${" + randomUUID() + "}";
}

function buildCreateAppBody(input: CreateAppInput) {
  const versionId = localId();
  const versionLocalizationId = localId();
  const appInfoId = localId();
  const appInfoLocalizationId = localId();

  return {
    data: {
      type: "apps",
      attributes: {
        sku: input.sku,
        primaryLocale: input.primaryLocale,
        bundleId: input.bundleId,
      },
      relationships: {
        appStoreVersions: { data: [{ type: "appStoreVersions", id: versionId }] },
        appInfos: { data: [{ type: "appInfos", id: appInfoId }] },
      },
    },
    included: [
      {
        type: "appStoreVersions",
        id: versionId,
        attributes: { platform: "IOS", versionString: "1.0" },
        relationships: {
          appStoreVersionLocalizations: {
            data: [{ type: "appStoreVersionLocalizations", id: versionLocalizationId }],
          },
        },
      },
      {
        type: "appStoreVersionLocalizations",
        id: versionLocalizationId,
        attributes: { locale: input.primaryLocale },
      },
      {
        type: "appInfos",
        id: appInfoId,
        relationships: {
          appInfoLocalizations: { data: [{ type: "appInfoLocalizations", id: appInfoLocalizationId }] },
        },
      },
      {
        type: "appInfoLocalizations",
        id: appInfoLocalizationId,
        attributes: { locale: input.primaryLocale, name: input.name },
      },
    ],
  };
}

export async function createAppOnAppStoreConnect(cookies: string, input: CreateAppInput): Promise<CreatedApp> {
  let res;

  try {
    res = await http.post(`${IRIS_BASE_URL}/apps`, buildCreateAppBody(input), {
      headers: {
        accept: "application/vnd.api+json",
        "content-type": "application/vnd.api+json",
        "x-csrf-itc": IRIS_CREATE_CSRF_TOKEN,
        Referer: IRIS_APPS_REFERER,
        Cookie: cookies,
        "User-Agent": DESKTOP_USER_AGENT,
      },
      timeout: 60_000,
    });
  } catch (err: any) {
    if (err?.response?.status === 401 || err?.response?.status === 403) {
      throw new WebSessionExpiredError(`ASC iris session rejected (${err.response.status})`);
    }

    const detail = err?.response?.data?.errors?.[0]?.detail;

    if (err?.response?.status === 409 && detail) {
      throw new AppNameTakenError(detail);
    }

    throw err;
  }

  if (typeof res.data === "string") {
    throw new WebSessionExpiredError("ASC iris session returned a login page instead of JSON");
  }

  const id = res.data?.data?.id;
  const attrs = res.data?.data?.attributes;

  if (typeof id !== "string" || !attrs) {
    throw new Error("ASC app-creation response missing expected app data");
  }

  return {
    id,
    name: input.name,
    bundleId: attrs.bundleId,
    sku: attrs.sku,
    primaryLocale: attrs.primaryLocale,
    storeUrl: attrs.storeUrl ?? null,
  };
}
