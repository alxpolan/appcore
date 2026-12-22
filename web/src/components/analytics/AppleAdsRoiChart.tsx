import { useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";
import type { AppleAdsCampaignRevenue, AppleAdsDailySpendResponse } from "../../types";
import { borderDefault, cardCls, textMuted, textPrimary, textSecondary } from "../../styles";
import { fmtMoney } from "../../utils/formatters";

type Granularity = "day" | "week";

type RoiBucket = {
  key: string;
  label: string;
  spend: number;
  proceeds: number;
  potential: number;
  roi: number | null;
  cumulativeRoi: number | null;
  partial: boolean;
};

const TREND_THRESHOLD_PP = 10;
const POSITIVE = "#10b981";
const NEGATIVE = "#ef4444";

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);

  d.setUTCDate(d.getUTCDate() + days);

  return d.toISOString().slice(0, 10);
}

function weekStart(date: string): string {
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

  return addDays(date, -weekday);
}

function shortDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

function roiOf(spend: number, revenue: number): number | null {
  if (spend <= 0) return null;

  return ((revenue - spend) / spend) * 100;
}

function fmtRoi(value: number | null): string {
  if (value === null) return "—";

  return `${value > 0 ? "+" : ""}${value.toFixed(0)}%`;
}

function buildBuckets(
  spendDays: AppleAdsDailySpendResponse["days"],
  transactions: AppleAdsCampaignRevenue["byCampaign"][string]["transactions"],
  rangeStart: string,
  rangeEnd: string,
  granularity: Granularity,
  includePotential: boolean,
): RoiBucket[] {
  const today = new Date().toISOString().slice(0, 10);
  const buckets = new Map<string, RoiBucket>();
  const bucketKey = (date: string) => (granularity === "week" ? weekStart(date) : date);

  for (let date = rangeStart; date <= rangeEnd; date = addDays(date, 1)) {
    const key = bucketKey(date);

    if (!buckets.has(key)) {
      const end = granularity === "week" ? addDays(key, 6) : key;

      buckets.set(key, {
        key,
        label: granularity === "week" ? `${shortDate(key)} – ${shortDate(end)}` : shortDate(key),
        spend: 0,
        proceeds: 0,
        potential: 0,
        roi: null,
        cumulativeRoi: null,
        partial: key < rangeStart || end > rangeEnd || end >= today,
      });
    }
  }

  for (const day of spendDays) {
    const bucket = buckets.get(bucketKey(day.date));

    if (bucket) bucket.spend += day.spend;
  }

  for (const transaction of transactions) {
    const bucket = buckets.get(bucketKey((transaction.cohortDate ?? transaction.date).slice(0, 10)));

    if (!bucket) continue;

    bucket.proceeds += transaction.proceedsUsd;

    if (transaction.isTrial && !transaction.isConvertedTrial) {
      bucket.potential += transaction.potentialProceedsUsd;
    }
  }

  let spendSum = 0;
  let revenueSum = 0;

  return [...buckets.values()].map((bucket) => {
    const revenue = bucket.proceeds + (includePotential ? bucket.potential : 0);

    spendSum += bucket.spend;
    revenueSum += revenue;

    return { ...bucket, roi: roiOf(bucket.spend, revenue), cumulativeRoi: roiOf(spendSum, revenueSum) };
  });
}

function trendOf(buckets: RoiBucket[], includePotential: boolean, minBuckets: number) {
  const closed = buckets.filter((b) => !b.partial && b.spend > 0);

  if (closed.length < minBuckets) return null;

  const half = Math.floor(closed.length / 2);
  const aggregate = (list: RoiBucket[]) =>
    roiOf(
      list.reduce((sum, b) => sum + b.spend, 0),
      list.reduce((sum, b) => sum + b.proceeds + (includePotential ? b.potential : 0), 0),
    );
  const earlier = aggregate(closed.slice(0, half));
  const later = aggregate(closed.slice(closed.length - half));

  if (earlier === null || later === null) return null;

  const diff = later - earlier;
  const direction = diff > TREND_THRESHOLD_PP ? "up" : diff < -TREND_THRESHOLD_PP ? "down" : "flat";

  return { earlier, later, direction } as const;
}

function RoiTooltip({ active, payload, currency }: { active?: boolean; payload?: any[]; currency: string }) {
  if (!active || !payload || payload.length === 0) return null;

  const bucket: RoiBucket = payload[0].payload;

  return (
    <div className={`rounded-xl border ${borderDefault} bg-white dark:bg-[#1c2028] px-3 py-2 text-[12px] shadow-sm`}>
      <div className={`font-medium ${textPrimary} mb-1`}>
        {bucket.label}
        {bucket.partial && <span className={`ml-1 ${textMuted}`}>(incomplete)</span>}
      </div>
      <div className={textSecondary}>ROI: {fmtRoi(bucket.roi)}</div>
      <div className={textSecondary}>Cumulative ROI: {fmtRoi(bucket.cumulativeRoi)}</div>
      <div className={textSecondary}>Spend: {fmtMoney(bucket.spend, currency)}</div>
      <div className={textSecondary}>Proceeds: {fmtMoney(bucket.proceeds, "USD")}</div>
      <div className={textSecondary}>Open trial potential: {fmtMoney(bucket.potential, "USD")}</div>
    </div>
  );
}

