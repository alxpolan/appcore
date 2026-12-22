import { useEffect, useMemo, useState } from "react";
import { Globe } from "lucide-react";
import { authHeaders } from "../../hooks/useApi";
import { btnPrimary, btnSecSm, cardCls, inputCls, textMuted, textPrimary, textSecondary } from "../../styles";
import { territoryFlagSrc, territoryName } from "../../utils/territoryFlags";
import type { AppAvailability } from "./AppPricing";

interface Props {
  bundleId: string;
  availability: AppAvailability | null;
  territories: string[];
  onSaved: (availability: AppAvailability) => void;
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

function statusLabel(statuses: string[]): string | null {
  if (statuses.includes("AVAILABLE")) return null;

  const first = statuses[0];

  if (!first) return null;

  return first.toLowerCase().replace(/_/g, " ");
}

export default function AppAvailabilityCard({ bundleId, availability, territories, onSaved, addToast }: Props) {
  const initial = useMemo(
    () => new Set(availability ? availability.territories.filter((t) => t.available).map((t) => t.territory) : []),
    [availability],
  );
  const [selected, setSelected] = useState<Set<string>>(initial);
  const [filter, setFilter] = useState("");
  const [availableInNew, setAvailableInNew] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected(new Set(initial));
  }, [initial]);

  const statusByTerritory = useMemo(
    () => new Map((availability?.territories ?? []).map((t) => [t.territory, statusLabel(t.contentStatuses)])),
    [availability],
  );

  const sorted = useMemo(
    () => [...territories].sort((a, b) => territoryName(a).localeCompare(territoryName(b))),
    [territories],
  );

  const query = filter.trim().toLowerCase();
  const visible = query
    ? sorted.filter((t) => t.toLowerCase().includes(query) || territoryName(t).toLowerCase().includes(query))
    : sorted;

  const added = [...selected].filter((t) => !initial.has(t)).length;
  const removed = [...initial].filter((t) => !selected.has(t)).length;
  const dirty = added > 0 || removed > 0 || (!availability && selected.size > 0);

  const toggle = (territory: string) => {
    setSelected((prev) => {
      const next = new Set(prev);

      if (next.has(territory)) {
        next.delete(territory);
      } else {
        next.add(territory);
      }

      return next;
    });
  };

  const setVisible = (on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);

      visible.forEach((t) => (on ? next.add(t) : next.delete(t)));

      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/asc/app-pricing/availability", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ bundleId, territories: [...selected], availableInNewTerritories: availableInNew }),
      });
      const json = await res.json();

      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

      onSaved(json as AppAvailability);
      addToast(`Availability saved: ${selected.size} countries`, "success");
    } catch (err: any) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={cardCls}>
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 className={`text-[15px] font-semibold ${textPrimary} flex items-center gap-2`}>
            <Globe className="w-4 h-4 text-[#595DD2]" /> Availability
          </h2>
          <p className={`text-[13px] ${textSecondary} mt-1`}>
            {availability
              ? `Available in ${initial.size} of ${territories.length} countries and regions.`
              : "No availability set yet. Pick the countries and save to set it up."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {dirty && (
            <span className={`text-[12px] ${textSecondary}`}>
              {added > 0 && `+${added}`} {removed > 0 && `-${removed}`}
            </span>
          )}
          <button onClick={() => setSelected(new Set(initial))} disabled={!dirty || saving} className={btnSecSm}>
            Reset
          </button>
          <button onClick={save} disabled={!dirty || saving || selected.size === 0} className={btnPrimary}>
            {saving ? "Saving…" : "Save availability"}
          </button>
        </div>
      </div>

      {!availability && (
        <label className={`flex items-center gap-2 text-[13px] ${textSecondary} mb-3`}>
          <input type="checkbox" checked={availableInNew} onChange={(e) => setAvailableInNew(e.target.checked)} />
          Also make the app available in countries Apple adds in the future
        </label>
      )}

      <div className="flex items-center gap-2 mb-3">
        <input
          className={`${inputCls} max-w-[280px]`}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter countries"
        />
        <button onClick={() => setVisible(true)} className={btnSecSm}>
          Select {query ? "shown" : "all"}
        </button>
        <button onClick={() => setVisible(false)} className={btnSecSm}>
          Deselect {query ? "shown" : "all"}
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-1 max-h-[420px] overflow-y-auto pr-1">
        {visible.map((territory) => {
          const flag = territoryFlagSrc(territory);
          const status = selected.has(territory) && initial.has(territory) ? statusByTerritory.get(territory) : null;

          return (
            <label
              key={territory}
              className="flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-[#fafbfc] dark:hover:bg-[#252b38] cursor-pointer"
            >
              <input type="checkbox" checked={selected.has(territory)} onChange={() => toggle(territory)} />
              {flag && <img src={flag} alt="" className="w-4 h-3 rounded-[2px] object-cover" />}
              <span className={`text-[13px] ${textPrimary} truncate`}>{territoryName(territory)}</span>
              {status && <span className={`text-[11px] ${textMuted} truncate`}>{status}</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}
