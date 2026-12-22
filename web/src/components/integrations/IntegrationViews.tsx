import type { ComponentType, ReactNode } from "react";
import { ChevronRight, CircleCheck } from "lucide-react";
import { borderDefault, btnPrimary, btnSecondary, cardCls, pageTitle, textMuted, textPrimary, textSecondary } from "../../styles";
import { fmtRelativeDateTime } from "../../utils/formatters";

export interface Integration {
  key: string;
  name: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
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

function IntegrationIcon({ integration, size }: { integration: Integration; size: "sm" | "lg" }) {
  const box = size === "lg" ? "w-11 h-11" : "w-10 h-10";

  return (
    <div className={`${box} rounded-xl ${integration.iconBg} flex items-center justify-center shrink-0`}>
      <integration.icon className={`w-5 h-5 ${integration.iconColor}`} />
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
      className={`${cardCls} flex flex-col cursor-pointer transition-colors hover:border-[#595DD2]/50 group`}
    >
      <div className="flex items-center gap-3 mb-3">
        <IntegrationIcon integration={integration} size="sm" />
        <div className={`text-[15px] font-semibold ${textPrimary} truncate`}>{integration.name}</div>
        {integration.connected && <ActiveChip />}
        {integration.connected && (
          <ChevronRight className={`w-4 h-4 ml-auto ${textMuted} group-hover:text-[#595DD2] transition-colors`} />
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
