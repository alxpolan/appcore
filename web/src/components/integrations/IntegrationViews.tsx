import type { ReactNode } from "react";
import { CircleCheck } from "lucide-react";
import { borderDefault, btnPrimary, btnSecondary, cardCls, pageTitle, textMuted, textPrimary, textSecondary } from "../../styles";
import { fmtRelativeDateTime } from "../../utils/formatters";

export interface Integration {
  key: string;
  category: "ads" | "analytics";
  name: string;
  description: string;
  connected: boolean;
  loading: boolean;
  connectedAt: string | null;
  detail: string | null;
  connect: (() => void) | null;
  disconnect: () => void;
  disconnecting: boolean;
  settings: (() => ReactNode) | null;
}

export function ActiveChip() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap bg-emerald-50 text-slate-800 dark:bg-[#203c30] dark:text-white">
      <CircleCheck className="h-3.5 w-3.5 shrink-0 stroke-[2.7] text-[#10b981] dark:text-[#32e4a5]" aria-hidden="true" />
      Active
    </span>
  );
}

const APPLE_LOGO_PATH =
  "M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701";

const LOGO_FILES: Record<string, { src: string; className: string }> = {
  "google-ads": { src: "/integration-logos/google-ads.svg", className: "w-[55%] h-[55%]" },
  posthog: { src: "/integration-logos/posthog.svg", className: "w-[70%]" },
};

function IntegrationIcon({ integration, size }: { integration: Integration; size: "sm" | "lg" }) {
  const box = size === "lg" ? "w-11 h-11" : "w-10 h-10";

  if (integration.key === "revenuecat") {
    return <img src="/integration-logos/revenuecat.svg" alt="RevenueCat" className={`${box} rounded-xl shrink-0`} />;
  }

  const file = LOGO_FILES[integration.key];

  return (
    <div
      className={`${box} rounded-xl bg-white border border-[#eef0f3] dark:border-[#2a2f3d] flex items-center justify-center shrink-0`}
    >
      {file ? (
        <img src={file.src} alt={integration.name} className={file.className} />
      ) : (
        <svg viewBox="0 0 24 24" className="w-[50%] h-[50%] fill-black" role="img" aria-label={integration.name}>
          <path d={APPLE_LOGO_PATH} />
        </svg>
      )}
    </div>
  );
}

export function IntegrationCard({ integration, onOpen }: { integration: Integration; onOpen: () => void }) {
  const open = () => {
    if (integration.connected) {
      onOpen();
    } else if (integration.connect) {
      integration.connect();
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter") open();
      }}
      className={`${cardCls} flex flex-col cursor-pointer transition-colors hover:border-[#595DD2]/50`}
    >
      <div className="flex items-center gap-3 mb-3">
        <IntegrationIcon integration={integration} size="sm" />
        <div className={`text-[15px] font-semibold ${textPrimary} truncate`}>{integration.name}</div>
        {integration.connected && (
          <span className="ml-auto">
            <ActiveChip />
          </span>
        )}
      </div>
      <p className={`text-[13px] ${textSecondary} leading-relaxed flex-1`}>{integration.description}</p>
      {!integration.connected && (
        <div className="mt-4">
          {integration.connect ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                integration.connect?.();
              }}
              className={btnPrimary}
            >
              Connect
            </button>
          ) : (
            <span className={`text-[12px] ${textMuted}`}>Select an app first</span>
          )}
        </div>
      )}
    </div>
  );
}

export function IntegrationDetail({ integration, onBack }: { integration: Integration; onBack: () => void }) {
  return (
    <>
      <div
        className={`sticky top-[-16px] sm:top-[-24px] z-20 -mt-4 sm:-mt-6 -mx-4 sm:-mx-7 px-4 sm:px-7 flex items-center gap-2 text-[14px] py-3 bg-[#fafbfc] dark:bg-[#1c2028] border-b ${borderDefault} min-w-0 ${textSecondary}`}
      >
        <button onClick={onBack} className="hover:text-[#111827] dark:hover:text-[#e8eaf0] transition-colors shrink-0">
          Integrations
        </button>
        <span className={textMuted}>/</span>
        <span className={`font-medium ${textPrimary} truncate`}>{integration.name}</span>
      </div>

      <div className="max-w-[1440px] mx-auto">
        <div className="flex items-center gap-3 mb-2 mt-6">
          <IntegrationIcon integration={integration} size="lg" />
          <h1 className={`${pageTitle} leading-tight truncate`}>{integration.name}</h1>
          {integration.connected && <ActiveChip />}
        </div>
        <p className={`text-[13px] ${textSecondary} mb-5 max-w-2xl`}>{integration.description}</p>

        {integration.loading ? (
          <div className={`flex items-center gap-2 py-8 text-sm ${textMuted}`}>
            <div className="spinner" /> Loading…
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className={`${cardCls} flex flex-wrap items-center justify-between gap-3`}>
              {integration.connected ? (
                <>
                  <div>
                    <div className={`text-[13px] font-medium ${textPrimary}`}>Connection</div>
                    <div className={`text-[12px] ${textMuted} mt-0.5`}>
                      {integration.detail ? `${integration.detail} · ` : ""}
                      Connected {integration.connectedAt ? fmtRelativeDateTime(integration.connectedAt) : ""}
                    </div>
                  </div>
                  <button onClick={integration.disconnect} disabled={integration.disconnecting} className={btnSecondary}>
                    {integration.disconnecting ? "Disconnecting…" : "Disconnect"}
                  </button>
                </>
              ) : (
                <>
                  <div className={`text-[13px] ${textSecondary}`}>Not connected.</div>
                  {integration.connect && (
                    <button onClick={integration.connect} className={btnPrimary}>
                      Connect
                    </button>
                  )}
                </>
              )}
            </div>

            {integration.connected && integration.settings?.()}
          </div>
        )}
      </div>
    </>
  );
}
