import { useCallback, useRef, useState } from "react";
import { ChevronDown, Globe, Plus, Smartphone, Tag, type LucideIcon } from "lucide-react";
import { apiPost, useApi, getActiveBundleId } from "../../hooks/useApi";
import { useClickOutside } from "../../hooks/useClickOutside";
import { btnPrimSm, btnSecSm, borderDefault, inputCls, pageTitle, textMuted, textPrimary, textSecondary } from "../../styles";
import { countryName, fmtNumber } from "../../utils/formatters";
import { type RangeKey, RANGE_OPTIONS, rangeLabel, rangeToParams } from "../../utils/analyticsRange";
import { formatBoundariesInput, parseBoundariesInput } from "../../utils/paywallTimingBuckets";
import AppleAdsMilestoneRows from "./AppleAdsMilestoneRows";
import PaywallTimingAnalysisCard from "./PaywallTimingAnalysisCard";
import OptimizationLogTimeline from "./OptimizationLogTimeline";
import type {
  AudienceFilterOption,
  OptimizationLogEntry,
  PaywallTimingAnalysis,
  ProductEngagementResponse,
} from "../../types";

const UNKNOWN_FILTER_VALUE = "__unknown";

function platformLabel(value: string): string {
  if (value === UNKNOWN_FILTER_VALUE) return "Unknown platform";
  if (value.toLowerCase() === "ios") return "iOS";

  return value.charAt(0).toUpperCase() + value.slice(1);
}

function countryOptionLabel(value: string): string {
  return value === UNKNOWN_FILTER_VALUE ? "Unknown country" : countryName(value);
}

function appVersionOptionLabel(value: string): string {
  return value === UNKNOWN_FILTER_VALUE ? "Unknown version" : value;
}

function countryOptionIcon(value: string) {
  if (value === UNKNOWN_FILTER_VALUE) return <Globe className={`w-4 h-4 ${textSecondary}`} />;

  return (
    <img
      src={`/country-flags/${value.toLowerCase()}.svg`}
      alt={value}
      className="w-4 h-3 rounded-xs object-cover shrink-0"
    />
  );
}

