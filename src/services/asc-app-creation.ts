import { randomUUID } from "node:crypto";
import { prisma } from "../config";
import http from "./utils/http";
import { IRIS_BASE_URL, IRIS_CSRF_TOKEN } from "./asc-privacy";
import { WebSessionExpiredError } from "./asc-web-analytics";
import { withAppleSessionRefresh } from "./apple-session-refresh";
import { DESKTOP_CHROME_USER_AGENT } from "./utils/browser-ua";
import type { AppStoreConnectClient } from "./appstore-connect";

const IRIS_APPS_REFERER = "https://appstoreconnect.apple.com/apps";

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

export function createAppOnAppStoreConnect(cookies: string, input: CreateAppInput): Promise<CreatedApp> {
  return withAppleSessionRefresh("asc", cookies, (fresh) => createAppOnAppStoreConnectOnce(fresh, input));
}

async function createAppOnAppStoreConnectOnce(cookies: string, input: CreateAppInput): Promise<CreatedApp> {
  let res;

  try {
    res = await http.post(`${IRIS_BASE_URL}/apps`, buildCreateAppBody(input), {
      headers: {
        accept: "application/vnd.api+json",
        "content-type": "application/vnd.api+json",
        "x-csrf-itc": IRIS_CSRF_TOKEN,
        Referer: IRIS_APPS_REFERER,
        Cookie: cookies,
        "User-Agent": DESKTOP_CHROME_USER_AGENT,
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

export interface CreateAppForTeamInput {
  asc: AppStoreConnectClient;
  cookies: string;
  teamId: string;
  name: string;
  bundleId: string;
  sku: string;
  primaryLocale: string;
}

export interface CreateAppForTeamResult {
  app: { id: string; name: string; bundleId: string; trackId: string | null; isOwnApp: boolean };
  storeUrl: string | null;
}

function sanitizeBundleIdName(name: string): string {
  return name.replace(/[^a-zA-Z0-9 .-]/g, " ").replace(/\s+/g, " ").trim() || "App";
}

export async function createAppForTeam(input: CreateAppForTeamInput): Promise<CreateAppForTeamResult> {
  const existingBundle = await input.asc.findBundleIdResource(input.bundleId);

  if (!existingBundle) await input.asc.createBundleIdResource(input.bundleId, sanitizeBundleIdName(input.name));

  const created = await createAppOnAppStoreConnect(input.cookies, {
    name: input.name,
    bundleId: input.bundleId,
    sku: input.sku,
    primaryLocale: input.primaryLocale,
  });

  const app = await prisma.app.upsert({
    where: { bundleId: created.bundleId },
    create: {
      bundleId: created.bundleId,
      name: created.name,
      trackId: BigInt(created.id),
      isOwnApp: true,
      country: "us",
      teamId: input.teamId,
    },
    update: {
      name: created.name,
      trackId: BigInt(created.id),
      isOwnApp: true,
      teamId: input.teamId,
    },
  });

  return {
    app: {
      id: app.id,
      name: app.name,
      bundleId: app.bundleId,
      trackId: app.trackId?.toString() ?? null,
      isOwnApp: app.isOwnApp,
    },
    storeUrl: created.storeUrl,
  };
}
