export interface AppleAdsDailyStats {
  date: string;
  spend: number;
  impressions: number;
  taps: number;
  installs: number;
}

function aggregateDailyStatsBy(rows: any[], idOf: (row: any) => unknown, targetId?: string): AppleAdsDailyStats[] {
  const byDate = new Map<string, AppleAdsDailyStats>();
  const zero = (date: string): AppleAdsDailyStats => ({ date, spend: 0, impressions: 0, taps: 0, installs: 0 });
  for (const row of rows) {
    if (targetId != null && String(idOf(row)) !== targetId) continue;
    for (const day of row.granularity ?? []) {
      const date = String(day.date ?? "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const bucket = byDate.get(date) ?? zero(date);

      bucket.spend += Number(day.localSpend?.amount ?? 0);
      bucket.impressions += Number(day.impressions ?? 0);
      bucket.taps += Number(day.taps ?? 0);
      bucket.installs += Number(day.totalInstalls ?? day.installs ?? 0);
      byDate.set(date, bucket);
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function aggregateDailyStats(rows: any[], campaignId?: string): AppleAdsDailyStats[] {
  return aggregateDailyStatsBy(rows, (row) => row.metadata?.campaignId, campaignId);
}

export function aggregateAdGroupDailyStats(rows: any[], adGroupId?: string): AppleAdsDailyStats[] {
  return aggregateDailyStatsBy(rows, (row) => row.metadata?.adGroupId, adGroupId);
}

export function mergeDailyStatsLists(lists: AppleAdsDailyStats[][]): AppleAdsDailyStats[] {
  const byDate = new Map<string, AppleAdsDailyStats>();
  for (const list of lists) {
    for (const day of list) {
      const bucket = byDate.get(day.date) ?? { date: day.date, spend: 0, impressions: 0, taps: 0, installs: 0 };

      bucket.spend += day.spend;
      bucket.impressions += day.impressions;
      bucket.taps += day.taps;
      bucket.installs += day.installs;
      byDate.set(day.date, bucket);
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
