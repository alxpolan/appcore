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

  const colorForValue = (value: number): string => {
    if (value <= 0) return isDark ? EMPTY_DARK : EMPTY_LIGHT;

    const t = Math.sqrt(value / maxPayingUsers);

    return mixColor(lo, hi, t);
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
                const value = row?.payingUsers ?? 0;

                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    fill={colorForValue(value)}
                    stroke={isDark ? "#0f1117" : "#ffffff"}
                    strokeWidth={0.5}
                    className="outline-none transition-[filter] hover:brightness-90 cursor-default"
                    onMouseEnter={(e) =>
                      setHover({
                        x: e.clientX,
                        y: e.clientY,
                        country: row ? countryName(row.country) : (geo.properties?.name ?? "Unknown"),
                        payingUsers: value,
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
              {fmtNumber(hover.payingUsers)} paying user{hover.payingUsers === 1 ? "" : "s"}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 mt-2 text-[11px]">
          <span className={textMuted}>0</span>
          <div className="flex-1 h-2 rounded-full" style={{ background: `linear-gradient(to right, ${lo}, ${hi})` }} />
          <span className={textMuted}>{fmtNumber(maxPayingUsers)}</span>
        </div>
      </div>
    </div>
  );
}
