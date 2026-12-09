import type { Job } from "pg-boss";
import { env, logger } from "../../config";
import { startAppleAdsLogin, getAppleLogin, cancelAppleLogin } from "../../services/apple-web-login";
import { getAppleAdsSessionCookies } from "../../services/apple-ads-web-session";
import { fetchWebKeywordPopularities } from "../../services/apple-ads-web-graphql";
import { waitForAppleCode, isConfigured as twilioIsConfigured } from "../../services/twilio-2fa";

export const QUEUE_NAME = "refresh-apple-ads-web-session";

const POLL_INTERVAL_MS = 2000;
const LOGIN_TIMEOUT_MS = 3 * 60 * 1000;
const PROBE_ADAM_ID = "6761712226";

export function isConfigured(): boolean {
  return !!(env.ASC_WEB_LOGIN_EMAIL && env.ASC_WEB_LOGIN_PASSWORD) && twilioIsConfigured();
}

async function hasValidSession(): Promise<boolean> {
  if (!getAppleAdsSessionCookies()) return false;

  try {
    await fetchWebKeywordPopularities(PROBE_ADAM_ID, ["probe"]);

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

  const startedAt = new Date();
  const login = await startAppleAdsLogin(env.ASC_WEB_LOGIN_EMAIL!, env.ASC_WEB_LOGIN_PASSWORD!, {
    onCode: () => waitForAppleCode(startedAt),
  });

  const deadline = Date.now() + LOGIN_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const state = getAppleLogin(login.id);

    if (!state || state.stage === "done") {
      logger.info(`[BOSS] "${QUEUE_NAME}" job ${job.id} completed — Apple Ads session refreshed`);

      return;
    }

    if (state.stage === "failed") {
      throw new Error(`Apple Ads login failed: ${state.message ?? "unknown error"}`);
    }

    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  await cancelAppleLogin(login.id);

  throw new Error(`Apple Ads login did not complete within ${LOGIN_TIMEOUT_MS / 1000}s`);
}
