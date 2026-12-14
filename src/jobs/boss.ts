import { PgBoss } from "pg-boss";
import { logger } from "../config";
import { env } from "../config/env";
import { prisma } from "../config/database";
import { QUEUE_NAME as TRACK_KEYWORDS_QUEUE, handler as trackKeywordsHandler } from "./workers/track-keywords.worker";
import type { TrackKeywordsData } from "./workers/track-keywords.worker";
import { QUEUE_NAME as SCRAPE_QUEUE, handler as scrapeHandler } from "./workers/scrape.worker";
import type { ScrapeData } from "./workers/scrape.worker";
import { QUEUE_NAME as SYNC_ANALYTICS_QUEUE, handler as syncAnalyticsHandler } from "./workers/sync-analytics.worker";
import type { SyncAnalyticsData } from "./workers/sync-analytics.worker";
import { QUEUE_NAME as EXTRACT_KEYWORDS_QUEUE } from "./workers/extract-keywords.worker";
import { QUEUE_NAME as DISCOVER_KEYWORDS_QUEUE } from "./workers/discover-keywords.worker";
import { QUEUE_NAME as DISCOVER_COMPETITORS_QUEUE } from "./workers/discover-competitors.worker";
import { QUEUE_NAME as ANALYZE_QUEUE } from "./workers/analyze.worker";
import { QUEUE_NAME as SYNC_METADATA_QUEUE, handler as syncMetadataHandler } from "./workers/sync-metadata.worker";
import {
  QUEUE_NAME as COMPETITOR_INTEL_QUEUE,
  handler as competitorIntelHandler,
} from "./workers/competitor-intel.worker";
import {
  QUEUE_NAME as TRANSLATE_LOCALIZATION_QUEUE,
  handler as translateLocalizationHandler,
} from "./workers/translate-localization.worker";
import { QUEUE_NAME as ASC_MAILBOX_QUEUE, handler as ascMailboxHandler } from "./workers/asc-mailbox.worker";
import { QUEUE_NAME as SYNC_REVENUECAT_QUEUE, handler as syncRevenueCatHandler } from "./workers/sync-revenuecat.worker";
import type { SyncRevenueCatData } from "./workers/sync-revenuecat.worker";
import {
  QUEUE_NAME as SYNC_ASC_WEB_ANALYTICS_QUEUE,
  handler as syncAscWebAnalyticsHandler,
} from "./workers/sync-asc-web-analytics.worker";
import {
  QUEUE_NAME as REFRESH_ASC_WEB_SESSION_QUEUE,
  handler as refreshAscWebSessionHandler,
  isConfigured as refreshAscWebSessionConfigured,
} from "./workers/refresh-asc-web-session.worker";
import {
  QUEUE_NAME as REFRESH_APPLE_ADS_WEB_SESSION_QUEUE,
  handler as refreshAppleAdsWebSessionHandler,
  isConfigured as refreshAppleAdsWebSessionConfigured,
} from "./workers/refresh-apple-ads-web-session.worker";
import { QUEUE_NAME as SYNC_ADS_COVERAGE_QUEUE, handler as syncAdsCoverageHandler } from "./workers/sync-ads-coverage.worker";

async function loadTeamApps() {
  return prisma.team.findMany({
    include: {
      apps: { where: { isOwnApp: true } },
    },
  });
}

export class BossScheduler {
  private boss: InstanceType<typeof PgBoss>;

  constructor() {
    this.boss = new PgBoss({ connectionString: env.DATABASE_URL });
    this.boss.on("error", (err: Error) => logger.error("[BOSS] Unexpected error", { error: err }));
  }

  private _running = false;

  get isRunning(): boolean {
    return this._running;
  }

