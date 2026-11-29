import { useState } from "react";
import { Pencil, Trash2, X, Check } from "lucide-react";
import { apiDelete, apiPut, getActiveBundleId, useApi } from "../../hooks/useApi";
import { TD, TH, borderDefault, btnPrimSm, btnSecSm, inputCls, textMuted, textPrimary } from "../../styles";
import { fmtNumber, fmtPct } from "../../utils/formatters";
import { formatBoundariesInput, parseBoundariesInput } from "../../utils/paywallTimingBuckets";
import PaywallTimingRawTable from "./PaywallTimingRawTable";
import type { PaywallTimingAnalysis } from "../../types";

interface TimingBucketRow {
  key: string;
  label: string;
  maxSeconds: number | null;
  users: number;
  subscribed: number;
  directSubs: number;
  trialConversions: number;
  trialsStarted: number;
  cancelled: number;
  conversionRate: number | null;
  cancelRate: number | null;
  adjustedConversionRate: number | null;
}

interface TimingResponse {
  ok: boolean;
  buckets: TimingBucketRow[];
  totalUsers: number;
  excludedNoAnchor: number;
  excludedNoActivity: number;
  excludedFamilyShared: number;
  capped: boolean;
  anchorEvent: string;
}

interface Props {
  analysis: PaywallTimingAnalysis;
  rangeQuery: string;
  audienceFilterQuery: string;
  addToast: (msg: string, type: "success" | "error" | "info") => void;
  onUpdated: (analysis: PaywallTimingAnalysis) => void;
  onDeleted: (id: string) => void;
}