function FilterSelect({
  icon: Icon,
  allLabel,
  value,
  options,
  getLabel,
  renderOptionIcon,
  onChange,
}: {
  icon: LucideIcon;
  allLabel: string;
  value: string;
  options: AudienceFilterOption[];
  getLabel: (value: string) => string;
  renderOptionIcon?: (value: string) => React.ReactNode;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(
    ref,
    useCallback(() => setOpen(false), []),
  );

  if (options.length < 2) return null;

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-2 pl-3 pr-2.5 py-[7px] rounded-full border bg-white dark:bg-[#1c2028] text-[13px] font-medium ${textPrimary} transition-all ${
          open
            ? "border-blue-500 ring-2 ring-blue-500/20 dark:border-blue-400 dark:ring-blue-400/25"
            : `${borderDefault} hover:border-gray-300 dark:hover:border-[#3a4050]`
        }`}
      >
        {selected && renderOptionIcon ? (
          renderOptionIcon(selected.value)
        ) : (
          <Icon className={`w-4 h-4 ${textSecondary}`} />
        )}
        <span>{selected ? getLabel(selected.value) : allLabel}</span>
        <ChevronDown className={`w-3.5 h-3.5 ${textMuted} transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          className={`absolute left-0 top-full mt-1.5 z-50 bg-white dark:bg-[#1c2028] border ${borderDefault} rounded-xl shadow-lg py-1 min-w-[220px] max-h-[320px] overflow-auto`}
        >
          <button
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] ${textPrimary} hover:bg-[#fafbfc] dark:hover:bg-[#252b38] transition-colors text-left ${
              value === "" ? "font-semibold" : ""
            }`}
          >
            <Icon className={`w-4 h-4 ${textSecondary} shrink-0`} />
            {allLabel}
          </button>
          <div className={`my-1 border-t ${borderDefault}`} />
          {options.map((opt) => (
            <button
              key={opt.value}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2 text-[13px] ${textPrimary} hover:bg-[#fafbfc] dark:hover:bg-[#252b38] transition-colors text-left ${
                value === opt.value ? "font-semibold" : ""
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {renderOptionIcon?.(opt.value)}
                <span className="truncate">{getLabel(opt.value)}</span>
              </span>
              <span className={`text-[12px] ${textMuted} tabular-nums shrink-0`}>{fmtNumber(opt.count)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface Props {
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

export default function InAppOptimization({ addToast }: Props) {
  const bundleId = getActiveBundleId() ?? "";
  const [range, setRange] = useState<RangeKey>("30d");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const [country, setCountry] = useState("");
  const [platform, setPlatform] = useState("");
  const [appVersion, setAppVersion] = useState("");
  const audienceFilterQuery =
    (country ? `&country=${encodeURIComponent(country)}` : "") +
    (platform ? `&platform=${encodeURIComponent(platform)}` : "") +
    (appVersion ? `&appVersion=${encodeURIComponent(appVersion)}` : "");
  const filterDeps = [country, platform, appVersion];

  const rangeQuery = rangeToParams(range, customStart, customEnd);

  const {
    data: engagementData,
    loading: engagementLoading,
    error: engagementError,
  } = useApi<ProductEngagementResponse>(
    `/posthog/engagement?bundleId=${encodeURIComponent(bundleId)}${rangeQuery}${audienceFilterQuery}`,
    [bundleId, range, customStart, customEnd, ...filterDeps],
  );

  const filterOptions = engagementData?.filterOptions;

  const {
    data: analysesData,
    loading: analysesLoading,
    error: analysesError,
  } = useApi<{ analyses: PaywallTimingAnalysis[] }>(
    `/posthog/paywall-timing-analyses?bundleId=${encodeURIComponent(bundleId)}`,
    [bundleId],
  );

  const [analyses, setAnalyses] = useState<PaywallTimingAnalysis[] | null>(null);
  const effectiveAnalyses = analyses ?? analysesData?.analyses ?? null;

  const { data: logData } = useApi<{ entries: OptimizationLogEntry[] }>(
    `/posthog/optimization-log?bundleId=${encodeURIComponent(bundleId)}`,
    [bundleId],
  );

  const [logEntries, setLogEntries] = useState<OptimizationLogEntry[] | null>(null);
  const effectiveLogEntries = logEntries ?? logData?.entries ?? [];

  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState("Time to paywall vs conversion");
  const [newAnchorEvent, setNewAnchorEvent] = useState("$first_event");
  const [newPaywallSource, setNewPaywallSource] = useState("");
  const [newBoundaries, setNewBoundaries] = useState("1m, 5m, 15m, 1h");
  const [creating, setCreating] = useState(false);

  const createAnalysis = async () => {
    const boundaries = parseBoundariesInput(newBoundaries);

    if (!newName.trim()) {
      addToast("Name is required", "error");

      return;
    }

    if (!boundaries) {
      addToast("Times must be a comma-separated list like 1m, 5m, 15m, 1h", "error");

      return;
    }

    setCreating(true);

    try {
      const { analysis } = await apiPost<{ analysis: PaywallTimingAnalysis }>("/posthog/paywall-timing-analyses", {
        bundleId,
        name: newName.trim(),
        anchorEvent: newAnchorEvent.trim() || "$first_event",
        paywallSource: newPaywallSource.trim() || null,
        bucketBoundariesSeconds: boundaries,
      });

      setAnalyses([...(effectiveAnalyses ?? []), analysis]);
      setShowNewForm(false);
      setNewName("Time to paywall vs conversion");
      setNewAnchorEvent("$first_event");
      setNewPaywallSource("");
      setNewBoundaries("1m, 5m, 15m, 1h");
    } catch (err: any) {
      addToast(err.message ?? "Failed to create analysis", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleAnalysisUpdated = (updated: PaywallTimingAnalysis) => {
    setAnalyses((effectiveAnalyses ?? []).map((a) => (a.id === updated.id ? updated : a)));
  };

  const handleAnalysisDeleted = (id: string) => {
    setAnalyses((effectiveAnalyses ?? []).filter((a) => a.id !== id));
  };

  if (!bundleId) {
    return (
      <div className="max-w-[1200px] mx-auto">
        <h1 className={pageTitle}>In-App Optimization</h1>
        <p className={`text-[13px] ${textMuted} mt-1`}>Select an app to see its paywall timing.</p>
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto">
      <h1 className={`${pageTitle} mb-4`}>In-App Optimization</h1>

      <OptimizationLogTimeline
        bundleId={bundleId}
        entries={effectiveLogEntries}
        onEntriesChange={setLogEntries}
        addToast={addToast}
      />

      <div className="flex flex-wrap items-center gap-2 mb-5">
        <div className="flex gap-1 p-1 bg-[#f3f4f6] dark:bg-[#1c2028] rounded-xl">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              onClick={() => setRange(opt.key)}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-lg transition-colors ${
                range === opt.key
                  ? "bg-white dark:bg-[#252b38] text-[#111827] dark:text-[#e8eaf0] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                  : `${textMuted} hover:text-[#6b7280]`
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {range === "custom" && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className={`${inputCls} h-8 !py-1 text-[12px] w-auto`}
            />
            <span className={`text-[12px] ${textMuted}`}>–</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className={`${inputCls} h-8 !py-1 text-[12px] w-auto`}
            />
          </div>
        )}
      </div>

      {filterOptions && (
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <FilterSelect
            icon={Globe}
            allLabel="All Countries"
            value={country}
            options={filterOptions.countries}
            getLabel={countryOptionLabel}
            renderOptionIcon={countryOptionIcon}
            onChange={setCountry}
          />
          <FilterSelect
            icon={Smartphone}
            allLabel="All Platforms"
            value={platform}
            options={filterOptions.platforms}
            getLabel={platformLabel}
            onChange={setPlatform}
          />
          <FilterSelect
            icon={Tag}
            allLabel="All Versions"
            value={appVersion}
            options={filterOptions.appVersions}
            getLabel={appVersionOptionLabel}
            onChange={setAppVersion}
          />
        </div>
      )}

      {analysesLoading ? (
        <div className={`text-[13px] ${textMuted} mb-5`}>Loading…</div>
      ) : analysesError ? (
        <div className={`text-[13px] ${textMuted} mb-5`}>{analysesError}</div>
      ) : (
        <>
          {(effectiveAnalyses ?? []).map((analysis) => (
            <PaywallTimingAnalysisCard
              key={analysis.id}
              analysis={analysis}
              rangeQuery={rangeQuery}
              audienceFilterQuery={audienceFilterQuery}
              addToast={addToast}
              onUpdated={handleAnalysisUpdated}
              onDeleted={handleAnalysisDeleted}
            />
          ))}

          {(effectiveAnalyses ?? []).length === 0 && !showNewForm && (
            <p className={`text-[13px] ${textMuted} mb-5`}>
              No paywall timing analyses yet. Create one to see how long users explore for free before the first
              paywall, and how it converts.
            </p>
          )}

          {showNewForm ? (
            <div
              className={`bg-white dark:bg-[#1c2028] border ${borderDefault} rounded-2xl p-4 mb-5 flex flex-wrap items-center gap-2`}
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Analysis name"
                className={`${inputCls} h-8 !py-1 text-[13px] font-semibold w-56`}
              />
              <span className={`text-[12px] ${textMuted}`}>Anchor event</span>
              <input
                type="text"
                value={newAnchorEvent}
                onChange={(e) => setNewAnchorEvent(e.target.value)}
                placeholder="$first_event"
                spellCheck={false}
                className={`${inputCls} h-8 !py-1 font-mono text-[12px] w-44`}
              />
              <span className={`text-[12px] ${textMuted}`}>Times</span>
              <input
                type="text"
                value={newBoundaries}
                onChange={(e) => setNewBoundaries(e.target.value)}
                placeholder="1m, 5m, 15m, 1h"
                spellCheck={false}
                className={`${inputCls} h-8 !py-1 font-mono text-[12px] w-56`}
                title="Comma-separated bucket boundaries, e.g. 1m, 5m, 15m, 1h"
              />
              <span className={`text-[12px] ${textMuted}`}>Paywall source</span>
              <input
                type="text"
                value={newPaywallSource}
                onChange={(e) => setNewPaywallSource(e.target.value)}
                placeholder="any"
                spellCheck={false}
                className={`${inputCls} h-8 !py-1 font-mono text-[12px] w-32`}
                title="Only count paywall_shown events whose 'source' property matches this value. Leave empty to count every source."
              />
              <button onClick={createAnalysis} disabled={creating} className={btnPrimSm}>
                Create
              </button>
              <button onClick={() => setShowNewForm(false)} disabled={creating} className={btnSecSm}>
                Cancel
              </button>
            </div>
          ) : (
            <button onClick={() => setShowNewForm(true)} className={`${btnSecSm} mb-5`}>
              <Plus className="w-3.5 h-3.5" />
              New analysis
            </button>
          )}
        </>
      )}

      <div
        className={`bg-white dark:bg-[#1c2028] border ${borderDefault} rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.2)] mt-5`}
      >
        <div className="px-5 py-4 border-b border-[#f3f4f6] dark:border-[#2a2f3d]">
          <div className={`text-[16px] font-semibold ${textPrimary}`}>Product Engagement</div>
          <p className={`text-[12px] ${textMuted} mt-0.5`}>
            All users first seen {rangeLabel(range)}.
            {engagementData?.excludedFamilyShared
              ? ` ${fmtNumber(engagementData.excludedFamilyShared)} family-shared subscribers excluded.`
              : ""}
          </p>
        </div>
        {engagementLoading ? (
          <div className={`px-5 py-8 text-center text-[13px] ${textMuted}`}>Loading…</div>
        ) : engagementError || !engagementData ? (
          <div className={`px-5 py-8 text-center text-[13px] ${textMuted}`}>
            {engagementError ?? "Failed to load engagement"}
          </div>
        ) : !engagementData.available ? (
          <div className={`px-5 py-8 text-center text-[13px] ${textMuted}`}>
            {engagementData.reason === "no-revenuecat"
              ? "Connect RevenueCat for this app to track engagement."
              : "Connect PostHog in Integrations to track engagement."}
          </div>
        ) : engagementData.reason === "no-milestones" || engagementData.milestones.length === 0 ? (
          <div className={`px-5 py-8 text-center text-[13px] ${textMuted}`}>
            No milestones configured yet — add some in App Settings.
          </div>
        ) : (
          <>
            <AppleAdsMilestoneRows
              milestones={engagementData.milestones}
              variants={engagementData.variants}
              basisInstalls={engagementData.totalUsers}
              fallbackTotal={engagementData.totalUsers}
            />
            {engagementData.capped && (
              <p className={`px-5 pb-4 text-[12px] ${textMuted}`}>
                Analysis capped at the most recent users for performance.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
