import { prisma, logger } from "../config";
import { decryptNullable } from "../config/encryption";
import { listAppleAdsCampaigns, getAppleAdsCampaignDetail } from "./apple-ads-reports";
import { getAppleAdsCampaign } from "./apple-ads-auth";
import type { AppleAdsCredentials, AppleAdsOrgCredentials } from "./apple-ads-types";

interface CoverageApp {
  id: string;
  teamId: string;
  trackId: bigint;
  appleAdsOrgId: string;
}

async function getTeamAppleAdsKeyCreds(teamId: string): Promise<AppleAdsOrgCredentials | null> {
  const settings = await prisma.teamSettings.findUnique({ where: { teamId } });

  if (!settings?.appleAdsClientId || !settings.appleAdsTeamId || !settings.appleAdsKeyId || !settings.appleAdsPrivateKey) {
    return null;
  }

  const privateKey = decryptNullable(settings.appleAdsPrivateKey);

  if (!privateKey) return null;

  return {
    clientId: settings.appleAdsClientId,
    teamId: settings.appleAdsTeamId,
    keyId: settings.appleAdsKeyId,
    privateKey,
  };
}

async function syncKeywordAdsCoverageForApp(app: CoverageApp, keyCreds: AppleAdsOrgCredentials): Promise<number> {
  const creds: AppleAdsCredentials = { ...keyCreds, orgId: app.appleAdsOrgId };
  const campaigns = await listAppleAdsCampaigns(creds);

  const ownCampaigns = [];

  for (const campaign of campaigns) {
    const full = await getAppleAdsCampaign(creds, campaign.id).catch((err) => {
      logger.warn(`[keyword-ads-coverage] Campaign lookup failed for ${campaign.id}`, { error: String(err?.message ?? err) });

      return null;
    });

    if (full?.adamId != null && BigInt(full.adamId) === app.trackId) {
      ownCampaigns.push(campaign);
    }
  }

  const rows: {
    appId: string;
    term: string;
    country: string;
    campaignId: string;
    campaignName: string;
    adGroupId: string;
    adGroupName: string;
    matchType: string;
    status: string;
  }[] = [];

  for (const campaign of ownCampaigns) {
    const adGroups = await getAppleAdsCampaignDetail(creds, campaign.id);

    for (const adGroup of adGroups) {
      const dims = adGroup.targetingDimensions as { country?: { included?: string[] } } | null;
      const countries = dims?.country?.included?.length ? dims.country.included : campaign.countriesOrRegions;

      for (const keyword of adGroup.keywords) {
        const term = keyword.text.toLowerCase().trim();

        if (!term) continue;

        for (const country of countries) {
          rows.push({
            appId: app.id,
            term,
            country: country.toLowerCase(),
            campaignId: campaign.id,
            campaignName: campaign.name,
            adGroupId: adGroup.id,
            adGroupName: adGroup.name,
            matchType: keyword.matchType,
            status: keyword.status,
          });
        }
      }
    }
  }

  await prisma.$transaction([
    prisma.keywordAdsCoverage.deleteMany({ where: { appId: app.id } }),
    ...(rows.length > 0 ? [prisma.keywordAdsCoverage.createMany({ data: rows })] : []),
  ]);

  return rows.length;
}

export async function syncAllKeywordAdsCoverage(): Promise<number> {
  const apps = await prisma.app.findMany({
    where: { isOwnApp: true, appleAdsOrgId: { not: null }, trackId: { not: null }, teamId: { not: null } },
    select: { id: true, teamId: true, trackId: true, appleAdsOrgId: true, bundleId: true },
  });

  const keyCredsByTeam = new Map<string, AppleAdsOrgCredentials | null>();
  let synced = 0;

  for (const app of apps) {
    const teamId = app.teamId!;

    if (!keyCredsByTeam.has(teamId)) {
      keyCredsByTeam.set(teamId, await getTeamAppleAdsKeyCreds(teamId));
    }

    const keyCreds = keyCredsByTeam.get(teamId);

    if (!keyCreds) continue;

    try {
      const count = await syncKeywordAdsCoverageForApp(
        { id: app.id, teamId, trackId: app.trackId!, appleAdsOrgId: app.appleAdsOrgId! },
        keyCreds,
      );

      logger.info(`[keyword-ads-coverage] Synced ${count} coverage rows for ${app.bundleId}`);
      synced++;
    } catch (error) {
      logger.warn(`[keyword-ads-coverage] Sync failed for ${app.bundleId}`, {
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  return synced;
}
