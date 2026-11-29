import { useApi, getActiveBundleId } from "../../hooks/useApi";
import { TD, TH, borderDefault, textMuted, textPrimary } from "../../styles";
import { fmtNumber } from "../../utils/formatters";
import type { PaywallTimingAnalysis } from "../../types";

interface RawTimingEntry {
  distinctId: string;
  type: "trial" | "direct_sub";
  secondsToPaywall: number | null;
  trialStartAt: string | null;
  converted: boolean;
  cancelled: boolean;
}

interface RawTimingResponse {
  ok: boolean;
  entries: RawTimingEntry[];
  totalUsers: number;
  excludedNoAnchor: number;
  excludedNoActivity: number;
  excludedFamilyShared: number;
  capped: boolean;
}

function formatExactDuration(seconds: number | null): string {
  if (seconds == null) return "—";
  if (seconds < 60) return `${Math.round(seconds)}s`;

  const totalMinutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);

  if (totalMinutes < 60) {
    return remainingSeconds > 0 ? `${totalMinutes}m ${remainingSeconds}s` : `${totalMinutes}m`;
  }

  const hours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;

  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
}

interface Props {
  analysis: PaywallTimingAnalysis;
  rangeQuery: string;
  audienceFilterQuery: string;
}

export default function PaywallTimingRawTable({ analysis, rangeQuery, audienceFilterQuery }: Props) {
  const bundleId = getActiveBundleId() ?? "";
  const paywallSourceParam = analysis.paywallSource
    ? `&paywallSource=${encodeURIComponent(analysis.paywallSource)}`
    : "";
  const query = `/posthog/paywall-timing/raw?bundleId=${encodeURIComponent(bundleId)}${rangeQuery}&anchorEvent=${encodeURIComponent(analysis.anchorEvent)}${paywallSourceParam}${audienceFilterQuery}`;

  const { data, loading, error } = useApi<RawTimingResponse>(query, [query]);

  if (loading) return <div className={`px-5 py-6 text-center text-[13px] ${textMuted}`}>Loading…</div>;

  if (error || !data) {
    return (
      <div className={`px-5 py-6 text-center text-[13px] ${textMuted}`}>{error ?? "Failed to load raw data"}</div>
    );
  }

  if (data.entries.length === 0) {
    return <div className={`px-5 py-6 text-center text-[13px] ${textMuted}`}>No trials or direct subs yet.</div>;
  }

  return (
    <div className={`border-t ${borderDefault}`}>
      <p className={`px-5 pt-3 pb-1 text-[12px] ${textMuted}`}>
        {fmtNumber(data.entries.length)} raw rows (trials + direct subs) out of {fmtNumber(data.totalUsers)} users.
        {data.capped ? " Audience capped at the most recent users for performance." : ""}
      </p>
      <div className="max-h-[420px] overflow-y-auto overflow-x-auto px-5 pb-5">
        <table className="w-full min-w-[640px] text-[12px]">
          <thead>
            <tr className="bg-[#f3f4f6] dark:bg-[#1c2028]">
              <th className={`${TH} !pl-5`}>Customer ID</th>
              <th className={TH}>Type</th>
              <th className={`${TH} text-right`}>Time to paywall</th>
              <th className={`${TH} text-right`}>Converted</th>
              <th className={`${TH} text-right !pr-5`}>Cancelled</th>
            </tr>
          </thead>
          <tbody>
            {data.entries.map((e, i) => (
              <tr key={`${e.distinctId}-${i}`} className="hover:bg-[#f7f8fa] dark:hover:bg-[#252b38] transition-colors">
                <td className={`${TD} font-mono !pl-5 ${textPrimary}`}>{e.distinctId}</td>
                <td className={`${TD} ${textMuted}`}>{e.type === "trial" ? "Trial" : "Direct sub"}</td>
                <td className={`${TD} text-right tabular-nums ${textPrimary}`}>
                  {formatExactDuration(e.secondsToPaywall)}
                </td>
                <td className={`${TD} text-right ${e.converted ? textPrimary : textMuted}`}>
                  {e.converted ? "Yes" : "No"}
                </td>
                <td className={`${TD} text-right !pr-5 ${e.cancelled ? textPrimary : textMuted}`}>
                  {e.type === "trial" ? (e.cancelled ? "Yes" : "No") : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
