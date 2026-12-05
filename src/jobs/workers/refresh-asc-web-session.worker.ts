import type { Job } from "pg-boss";
import { env, logger } from "../../config";
import { startAppleLogin, getAppleLogin, cancelAppleLogin } from "../../services/apple-web-login";
import { checkAppleSession, clearSessionCache } from "../../services/apple-web-session";
import { waitForAppleCode, isConfigured as twilioIsConfigured } from "../../services/twilio-2fa";

export const QUEUE_NAME = "refresh-asc-web-session";

const POLL_INTERVAL_MS = 2000;
const LOGIN_TIMEOUT_MS = 3 * 60 * 1000;

export function isConfigured(): boolean {
  return !!(env.ASC_WEB_LOGIN_EMAIL && env.ASC_WEB_LOGIN_PASSWORD) && twilioIsConfigured();
}

export async function handler([job]: Job<Record<string, never>>[]): Promise<void> {
  logger.info(`[BOSS] Starting "${QUEUE_NAME}" job ${job.id}…`);

  if (!isConfigured()) {
    logger.info(`[BOSS] "${QUEUE_NAME}" job ${job.id}: skipped — ASC_WEB_LOGIN_* or TWILIO_* not configured`);

    return;
  }

  clearSessionCache();
  const status = await checkAppleSession();

  if (status.valid) {
    logger.info(`[BOSS] "${QUEUE_NAME}" job ${job.id}: skipped — Apple session is still valid`);

    return;
  }

  const startedAt = new Date();
  const login = await startAppleLogin(env.ASC_WEB_LOGIN_EMAIL!, env.ASC_WEB_LOGIN_PASSWORD!, {
    onCode: () => waitForAppleCode(startedAt),
  });

  const deadline = Date.now() + LOGIN_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const state = getAppleLogin(login.id);

    if (!state || state.stage === "done") {
      logger.info(`[BOSS] "${QUEUE_NAME}" job ${job.id} completed — Apple session refreshed`);

      return;
    }

    if (state.stage === "failed") {
      throw new Error(`Apple login failed: ${state.message ?? "unknown error"}`);
    }

    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  await cancelAppleLogin(login.id);

  throw new Error(`Apple login did not complete within ${LOGIN_TIMEOUT_MS / 1000}s`);
}
