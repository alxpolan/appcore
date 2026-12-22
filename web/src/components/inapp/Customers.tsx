import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Copy, Eye, EyeOff, RefreshCw } from "lucide-react";
import { apiGet } from "../../hooks/useApi";
import { TD, TH, btnSecSm, btnSecondary, cardCls, inputCls, pageTitle, textMuted, textPrimary, textSecondary } from "../../styles";
import { fmtMoney, fmtRelativeDateTime } from "../../utils/formatters";
import { territoryFlagSrc } from "../../utils/territoryFlags";
import { LIFECYCLE_ORDER, LifecycleBadge, lifecycleLabel, type CustomerLifecycle } from "./customerLifecycle";

interface CustomerRow {
  customerId: string;
  country: string | null;
  platform: string | null;
  appVersion: string | null;
  firstSeenAt: string | null;
  lifecycle: CustomerLifecycle;
  proceedsUsd: number;
  transactions: number;
  lastTransactionAt: string | null;
}

type CustomersResponse =
  | { available: false; reason: string }
  | {
      available: true;
      total: number;
      capped: boolean;
      counts: Record<CustomerLifecycle, number>;
      filteredTotal: number;
      page: number;
      pageSize: number;
      customers: CustomerRow[];
    };

interface Props {
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

function countryFlag(country: string | null) {
  if (!country) return null;

  const alpha3Flag = territoryFlagSrc(country);
  const src = alpha3Flag ?? `/country-flags/${country.toLowerCase()}.svg`;

  return <img src={src} alt={country} title={country} className="w-4 h-3 rounded-[2px] object-cover" />;
}

const ANONYMOUS_PREFIX = "$RCAnonymousID:";

function shortenId(id: string): string {
  if (id.length <= 12) return id;

  return `${id.slice(0, 4)}••••${id.slice(-4)}`;
}

function CustomerIdCell({
  customer,
  revealed,
  onCopy,
}: {
  customer: CustomerRow;
  revealed: boolean;
  onCopy: (id: string) => void;
}) {
  const anonymous = customer.customerId.startsWith(ANONYMOUS_PREFIX);
  const rawId = anonymous ? customer.customerId.slice(ANONYMOUS_PREFIX.length) : customer.customerId;

  return (
    <span className="flex items-center gap-2 min-w-0">
      <span className="w-5 shrink-0 flex justify-center">{countryFlag(customer.country)}</span>
      {anonymous && (
        <span className="px-1.5 py-0.5 rounded-md text-[11px] font-semibold tracking-wide bg-slate-100 text-slate-500 dark:bg-[#2a2f3d] dark:text-[#a6aec0] shrink-0">
          ANONYMOUS
        </span>
      )}
      <span className="font-mono text-[13px] text-[#595DD2] dark:text-[#8298ff] truncate" title={customer.customerId}>
        {revealed ? rawId : shortenId(rawId)}
      </span>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onCopy(customer.customerId);
        }}
        title="Copy app user ID"
        className={`opacity-0 group-hover:opacity-100 transition-opacity ${textMuted} hover:text-[#595DD2] shrink-0`}
      >
        <Copy className="w-3.5 h-3.5" />
      </button>
    </span>
  );
}

