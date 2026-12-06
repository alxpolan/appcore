import { useMemo, useState } from "react";
import { ComposableMap, Geographies, Geography } from "react-simple-maps";
import * as isoCountries from "i18n-iso-countries";
import { useDarkMode } from "../../hooks/useDarkMode";
import { borderDefault, textMuted, textPrimary } from "../../styles";
import { countryName, fmtNumber } from "../../utils/formatters";
import type { PayingUsersByCountry } from "../../types";

const GEO_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

const SEQ_LIGHT: [string, string] = ["#cde2fb", "#0d366b"];
const SEQ_DARK: [string, string] = ["#104281", "#86b6ef"];
const EMPTY_LIGHT = "#f3f4f6";
const EMPTY_DARK = "#20242e";
const TRIAL_ONLY_LIGHT = "#eda100";
const TRIAL_ONLY_DARK = "#c98500";

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);

  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixColor(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);

  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bch = Math.round(ab + (bb - ab) * t);

  return `rgb(${r}, ${g}, ${bch})`;
}

interface HoverState {
  x: number;
  y: number;
  country: string;
  payingUsers: number;
  hadTrial: boolean;
}

interface Props {
  data: PayingUsersByCountry[];
}

export default function PayingUsersMap({ data }: Props) {
  const isDark = useDarkMode();
  const [hover, setHover] = useState<HoverState | null>(null);

  const dataByNumericId = useMemo(() => {
    const map = new Map<string, PayingUsersByCountry>();

    for (const row of data) {
      const numeric = isoCountries.alpha2ToNumeric(row.country);

      if (!numeric) continue;

      map.set(String(Number(numeric)), row);
    }

    return map;
  }, [data]);

  const maxPayingUsers = Math.max(1, ...data.map((d) => d.payingUsers));
  const [lo, hi] = isDark ? SEQ_DARK : SEQ_LIGHT;

  const colorForRow = (row: PayingUsersByCountry | undefined): string => {
    const payingUsers = row?.payingUsers ?? 0;

    if (payingUsers > 0) {
      const t = Math.sqrt(payingUsers / maxPayingUsers);

      return mixColor(lo, hi, t);
    }

    if (row?.hadTrial) return isDark ? TRIAL_ONLY_DARK : TRIAL_ONLY_LIGHT;

    return isDark ? EMPTY_DARK : EMPTY_LIGHT;
  };

  return (
    <div
      className={`bg-white dark:bg-[#1c2028] border ${borderDefault} rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.2)] mb-5`}
    >
      <div className="px-5 py-4 border-b border-[#f3f4f6] dark:border-[#2a2f3d]">
        <div className={`text-[16px] font-semibold ${textPrimary}`}>Paying Users by Country</div>
      </div>

      <div className="relative px-5 py-4">
        <ComposableMap projectionConfig={{ scale: 140 }} style={{ width: "100%", height: "auto" }}>
          <Geographies geography={GEO_URL}>
            {({ geographies }) =>
              geographies.map((geo) => {
                const row = dataByNumericId.get(String(geo.id));

                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    fill={colorForRow(row)}
                    stroke={isDark ? "#0f1117" : "#ffffff"}
                    strokeWidth={0.5}
                    className="outline-none transition-[filter] hover:brightness-90 cursor-default"
                    onMouseEnter={(e) =>
                      setHover({
                        x: e.clientX,
                        y: e.clientY,
                        country: row ? countryName(row.country) : (geo.properties?.name ?? "Unknown"),
                        payingUsers: row?.payingUsers ?? 0,
                        hadTrial: row?.hadTrial ?? false,
                      })
                    }
                    onMouseMove={(e) => setHover((h) => (h ? { ...h, x: e.clientX, y: e.clientY } : h))}
                    onMouseLeave={() => setHover(null)}
                  />
                );
              })
            }
          </Geographies>
        </ComposableMap>

        {hover && (
          <div
            className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg bg-[#1a1a1a] text-white text-[12px] shadow-lg"
            style={{ left: hover.x + 12, top: hover.y + 12 }}
          >
            <div className="font-semibold">{hover.country}</div>
            <div className="text-white/70">
              {hover.payingUsers > 0
                ? `${fmtNumber(hover.payingUsers)} paying user${hover.payingUsers === 1 ? "" : "s"}`
                : hover.hadTrial
                  ? "Trial started, never converted"
                  : "No activity"}
            </div>
          </div>
        )}

        <div className="flex items-center gap-4 mt-2 text-[11px]">
          <div className="flex items-center gap-2 flex-1">
            <span className={textMuted}>0</span>
            <div
              className="flex-1 h-2 rounded-full"
              style={{ background: `linear-gradient(to right, ${lo}, ${hi})` }}
            />
            <span className={textMuted}>{fmtNumber(maxPayingUsers)}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: isDark ? TRIAL_ONLY_DARK : TRIAL_ONLY_LIGHT }}
            />
            <span className={textMuted}>Trial, never paid</span>
          </div>
        </div>
      </div>
    </div>
  );
}
