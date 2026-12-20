import { prisma, logger, env } from "../config";
import type { EffectiveSettings } from "../config";
import { AppStoreScraper } from "./appstore-scraper";
import { AppleSearchAdsClient } from "./search-ads";
import { normalizeLanguage } from "./app-store-markets";
import { fetchBatchedKeywordPopularity } from "./keyword-popularity-batch";

export class KeywordTracker {
  private searchAds: AppleSearchAdsClient | null = null;
  private searchAdsPopularity: Map<string, number> | null = null;
  private readonly bundleId: string;
  private readonly country: string;

  constructor(bundleId: string, country: string, settings?: EffectiveSettings) {
    this.bundleId = bundleId;
    this.country = country;

    if (!bundleId || !country) {
      logger.warn("[KeywordTracker] No bundleId or country provided, keyword tracking will be limited");
    }

    if (env.APPLE_ADS_CLIENT_ID) {
      this.searchAds = new AppleSearchAdsClient();
    }
  }

  private async fetchSearchAdsData(): Promise<Map<string, number>> {
    if (this.searchAdsPopularity) return this.searchAdsPopularity;

    this.searchAdsPopularity = new Map();

    if (!this.searchAds) {
      logger.debug("Search Ads not configured, skipping popularity fetch");

      return this.searchAdsPopularity;
    }

    try {
      logger.info("Fetching keyword popularity from Apple Ads Platform API...");
      const ownApp = await prisma.app.findUnique({
        where: { bundleId: this.bundleId },
      });

      const tracked = await prisma.keyword.findMany({
        where: ownApp ? { rankings: { some: { appId: ownApp.id } } } : { country: this.country },
        select: { term: true, country: true },
      });

      if (tracked.length === 0) {
        logger.debug("No tracked keywords for this app yet, skipping popularity fetch");

        return this.searchAdsPopularity;
      }

      const terms = [...new Set(tracked.map((k) => k.term))];
      const countries = [...new Set(tracked.map((k) => k.country))];
      const keywords = await this.searchAds.getKeywordPopularity(terms, countries);

      for (const kw of keywords) {
        this.searchAdsPopularity.set(`${kw.keyword.toLowerCase()}@${kw.country}`, kw.popularity);
      }

      logger.info(`Got popularity data for ${keywords.length}/${terms.length * countries.length} keyword/country pairs from Apple Ads`);
    } catch (error) {
      logger.warn("Failed to fetch Apple Ads popularity data", {
        error: error instanceof Error ? error.message : error,
      });
    }

    return this.searchAdsPopularity;
  }

  async addKeywords(terms: string[], country = this.country, language?: string): Promise<number> {
    const lang = normalizeLanguage(language, country);
    const normalized = terms.map((t) => t.toLowerCase().trim()).filter(Boolean);

    await Promise.all(
      normalized.map((term) =>
        prisma.keyword.upsert({
          where: { term_country: { term, country } },
          create: { term, country, language: lang },
          update: {},
        }),
      ),
    );

    logger.info(`Added/verified ${normalized.length} keywords for tracking`);

    return normalized.length;
  }

  private async fetchSingleKeywordPopularity(keywordTerm: string, country: string): Promise<number | null> {
    if (!this.searchAds) return null;

    try {
      return await fetchBatchedKeywordPopularity(keywordTerm, country);
    } catch (error) {
      logger.warn(`Failed to fetch Apple Ads popularity for new keyword "${keywordTerm}" (${country})`, {
        error: error instanceof Error ? error.message : error,
      });

      return null;
    }
  }

  async trackKeywordRanking(keywordTerm: string, country = this.country): Promise<number | null> {
    return this.trackRanking(keywordTerm, country, async () => {
      const searchAdsData = await this.fetchSearchAdsData();

      return searchAdsData.get(`${keywordTerm.toLowerCase()}@${country}`) ?? null;
    });
  }

  async trackNewKeyword(keywordTerm: string, country = this.country): Promise<number | null> {
    return this.trackRanking(keywordTerm, country, () => this.fetchSingleKeywordPopularity(keywordTerm, country));
  }

