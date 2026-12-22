import { useState } from "react";
import { apiPost, useApi } from "../../hooks/useApi";
import { TD, TH, cardCls, inputCls, textMuted, textPrimary } from "../../styles";
import type { AppleAdsOrgsResponse, AppleAdsStatus } from "../../types";

type ToastFn = (msg: string, type: "success" | "error" | "info") => void;

export default function AppleAdsCampaignGroups({
  status,
  onChanged,
  addToast,
}: {
  status: AppleAdsStatus;
  onChanged: () => void;
  addToast: ToastFn;
}) {
  const { data: orgs } = useApi<AppleAdsOrgsResponse>("/apple-ads/orgs", [status.connected], true);
  const [savingAppId, setSavingAppId] = useState<string | null>(null);

  const save = async (appId: string, appName: string, orgId: string) => {
    setSavingAppId(appId);
    try {
      await apiPost("/apple-ads/app-org", { appId, orgId: orgId === "" ? null : orgId });
      addToast(orgId === "" ? `Campaign group removed for ${appName}` : `Campaign group saved for ${appName}`, "success");
      onChanged();
    } catch (err: any) {
      addToast(err.message ?? "Failed to save campaign group", "error");
    } finally {
      setSavingAppId(null);
    }
  };

  return (
    <div className={`${cardCls} !p-0 overflow-hidden`}>
      <div className="px-5 py-4 border-b border-[#f3f4f6] dark:border-[#2a2f3d]">
        <div className={`text-[15px] font-semibold ${textPrimary}`}>Campaign group per app</div>
        <div className={`text-[12px] ${textMuted} mt-0.5 max-w-3xl`}>
          Assign each app to the Apple Ads campaign group (organization) its campaigns run in.
        </div>
      </div>
      {status.apps.length === 0 ? (
        <div className={`px-5 py-8 text-[13px] ${textMuted}`}>Add an app first to map a campaign group.</div>
      ) : (
        <table className="w-full">
          <thead>
            <tr className="bg-[#f3f4f6] dark:bg-[#1c2028]">
              <th className={TH}>App</th>
              <th className={TH}>Campaign group</th>
            </tr>
          </thead>
          <tbody>
            {status.apps.map((app) => (
              <tr key={app.id}>
                <td className={`${TD} ${textPrimary} font-medium`}>{app.name}</td>
                <td className={TD}>
                  <select
                    className={`${inputCls} max-w-[360px]`}
                    value={app.orgId ?? ""}
                    disabled={savingAppId === app.id || !orgs}
                    onChange={(e) => save(app.id, app.name, e.target.value)}
                  >
                    <option value="">No group</option>
                    {(orgs?.orgs ?? []).map((o) => (
                      <option key={o.orgId} value={o.orgId}>
                        {o.orgName} ({o.orgId})
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
