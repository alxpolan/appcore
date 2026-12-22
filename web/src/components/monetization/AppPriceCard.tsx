import { useCallback, useEffect, useMemo, useState } from "react";
import { DollarSign, Undo2 } from "lucide-react";
import { authHeaders } from "../../hooks/useApi";
import {
  TD,
  TH,
  btnPrimary,
  btnSecSm,
  cardCls,
  inputCls,
  textMuted,
  textPrimary,
  textSecondary,
} from "../../styles";
import { territoryFlagSrc, territoryName } from "../../utils/territoryFlags";
import { formatAppPrice } from "./AppPricing";
import type { AppPriceOverview, AppPricePoint, TerritoryAppPrice } from "./AppPricing";

const DEFAULT_BASE_TERRITORY = "USA";

interface Props {
  bundleId: string;
  overview: AppPriceOverview | null;
  onSaved: (overview: AppPriceOverview) => void;
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

interface PriceRow {
  territory: string;
  current: TerritoryAppPrice | null;
  next: AppPricePoint | null;
  nextManual: boolean;
  changed: boolean;
}

function initialDraft(overview: AppPriceOverview | null): Map<string, AppPricePoint> {
  return new Map((overview?.prices ?? []).filter((p) => p.manual).map((p) => [p.territory, p]));
}

function PricePointSelect({
  points,
  value,
  onChange,
}: {
  points: AppPricePoint[] | undefined;
  value: string | undefined;
  onChange: (point: AppPricePoint) => void;
}) {
  if (!points) return <span className={`text-[12px] ${textMuted}`}>Loading prices…</span>;

  return (
    <select
      className={`${inputCls} !py-[6px] max-w-[200px]`}
      value={value ?? ""}
      onChange={(e) => {
        const point = points.find((p) => p.id === e.target.value);

        if (point) onChange(point);
      }}
    >
      {!value && <option value="">Choose a price</option>}
      {points.map((p) => (
        <option key={p.id} value={p.id}>
          {formatAppPrice(p)}
        </option>
      ))}
    </select>
  );
}

export default function AppPriceCard({ bundleId, overview, onSaved, addToast }: Props) {
  const baseTerritory = overview?.baseTerritory ?? DEFAULT_BASE_TERRITORY;
  const [draft, setDraft] = useState<Map<string, AppPricePoint>>(() => initialDraft(overview));
  const [pointsByTerritory, setPointsByTerritory] = useState<Record<string, AppPricePoint[]>>({});
  const [equalized, setEqualized] = useState<Map<string, AppPricePoint> | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(initialDraft(overview));
    setConfirming(false);
    setEditing(null);
  }, [overview]);

  const loadPoints = useCallback(
    async (territory: string) => {
      if (pointsByTerritory[territory]) return;

      try {
        const res = await fetch(
          `/api/asc/app-pricing/price-points?bundleId=${encodeURIComponent(bundleId)}&territory=${territory}`,
          { headers: authHeaders() },
        );
        const json = await res.json();

        if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

        setPointsByTerritory((prev) => ({ ...prev, [territory]: json }));
      } catch (err: any) {
        addToast(err.message, "error");
      }
    },
    [bundleId, pointsByTerritory],
  );

  useEffect(() => {
    loadPoints(baseTerritory);
  }, [baseTerritory]);

  const basePoint = draft.get(baseTerritory);

  useEffect(() => {
    if (!basePoint) {
      setEqualized(null);

      return;
    }

    let cancelled = false;

    setEqualized(null);
    fetch(`/api/asc/app-pricing/equalizations?pricePointId=${encodeURIComponent(basePoint.id)}`, {
      headers: authHeaders(),
    })
      .then(async (res) => {
        const json = await res.json();

        if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

        if (!cancelled) setEqualized(new Map((json as AppPricePoint[]).map((p) => [p.territory, p])));
      })
      .catch((err) => addToast(err.message, "error"));

    return () => {
      cancelled = true;
    };
  }, [basePoint?.id]);

  const rows = useMemo<PriceRow[]>(() => {
    const current = new Map((overview?.prices ?? []).map((p) => [p.territory, p]));
    const territories = new Set<string>([baseTerritory, ...current.keys(), ...(equalized?.keys() ?? [])]);

    return [...territories]
      .map((territory) => {
        const currentPrice = current.get(territory) ?? null;
        const manual = draft.get(territory);
        const next = manual ?? (equalized ? (equalized.get(territory) ?? null) : currentPrice);
        const nextManual = Boolean(manual);
        const changed = next?.id !== currentPrice?.id || nextManual !== (currentPrice?.manual ?? false);

        return { territory, current: currentPrice, next, nextManual, changed };
      })
      .sort((a, b) => {
        if (a.territory === baseTerritory) return -1;

        if (b.territory === baseTerritory) return 1;

        return territoryName(a.territory).localeCompare(territoryName(b.territory));
      });
  }, [overview, draft, equalized, baseTerritory]);

  const changedCount = rows.filter((r) => r.changed).length;
  const query = filter.trim().toLowerCase();
  const visibleRows = query
    ? rows.filter((r) => r.territory.toLowerCase().includes(query) || territoryName(r.territory).toLowerCase().includes(query))
    : rows;

  const setManual = (territory: string, point: AppPricePoint) => {
    setDraft((prev) => new Map(prev).set(territory, point));
    setConfirming(false);
  };

  const clearManual = (territory: string) => {
    setDraft((prev) => {
      const next = new Map(prev);

      next.delete(territory);

      return next;
    });
    setConfirming(false);
  };

  const startEdit = (territory: string) => {
    setEditing(territory);
    loadPoints(territory);
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/asc/app-pricing/prices", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          bundleId,
          baseTerritory,
          manualPrices: [...draft.values()].map((p) => ({ territory: p.territory, pricePointId: p.id })),
        }),
      });
      const json = await res.json();

      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

      onSaved(json as AppPriceOverview);
      addToast("App price saved", "success");
    } catch (err: any) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
      setConfirming(false);
    }
  };

  const currentBase = overview?.prices.find((p) => p.territory === baseTerritory) ?? null;
  const overrides = draft.size - (basePoint ? 1 : 0);

  return (
    <div className={cardCls}>
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 className={`text-[15px] font-semibold ${textPrimary} flex items-center gap-2`}>
            <DollarSign className="w-4 h-4 text-[#595DD2]" /> App Price
          </h2>
          <p className={`text-[13px] ${textSecondary} mt-1`}>
            {currentBase
              ? `Currently ${formatAppPrice(currentBase)} in ${territoryName(baseTerritory)}. Apple converts it to all other countries unless you set a price for a country yourself.`
              : "No price set yet. Pick a price for the base country; Apple converts it to all other countries."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {confirming ? (
            <>
              <span className={`text-[12px] ${textSecondary}`}>
                {changedCount} {changedCount === 1 ? "country changes" : "countries change"} in App Store Connect
              </span>
              <button onClick={() => setConfirming(false)} disabled={saving} className={btnSecSm}>
                Cancel
              </button>
              <button onClick={save} disabled={saving} className={btnPrimary}>
                {saving ? "Saving…" : "Confirm"}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setDraft(initialDraft(overview))}
                disabled={changedCount === 0}
                className={btnSecSm}
              >
                Reset
              </button>
              <button
                onClick={() => setConfirming(true)}
                disabled={changedCount === 0 || !basePoint || !equalized}
                className={btnPrimary}
              >
                Save price
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-4 mb-4">
        <div className="flex flex-col gap-1">
          <label className={`text-[11px] ${textSecondary} font-medium`}>
            Base price ({territoryName(baseTerritory)})
          </label>
          <PricePointSelect
            points={pointsByTerritory[baseTerritory]}
            value={basePoint?.id}
            onChange={(point) => setManual(baseTerritory, point)}
          />
        </div>
        <p className={`text-[12px] ${textMuted} pb-2`}>
          {overrides > 0 ? `${overrides} countries with their own price` : "All other countries follow the base price"}
        </p>
        <input
          className={`${inputCls} max-w-[240px] ml-auto`}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter countries"
        />
      </div>

      <div className="max-h-[520px] overflow-y-auto rounded-xl border border-[#f3f4f6] dark:border-[#2a2f3d]">
        <table className="w-full">
          <thead className="sticky top-0 bg-[#f3f4f6] dark:bg-[#1c2028]">
            <tr>
              <th className={TH}>Country</th>
              <th className={TH}>Price</th>
              <th className={TH}>Proceeds</th>
              <th className={TH}>Source</th>
              <th className={TH} />
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const flag = territoryFlagSrc(row.territory);
              const isBase = row.territory === baseTerritory;

              return (
                <tr key={row.territory} className={row.changed ? "bg-[#f5f5ff] dark:bg-[#23253f]" : undefined}>
                  <td className={`${TD} ${textPrimary}`}>
                    <span className="flex items-center gap-2">
                      {flag && <img src={flag} alt="" className="w-4 h-3 rounded-[2px] object-cover" />}
                      {territoryName(row.territory)}
                      <span className={`text-[11px] ${textMuted}`}>{row.territory}</span>
                    </span>
                  </td>
                  <td className={`${TD} ${textPrimary}`}>
                    {editing === row.territory && !isBase ? (
                      <PricePointSelect
                        points={pointsByTerritory[row.territory]}
                        value={draft.get(row.territory)?.id}
                        onChange={(point) => {
                          setManual(row.territory, point);
                          setEditing(null);
                        }}
                      />
                    ) : (
                      <span className="flex items-center gap-2">
                        {row.changed && row.current && (
                          <span className={`line-through ${textMuted}`}>{formatAppPrice(row.current)}</span>
                        )}
                        {row.next ? formatAppPrice(row.next) : <span className={textMuted}>…</span>}
                      </span>
                    )}
                  </td>
                  <td className={`${TD} ${textSecondary}`}>
                    {row.next ? formatAppPrice({ customerPrice: row.next.proceeds, currency: row.next.currency }) : "—"}
                  </td>
                  <td className={`${TD} ${textSecondary}`}>
                    {isBase ? "Base price" : row.nextManual ? "Own price" : "Converted by Apple"}
                  </td>
                  <td className={`${TD} text-right`}>
                    {!isBase && basePoint && row.nextManual && (
                      <button onClick={() => clearManual(row.territory)} className={btnSecSm}>
                        <Undo2 className="w-3 h-3" /> Use converted
                      </button>
                    )}
                    {!isBase && basePoint && !row.nextManual && editing !== row.territory && (
                      <button onClick={() => startEdit(row.territory)} className={btnSecSm}>
                        Set own price
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
