import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { authHeaders, getActiveBundleId } from "../../hooks/useApi";
import { btnSecondary, cardCls, pageTitle, textMuted, textSecondary } from "../../styles";
import AppAvailabilityCard from "./AppAvailabilityCard";
import AppPriceCard from "./AppPriceCard";

export interface AppPricePoint {
  id: string;
  territory: string;
  currency: string;
  customerPrice: string;
  proceeds: string;
}

export interface TerritoryAppPrice extends AppPricePoint {
  manual: boolean;
}

export interface AppPriceOverview {
  baseTerritory: string;
  prices: TerritoryAppPrice[];
}

export interface TerritoryAvailability {
  id: string;
  territory: string;
  available: boolean;
  releaseDate: string | null;
  contentStatuses: string[];
}

export interface AppAvailability {
  id: string;
  availableInNewTerritories: boolean;
  territories: TerritoryAvailability[];
}

interface AppPricingData {
  availability: AppAvailability | null;
  price: AppPriceOverview | null;
  territories: string[];
}

interface Props {
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

export function formatAppPrice(point: { customerPrice: string; currency: string }): string {
  const amount = Number(point.customerPrice);

  if (amount === 0) return "Free";

  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: point.currency }).format(amount);
  } catch {
    return `${point.customerPrice} ${point.currency}`;
  }
}

export default function MonetizationAppPricing({ addToast }: Props) {
  const [bundleId, setBundleId] = useState(getActiveBundleId());
  const [data, setData] = useState<AppPricingData | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    const activeBundleId = getActiveBundleId();

    setBundleId(activeBundleId);

    if (!activeBundleId) return;

    setLoading(true);
    try {
      const res = await fetch(`/api/asc/app-pricing?bundleId=${encodeURIComponent(activeBundleId)}`, {
        headers: authHeaders(),
      });
      const json = await res.json();

      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);

      setData(json);
    } catch (err: any) {
      addToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = () => {
      setData(null);
      load();
    };

    window.addEventListener("app-changed", handler);

    return () => window.removeEventListener("app-changed", handler);
  }, [load]);

  return (
    <div className="max-w-[1440px] mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className={pageTitle}>Price &amp; Availability</h1>
          <p className={`text-[13px] ${textSecondary} mt-1`}>
            The price of the app itself and the countries it is sold in, synced with App Store Connect.
          </p>
        </div>
        <button onClick={load} disabled={loading} className={btnSecondary}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {!bundleId && <div className={`${cardCls} text-sm ${textSecondary}`}>Select an app first.</div>}

      {bundleId && loading && !data && (
        <div className={`flex items-center justify-center py-16 gap-2 ${textMuted} text-sm`}>
          <div className="spinner" /> Loading from App Store Connect…
        </div>
      )}

      {bundleId && data && (
        <div className="flex flex-col gap-5">
          <AppPriceCard
            bundleId={bundleId}
            overview={data.price}
            onSaved={(price) => setData((prev) => (prev ? { ...prev, price } : prev))}
            addToast={addToast}
          />
          <AppAvailabilityCard
            bundleId={bundleId}
            availability={data.availability}
            territories={data.territories}
            onSaved={(availability) =>
              setData((prev) =>
                prev ? { ...prev, availability, territories: availability.territories.map((t) => t.territory) } : prev,
              )
            }
            addToast={addToast}
          />
        </div>
      )}
    </div>
  );
}
