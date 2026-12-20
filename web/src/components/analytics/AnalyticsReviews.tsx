import { useState, useMemo, useRef, useCallback } from "react";
import { ChevronDown, Globe } from "lucide-react";
import { borderDefault, pageTitle, textMuted, textPrimary } from "../../styles";
import { useApi, getActiveBundleId } from "../../hooks/useApi";
import { useClickOutside } from "../../hooks/useClickOutside";
import ReviewsList from "./ReviewsList";
import RatingTrendChart from "./RatingTrendChart";
import type { DashboardData, Review, RatingsData, RatingSummary } from "../../types";
import DemoModeFrame from "../DemoModeFrame";
import AscConnectCard from "../AscConnectCard";
import { generateDemoReviews, generateDemoRatings, generateDemoRatingSummary } from "../../utils/demoAnalyticsData";
import { countryName } from "../../utils/formatters";
import { alpha2FromTerritory } from "../../utils/territoryFlags";

interface Props {
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

export default function AnalyticsReviews({ addToast }: Props) {
  const bundleId = getActiveBundleId() ?? "";
  const [minRating, setMinRating] = useState<number | null>(null);
  const [countryFilter, setCountryFilter] = useState<string | null>(null);
  const [countryFilterOpen, setCountryFilterOpen] = useState(false);
  const countryFilterRef = useRef<HTMLDivElement>(null);
  useClickOutside(
    countryFilterRef,
    useCallback(() => setCountryFilterOpen(false), []),
  );
  const { data: reviews, loading } = useApi<Review[]>(`/analytics/reviews?bundleId=${bundleId}&limit=200`);
  const { data: ratings } = useApi<RatingsData>(`/analytics/ratings?bundleId=${bundleId}&period=all`);
  const { data: ratingSummary } = useApi<RatingSummary>(`/analytics/rating-summary?bundleId=${bundleId}`);

  const { data: dash } = useApi<DashboardData>("/dashboard");
  const hasASC = dash?.config?.hasASC ?? true;
  const demoReviews = useMemo(() => generateDemoReviews(24), []);
  const demoRatings = useMemo(() => generateDemoRatings(), []);
  const demoRatingSummary = useMemo(() => generateDemoRatingSummary(), []);

  const effReviews = hasASC ? reviews : demoReviews;
  const effRatings = hasASC ? ratings : demoRatings;
  const effRatingSummary = hasASC ? ratingSummary : demoRatingSummary;
  const effLoading = hasASC && loading;

  const allCountries = useMemo(() => {
    const codes = new Set<string>();

    for (const s of effRatingSummary?.byStorefront ?? []) codes.add(s.storefront);
    for (const r of effReviews ?? []) {
      const alpha2 = alpha2FromTerritory(r.territory);

      if (alpha2) codes.add(alpha2);
    }

    return [...codes].sort((a, b) => countryName(a).localeCompare(countryName(b)));
  }, [effRatingSummary, effReviews]);

  const countryReviews = countryFilter
    ? (effReviews ?? []).filter((r) => alpha2FromTerritory(r.territory) === countryFilter)
    : effReviews;

  const filtered = countryReviews
    ? minRating !== null
      ? countryReviews.filter((r) => r.rating === minRating)
      : countryReviews
    : [];

  const selectedStorefront = countryFilter
    ? effRatingSummary?.byStorefront.find((s) => s.storefront === countryFilter)
    : undefined;

  const trueCounts: Record<number, number> | null = countryFilter
    ? selectedStorefront
      ? {
          5: selectedStorefront.ratingFiveCount,
          4: selectedStorefront.ratingFourCount,
          3: selectedStorefront.ratingThreeCount,
          2: selectedStorefront.ratingTwoCount,
          1: selectedStorefront.ratingOneCount,
        }
      : null
    : effRatingSummary && effRatingSummary.ratingCount > 0
      ? {
          5: effRatingSummary.ratingFiveCount,
          4: effRatingSummary.ratingFourCount,
          3: effRatingSummary.ratingThreeCount,
          2: effRatingSummary.ratingTwoCount,
          1: effRatingSummary.ratingOneCount,
        }
      : null;
  const distributionTotal = trueCounts
    ? (countryFilter ? selectedStorefront!.ratingCount : effRatingSummary!.ratingCount)
    : (countryReviews?.length ?? 0);
  const hasDistribution = distributionTotal > 0;

  const reviewsContent = (
    <>
      {effRatings && <RatingTrendChart data={effRatings} />}

      {!effLoading && hasDistribution && (
        <div
          className={`bg-white dark:bg-[#1c2028] border ${borderDefault} rounded-2xl p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.2)] mb-5`}
        >
          <div className={`text-[16px] font-semibold ${textPrimary} mb-4`}>Rating Distribution</div>
          <div className="space-y-2.5">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = trueCounts ? trueCounts[star] : (countryReviews ?? []).filter((r) => r.rating === star).length;
              const pct = distributionTotal > 0 ? (count / distributionTotal) * 100 : 0;
              const isActive = minRating === star;
              return (
                <button
                  key={star}
                  onClick={() => setMinRating(isActive ? null : star)}
                  className={`w-full flex items-center gap-3 rounded-lg px-2 py-1 -mx-2 transition-colors text-left ${
                    isActive ? "bg-[#fde8eb] dark:bg-[#3a1f23]" : "hover:bg-[#f7f8fa] dark:hover:bg-[#252b38]"
                  }`}
                >
                  <span className={`text-[13px] ${textPrimary} w-3 text-right shrink-0`}>{star}</span>
                  <div className="flex-1 h-2 bg-[#f3f4f6] dark:bg-[#252b38] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${isActive ? "bg-[#595DD2]" : "bg-amber-400"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className={`text-[12px] ${textMuted} w-8 text-right tabular-nums shrink-0`}>{count}</span>
                  <span className="text-[11px] text-[#c4c9d4] dark:text-[#3a4050] w-10 text-right tabular-nums shrink-0">
                    {pct.toFixed(0)}%
                  </span>
                </button>
              );
            })}
          </div>
          {minRating !== null && (
            <button onClick={() => setMinRating(null)} className="mt-3 text-[11px] text-[#595DD2] hover:underline">
              Clear filter
            </button>
          )}
        </div>
      )}

