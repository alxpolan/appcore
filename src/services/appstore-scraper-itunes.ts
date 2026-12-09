import axios from "./utils/http";
import { parseStringPromise } from "xml2js";
import { logger } from "../config";
import { normalizeLanguage, storefrontHeaderForCountry } from "./app-store-markets";

interface ITunesResult {
  trackId: number;
  trackName: string;
  bundleId: string;
  sellerName: string;
  description: string;
  averageUserRating?: number;
  userRatingCount?: number;
  price: number;
  version: string;
  minimumOsVersion?: string;
  releaseDate?: string;
  currentVersionReleaseDate?: string;
  releaseNotes?: string;
  screenshotUrls: string[];
  artworkUrl512: string;
  primaryGenreName: string;
  primaryGenreId: number;
  genres: string[];
}

interface ITunesSearchResponse {
  resultCount: number;
  results: ITunesResult[];
}

function clampScore(value: number, min = 0): number {
  return Math.min(100, Math.max(min, value));
}

export class AppStoreScraperItunes {
  protected readonly baseUrl = "https://itunes.apple.com";
  protected readonly country: string;
  protected readonly language: string;
  protected readonly bundleId: string;

  constructor(country: string = "", language?: string, bundleId: string = "") {
    this.country = country;
    this.bundleId = bundleId;
    this.language = normalizeLanguage(language, this.country);
  }

  async searchApps(term: string, limit = 25): Promise<ITunesResult[]> {
    const url = `${this.baseUrl}/search`;
    const { data } = await axios.get<ITunesSearchResponse>(url, {
      params: {
        term,
        country: this.country,
        media: "software",
        limit,
        lang: this.language,
      },
    });

    logger.debug(`Search "${term}" returned ${data.resultCount} results`);

    return data.results;
  }

  async getSearchSuggestions(term: string): Promise<string[]> {
    const storeFront = storefrontHeaderForCountry(this.country);
    const url = `https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints`;
    try {
      const { data: xml } = await axios.get<string>(url, {
        params: { term, media: "software" },
        headers: {
          "X-Apple-Store-Front": storeFront,
          "User-Agent": "iTunes/12.0",
        },
        timeout: 5000,
      });

      const parsed = await parseStringPromise(xml, { explicitArray: false });
      const dict = parsed?.plist?.dict;
      if (!dict) return [];

      const hintsKey = Array.isArray(dict.key) ? dict.key : [dict.key];
      const hintsVal = Array.isArray(dict.array?.dict) ? dict.array.dict : dict.array?.dict ? [dict.array.dict] : [];

      return hintsVal
        .map((h: any) => {
          const strings = Array.isArray(h.string) ? h.string : [h.string];

          return strings[0];
        })
        .filter(Boolean);
    } catch (error) {
      logger.debug(`Search suggestions for "${term}" failed: ${error instanceof Error ? error.message : error}`);

      return [];
    }
  }

  async analyzeKeyword(
    term: string,
    limit = 50,
  ): Promise<{
    results: ITunesResult[];
    difficulty: number;
    searchVolume: number;
  }> {
    const results = await this.searchApps(term, limit);
    const resultCount = results.length;
    const termLower = term.toLowerCase();

    const top3 = results.slice(0, 3);
    const top10 = results.slice(0, 10);

    const top3AvgRatings = top3.length > 0 ? top3.reduce((s, r) => s + (r.userRatingCount ?? 0), 0) / top3.length : 0;
    const top10AvgRatings =
      top10.length > 0 ? top10.reduce((s, r) => s + (r.userRatingCount ?? 0), 0) / top10.length : 0;

    const top10MaxRatings = top10.length > 0 ? Math.max(...top10.map((r) => r.userRatingCount ?? 0)) : 0;

    const blendedAvgRatings = top3AvgRatings * 0.6 + top10AvgRatings * 0.4;
    const ratingVolumeRaw = clampScore(Math.round((Math.log10(blendedAvgRatings + 10) - 1) * 25));

    const titleMatchWeightSum = top10.reduce((sum, r, i) => {
      const matches = (r.trackName ?? "").toLowerCase().includes(termLower);

      return sum + (matches ? 10 - i : 0);
    }, 0);

    const titleMatchRaw = clampScore(Math.round((titleMatchWeightSum / 55) * 100));

    const ratedApps = top10.filter((r) => r.averageUserRating != null);
    const avgStarRating =
      ratedApps.length > 0 ? ratedApps.reduce((s, r) => s + (r.averageUserRating ?? 0), 0) / ratedApps.length : 0;

    const qualityRaw = clampScore(Math.round((avgStarRating / 5) * 100));

    const dominanceRaw =
      top10MaxRatings > 5_000_000 ? 100 : top10MaxRatings > 1_000_000 ? 70 : top10MaxRatings > 100_000 ? 35 : 0;

    const uniqueSellers = new Set(top10.map((r) => r.sellerName)).size;
    const diversityRatio = top10.length > 0 ? uniqueSellers / top10.length : 1;
    const diversityRaw = clampScore(Math.round((1 - diversityRatio) * 100));

    const agedApps = top10.filter((r) => r.releaseDate);
    const avgAgeYears =
      agedApps.length > 0
        ? agedApps.reduce((s, r) => s + (Date.now() - new Date(r.releaseDate!).getTime()) / (365.25 * 24 * 60 * 60 * 1000), 0) /
          agedApps.length
        : 0;

    const maturityRaw = clampScore(Math.round(avgAgeYears * 10));

    const difficulty = clampScore(
      Math.round(
        ratingVolumeRaw * 0.4 +
          titleMatchRaw * 0.2 +
          qualityRaw * 0.1 +
          dominanceRaw * 0.15 +
          diversityRaw * 0.08 +
          maturityRaw * 0.07,
      ),
      1,
    );

    const searchVolume = resultCount;

    logger.debug(
      `Keyword "${term}": difficulty=${difficulty} (ratingVol=${ratingVolumeRaw} titleMatch=${titleMatchRaw} ` +
        `quality=${qualityRaw} dominance=${dominanceRaw} diversity=${diversityRaw} maturity=${maturityRaw}), ` +
        `volume=${searchVolume}`,
    );

    return { results, difficulty, searchVolume };
  }

  async lookupByBundleId(bundleId: string): Promise<ITunesResult | null> {
    const url = `${this.baseUrl}/lookup`;
    const { data } = await axios.get<ITunesSearchResponse>(url, {
      params: {
        bundleId,
        country: this.country,
        lang: this.language,
      },
    });

    return data.results[0] ?? null;
  }

  async lookupByTrackId(trackId: number): Promise<ITunesResult | null> {
    const url = `${this.baseUrl}/lookup`;
    const { data } = await axios.get<ITunesSearchResponse>(url, {
      params: {
        id: trackId,
        country: this.country,
        lang: this.language,
      },
    });

    return data.results[0] ?? null;
  }

  protected sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