export default function Customers({ addToast }: Props) {
  const navigate = useNavigate();
  const [data, setData] = useState<CustomersResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [lifecycle, setLifecycle] = useState<CustomerLifecycle | null>(null);
  const [page, setPage] = useState(0);
  const [revealIds, setRevealIds] = useState(false);

  const copyId = (id: string) => {
    navigator.clipboard
      .writeText(id)
      .then(() => addToast("App user ID copied", "success"))
      .catch(() => addToast("Could not copy the app user ID", "error"));
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(
        await apiGet<CustomersResponse>("/customers", {
          search: appliedSearch || undefined,
          lifecycle: lifecycle ?? undefined,
          page,
        }),
      );
    } catch (err: any) {
      addToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, lifecycle, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = () => {
      setData(null);
      setPage(0);
      load();
    };

    window.addEventListener("app-changed", handler);

    return () => window.removeEventListener("app-changed", handler);
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(search.trim());
      setPage(0);
    }, 350);

    return () => clearTimeout(timer);
  }, [search]);

  const chipCls = (on: boolean) =>
    `px-3 py-1.5 rounded-xl text-[12px] font-medium border transition-colors ${
      on
        ? "border-[#595DD2] text-[#595DD2] bg-[#eef0fd] dark:bg-[#23253f]"
        : `border-[#eef0f3] dark:border-[#2a2f3d] ${textSecondary} hover:border-[#595DD2] hover:text-[#595DD2]`
    }`;

  return (
    <div className="max-w-[1440px] mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className={pageTitle}>Customers</h1>
          <p className={`text-[13px] ${textSecondary} mt-1`}>
            Every RevenueCat customer of this app, with their purchases and PostHog activity.
          </p>
        </div>
        <button onClick={load} disabled={loading} className={btnSecondary}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {data && !data.available && (
        <div className={`${cardCls} text-sm ${textSecondary}`}>
          Connect RevenueCat for this app under Integrations to see its customers.
        </div>
      )}

      {!data && loading && (
        <div className={`flex items-center justify-center py-16 gap-2 ${textMuted} text-sm`}>
          <div className="spinner" /> Loading customers…
        </div>
      )}

      {data && data.available && (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <button
              className={chipCls(lifecycle === null)}
              onClick={() => {
                setLifecycle(null);
                setPage(0);
              }}
            >
              All {data.total.toLocaleString()}
            </button>
            {LIFECYCLE_ORDER.filter((l) => data.counts[l] > 0).map((l) => (
              <button
                key={l}
                className={chipCls(lifecycle === l)}
                onClick={() => {
                  setLifecycle(l);
                  setPage(0);
                }}
              >
                {lifecycleLabel(l)} {data.counts[l].toLocaleString()}
              </button>
            ))}
            <input
              className={`${inputCls} max-w-[280px] ml-auto`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer ID"
            />
          </div>

          <div className={`${cardCls} overflow-hidden !p-0`}>
            <table className="w-full">
              <thead>
                <tr className="bg-[#f3f4f6] dark:bg-[#1c2028]">
                  <th className={TH}>
                    <span className="flex items-center gap-2">
                      <button
                        onClick={() => setRevealIds((v) => !v)}
                        title={revealIds ? "Shorten IDs" : "Show full IDs"}
                        className="hover:text-[#595DD2] transition-colors"
                      >
                        {revealIds ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                      App User ID
                    </span>
                  </th>
                  <th className={TH}>Status</th>
                  <th className={TH}>Platform</th>
                  <th className={TH}>First seen</th>
                  <th className={TH}>Last purchase</th>
                  <th className={`${TH} text-right`}>Proceeds</th>
                </tr>
              </thead>
              <tbody>
                {data.customers.map((c) => (
                  <tr
                    key={c.customerId}
                    onClick={() => navigate(`/in-app-optimization/customers/${encodeURIComponent(c.customerId)}`)}
                    className="group cursor-pointer hover:bg-[#fafbfc] dark:hover:bg-[#252b38] transition-colors"
                  >
                    <td className={`${TD} max-w-[360px]`}>
                      <CustomerIdCell customer={c} revealed={revealIds} onCopy={copyId} />
                    </td>
                    <td className={TD}>
                      <LifecycleBadge lifecycle={c.lifecycle} />
                    </td>
                    <td className={`${TD} ${textSecondary}`}>
                      {c.platform ?? "—"}
                      {c.appVersion && <span className={`ml-1 ${textMuted}`}>v{c.appVersion}</span>}
                    </td>
                    <td className={`${TD} ${textSecondary}`}>
                      {c.firstSeenAt ? fmtRelativeDateTime(c.firstSeenAt) : "—"}
                    </td>
                    <td className={`${TD} ${textSecondary}`}>
                      {c.lastTransactionAt ? fmtRelativeDateTime(c.lastTransactionAt) : "—"}
                    </td>
                    <td className={`${TD} text-right ${c.proceedsUsd > 0 ? textPrimary : textMuted}`}>
                      {fmtMoney(c.proceedsUsd, "USD")}
                    </td>
                  </tr>
                ))}
                {data.customers.length === 0 && (
                  <tr>
                    <td colSpan={6} className={`${TD} text-center ${textMuted} py-10`}>
                      No customers match.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className={`flex items-center justify-between mt-3 text-[12px] ${textSecondary}`}>
            <span>
              {data.filteredTotal === 0
                ? "0 customers"
                : `${data.page * data.pageSize + 1}–${Math.min((data.page + 1) * data.pageSize, data.filteredTotal)} of ${data.filteredTotal.toLocaleString()}`}
              {data.capped && " (showing the newest 20,000 customers)"}
            </span>
            <div className="flex gap-2">
              <button className={btnSecSm} disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}>
                Previous
              </button>
              <button
                className={btnSecSm}
                disabled={(page + 1) * data.pageSize >= data.filteredTotal || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
