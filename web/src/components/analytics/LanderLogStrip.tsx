import { useEffect, useState } from "react";
import { useDarkMode } from "../../hooks/useDarkMode";
import { borderDefault, textMuted, textPrimary } from "../../styles";
import { fmtShortDate } from "../../utils/formatters";

export interface LanderLogMarker {
  id: string;
  lane: string;
  label: string;
  startDate: string;
  endDate: string | null;
  color: string;
  darkColor: string;
  darkText: boolean;
}

interface ClippedMarker extends LanderLogMarker {
  start: number;
  end: number;
}

function hiddenStorageKey(storageKey: string): string {
  return `marteso.${storageKey}`;
}

function loadHidden(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(hiddenStorageKey(storageKey));

    if (!raw) return new Set();

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function pct(time: number, domainStart: number, domainEnd: number): number {
  const total = domainEnd - domainStart;

  if (total <= 0) return 0;

  return Math.min(100, Math.max(0, ((time - domainStart) / total) * 100));
}

function packRowsWithinLane(markers: ClippedMarker[]): Map<string, number> {
  const sorted = [...markers].sort((a, b) => a.start - b.start);
  const rowEnds: number[] = [];
  const rowOf = new Map<string, number>();

  for (const marker of sorted) {
    let row = rowEnds.findIndex((end) => end <= marker.start);

    if (row === -1) {
      row = rowEnds.length;
      rowEnds.push(marker.end);
    } else {
      rowEnds[row] = marker.end;
    }

    rowOf.set(marker.id, row);
  }

  return rowOf;
}

function packRows(markers: ClippedMarker[]): Map<string, number> {
  const byLane = new Map<string, ClippedMarker[]>();

  for (const marker of markers) {
    const group = byLane.get(marker.lane) ?? [];

    group.push(marker);
    byLane.set(marker.lane, group);
  }

  const lanes = [...byLane.entries()].sort(
    ([, a], [, b]) => Math.min(...a.map((m) => m.start)) - Math.min(...b.map((m) => m.start)),
  );

  const rowOf = new Map<string, number>();
  let rowOffset = 0;

  for (const [, laneMarkers] of lanes) {
    const laneRowOf = packRowsWithinLane(laneMarkers);

    for (const [id, row] of laneRowOf) rowOf.set(id, rowOffset + row);

    rowOffset += new Set(laneRowOf.values()).size;
  }

  return rowOf;
}

export default function LanderLogStrip({
  markers,
  rangeStart,
  rangeEnd,
  storageKey,
  plotInsetLeft,
  plotInsetRight,
}: {
  markers: LanderLogMarker[];
  rangeStart: string;
  rangeEnd: string;
  storageKey: string;
  plotInsetLeft: number;
  plotInsetRight: number;
}) {
  const [visible, setVisible] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => loadHidden(storageKey));
  const dark = useDarkMode();

  useEffect(() => {
    setHiddenIds(loadHidden(storageKey));
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(hiddenStorageKey(storageKey), JSON.stringify([...hiddenIds]));
    } catch {}
  }, [hiddenIds, storageKey]);

  const dismiss = (id: string) => setHiddenIds((prev) => new Set(prev).add(id));
  const unhideAll = () => setHiddenIds(new Set());

  if (markers.length === 0) return null;

  const domainStart = new Date(`${rangeStart}T00:00:00Z`).getTime();
  const domainEnd = new Date(`${rangeEnd}T23:59:59Z`).getTime();
  const now = Date.now();

  const shown = markers.filter((marker) => !hiddenIds.has(marker.id));

  const clipped: ClippedMarker[] = shown
    .map((marker) => {
      const rawStart = new Date(marker.startDate).getTime();
      const rawEnd = marker.endDate ? new Date(marker.endDate).getTime() : now;

      return { ...marker, start: Math.max(rawStart, domainStart), end: Math.min(Math.max(rawEnd, rawStart), domainEnd) };
    })
    .filter((marker) => marker.start <= domainEnd && marker.end >= domainStart && marker.end >= marker.start);

  const rowOf = packRows(clipped);
  const rowCount = new Set(rowOf.values()).size;
  const hiddenInRange = markers.length - shown.length;

  return (
    <div className="mt-3">
      <div className="flex items-center gap-2">
        <button
          onClick={() => setVisible((v) => !v)}
          className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors border border-dashed ${borderDefault} ${
            visible
              ? `bg-white dark:bg-[#252b38] ${textPrimary} shadow-[0_1px_3px_rgba(0,0,0,0.08)]`
              : `${textMuted} hover:text-[#6b7280] dark:hover:text-[#8b93a5]`
          }`}
        >
          {visible ? "Hide" : "Show"} lander log ({clipped.length})
        </button>
        {visible && hiddenInRange > 0 && (
          <button onClick={unhideAll} className={`text-[12px] ${textMuted} hover:text-[#6b7280] dark:hover:text-[#8b93a5]`}>
            {hiddenInRange} hidden on this campaign — show
          </button>
        )}
      </div>
      {visible &&
        (clipped.length === 0 ? (
          <div className={`text-[12px] ${textMuted} mt-3`}>
            No optimization log entries for this campaign's countries in this range.
          </div>
        ) : (
          <div
            className="flex flex-col gap-1.5 mt-3"
            style={{ marginLeft: plotInsetLeft, marginRight: plotInsetRight }}
          >
            {Array.from({ length: rowCount }).map((_, row) => (
              <div key={row} className="relative h-7">
                {clipped
                  .filter((marker) => rowOf.get(marker.id) === row)
                  .map((marker) => {
                    const left = pct(marker.start, domainStart, domainEnd);
                    const width = Math.max(pct(marker.end, domainStart, domainEnd) - left, 1.5);

                    return (
                      <div
                        key={marker.id}
                        title={`${marker.label}\n${fmtShortDate(marker.startDate)} – ${
                          marker.endDate ? fmtShortDate(marker.endDate) : "ongoing"
                        }`}
                        className={`group absolute top-0 h-7 rounded-full pl-2.5 pr-1 text-[11px] font-medium flex items-center gap-1 overflow-hidden ${
                          marker.darkText ? "text-[#1a1310]" : "text-white"
                        }`}
                        style={{ left: `${left}%`, width: `${width}%`, backgroundColor: dark ? marker.darkColor : marker.color }}
                      >
                        <span className="truncate flex-1">{marker.label}</span>
                        <button
                          onClick={() => dismiss(marker.id)}
                          title="Hide on this campaign"
                          className="shrink-0 w-4 h-4 rounded-full flex items-center justify-center leading-none opacity-60 hover:opacity-100 hover:bg-black/15 transition-opacity"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
