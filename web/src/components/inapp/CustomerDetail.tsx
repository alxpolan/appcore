import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Activity, Smartphone } from "lucide-react";
import { apiGet } from "../../hooks/useApi";
import { TD, TH, borderDefault, cardCls, pageTitle, textMuted, textPrimary, textSecondary } from "../../styles";
import { fmtDateTime, fmtMoney, fmtNumber, fmtRelativeDateTime } from "../../utils/formatters";
import { TransactionTypeBadge } from "../TransactionTypeBadge";
import { LifecycleBadge, type CustomerLifecycle } from "./customerLifecycle";

interface Subscription {
  subscriptionId: string;
  productId: string;
  status: string;
  givesAccess: boolean;
  autoRenewalStatus: string | null;
  startsAt: string | null;
  currentPeriodEndsAt: string | null;
  endsAt: string | null;
  store: string;
}

interface Transaction {
  rcId: string;
  productId: string;
  eventType: string;
  periodType: string;
  isTrialConversion: boolean;
  renewalNumber: number | null;
  country: string | null;
  occurredAt: string;
  proceedsUsd: number;
}

interface CustomerDetailResponse {
  customer: {
    customerId: string;
    platform: string | null;
    appVersion: string | null;
    country: string | null;
    firstSeenAt: string | null;
  };
  lifecycle: CustomerLifecycle;
  proceedsUsd: number;
  subscriptions: Subscription[];
  transactions: Transaction[];
}

interface ActivityEvent {
  event: string;
  timestamp: string;
  screen: string | null;
  sessionId: string | null;
  appVersion: string | null;
}

type ActivityResponse =
  | { available: false; reason: string }
  | {
      available: true;
      eventCount: number;
      firstSeenAt: string | null;
      lastSeenAt: string | null;
      sessions: number;
      topEvents: { event: string; count: number }[];
      events: ActivityEvent[];
      limit: number;
    };

interface Props {
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

function transactionType(t: Transaction): string {
  if (t.isTrialConversion) return "Trial Converted";

  if (t.periodType === "TRIAL") return "Trial";

  if (t.eventType === "NON_RENEWING_PURCHASE") return "One Time";

  if (t.eventType === "RENEWAL") return "Renewal";

  if (t.eventType === "INITIAL_PURCHASE") return "New Subscription";

  return t.eventType;
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className={cardCls}>
      <div className={`text-[12px] ${textMuted}`}>{label}</div>
      <div className={`text-[20px] font-semibold ${textPrimary} mt-1`}>{value}</div>
      {sub && <div className={`text-[11px] ${textMuted} mt-0.5`}>{sub}</div>}
    </div>
  );
}

function dayKey(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
}

