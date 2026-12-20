import type { Job } from "pg-boss";
import { logger } from "../../config";
import { getAppleAdsSessionCookies } from "../../services/apple-ads-web-session";
import { probeAppleAdsWebSession } from "../../services/apple-ads-web-graphql";
import { isAutoLoginConfigured, refreshAppleSession } from "../../services/apple-session-refresh";

export const QUEUE_NAME = "refresh-apple-ads-web-session";

export function isConfigured(): boolean {
  return isAutoLoginConfigured();
}

async function hasValidSession(): Promise<boolean> {
  if (!getAppleAdsSessionCookies()) return false;

  try {
    await probeAppleAdsWebSession();

    return true;
  } catch {
    return false;
  }
}

export async function handler([job]: Job<Record<string, never>>[]): Promise<void> {
  logger.info(`[BOSS] Starting "${QUEUE_NAME}" job ${job.id}…`);

  if (!isConfigured()) {
    logger.info(`[BOSS] "${QUEUE_NAME}" job ${job.id}: skipped — ASC_WEB_LOGIN_* or TWILIO_* not configured`);

    return;
  }

  if (await hasValidSession()) {
    logger.info(`[BOSS] "${QUEUE_NAME}" job ${job.id}: skipped — Apple Ads session is still valid`);

    return;
  }

  await refreshAppleSession("appleAds");
  logger.info(`[BOSS] "${QUEUE_NAME}" job ${job.id} completed — Apple Ads session refreshed`);
}
