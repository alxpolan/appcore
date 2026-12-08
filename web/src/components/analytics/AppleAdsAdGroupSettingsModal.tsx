import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { apiPatch, useApi } from "../../hooks/useApi";
import { borderDefault, btnPrimary, btnSecondary, inputCls, textMuted, textPrimary } from "../../styles";
import Field from "../settings/Field";
import type { AppleAdsAdGroupResource } from "../../types";
import AppleAdsTargetingEditor from "./AppleAdsTargetingEditor";
import { emptyTargetingDraft, targetingDraftToInput, targetingWireToDraft, type TargetingDraft } from "../../utils/appleAdsTargeting";

interface Props {
  campaignId: string;
  adGroupId: string;
  currency: string;
  canEdit: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export default function AppleAdsAdGroupSettingsModal({ campaignId, adGroupId, currency, canEdit, onClose, onUpdated }: Props) {
  const { data, loading, error } = useApi<{ adGroup: AppleAdsAdGroupResource }>(
    `/apple-ads/campaigns/${campaignId}/ad-groups/${adGroupId}`,
    [campaignId, adGroupId],
  );

  const [initialized, setInitialized] = useState(false);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<"ENABLED" | "PAUSED">("ENABLED");
  const [defaultBid, setDefaultBid] = useState("");
  const [cpaGoal, setCpaGoal] = useState("");
  const [targeting, setTargeting] = useState<TargetingDraft>(emptyTargetingDraft());
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialized || !data?.adGroup) return;

    const g = data.adGroup;
    setName(g.name);
    setStatus(g.status === "PAUSED" ? "PAUSED" : "ENABLED");
    setDefaultBid(g.defaultBidAmount != null ? String(g.defaultBidAmount) : "");
    setCpaGoal(g.cpaGoal != null ? String(g.cpaGoal) : "");
    setTargeting(targetingWireToDraft(g.targetingDimensions));
    setInitialized(true);
  }, [data, initialized]);

  const effectiveCurrency = data?.adGroup?.currency ?? currency;

  const save = async () => {
    setSaveError(null);
    if (!name.trim()) return setSaveError("Name is required.");
    if (!(Number(defaultBid) > 0)) return setSaveError("Default bid must be greater than 0.");

    const targetingDimensions = targetingDraftToInput(targeting);

    setSaving(true);
    try {
      await apiPatch(`/apple-ads/campaigns/${campaignId}/ad-groups/${adGroupId}`, {
        name: name.trim(),
        status,
        defaultBidAmount: Number(defaultBid),
        ...(cpaGoal.trim() ? { cpaGoal: Number(cpaGoal) } : {}),
        currency: effectiveCurrency,
        ...(targetingDimensions ? { targetingDimensions } : {}),
      });
      onUpdated();
      onClose();
    } catch (err: any) {
      setSaveError(err.message ?? "Failed to update the ad group.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-10 pb-10 px-4">
      <div className="absolute inset-0 bg-black/40 dark:bg-black/60" onClick={saving ? undefined : onClose} />
      <div
        className={`relative w-full max-w-2xl max-h-[calc(100vh-5rem)] flex flex-col bg-white dark:bg-[#161920] border ${borderDefault} rounded-2xl shadow-2xl overflow-hidden`}
      >
        <div className={`flex items-center justify-between px-6 py-4 border-b ${borderDefault} shrink-0`}>
          <h2 className={`text-lg font-semibold ${textPrimary}`}>Ad Group Settings</h2>
          <button
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 dark:text-[#5c6478] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex flex-col gap-6">
          {loading && !initialized ? (
            <div className={`text-[13px] ${textMuted}`}>Loading…</div>
          ) : error ? (
            <div className={`text-[13px] ${textMuted}`}>Failed to load this ad group.</div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-3 sm:col-span-1">
                  <Field label="Name">
                    <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} />
                  </Field>
                </div>
                <Field label="Default bid">
                  <input
                    className={inputCls}
                    inputMode="decimal"
                    value={defaultBid}
                    onChange={(e) => setDefaultBid(e.target.value)}
                    disabled={!canEdit}
                  />
                </Field>
                <Field label="CPA goal" hint="Optional.">
                  <input
                    className={inputCls}
                    inputMode="decimal"
                    value={cpaGoal}
                    onChange={(e) => setCpaGoal(e.target.value)}
                    disabled={!canEdit}
                  />
                </Field>
                <div className="col-span-3">
                  <Field label="Status">
                    <select
                      className={inputCls}
                      value={status}
                      onChange={(e) => setStatus(e.target.value as "ENABLED" | "PAUSED")}
                      disabled={!canEdit}
                    >
                      <option value="ENABLED">Enabled</option>
                      <option value="PAUSED">Paused</option>
                    </select>
                  </Field>
                </div>
              </div>

              <div>
                <div className={`text-[13px] font-semibold ${textPrimary} mb-1`}>Audience targeting</div>
                <div className={`text-[12px] ${textMuted} mb-3`}>
                  Saving this replaces all targeting dimensions at once — anything left blank is cleared.
                </div>
                <AppleAdsTargetingEditor value={targeting} onChange={setTargeting} />
              </div>

              {saveError && (
                <div className="px-4 py-3 rounded-xl text-[13px] font-medium bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400">
                  {saveError}
                </div>
              )}
            </>
          )}
        </div>

        <div className={`flex items-center gap-3 px-6 py-4 border-t ${borderDefault} shrink-0`}>
          <button onClick={onClose} disabled={saving} className={`${btnSecondary} ml-auto`}>
            Cancel
          </button>
          {canEdit && (
            <button onClick={save} disabled={saving || !initialized} className={btnPrimary}>
              {saving ? "Saving…" : "Save changes"}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
