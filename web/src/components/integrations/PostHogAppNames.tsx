import { useState } from "react";
import { apiPost, useApi } from "../../hooks/useApi";
import { TD, TH, cardCls, inputCls, textMuted, textPrimary } from "../../styles";

type ToastFn = (msg: string, type: "success" | "error" | "info") => void;

interface PostHogAppNamesResponse {
  apps: { id: string; name: string; displayName: string | null; postHogAppName: string | null }[];
  appNames: { name: string; events: number }[];
  lookbackDays: number;
}

export default function PostHogAppNames({ addToast }: { addToast: ToastFn }) {
  const { data, loading, error, refetch } = useApi<PostHogAppNamesResponse>("/posthog/app-names", [], true);
  const [savingAppId, setSavingAppId] = useState<string | null>(null);

  const save = async (appId: string, label: string, appName: string) => {
    setSavingAppId(appId);
    try {
      await apiPost("/posthog/app-name", { appId, appName: appName === "" ? null : appName });
      addToast(appName === "" ? `PostHog filter removed for ${label}` : `PostHog app name saved for ${label}`, "success");
      refetch();
    } catch (err: any) {
      addToast(err.message ?? "Failed to save PostHog app name", "error");
    } finally {
      setSavingAppId(null);
    }
  };

  return (
    <div className={`${cardCls} !p-0 overflow-hidden`}>
      <div className="px-5 py-4 border-b border-[#f3f4f6] dark:border-[#2a2f3d]">
        <div className={`text-[15px] font-semibold ${textPrimary}`}>App name per app</div>
        <div className={`text-[12px] ${textMuted} mt-0.5 max-w-3xl`}>
          If several apps send events to the same PostHog project, pick each app&apos;s PostHog app name ($app_name).
          Marteso then only uses that app&apos;s events. Events without an app name, like RevenueCat&apos;s rc_ events, are
          still counted, because they belong to this app&apos;s users.
        </div>
      </div>
      {loading && !data ? (
        <div className={`flex items-center gap-2 px-5 py-8 text-sm ${textMuted}`}>
          <div className="spinner" /> Loading app names from PostHog…
        </div>
      ) : error || !data ? (
        <div className="px-5 py-8 text-[13px] text-red-500">{error ?? "Failed to load PostHog app names"}</div>
      ) : data.apps.length === 0 ? (
        <div className={`px-5 py-8 text-[13px] ${textMuted}`}>Add an app first.</div>
      ) : (
        <table className="w-full">
          <thead>
            <tr className="bg-[#f3f4f6] dark:bg-[#1c2028]">
              <th className={TH}>App</th>
              <th className={TH}>PostHog app name</th>
            </tr>
          </thead>
          <tbody>
            {data.apps.map((app) => {
              const label = app.displayName || app.name;
              const known = data.appNames.some((n) => n.name === app.postHogAppName);

              return (
                <tr key={app.id}>
                  <td className={`${TD} ${textPrimary} font-medium`}>{label}</td>
                  <td className={TD}>
                    <select
                      className={`${inputCls} max-w-[360px]`}
                      value={app.postHogAppName ?? ""}
                      disabled={savingAppId === app.id}
                      onChange={(e) => save(app.id, label, e.target.value)}
                    >
                      <option value="">All apps (no filter)</option>
                      {app.postHogAppName && !known && (
                        <option value={app.postHogAppName}>{app.postHogAppName} (no recent events)</option>
                      )}
                      {data.appNames.map((n) => (
                        <option key={n.name} value={n.name}>
                          {n.name} ({n.events.toLocaleString()} events)
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
