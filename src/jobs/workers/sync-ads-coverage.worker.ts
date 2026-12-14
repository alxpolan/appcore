import type { Job } from "pg-boss";
import { logger } from "../../config";
import { syncAllKeywordAdsCoverage } from "../../services/keyword-ads-coverage";

export const QUEUE_NAME = "sync-ads-coverage";

export async function handler([job]: Job<Record<string, never>>[]): Promise<void> {
  logger.info(`[BOSS] Starting "${QUEUE_NAME}" job ${job.id}…`);

  const synced = await syncAllKeywordAdsCoverage();

  logger.info(`[BOSS] "${QUEUE_NAME}" job ${job.id} completed — synced ${synced} apps`);
}
