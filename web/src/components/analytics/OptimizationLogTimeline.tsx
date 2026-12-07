import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Globe, Maximize2, Minimize2, Plus, Trash2 } from "lucide-react";
import { apiDelete, apiPost, apiPut, useApi } from "../../hooks/useApi";
import { useClickOutside } from "../../hooks/useClickOutside";
import { useDarkMode } from "../../hooks/useDarkMode";
import { borderDefault, btnPrimSm, btnSecSm, inputCls, textMuted, textPrimary, textSecondary } from "../../styles";
import { countryName, fmtShortDate } from "../../utils/formatters";
import type { OptimizationLogEntry, OptimizationLogLane, OptimizationLogLaneConfig, OptimizationLogTrialCount } from "../../types";

const DAY_MS = 24 * 60 * 60 * 1000;
const LABEL_COL_WIDTH = 150;
const DOMAIN_PADDING_DAYS = 3;
const DEFAULT_DOMAIN_DAYS = 60;
const MIN_PX_PER_DAY = 3;
const MAX_PX_PER_DAY = 200;
const ZOOM_SENSITIVITY = 0.0015;
const MAX_WHEEL_DELTA = 240;

type TrialBarMode = "trials" | "all" | "totalConv" | "adjustedConv";

interface TrialBarModeConfig {
  mode: TrialBarMode;
  label: string;
  title: string;
  value: (c: OptimizationLogTrialCount) => number;
}

const TRIAL_BAR_MODES: TrialBarModeConfig[] = [
  { mode: "trials", label: "Trials", title: "New trial starts", value: (c) => c.trials },
  {
    mode: "all",
    label: "+All",
    title: "Trials + Lifetimes + Subscriptions",
    value: (c) => c.trials + c.lifetimes + c.subscriptions,
  },
  {
    mode: "totalConv",
    label: "Total",
    title: "Total Conv: trial starts + direct subscriptions as a share of that day's new users",
    value: (c) => (c.newUsers > 0 ? c.totalConv / c.newUsers : 0),
  },
  {
    mode: "adjustedConv",
    label: "Adj.",
    title: "Adjusted Conv: Total Conv minus trials from that day's new users that didn't convert",
    value: (c) => (c.newUsers > 0 ? c.adjustedConv / c.newUsers : 0),
  },
];

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buildDomain(entries: OptimizationLogEntry[]): { start: Date; end: Date; ticks: Date[] } {
  const today = new Date();
  const defaultStart = new Date(today.getTime() - DEFAULT_DOMAIN_DAYS * DAY_MS);

  const starts = entries.map((e) => new Date(e.startDate).getTime());
  const ends = entries.map((e) => new Date(e.endDate ?? today).getTime());

  const earliest = starts.length ? Math.min(...starts, defaultStart.getTime()) : defaultStart.getTime();
  const latest = Math.max(today.getTime(), ...ends);

  const start = new Date(earliest);
  const end = new Date(latest + DOMAIN_PADDING_DAYS * DAY_MS);

  const spanDays = (end.getTime() - start.getTime()) / DAY_MS;
  const stepDays = spanDays > 150 ? 30 : spanDays > 60 ? 14 : 7;

  const ticks: Date[] = [];
  for (let t = start.getTime(); t <= end.getTime(); t += stepDays * DAY_MS) {
    ticks.push(new Date(t));
  }

  return { start, end, ticks };
}

function pct(date: Date, domainStart: Date, domainEnd: Date): number {
  const total = domainEnd.getTime() - domainStart.getTime();

  if (total <= 0) return 0;

  const value = ((date.getTime() - domainStart.getTime()) / total) * 100;

  return Math.min(100, Math.max(0, value));
}