function ActivityTimeline({ events }: { events: ActivityEvent[] }) {
  const days = useMemo(() => {
    const grouped: { day: string; events: ActivityEvent[] }[] = [];

    for (const event of events) {
      const day = dayKey(event.timestamp);
      const last = grouped[grouped.length - 1];

      if (last && last.day === day) {
        last.events.push(event);
      } else {
        grouped.push({ day, events: [event] });
      }
    }

    return grouped;
  }, [events]);

  return (
    <div className="flex flex-col gap-4">
      {days.map((group) => (
        <div key={group.day}>
          <div className={`text-[12px] font-semibold ${textSecondary} mb-1.5`}>{group.day}</div>
          <div className={`border-l ${borderDefault} ml-1.5 pl-4 flex flex-col gap-1`}>
            {group.events.map((event, index) => {
              const newSession = index > 0 && event.sessionId !== group.events[index - 1].sessionId;

              return (
                <div key={`${event.timestamp}-${index}`}>
                  {newSession && <div className={`text-[10px] uppercase tracking-wider ${textMuted} my-1`}>New session</div>}
                  <div className="flex items-baseline gap-3 text-[13px]">
                    <span className={`font-mono text-[11px] ${textMuted} w-16 shrink-0`}>
                      {new Date(event.timestamp).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                    </span>
                    <span className={`font-medium ${event.event.startsWith("rc_") ? "text-[#f05146]" : textPrimary}`}>
                      {event.event}
                    </span>
                    {event.screen && <span className={`text-[12px] ${textMuted} truncate`}>{event.screen}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function CustomerDetail({ addToast }: Props) {
  const { customerId = "" } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null);
  const [activity, setActivity] = useState<ActivityResponse | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);

  useEffect(() => {
    const path = `/customers/${encodeURIComponent(customerId)}`;

    setDetail(null);
    setActivity(null);
    setActivityError(null);
    apiGet<CustomerDetailResponse>(path)
      .then(setDetail)
      .catch((err) => addToast(err.message, "error"));
    apiGet<ActivityResponse>(`${path}/activity`)
      .then(setActivity)
      .catch((err) => setActivityError(err.message));
  }, [customerId]);

  return (
    <>
      <div
        className={`sticky top-[-16px] sm:top-[-24px] z-20 -mt-4 sm:-mt-6 -mx-4 sm:-mx-7 px-4 sm:px-7 flex items-center gap-2 text-[14px] py-3 bg-[#fafbfc] dark:bg-[#1c2028] border-b ${borderDefault} min-w-0 ${textSecondary}`}
      >
        <button
          onClick={() => navigate("/in-app-optimization/customers")}
          className="hover:text-[#111827] dark:hover:text-[#e8eaf0] transition-colors shrink-0"
        >
          Customers
        </button>
        <span className={textMuted}>/</span>
        <span className={`font-medium font-mono ${textPrimary} truncate`}>{customerId}</span>
      </div>

      <div className="max-w-[1440px] mx-auto">
        <div className="flex items-center gap-3 mt-6 mb-6 min-w-0">
          <h1 className={`${pageTitle} !text-2xl font-mono truncate`}>{customerId}</h1>
          {detail && <LifecycleBadge lifecycle={detail.lifecycle} />}
        </div>

        {!detail ? (
          <div className={`flex items-center gap-2 py-12 justify-center text-sm ${textMuted}`}>
            <div className="spinner" /> Loading customer…
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <Stat label="Proceeds" value={fmtMoney(detail.proceedsUsd, "USD")} sub={`${detail.transactions.length} transactions`} />
              <Stat
                label="First seen"
                value={detail.customer.firstSeenAt ? fmtRelativeDateTime(detail.customer.firstSeenAt) : "—"}
                sub={detail.customer.country ?? undefined}
              />
              <Stat
                label="Device"
                value={detail.customer.platform ?? "—"}
                sub={detail.customer.appVersion ? `App v${detail.customer.appVersion}` : undefined}
              />
              <Stat
                label="Last active (PostHog)"
                value={activity?.available && activity.lastSeenAt ? fmtRelativeDateTime(activity.lastSeenAt) : "—"}
              />
              <Stat
                label="Sessions (PostHog)"
                value={activity?.available ? fmtNumber(activity.sessions) : "—"}
                sub={activity?.available ? `${fmtNumber(activity.eventCount)} events` : undefined}
              />
            </div>

            <div className={`${cardCls} overflow-hidden !p-0`}>
              <div className={`px-5 py-4 text-[15px] font-semibold ${textPrimary}`}>Subscriptions</div>
              {detail.subscriptions.length === 0 ? (
                <div className={`px-5 pb-5 text-[13px] ${textMuted}`}>No subscriptions.</div>
              ) : (
                <table className="w-full">
                  <thead>
                    <tr className="bg-[#f3f4f6] dark:bg-[#1c2028]">
                      <th className={TH}>Product</th>
                      <th className={TH}>Status</th>
                      <th className={TH}>Auto-renew</th>
                      <th className={TH}>Started</th>
                      <th className={TH}>Current period ends</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.subscriptions.map((s) => (
                      <tr key={s.subscriptionId}>
                        <td className={`${TD} ${textPrimary}`}>{s.productId}</td>
                        <td className={`${TD} ${textSecondary}`}>
                          {s.status}
                          {s.givesAccess && <span className="ml-1.5 text-[11px] text-[#10b981]">access</span>}
                        </td>
                        <td className={`${TD} ${textSecondary}`}>{s.autoRenewalStatus ?? "—"}</td>
                        <td className={`${TD} ${textSecondary}`}>{s.startsAt ? fmtDateTime(s.startsAt) : "—"}</td>
                        <td className={`${TD} ${textSecondary}`}>
                          {s.currentPeriodEndsAt ? fmtDateTime(s.currentPeriodEndsAt) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className={`${cardCls} overflow-hidden !p-0`}>
              <div className={`px-5 py-4 text-[15px] font-semibold ${textPrimary}`}>Transactions</div>
              {detail.transactions.length === 0 ? (
                <div className={`px-5 pb-5 text-[13px] ${textMuted}`}>No transactions.</div>
              ) : (
                <table className="w-full">
                  <thead>
                    <tr className="bg-[#f3f4f6] dark:bg-[#1c2028]">
                      <th className={TH}>Date</th>
                      <th className={TH}>Type</th>
                      <th className={TH}>Product</th>
                      <th className={TH}>Country</th>
                      <th className={`${TH} text-right`}>Proceeds</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.transactions.map((t) => (
                      <tr key={t.rcId}>
                        <td className={`${TD} ${textSecondary}`}>{fmtDateTime(t.occurredAt)}</td>
                        <td className={TD}>
                          <TransactionTypeBadge type={transactionType(t)} />
                        </td>
                        <td className={`${TD} ${textPrimary}`}>{t.productId}</td>
                        <td className={`${TD} ${textSecondary}`}>{t.country ?? "—"}</td>
                        <td className={`${TD} text-right ${textPrimary}`}>{fmtMoney(t.proceedsUsd, "USD")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className={cardCls}>
              <div className="flex items-center gap-2 mb-1">
                <Activity className="w-4 h-4 text-[#595DD2]" />
                <div className={`text-[15px] font-semibold ${textPrimary}`}>PostHog activity</div>
              </div>
              {activityError && <div className={`text-[13px] text-red-500 mt-2`}>{activityError}</div>}
              {!activity && !activityError && (
                <div className={`flex items-center gap-2 py-6 text-sm ${textMuted}`}>
                  <div className="spinner" /> Loading activity…
                </div>
              )}
              {activity && !activity.available && (
                <div className={`text-[13px] ${textSecondary} mt-2`}>
                  Connect PostHog under Integrations to see what this customer did in the app.
                </div>
              )}
              {activity?.available && activity.eventCount === 0 && (
                <div className={`text-[13px] ${textSecondary} mt-2`}>
                  No PostHog events for this customer ID. The app has to identify users in PostHog with their RevenueCat
                  app user ID.
                </div>
              )}
              {activity?.available && activity.eventCount > 0 && (
                <>
                  <p className={`text-[12px] ${textMuted} mb-4`}>
                    <Smartphone className="w-3 h-3 inline mr-1" />
                    {fmtNumber(activity.eventCount)} events since{" "}
                    {activity.firstSeenAt ? fmtDateTime(activity.firstSeenAt) : "—"}
                    {activity.eventCount > activity.limit && `, showing the latest ${activity.limit}`}
                  </p>
                  <div className="flex flex-wrap gap-1.5 mb-5">
                    {activity.topEvents.map((e) => (
                      <span
                        key={e.event}
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-700 dark:bg-[#2a2f3d] dark:text-[#c5cbd8]"
                      >
                        {e.event}
                        <span className={textMuted}>{fmtNumber(e.count)}</span>
                      </span>
                    ))}
                  </div>
                  <ActivityTimeline events={activity.events} />
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