      <ReviewsList reviews={filtered} />
    </>
  );

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className={`${pageTitle} mb-1`}>Reviews</h1>
        {allCountries.length > 0 && (
          <div ref={countryFilterRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setCountryFilterOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 pl-2.5 pr-2 py-1.5 rounded-full border bg-white dark:bg-[#1c2028] text-[12px] font-medium ${textPrimary} transition-all ${
                countryFilterOpen
                  ? "border-blue-500 ring-2 ring-blue-500/20 dark:border-blue-400 dark:ring-blue-400/25"
                  : `${borderDefault} hover:border-gray-300 dark:hover:border-[#3a4050]`
              }`}
            >
              {countryFilter ? (
                <img
                  src={`/country-flags/${countryFilter.toLowerCase()}.svg`}
                  alt={countryFilter}
                  className="w-4 h-3 rounded-xs object-cover shrink-0"
                />
              ) : (
                <Globe className={`w-3.5 h-3.5 ${textMuted}`} />
              )}
              <span>{countryFilter ? countryName(countryFilter) : "All countries"}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 ${textMuted} transition-transform ${countryFilterOpen ? "rotate-180" : ""}`}
              />
            </button>
            {countryFilterOpen && (
              <div
                className={`absolute right-0 top-full mt-1.5 z-50 bg-white dark:bg-[#1c2028] border ${borderDefault} rounded-xl shadow-lg py-1 min-w-[180px] max-h-[280px] overflow-auto`}
              >
                <button
                  onClick={() => {
                    setCountryFilter(null);
                    setCountryFilterOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 text-[12px] ${textPrimary} hover:bg-[#fafbfc] dark:hover:bg-[#252b38] transition-colors text-left ${
                    countryFilter === null ? "font-semibold" : ""
                  }`}
                >
                  <Globe className={`w-3.5 h-3.5 ${textMuted} shrink-0`} />
                  All countries
                </button>
                <div className={`my-1 border-t ${borderDefault}`} />
                {allCountries.map((code) => (
                  <button
                    key={code}
                    onClick={() => {
                      setCountryFilter(code);
                      setCountryFilterOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-1.5 text-[12px] ${textPrimary} hover:bg-[#fafbfc] dark:hover:bg-[#252b38] transition-colors text-left ${
                      countryFilter === code ? "font-semibold" : ""
                    }`}
                  >
                    <img
                      src={`/country-flags/${code.toLowerCase()}.svg`}
                      alt={code}
                      className="w-4 h-3 rounded-xs object-cover shrink-0"
                    />
                    {countryName(code)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {!hasASC && (
        <AscConnectCard
          className="mb-5"
          description="Connect your App Store Connect API key to pull your real reviews and ratings."
          addToast={addToast}
        />
      )}

      {hasASC ? reviewsContent : <DemoModeFrame>{reviewsContent}</DemoModeFrame>}
    </div>
  );
}