interface EditorState {
  id: string | null;
  lane: OptimizationLogLane;
  label: string;
  notes: string;
  countries: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

function parseCountriesInput(value: string): string[] {
  return [...new Set(value.split(",").map((c) => c.trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))];
}

function combineDateTime(dateStr: string, timeStr: string): string {
  return `${dateStr}T${timeStr}:00.000Z`;
}

function splitTime(iso: string): string {
  const time = iso.slice(11, 16);

  return time === "00:00" ? "" : time;
}

function fmtEntryDate(iso: string): string {
  const time = splitTime(iso);

  return time ? `${fmtShortDate(iso)} ${time}` : fmtShortDate(iso);
}

interface Props {
  bundleId: string;
  entries: OptimizationLogEntry[];
  onEntriesChange: (entries: OptimizationLogEntry[]) => void;
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

export default function OptimizationLogTimeline({ bundleId, entries, onEntriesChange, addToast }: Props) {
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [trialBarMode, setTrialBarMode] = useState<TrialBarMode>("trials");
  const [countryFilter, setCountryFilter] = useState("");
  const [countryFilterOpen, setCountryFilterOpen] = useState(false);
  const [paneRect, setPaneRect] = useState<{ top: number; left: number; right: number; bottom: number } | null>(null);
  const [pixelsPerDay, setPixelsPerDay] = useState<number | null>(null);
  const [addingLane, setAddingLane] = useState(false);
  const [newLaneLabel, setNewLaneLabel] = useState("");
  const [savingLane, setSavingLane] = useState(false);
  const isDark = useDarkMode();
  const countryFilterRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const { data: lanesData, refetch: refetchLanes } = useApi<{ lanes: OptimizationLogLaneConfig[] }>(
    `/posthog/optimization-log/lanes?bundleId=${encodeURIComponent(bundleId)}`,
    [bundleId],
  );

  const lanes = lanesData?.lanes ?? [];

  useClickOutside(
    countryFilterRef,
    useCallback(() => setCountryFilterOpen(false), []),
  );

  useLayoutEffect(() => {
    if (!fullscreen) return;

    const measure = () => {
      const main = document.querySelector("main");

      if (!main) return;

      const rect = main.getBoundingClientRect();

      setPaneRect({
        top: rect.top,
        left: rect.left,
        right: window.innerWidth - rect.right,
        bottom: window.innerHeight - rect.bottom,
      });
    };

    measure();
    window.addEventListener("resize", measure);

    return () => window.removeEventListener("resize", measure);
  }, [fullscreen]);

  const { start: domainStart, end: domainEnd, ticks } = useMemo(() => buildDomain(entries), [entries]);
  const domainStartIso = toIsoDate(domainStart);
  const domainEndIso = toIsoDate(domainEnd);
  const totalDomainDays = (domainEnd.getTime() - domainStart.getTime()) / DAY_MS;

  useLayoutEffect(() => {
    if (!fullscreen) setPixelsPerDay(null);
  }, [fullscreen]);

  useLayoutEffect(() => {
    if (!fullscreen || pixelsPerDay !== null) return;

    const el = scrollContainerRef.current;

    if (!el) return;

    const availableWidth = el.clientWidth - LABEL_COL_WIDTH;
    const fit = availableWidth / totalDomainDays;

    setPixelsPerDay(Math.min(MAX_PX_PER_DAY, Math.max(MIN_PX_PER_DAY, fit)));
  }, [fullscreen, pixelsPerDay, totalDomainDays]);

  useEffect(() => {
    if (!fullscreen || pixelsPerDay === null) return;

    const el = scrollContainerRef.current;

    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      e.preventDefault();

      const rect = el.getBoundingClientRect();
      const cursorViewportX = e.clientX - rect.left;
      const trackX = cursorViewportX + el.scrollLeft - LABEL_COL_WIDTH;
      const dayAtCursor = trackX / pixelsPerDay;

      const clampedDeltaY = Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, e.deltaY));
      const zoomFactor = Math.exp(-clampedDeltaY * ZOOM_SENSITIVITY);
      const nextPixelsPerDay = Math.min(MAX_PX_PER_DAY, Math.max(MIN_PX_PER_DAY, pixelsPerDay * zoomFactor));

      setPixelsPerDay(nextPixelsPerDay);

      requestAnimationFrame(() => {
        el.scrollLeft = dayAtCursor * nextPixelsPerDay + LABEL_COL_WIDTH - cursorViewportX;
      });
    };

    el.addEventListener("wheel", handleWheel, { passive: false });