export default function PaywallTimingAnalysisCard({
  analysis,
  rangeQuery,
  audienceFilterQuery,
  addToast,
  onUpdated,
  onDeleted,
}: Props) {
  const bundleId = getActiveBundleId() ?? "";
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(analysis.name);
  const [draftAnchorEvent, setDraftAnchorEvent] = useState(analysis.anchorEvent);
  const [draftPaywallSource, setDraftPaywallSource] = useState(analysis.paywallSource ?? "");
  const [draftBoundaries, setDraftBoundaries] = useState(formatBoundariesInput(analysis.bucketBoundariesSeconds));
  const [saving, setSaving] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  const bucketsParam = analysis.bucketBoundariesSeconds.join(",");
  const paywallSourceParam = analysis.paywallSource
    ? `&paywallSource=${encodeURIComponent(analysis.paywallSource)}`
    : "";
  const query = `/posthog/paywall-timing?bundleId=${encodeURIComponent(bundleId)}${rangeQuery}&anchorEvent=${encodeURIComponent(analysis.anchorEvent)}${paywallSourceParam}&buckets=${encodeURIComponent(bucketsParam)}${audienceFilterQuery}`;

  const { data, loading, error } = useApi<TimingResponse>(query, [query]);

  const hasRows = !!data && data.buckets.some((b) => b.users > 0);

  const startEditing = () => {
    setDraftName(analysis.name);
    setDraftAnchorEvent(analysis.anchorEvent);
    setDraftPaywallSource(analysis.paywallSource ?? "");
    setDraftBoundaries(formatBoundariesInput(analysis.bucketBoundariesSeconds));
    setEditing(true);
  };

  const save = async () => {
    const boundaries = parseBoundariesInput(draftBoundaries);

    if (!draftName.trim()) {
      addToast("Name is required", "error");

      return;
    }

    if (!boundaries) {
      addToast("Times must be a comma-separated list like 1m, 5m, 15m, 1h", "error");

      return;
    }

    setSaving(true);

    try {
      const { analysis: updated } = await apiPut<{ analysis: PaywallTimingAnalysis }>(
        `/posthog/paywall-timing-analyses/${analysis.id}`,
        {
          bundleId,
          name: draftName.trim(),
          anchorEvent: draftAnchorEvent.trim() || "$first_event",
          paywallSource: draftPaywallSource.trim() || null,
          bucketBoundariesSeconds: boundaries,
        },
      );

      onUpdated(updated);
      setEditing(false);
    } catch (err: any) {
      addToast(err.message ?? "Failed to save analysis", "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirm(`Delete "${analysis.name}"? This cannot be undone.`)) return;

    try {
      await apiDelete(`/posthog/paywall-timing-analyses/${analysis.id}`, { bundleId });
      onDeleted(analysis.id);
    } catch (err: any) {
      addToast(err.message ?? "Failed to delete analysis", "error");
    }
  };

  return (
    <div
      className={`bg-white dark:bg-[#1c2028] border ${borderDefault} rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.2)] mb-5`}
    >
      <div className="px-5 py-4 border-b border-[#f3f4f6] dark:border-[#2a2f3d]">
        {editing ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Analysis name"
                className={`${inputCls} h-8 !py-1 text-[13px] font-semibold w-56`}
              />
              <span className={`text-[12px] ${textMuted}`}>Anchor event</span>
              <input
                type="text"
                value={draftAnchorEvent}
                onChange={(e) => setDraftAnchorEvent(e.target.value)}
                placeholder="$first_event"
                spellCheck={false}
                className={`${inputCls} h-8 !py-1 font-mono text-[12px] w-44`}
              />
              <span className={`text-[12px] ${textMuted}`}>Times</span>
              <input
                type="text"
                value={draftBoundaries}
                onChange={(e) => setDraftBoundaries(e.target.value)}
                placeholder="1m, 5m, 15m, 1h"
                spellCheck={false}
                className={`${inputCls} h-8 !py-1 font-mono text-[12px] w-56`}
                title="Comma-separated bucket boundaries, e.g. 1m, 5m, 15m, 1h"
              />
              <span className={`text-[12px] ${textMuted}`}>Paywall source</span>
              <input
                type="text"
                value={draftPaywallSource}
                onChange={(e) => setDraftPaywallSource(e.target.value)}
                placeholder="any"
                spellCheck={false}
                className={`${inputCls} h-8 !py-1 font-mono text-[12px] w-32`}
                title="Only count paywall_shown events whose 'source' property matches this value. Leave empty to count every source."
              />
              <button onClick={save} disabled={saving} className={btnPrimSm}>
                <Check className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setEditing(false)} disabled={saving} className={btnSecSm}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className={`text-[16px] font-semibold ${textPrimary}`}>{analysis.name}</div>
              <p className={`text-[12px] ${textMuted} mt-0.5`}>
                Anchor: <span className="font-mono">{analysis.anchorEvent}</span> · Times:{" "}
                {formatBoundariesInput(analysis.bucketBoundariesSeconds)}
                {analysis.paywallSource && (
                  <>
                    {" "}
                    · Paywall source: <span className="font-mono">{analysis.paywallSource}</span>
                  </>
                )}
              </p>
              {data && hasRows && (
                <p className={`text-[12px] ${textMuted} mt-1`}>
                  Based on {fmtNumber(data.totalUsers)} users
                  {data.excludedNoActivity > 0
                    ? ` (${fmtNumber(data.excludedNoActivity)} without app activity excluded: test purchases and server-only events)`
                    : ""}
                  {data.excludedNoAnchor > 0
                    ? ` (${fmtNumber(data.excludedNoAnchor)} without anchor event excluded)`
                    : ""}
                  {data.excludedFamilyShared > 0
                    ? ` (${fmtNumber(data.excludedFamilyShared)} family-shared subscribers excluded)`
                    : ""}
                  {data.capped ? " (most recent, capped)" : ""}. Cancelled = RevenueCat reports the trial won't
                  renew, or it ended without converting.
                </p>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={startEditing}
                className="p-1.5 rounded-lg text-[#9ca3af] hover:text-[#595DD2] hover:bg-[#f3f4f6] dark:hover:bg-[#252b38] transition-colors"
                title="Edit analysis"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                onClick={remove}
                className="p-1.5 rounded-lg text-[#9ca3af] hover:text-[#ef4444] hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                title="Delete analysis"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <div className={`px-5 py-8 text-center text-[13px] ${textMuted}`}>Loading…</div>
      ) : error || !data ? (
        <div className={`px-5 py-8 text-center text-[13px] ${textMuted}`}>
          {error ?? "Failed to load paywall timing"}
        </div>
      ) : !hasRows ? (
        <div className={`px-5 py-8 text-center text-[13px] ${textMuted}`}>No paywall views recorded yet.</div>
      ) : (
        <>
          <div className="overflow-x-auto pt-3 pb-5">
            <table className="w-full min-w-[960px] text-[12px]">
              <thead>
                <tr className="bg-[#f3f4f6] dark:bg-[#1c2028]">
                  <th className={`${TH} !pl-5`}>Free usage before paywall</th>
                  <th className={`${TH} text-right`}>Users</th>
                  <th className={`${TH} text-right`}>Direct subs</th>
                  <th className={`${TH} text-right`}>Trial conv.</th>
                  <th className={`${TH} text-right`}>Total conv.</th>
                  <th className={`${TH} text-right`}>Adj. conversion</th>
                  <th className={`${TH} text-right`}>Trials</th>
                  <th className={`${TH} text-right`}>Cancelled</th>
                  <th className={`${TH} text-right !pr-5`}>Cancel rate</th>
                </tr>
              </thead>
              <tbody>
                {data.buckets.map((b) => (
                  <tr key={b.key} className="hover:bg-[#f7f8fa] dark:hover:bg-[#252b38] transition-colors">
                    <td className={`${TD} font-medium ${textPrimary} !pl-5`}>{b.label}</td>
                    <td className={`${TD} text-right tabular-nums ${textPrimary}`}>{fmtNumber(b.users)}</td>
                    <td className={`${TD} text-right tabular-nums ${textMuted}`}>{fmtNumber(b.directSubs)}</td>
                    <td className={`${TD} text-right tabular-nums ${textMuted}`}>
                      {b.users > 0 ? fmtPct((b.trialsStarted / b.users) * 100) : "—"}
                    </td>
                    <td className={`${TD} text-right tabular-nums ${textPrimary}`}>
                      <span className="inline-flex items-center justify-end gap-2 w-full">
                        <span
                          className="inline-block h-1.5 rounded-full bg-[#595DD2]"
                          style={{ width: `${Math.min(100, (b.conversionRate ?? 0) * 100)}px`, maxWidth: "120px" }}
                        />
                        {b.conversionRate == null ? "—" : fmtPct(b.conversionRate * 100)}
                      </span>
                    </td>
                    <td
                      className={`${TD} text-right tabular-nums ${textPrimary}`}
                      title="Trials minus confirmed-cancelled ones, plus direct subs, over users: (trials − cancelled + direct subs) / users"
                    >
                      {b.adjustedConversionRate == null ? "—" : fmtPct(b.adjustedConversionRate * 100)}
                    </td>
                    <td className={`${TD} text-right tabular-nums ${textMuted}`}>{fmtNumber(b.trialsStarted)}</td>
                    <td className={`${TD} text-right tabular-nums ${textMuted}`}>{fmtNumber(b.cancelled)}</td>
                    <td className={`${TD} text-right !pr-5 tabular-nums ${textMuted}`}>
                      {b.cancelRate == null ? "—" : fmtPct(b.cancelRate * 100)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.capped && (
            <p className={`px-5 pb-4 text-[12px] ${textMuted}`}>
              Analysis capped at the most recent users for performance.
            </p>
          )}
          <div className="px-5 pb-4">
            <button onClick={() => setShowRaw((v) => !v)} className={btnSecSm}>
              {showRaw ? "Hide raw data" : "Show raw data"}
            </button>
          </div>
          {showRaw && (
            <PaywallTimingRawTable analysis={analysis} rangeQuery={rangeQuery} audienceFilterQuery={audienceFilterQuery} />
          )}
        </>
      )}
    </div>
  );
}