export default function AppleAdsRoiChart({
  spendDays,
  startDate,
  endDate,
  revenue,
  currency,
  loading,
  revenueError,
}: {
  spendDays?: AppleAdsDailySpendResponse["days"];
  startDate?: string;
  endDate?: string;
  revenue?: { transactions: AppleAdsCampaignRevenue["byCampaign"][string]["transactions"] };
  currency: string;
  loading: boolean;
  revenueError: boolean;
}) {
  const [granularity, setGranularity] = useState<Granularity>("week");
  const [includePotential, setIncludePotential] = useState(true);

  const buckets = useMemo(() => {
    if (!spendDays || !startDate || !endDate) return [];

    return buildBuckets(
      spendDays,
      revenue?.transactions ?? [],
      startDate,
      endDate,
      granularity,
      includePotential,
    );
  }, [spendDays, revenue, startDate, endDate, granularity, includePotential]);

  const trend = trendOf(buckets, includePotential, granularity === "week" ? 2 : 6);
  const total = buckets.length > 0 ? buckets[buckets.length - 1].cumulativeRoi : null;
  const TrendIcon = trend?.direction === "up" ? TrendingUp : trend?.direction === "down" ? TrendingDown : Minus;
  const trendColor = trend?.direction === "up" ? POSITIVE : trend?.direction === "down" ? NEGATIVE : "#9ca3af";
  const trendText =
    trend?.direction === "up" ? "Improving" : trend?.direction === "down" ? "Getting worse" : "Stagnating";

  const toggleCls = (on: boolean) =>
    `px-2.5 py-1 rounded-lg text-[12px] font-medium transition-colors ${
      on ? "bg-[#eef0fd] text-[#595DD2] dark:bg-[#23253f]" : `${textSecondary} hover:text-[#595DD2]`
    }`;

  return (
    <div className={cardCls}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className={`text-[15px] font-semibold ${textPrimary}`}>ROI over time</h3>
          <p className={`text-[12px] ${textSecondary} mt-1`}>
            (Proceeds{includePotential ? " + open trial potential" : ""} − spend) / spend, by install cohort.
            Cumulative ROI in this range: <span className={textPrimary}>{fmtRoi(total)}</span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          {trend && (
            <span className="flex items-center gap-1.5 text-[12px] font-medium" style={{ color: trendColor }}>
              <TrendIcon className="w-4 h-4" />
              {trendText} ({fmtRoi(trend.earlier)} → {fmtRoi(trend.later)})
            </span>
          )}
          <label className={`flex items-center gap-1.5 text-[12px] ${textSecondary}`}>
            <input type="checkbox" checked={includePotential} onChange={(e) => setIncludePotential(e.target.checked)} />
            Trial potential
          </label>
          <div className="flex gap-1">
            <button className={toggleCls(granularity === "day")} onClick={() => setGranularity("day")}>
              Daily
            </button>
            <button className={toggleCls(granularity === "week")} onClick={() => setGranularity("week")}>
              Weekly
            </button>
          </div>
        </div>
      </div>

      {revenueError && <div className={`text-[12px] ${textMuted} mb-2`}>RevenueCat data unavailable</div>}

      {loading && buckets.length === 0 ? (
        <div className={`h-[260px] flex items-center justify-center text-sm ${textMuted}`}>Loading…</div>
      ) : (
        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={buckets} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#e5e7eb" strokeDasharray="3 3" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: "#9ca3af" }}
                minTickGap={16}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                width={48}
                tick={{ fontSize: 11, fill: "#9ca3af" }}
                tickFormatter={(v: number) => `${v.toFixed(0)}%`}
              />
              <ReferenceLine y={0} stroke="#9ca3af" />
              <Tooltip content={<RoiTooltip currency={currency} />} />
              <Bar dataKey="roi" radius={[4, 4, 0, 0]} maxBarSize={36}>
                {buckets.map((b) => (
                  <Cell
                    key={b.key}
                    fill={(b.roi ?? 0) >= 0 ? POSITIVE : NEGATIVE}
                    fillOpacity={b.partial ? 0.35 : 0.85}
                  />
                ))}
              </Bar>
              <Line
                dataKey="cumulativeRoi"
                stroke="#6366f1"
                strokeWidth={2}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className={`text-[11px] ${textMuted} mt-2`}>
        Bars: ROI per {granularity}, faded when the {granularity} is incomplete. Line: cumulative ROI.
        {currency !== "USD" && ` Spend is in ${currency}, proceeds in USD; ROI assumes 1:1.`}
        {" "}Trend compares the first and second half of complete {granularity === "week" ? "weeks" : "days"}.
      </div>
    </div>
  );
}
