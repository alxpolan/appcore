import { useState, useCallback, useEffect } from "react";
import { Link2, Trash2 } from "lucide-react";
import { authHeaders } from "../../hooks/useApi";
import { borderDefault, btnSecSm, inputCls, textMuted, textPrimary, textSecondary } from "../../styles";
import type { SubscriptionRetentionMessage, SubscriptionRetentionOffer } from "../../types";

interface RetentionMessagePanelProps {
  subscriptionId: string;
  offers: SubscriptionRetentionOffer[];
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

export default function RetentionMessagePanel({ subscriptionId, offers, addToast }: RetentionMessagePanelProps) {
  const [message, setMessage] = useState<SubscriptionRetentionMessage | null | undefined>(undefined);
  const [linked, setLinked] = useState<SubscriptionRetentionOffer[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState("");
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [messageRes, linkedRes] = await Promise.all([
        fetch(`/api/asc/subscriptions/${subscriptionId}/retention-message`, { headers: authHeaders() }),
        fetch(`/api/asc/subscriptions/${subscriptionId}/retention-message-offers`, { headers: authHeaders() }),
      ]);

      if (!messageRes.ok) throw new Error((await messageRes.json()).error ?? `HTTP ${messageRes.status}`);
      if (!linkedRes.ok) throw new Error((await linkedRes.json()).error ?? `HTTP ${linkedRes.status}`);
      setMessage(await messageRes.json());
      setLinked(await linkedRes.json());
    } catch (err: any) {
      addToast(err.message, "error");
      setMessage(null);
      setLinked([]);
    } finally {
      setLoading(false);
    }
  }, [subscriptionId]);

  useEffect(() => {
    load();
  }, [load]);

  const link = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/asc/subscriptions/${subscriptionId}/retention-message-offers`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ offerIds: [selected] }),
      });

      if (!res.ok) throw new Error((await res.json()).error ?? `HTTP ${res.status}`);
      setSelected("");
      await load();
      addToast("Offer linked to the cancel message", "success");
    } catch (err: any) {
      addToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const unlink = async (offerId: string) => {
    setRemovingId(offerId);
    try {
      const res = await fetch(`/api/asc/subscriptions/${subscriptionId}/retention-message-offers`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ offerIds: [offerId] }),
      });

      if (!res.ok) throw new Error((await res.json()).error ?? `HTTP ${res.status}`);
      setLinked((list) => list?.filter((offer) => offer.id !== offerId) ?? null);
      addToast("Offer unlinked from the cancel message", "success");
    } catch (err: any) {
      addToast(err.message, "error");
    } finally {
      setRemovingId(null);
    }
  };

  const linkable = offers.filter((offer) => !(linked ?? []).some((entry) => entry.id === offer.id));

  if (loading && message === undefined) {
    return (
      <div className={`flex items-center gap-1.5 py-4 text-[12px] ${textMuted}`}>
        <div className="spinner !w-3 !h-3" /> Loading…
      </div>
    );
  }

  return (
    <div className={`rounded-xl border ${borderDefault} overflow-hidden`}>
      <div
        className={`flex items-center justify-between px-4 py-3 border-b ${borderDefault} bg-[#fafbfc] dark:bg-[#252b38]`}
      >
        <span className={`text-[13px] font-semibold ${textPrimary}`}>Cancel Message</span>
      </div>

      <div className="px-4 py-3 flex flex-col gap-2">
        {message ? (
          <div className="flex flex-col gap-0.5">
            <span className={`text-[13px] font-medium ${textPrimary}`}>{message.referenceName}</span>
            <span className={`font-mono text-[11px] ${textSecondary}`}>{message.id}</span>
          </div>
        ) : (
          <p className={`text-[12px] ${textMuted}`}>
            No retention message assigned. Assign one in App Store Connect to show a cancel screen.
          </p>
        )}

        {(linked ?? []).length > 0 && (
          <div className="flex flex-col gap-1 mt-1">
            <span className={`text-[11px] font-semibold uppercase tracking-wider ${textSecondary}`}>
              Offers shown on this message
            </span>
            {linked?.map((offer) => (
              <div key={offer.id} className="flex items-center justify-between gap-2">
                <span className={`text-[12px] ${textPrimary}`}>{offer.referenceName}</span>
                <button
                  onClick={() => unlink(offer.id)}
                  disabled={removingId === offer.id}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all disabled:opacity-50"
                >
                  {removingId === offer.id ? <div className="spinner !w-3 !h-3" /> : <Trash2 className="w-3 h-3" />}
                </button>
              </div>
            ))}
          </div>
        )}

        {message && linkable.length > 0 && (
          <div className="flex gap-2 items-center mt-1">
            <select className={inputCls} value={selected} onChange={(e) => setSelected(e.target.value)}>
              <option value="">Link an offer…</option>
              {linkable.map((offer) => (
                <option key={offer.id} value={offer.id}>
                  {offer.referenceName}
                </option>
              ))}
            </select>
            <button onClick={link} disabled={saving || !selected} className={btnSecSm}>
              {saving ? <div className="spinner !w-3 !h-3" /> : <Link2 className="w-3 h-3" />}
              Link
            </button>
          </div>
        )}

        {message && (linked ?? []).length === 0 && (
          <p className={`text-[12px] ${textMuted}`}>
            No offers linked — subscribers who cancel see the message without an offer.
          </p>
        )}
      </div>
    </div>
  );
}
