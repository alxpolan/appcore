import type { Job } from "pg-boss";
import { logger } from "../../config";
import { checkAppleSession, clearSessionCache } from "../../services/apple-web-session";
import { isAutoLoginConfigured, refreshAppleSession } from "../../services/apple-session-refresh";

export const QUEUE_NAME = "refresh-asc-web-session";

export function isConfigured(): boolean {
  return isAutoLoginConfigured();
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

  await refreshAppleSession("asc");
  logger.info(`[BOSS] "${QUEUE_NAME}" job ${job.id} completed — Apple session refreshed`);
}