    return () => el.removeEventListener("wheel", handleWheel);
  }, [fullscreen, pixelsPerDay]);

  const zoomActive = fullscreen && pixelsPerDay !== null;
  const trackWidthPx = zoomActive ? totalDomainDays * pixelsPerDay! : null;

  function leftStyle(date: Date): string {
    if (zoomActive) {
      const days = (date.getTime() - domainStart.getTime()) / DAY_MS;

      return `${days * pixelsPerDay!}px`;
    }

    return `${pct(date, domainStart, domainEnd)}%`;
  }

  function spanStyle(start: Date, end: Date, minPx: number): { left: string; width: string } {
    if (zoomActive) {
      const leftDays = (start.getTime() - domainStart.getTime()) / DAY_MS;
      const widthDays = (end.getTime() - start.getTime()) / DAY_MS;

      return { left: `${leftDays * pixelsPerDay!}px`, width: `${Math.max(widthDays * pixelsPerDay!, minPx)}px` };
    }

    const leftPct = pct(start, domainStart, domainEnd);
    const rightPct = pct(end, domainStart, domainEnd);

    return { left: `${leftPct}%`, width: `${Math.max(rightPct - leftPct, 1.5)}%` };
  }

  const todayLeft = leftStyle(new Date());

  const { data: trialData } = useApi<{ counts: OptimizationLogTrialCount[] }>(
    `/posthog/optimization-log/trial-counts?bundleId=${encodeURIComponent(bundleId)}&start=${domainStartIso}&end=${domainEndIso}${
      countryFilter ? `&country=${countryFilter}` : ""
    }`,
    [bundleId, domainStartIso, domainEndIso, countryFilter],
  );

  const trialCounts = trialData?.counts ?? [];
  const activeBarMode = TRIAL_BAR_MODES.find((m) => m.mode === trialBarMode)!;
  const barValues = trialCounts.map(activeBarMode.value);
  const maxTrialCount = (barValues.length ? Math.max(...barValues) : 0) || 1;
  const dayWidthStyle = zoomActive
    ? `${pixelsPerDay! * 0.7}px`
    : `${Math.max((DAY_MS / (domainEnd.getTime() - domainStart.getTime())) * 100 * 0.7, 0.3)}%`;

  const allCountries = useMemo(
    () => [...new Set(entries.flatMap((e) => e.countries))].sort(),
    [entries],
  );

  const visibleEntries = useMemo(
    () =>
      countryFilter
        ? entries.filter((e) => e.countries.length === 0 || e.countries.includes(countryFilter))
        : entries,
    [entries, countryFilter],
  );

  const entriesByLane = useMemo(() => {
    const map = new Map<OptimizationLogLane, OptimizationLogEntry[]>();

    for (const laneCfg of lanes) {
      map.set(
        laneCfg.key,
        visibleEntries
          .filter((e) => e.lane === laneCfg.key)
          .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()),
      );
    }

    return map;
  }, [visibleEntries, lanes]);

  const saveNewLane = async () => {
    if (!newLaneLabel.trim()) return;

    setSavingLane(true);

    try {
      await apiPost("/posthog/optimization-log/lanes", { bundleId, label: newLaneLabel.trim() });
      refetchLanes();
      setNewLaneLabel("");
      setAddingLane(false);
    } catch (err: any) {
      addToast(err.message ?? "Failed to add lane", "error");
    } finally {
      setSavingLane(false);
    }
  };

  const openAdd = (lane: OptimizationLogLane) => {
    setEditor({
      id: null,
      lane,
      label: "",
      notes: "",
      countries: "",
      startDate: toIsoDate(new Date()),
      startTime: "",
      endDate: "",
      endTime: "",
    });
  };

  const openEdit = (entry: OptimizationLogEntry) => {
    setEditor({
      id: entry.id,
      lane: entry.lane,
      label: entry.label,
      notes: entry.notes ?? "",
      countries: entry.countries.join(", "),
      startDate: entry.startDate.slice(0, 10),
      startTime: splitTime(entry.startDate),
      endDate: entry.endDate ? entry.endDate.slice(0, 10) : "",
      endTime: entry.endDate ? splitTime(entry.endDate) : "",
    });
  };

  const saveEditor = async () => {
    if (!editor) return;

    if (!editor.label.trim()) {
      addToast("Label is required", "error");

      return;
    }

    if (!editor.startDate) {
      addToast("Start date is required", "error");

      return;
    }

    setSaving(true);

    try {
      const payload = {
        bundleId,
        lane: editor.lane,
        label: editor.label.trim(),
        notes: editor.notes.trim() || null,
        countries: parseCountriesInput(editor.countries),
        startDate: editor.startTime ? combineDateTime(editor.startDate, editor.startTime) : editor.startDate,
        endDate: editor.endDate
          ? editor.endTime
            ? combineDateTime(editor.endDate, editor.endTime)
            : editor.endDate
          : null,
      };

      if (editor.id) {
        const { entry } = await apiPut<{ entry: OptimizationLogEntry }>(`/posthog/optimization-log/${editor.id}`, payload);

        onEntriesChange(entries.map((e) => (e.id === entry.id ? entry : e)));
      } else {
        const { entry } = await apiPost<{ entry: OptimizationLogEntry }>("/posthog/optimization-log", payload);

        onEntriesChange([...entries, entry]);
      }

      setEditor(null);
    } catch (err: any) {
      addToast(err.message ?? "Failed to save entry", "error");
    } finally {
      setSaving(false);
    }
  };

  const deleteEditorEntry = async () => {
    if (!editor?.id) return;

    setSaving(true);

    try {
      await apiDelete(`/posthog/optimization-log/${editor.id}`, { bundleId });
      onEntriesChange(entries.filter((e) => e.id !== editor.id));
      setEditor(null);
    } catch (err: any) {
      addToast(err.message ?? "Failed to delete entry", "error");
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <div className="px-5 py-4 border-b border-[#f3f4f6] dark:border-[#2a2f3d] flex items-center justify-between gap-3">
      <div>
        <div className={`text-[16px] font-semibold ${textPrimary}`}>Change Log</div>
        <p className={`text-[12px] ${textMuted} mt-0.5`}>Preis, Ads, PostHog und Paywall-Design-Änderungen im zeitlichen Verlauf.</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {allCountries.length > 0 && (
          <div ref={countryFilterRef} className="relative">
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
              <ChevronDown className={`w-3.5 h-3.5 ${textMuted} transition-transform ${countryFilterOpen ? "rotate-180" : ""}`} />
            </button>
            {countryFilterOpen && (
              <div
                className={`absolute right-0 top-full mt-1.5 z-50 bg-white dark:bg-[#1c2028] border ${borderDefault} rounded-xl shadow-lg py-1 min-w-[180px] max-h-[280px] overflow-auto`}
              >
                <button
                  onClick={() => {
                    setCountryFilter("");
                    setCountryFilterOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 text-[12px] ${textPrimary} hover:bg-[#fafbfc] dark:hover:bg-[#252b38] transition-colors text-left ${
                    countryFilter === "" ? "font-semibold" : ""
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
        <button
          type="button"
          onClick={() => setFullscreen((f) => !f)}
          className={`${textMuted} hover:${textPrimary} shrink-0 p-1.5 rounded-lg hover:bg-[#f3f4f6] dark:hover:bg-[#252b38]`}
          title={fullscreen ? "Exit full screen" : "Full screen"}
        >
          {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );

  const body = (
    <>
      <div ref={scrollContainerRef} className="px-5 py-4 overflow-x-auto">
        <div
          className={zoomActive ? "" : fullscreen ? "min-w-[900px]" : "min-w-[700px]"}
          style={zoomActive ? { width: LABEL_COL_WIDTH + trackWidthPx! } : undefined}
        >
          <div className="flex items-center border-b border-[#f3f4f6] dark:border-[#2a2f3d]">
            <div
              className={`shrink-0 self-stretch grid grid-cols-2 gap-1 ${zoomActive ? "sticky left-0 z-10 bg-white dark:bg-[#0f1117]" : ""}`}
              style={{ width: LABEL_COL_WIDTH }}
            >
              {TRIAL_BAR_MODES.map((m) => (
                <button
                  key={m.mode}
                  type="button"
                  onClick={() => setTrialBarMode(m.mode)}
                  title={m.title}
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-medium transition-colors ${
                    trialBarMode === m.mode
                      ? `bg-[#f3f4f6] dark:bg-[#252b38] ${textPrimary}`
                      : `${textMuted} hover:${textPrimary}`
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="relative flex-1 h-14">
              <div
                className="absolute top-0 bottom-0 w-px bg-[#e5e7eb] dark:bg-[#2a2f3d]"
                style={{ left: todayLeft }}
              />
              {trialCounts.map((c) => {
                const count = activeBarMode.value(c);
                const heightPct = (count / maxTrialCount) * 100;

                if (count <= 0) return null;

                const isRate = trialBarMode === "totalConv" || trialBarMode === "adjustedConv";
                const countLabel = isRate ? `${(count * 100).toFixed(0)}%` : `${count}`;

                return (
                  <div
                    key={c.date}
                    title={`${fmtShortDate(c.date)}: ${countLabel} — ${c.trials} trial(s), ${c.lifetimes} lifetime(s), ${c.subscriptions} subscription(s), ${c.newUsers} new user(s), ${c.totalConv} total conv, ${c.adjustedConv} adjusted conv`}
                    className="absolute bottom-1 rounded-t-[2px]"
                    style={{
                      left: leftStyle(new Date(c.date)),
                      width: dayWidthStyle,
                      height: `${Math.max(heightPct, 4)}%`,
                      backgroundColor: isDark ? "#5c6478" : "#9ca3af",
                    }}
                  />
                );
              })}
            </div>
          </div>

          {lanes.map((laneCfg) => {
            const laneEntries = entriesByLane.get(laneCfg.key) ?? [];

            return (
              <div key={laneCfg.key} className="flex items-center border-b border-[#f3f4f6] dark:border-[#2a2f3d] last:border-b-0">
                <div
                  className={`shrink-0 self-stretch flex items-center justify-between gap-1 pr-3 text-[12px] font-medium ${textSecondary} ${
                    zoomActive ? "sticky left-0 z-10 bg-white dark:bg-[#0f1117]" : ""
                  }`}
                  style={{ width: LABEL_COL_WIDTH }}
                >
                  <span>{laneCfg.label}</span>
                  <button
                    type="button"
                    onClick={() => openAdd(laneCfg.key)}
                    className={`${textMuted} hover:${textPrimary} shrink-0`}
                    title={`Add ${laneCfg.label} entry`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="relative flex-1 h-14">
                  <div
                    className="absolute top-0 bottom-0 w-px bg-[#e5e7eb] dark:bg-[#2a2f3d]"
                    style={{ left: todayLeft }}
                  />
                  {laneEntries.map((entry, index) => {
                    const { left, width } = spanStyle(
                      new Date(entry.startDate),
                      new Date(entry.endDate ?? new Date()),
                      18,
                    );
                    const base = isDark ? laneCfg.darkColor : laneCfg.color;
                    const color = index % 2 === 1 ? `${base}99` : base;

                    const countryLabel = entry.countries.length > 0 ? entry.countries.join(", ") : "alle Länder";

                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => openEdit(entry)}
                        title={`${entry.label} (${countryLabel})\n${fmtEntryDate(entry.startDate)} – ${
                          entry.endDate ? fmtEntryDate(entry.endDate) : "laufend"
                        }`}
                        className={`absolute top-1/2 -translate-y-1/2 h-7 rounded-full px-2.5 text-[11px] font-medium overflow-hidden hover:brightness-95 transition-[filter] flex items-center gap-1 ${
                          laneCfg.darkText ? "text-[#1a1310]" : "text-white"
                        }`}
                        style={{ left, width, backgroundColor: color }}
                      >
                        {entry.countries.length > 0 && (
                          <span className="flex items-center -space-x-1 shrink-0">
                            {entry.countries.slice(0, 3).map((code) => (
                              <img
                                key={code}
                                src={`/country-flags/${code.toLowerCase()}.svg`}
                                alt={code}
                                className="w-3.5 h-2.5 rounded-[2px] ring-1 ring-white/70 object-cover"
                              />
                            ))}
                            {entry.countries.length > 3 && (
                              <span className="text-[9px] opacity-80 pl-1">+{entry.countries.length - 3}</span>
                            )}
                          </span>
                        )}
                        <span className="truncate">{entry.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="flex items-center border-b border-[#f3f4f6] dark:border-[#2a2f3d] last:border-b-0">
            <div
              className={`shrink-0 self-stretch flex items-center gap-1 pr-3 text-[12px] font-medium ${textMuted} ${
                zoomActive ? "sticky left-0 z-10 bg-white dark:bg-[#0f1117]" : ""
              }`}
              style={{ width: LABEL_COL_WIDTH }}
            >
              {addingLane ? (
                <input
                  type="text"
                  autoFocus
                  value={newLaneLabel}
                  onChange={(e) => setNewLaneLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveNewLane();
                    if (e.key === "Escape") {
                      setAddingLane(false);
                      setNewLaneLabel("");
                    }
                  }}
                  onBlur={() => {
                    if (savingLane) return;

                    if (newLaneLabel.trim()) saveNewLane();
                    else setAddingLane(false);
                  }}
                  placeholder="Neuer Bereich"
                  disabled={savingLane}
                  className={`${inputCls} h-7 !py-0.5 text-[12px] w-full`}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingLane(true)}
                  className={`flex items-center gap-1 hover:${textPrimary}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Bereich
                </button>
              )}
            </div>
            <div className="relative flex-1 h-8" />
          </div>

          <div className="flex items-center pt-2">
            <div
              className={`shrink-0 self-stretch ${zoomActive ? "sticky left-0 z-10 bg-white dark:bg-[#0f1117]" : ""}`}
              style={{ width: LABEL_COL_WIDTH }}
            />
            <div className="relative flex-1 h-5">
              {ticks.map((tick) => (
                <span
                  key={tick.getTime()}
                  className={`absolute -translate-x-1/2 text-[11px] ${textMuted}`}
                  style={{ left: leftStyle(tick) }}
                >
                  {fmtShortDate(tick.toISOString())}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {editor && (
        <div
          className={`mx-5 mb-4 p-3 rounded-xl border ${borderDefault} bg-[#fafbfc] dark:bg-[#20242e] flex flex-wrap items-center gap-2`}
        >
          <span className={`text-[12px] font-semibold ${textSecondary}`}>
            {lanes.find((l) => l.key === editor.lane)?.label}
          </span>
          <input
            type="text"
            value={editor.label}
            onChange={(e) => setEditor({ ...editor, label: e.target.value })}
            placeholder="z.B. Hard Paywall"
            className={`${inputCls} h-8 !py-1 text-[13px] w-56`}
          />
          <textarea
            value={editor.notes}
            onChange={(e) => setEditor({ ...editor, notes: e.target.value })}
            placeholder="Notizen (nur beim Öffnen des Eintrags sichtbar)"
            rows={2}
            className={`${inputCls} w-full !py-1.5 text-[12px] resize-y`}
          />
          <input
            type="text"
            value={editor.countries}
            onChange={(e) => setEditor({ ...editor, countries: e.target.value })}
            placeholder="DE, US (leer = alle Länder)"
            spellCheck={false}
            className={`${inputCls} h-8 !py-1 text-[12px] w-48`}
          />
          <input
            type="date"
            value={editor.startDate}
            onChange={(e) => setEditor({ ...editor, startDate: e.target.value })}
            className={`${inputCls} h-8 !py-1 text-[12px] w-auto`}
          />
          <input
            type="time"
            value={editor.startTime}
            onChange={(e) => setEditor({ ...editor, startTime: e.target.value })}
            title="Uhrzeit (optional)"
            className={`${inputCls} h-8 !py-1 text-[12px] w-auto`}
          />
          <span className={`text-[12px] ${textMuted}`}>–</span>
          <input
            type="date"
            value={editor.endDate}
            onChange={(e) => setEditor({ ...editor, endDate: e.target.value })}
            placeholder="laufend"
            className={`${inputCls} h-8 !py-1 text-[12px] w-auto`}
          />
          <input
            type="time"
            value={editor.endTime}
            onChange={(e) => setEditor({ ...editor, endTime: e.target.value })}
            title="Uhrzeit (optional)"
            disabled={!editor.endDate}
            className={`${inputCls} h-8 !py-1 text-[12px] w-auto disabled:opacity-40`}
          />
          <button onClick={saveEditor} disabled={saving} className={btnPrimSm}>
            {editor.id ? "Save" : "Add"}
          </button>
          {editor.id && (
            <button onClick={deleteEditorEntry} disabled={saving} className={btnSecSm}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button onClick={() => setEditor(null)} disabled={saving} className={btnSecSm}>
            Cancel
          </button>
        </div>
      )}
    </>
  );

  if (fullscreen) {
    return createPortal(
      <div
        className="fixed z-40 bg-white dark:bg-[#0f1117] flex flex-col"
        style={paneRect ? paneRect : { inset: 0 }}
      >
        {header}
        <div className="flex-1 overflow-auto">{body}</div>
      </div>,
      document.body,
    );
  }

  return (
    <div
      className={`bg-white dark:bg-[#1c2028] border ${borderDefault} rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.2)] mb-5`}
    >
      {header}
      {body}
    </div>
  );
}