  private async trackRanking(
    keywordTerm: string,
    country: string,
    loadPopularity: () => Promise<number | null>,
  ): Promise<number | null> {
    const keyword = await prisma.keyword.findUnique({
      where: { term_country: { term: keywordTerm, country } },
    });

    if (!keyword) {
      logger.warn(`Keyword "${keywordTerm}" not found in database`);

      return null;
    }

    const normalizedLanguage = normalizeLanguage(keyword.language, country);

    if (normalizedLanguage !== keyword.language) {
      await prisma.keyword.update({
        where: { id: keyword.id },
        data: { language: normalizedLanguage },
      });
      logger.info(
        `Normalized keyword language for "${keyword.term}" (${country}) from "${keyword.language}" to "${normalizedLanguage}"`,
      );
    }

    const popularityRequest = loadPopularity();
    const scraper = new AppStoreScraper(country, normalizedLanguage);
    const { results, difficulty, searchVolume } = await scraper.analyzeKeyword(keywordTerm, 50);
    const realPopularity = await popularityRequest;

    const finalDifficulty =
      realPopularity != null ? Math.min(100, Math.max(1, Math.round(difficulty + (realPopularity - 50) * 0.15))) : difficulty;

    await prisma.keyword.update({
      where: { id: keyword.id },
      data: {
        ...(realPopularity != null ? { popularity: realPopularity } : {}),
        difficulty: finalDifficulty,
        searchVolume,
      },
    });

    if (realPopularity != null) {
      logger.debug(`Keyword "${keywordTerm}": Apple Ads popularity = ${realPopularity}`);
    }

    const ownApp = await prisma.app.findUnique({
      where: { bundleId: this.bundleId },
    });

    if (!ownApp) {
      logger.warn("Own app not in database yet");

      return null;
    }

    const rank = results.findIndex((r) => r.bundleId === this.bundleId) + 1 || null;

    await prisma.keywordRanking.create({
      data: {
        keywordId: keyword.id,
        appId: ownApp.id,
        rank,
        country,
      },
    });

    if (results.length > 0) {
      await prisma.keywordSearchResult.createMany({
        data: results.map((r, i) => ({
          keywordId: keyword.id,
          rank: i + 1,
          trackId: r.trackId != null ? BigInt(r.trackId) : null,
          bundleId: r.bundleId,
          name: r.trackName,
          iconUrl: r.artworkUrl512 ?? null,
          country,
        })),
      });
    }

    logger.info(`Keyword "${keywordTerm}": our rank = ${rank ?? "not ranked"}`);

    return rank;
  }

  async trackAllKeywords(): Promise<Map<string, number | null>> {
    const rankings = new Map<string, number | null>();

    const ownApp = await prisma.app.findUnique({
      where: { bundleId: this.bundleId },
    });

    const keywords = await prisma.keyword.findMany({
      where: ownApp ? { rankings: { some: { appId: ownApp.id } } } : {},
    });

    let failed = 0;

    for (const keyword of keywords) {
      try {
        const rank = await this.trackKeywordRanking(keyword.term, keyword.country);

        rankings.set(`${keyword.term}@${keyword.country}`, rank);
      } catch (error) {
        failed++;
        logger.warn(`Failed to track keyword "${keyword.term}" (${keyword.country}), skipping`, {
          error: error instanceof Error ? error.message : error,
        });
      }

      await new Promise((r) => setTimeout(r, 1500));
    }

    logger.info(`Tracked ${rankings.size}/${keywords.length} keywords${failed > 0 ? ` (${failed} failed)` : ""}`);

    return rankings;
  }

  async getRankingHistory(
    keywordTerm: string,
    days = 30,
  ): Promise<Array<{ date: Date; rank: number | null; appName: string }>> {
    const since = new Date();

    since.setDate(since.getDate() - days);

    const keyword = await prisma.keyword.findFirst({
      where: { term: keywordTerm },
    });

    if (!keyword) return [];

    const rankings = await prisma.keywordRanking.findMany({
      where: {
        keywordId: keyword.id,
        trackedAt: { gte: since },
      },
      include: { app: true },
      orderBy: { trackedAt: "asc" },
    });

    return rankings.map((r) => ({
      date: r.trackedAt,
      rank: r.rank,
      appName: r.app.name,
    }));
  }

  async getCurrentRankingSummary(): Promise<
    Array<{
      keyword: string;
      ourRank: number | null;
      popularity: number | null;
      topCompetitor?: string;
      topCompetitorRank?: number;
    }>
  > {
    const ownApp = await prisma.app.findUnique({
      where: { bundleId: this.bundleId },
    });

    if (!ownApp) return [];

    const keywords = await prisma.keyword.findMany({
      where: { country: this.country },
      include: {
        rankings: {
          orderBy: { trackedAt: "desc" },
          take: 50,
          include: { app: true },
        },
      },
    });

    return keywords.map((kw) => {
      const ourRanking = kw.rankings.find((r) => r.appId === ownApp.id);
      const competitorRankings = kw.rankings
        .filter((r) => r.appId !== ownApp.id && r.rank !== null)
        .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));

      return {
        keyword: kw.term,
        ourRank: ourRanking?.rank ?? null,
        popularity: kw.popularity,
        topCompetitor: competitorRankings[0]?.app?.name,
        topCompetitorRank: competitorRankings[0]?.rank ?? undefined,
      };
    });
  }
}