  async start(): Promise<void> {
    await this.boss.start();

    const allQueues = [
      TRACK_KEYWORDS_QUEUE,
      `${TRACK_KEYWORDS_QUEUE}/dispatch`,
      SCRAPE_QUEUE,
      `${SCRAPE_QUEUE}/dispatch`,
      SYNC_ANALYTICS_QUEUE,
      `${SYNC_ANALYTICS_QUEUE}/dispatch`,
      EXTRACT_KEYWORDS_QUEUE,
      `${EXTRACT_KEYWORDS_QUEUE}/dispatch`,
      DISCOVER_KEYWORDS_QUEUE,
      `${DISCOVER_KEYWORDS_QUEUE}/dispatch`,
      DISCOVER_COMPETITORS_QUEUE,
      `${DISCOVER_COMPETITORS_QUEUE}/dispatch`,
      ANALYZE_QUEUE,
      `${ANALYZE_QUEUE}/dispatch`,
      SYNC_METADATA_QUEUE,
      COMPETITOR_INTEL_QUEUE,
      TRANSLATE_LOCALIZATION_QUEUE,
      ASC_MAILBOX_QUEUE,
      SYNC_REVENUECAT_QUEUE,
      `${SYNC_REVENUECAT_QUEUE}/dispatch`,
    ];

    for (const q of allQueues) {
      await this.boss.createQueue(q);
    }

    await this.boss.work(`${TRACK_KEYWORDS_QUEUE}/dispatch`, async () => {
      const teams = await loadTeamApps();
      for (const team of teams) {
        for (const app of team.apps) {
          const data: TrackKeywordsData = {
            teamId: team.id,
            appId: app.id,
            bundleId: app.bundleId,
            country: app.country,
          };

          await this.boss.send(TRACK_KEYWORDS_QUEUE, data);
          logger.info(`[BOSS] Enqueued ${TRACK_KEYWORDS_QUEUE} for ${app.bundleId}`);
        }
      }
    });
    await this.boss.work(TRACK_KEYWORDS_QUEUE, trackKeywordsHandler);
    await this.boss.schedule(`${TRACK_KEYWORDS_QUEUE}/dispatch`, "0 */12 * * *", {}, { tz: "Europe/Berlin" });

    await this.boss.work(`${SCRAPE_QUEUE}/dispatch`, async () => {
      const teams = await loadTeamApps();
      for (const team of teams) {
        for (const app of team.apps) {
          const data: ScrapeData = {
            bundleId: app.bundleId,
            country: app.country,
          };

          await this.boss.send(SCRAPE_QUEUE, data);
          logger.info(`[BOSS] Enqueued ${SCRAPE_QUEUE} for ${app.bundleId}`);
        }
      }
    });
    await this.boss.work(SCRAPE_QUEUE, scrapeHandler);
    await this.boss.schedule(
      `${SCRAPE_QUEUE}/dispatch`,
      "0 */12 * * *",
      {},
      { tz: "Europe/Berlin" },
    );

    await this.boss.work(`${SYNC_ANALYTICS_QUEUE}/dispatch`, async () => {
      const teams = await loadTeamApps();
      for (const team of teams) {
        for (const app of team.apps) {
          if (!app.trackId) continue;
          const data: SyncAnalyticsData = {
            teamId: team.id,
            bundleId: app.bundleId,
            ascAppId: app.trackId.toString(),
          };

          await this.boss.send(SYNC_ANALYTICS_QUEUE, data);
          logger.info(`[BOSS] Enqueued ${SYNC_ANALYTICS_QUEUE} for ${app.bundleId}`);
        }
      }
    });
    await this.boss.work(SYNC_ANALYTICS_QUEUE, syncAnalyticsHandler);
    await this.boss.schedule(
      `${SYNC_ANALYTICS_QUEUE}/dispatch`,
      "0 2,6,10,14,18,22 * * *",
      {},
      { tz: "Europe/Berlin" },
    );

    await this.boss.work(SYNC_METADATA_QUEUE, syncMetadataHandler);
    await this.boss.work(COMPETITOR_INTEL_QUEUE, competitorIntelHandler);
    await this.boss.work(TRANSLATE_LOCALIZATION_QUEUE, translateLocalizationHandler);
    await this.boss.work(ASC_MAILBOX_QUEUE, ascMailboxHandler);

    if (env.ASC_MAILBOX_IMAP_HOST) {
      await this.boss.schedule(ASC_MAILBOX_QUEUE, "*/2 * * * *", {}, { tz: "Europe/Berlin" });
    } else {
      logger.info(`[BOSS] ${ASC_MAILBOX_QUEUE} not scheduled — ASC_MAILBOX_IMAP_HOST not configured`);
    }

    await this.boss.work(`${SYNC_REVENUECAT_QUEUE}/dispatch`, async () => {
      const apps = await prisma.app.findMany({
        where: { isOwnApp: true, revenueCatConnectedAt: { not: null } },
        select: { bundleId: true },
      });

      for (const app of apps) {
        const data: SyncRevenueCatData = { bundleId: app.bundleId };

        await this.boss.send(SYNC_REVENUECAT_QUEUE, data);
        logger.info(`[BOSS] Enqueued ${SYNC_REVENUECAT_QUEUE} for ${app.bundleId}`);
      }
    });
    await this.boss.work(SYNC_REVENUECAT_QUEUE, syncRevenueCatHandler);
    await this.boss.schedule(`${SYNC_REVENUECAT_QUEUE}/dispatch`, "*/30 * * * *", {}, { tz: "Europe/Berlin" });

    await this.boss.createQueue(SYNC_ASC_WEB_ANALYTICS_QUEUE);
    await this.boss.work(SYNC_ASC_WEB_ANALYTICS_QUEUE, syncAscWebAnalyticsHandler);

    if (env.ASC_ANALYTICS_COOKIES) {
      await this.boss.schedule(SYNC_ASC_WEB_ANALYTICS_QUEUE, "0 5,17 * * *", {}, { tz: "Europe/Berlin" });
    } else {
      logger.info(`[BOSS] ${SYNC_ASC_WEB_ANALYTICS_QUEUE} not scheduled — ASC_ANALYTICS_COOKIES not configured`);
    }

    await this.boss.createQueue(REFRESH_ASC_WEB_SESSION_QUEUE);
    await this.boss.work(REFRESH_ASC_WEB_SESSION_QUEUE, refreshAscWebSessionHandler);

    if (refreshAscWebSessionConfigured()) {
      await this.boss.schedule(REFRESH_ASC_WEB_SESSION_QUEUE, "0 */6 * * *", {}, { tz: "Europe/Berlin" });
    } else {
      logger.info(
        `[BOSS] ${REFRESH_ASC_WEB_SESSION_QUEUE} not scheduled — ASC_WEB_LOGIN_* or TWILIO_* not configured`,
      );
    }

    await this.boss.createQueue(REFRESH_APPLE_ADS_WEB_SESSION_QUEUE);
    await this.boss.work(REFRESH_APPLE_ADS_WEB_SESSION_QUEUE, refreshAppleAdsWebSessionHandler);

    if (refreshAppleAdsWebSessionConfigured()) {
      await this.boss.schedule(REFRESH_APPLE_ADS_WEB_SESSION_QUEUE, "0 */6 * * *", {}, { tz: "Europe/Berlin" });
    } else {
      logger.info(
        `[BOSS] ${REFRESH_APPLE_ADS_WEB_SESSION_QUEUE} not scheduled — ASC_WEB_LOGIN_* or TWILIO_* not configured`,
      );
    }

    await this.boss.createQueue(SYNC_ADS_COVERAGE_QUEUE);
    await this.boss.work(SYNC_ADS_COVERAGE_QUEUE, syncAdsCoverageHandler);
    await this.boss.schedule(SYNC_ADS_COVERAGE_QUEUE, "0 4 * * *", {}, { tz: "Europe/Berlin" });

    logger.info(
      `[BOSS] Scheduler started — queues: ${TRACK_KEYWORDS_QUEUE}, ${SCRAPE_QUEUE}, ${SYNC_ANALYTICS_QUEUE}, ${EXTRACT_KEYWORDS_QUEUE}, ${DISCOVER_KEYWORDS_QUEUE}, ${DISCOVER_COMPETITORS_QUEUE}, ${ANALYZE_QUEUE}, ${SYNC_METADATA_QUEUE}, ${COMPETITOR_INTEL_QUEUE}, ${TRANSLATE_LOCALIZATION_QUEUE}, ${ASC_MAILBOX_QUEUE}, ${SYNC_REVENUECAT_QUEUE}, ${SYNC_ASC_WEB_ANALYTICS_QUEUE}, ${REFRESH_ASC_WEB_SESSION_QUEUE}, ${REFRESH_APPLE_ADS_WEB_SESSION_QUEUE}, ${SYNC_ADS_COVERAGE_QUEUE}`,
    );
    this._running = true;
  }

  async stop(): Promise<void> {
    await this.boss.stop();
    this._running = false;
    logger.info("[BOSS] Scheduler stopped");
  }

  async triggerDispatch(queue: string): Promise<void> {
    await this.boss.send(`${queue}/dispatch`, {});
  }

  async sendJob<T extends object>(queue: string, data: T): Promise<void> {
    await this.boss.send(queue, data);
  }

  async cancelAllJobs(queue?: string): Promise<void> {
    await this.boss.deleteAllJobs(queue);
  }
}

export const bossScheduler = new BossScheduler();
