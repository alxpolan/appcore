import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { BarChart2, Megaphone, DollarSign } from "lucide-react";
import { useApi, apiPost, getActiveBundleId } from "../hooks/useApi";
import { pageTitle, textPrimary, textSecondary } from "../styles";
import type { AppleAdsStatus, DashboardData, GoogleAdsStatus, PostHogStatus, RevenueCatStatus } from "../types";
import AppleAdsCampaignGroups from "./integrations/AppleAdsCampaignGroups";
import { IntegrationCard, IntegrationDetail, type Integration } from "./integrations/IntegrationViews";
import AppleAdsConnectModal from "./integrations/AppleAdsConnectModal";
import GoogleAdsConnectModal from "./integrations/GoogleAdsConnectModal";
import GoogleAdsCampaignMapping from "./integrations/GoogleAdsCampaignMapping";
import RevenueCatConnectModal from "./integrations/RevenueCatConnectModal";
import PostHogConnectModal from "./integrations/PostHogConnectModal";

const INTEGRATION_SECTIONS = [
  { key: "active", title: "Active", description: "Integrations currently connected to Marteso." },
  { key: "ads", title: "Ads", description: "Bring campaign spend and performance next to your ASO data." },
  { key: "analytics", title: "Analytics", description: "Add revenue and product analytics to your apps." },
];

interface Props {
  addToast: (msg: string, type: "success" | "error" | "info") => void;
}

export default function Integrations({ addToast }: Props) {
  const { data: appleAds, refetch: refetchAppleAds } = useApi<AppleAdsStatus>("/apple-ads/status", [], true);
  const [showAppleAdsModal, setShowAppleAdsModal] = useState(false);
  const [disconnectingAppleAds, setDisconnectingAppleAds] = useState(false);
  const { data: googleAds, refetch: refetchGoogleAds } = useApi<GoogleAdsStatus>("/google-ads/status", [], true);
  const [showGoogleAdsModal, setShowGoogleAdsModal] = useState(false);
  const [disconnectingGoogleAds, setDisconnectingGoogleAds] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const { integrationKey } = useParams();
  const navigate = useNavigate();

  useEffect(() => {
    const result = searchParams.get("googleAds");
    if (!result) return;
    if (result === "connected") {
      addToast("Connected to Google Ads.", "success");
      refetchGoogleAds();
    } else {
      const reason = searchParams.get("reason");
      addToast(
        reason === "customer_not_accessible"
          ? "Connected, but that customer ID isn't accessible with this Google account."
          : reason === "not_admin"
            ? "Connecting Google Ads requires the team admin role."
            : "Google Ads connection failed. Please try again.",
        "error",
      );
    }
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bundleId = getActiveBundleId();
  const { data: dash } = useApi<DashboardData>("/dashboard");
  const appName = dash?.app?.displayName || dash?.app?.name || null;
  const { data: revenueCat, refetch: refetchRevenueCat } = useApi<RevenueCatStatus>("/revenuecat/status");
  const [showRevenueCatModal, setShowRevenueCatModal] = useState(false);
  const [disconnectingRevenueCat, setDisconnectingRevenueCat] = useState(false);
  const { data: postHog, refetch: refetchPostHog } = useApi<PostHogStatus>("/posthog/status", [], true);
  const [showPostHogModal, setShowPostHogModal] = useState(false);
  const [disconnectingPostHog, setDisconnectingPostHog] = useState(false);

  const handleDisconnectAppleAds = async () => {
    if (!confirm("Disconnect Apple Search Ads?")) return;
    setDisconnectingAppleAds(true);
    try {
      await apiPost("/apple-ads/disconnect");
      addToast("Apple Search Ads disconnected", "info");
      refetchAppleAds();
    } catch (err: any) {
      addToast(err.message ?? "Failed to disconnect", "error");
    } finally {
      setDisconnectingAppleAds(false);
    }
  };

  const handleDisconnectGoogleAds = async () => {
    if (!confirm("Disconnect Google Ads?")) return;
    setDisconnectingGoogleAds(true);
    try {
      await apiPost("/google-ads/disconnect");
      addToast("Google Ads disconnected", "info");
      refetchGoogleAds();
    } catch (err: any) {
      addToast(err.message ?? "Failed to disconnect", "error");
    } finally {
      setDisconnectingGoogleAds(false);
    }
  };

  const handleDisconnectRevenueCat = async () => {
    if (!bundleId || !confirm(`Disconnect RevenueCat from ${appName ?? "this app"}?`)) return;
    setDisconnectingRevenueCat(true);
    try {
      await apiPost("/revenuecat/disconnect", { bundleId });
      addToast("RevenueCat disconnected", "info");
      refetchRevenueCat();
    } catch (err: any) {
      addToast(err.message ?? "Failed to disconnect", "error");
    } finally {
      setDisconnectingRevenueCat(false);
    }
  };

  const handleDisconnectPostHog = async () => {
    if (!confirm("Disconnect PostHog?")) return;
    setDisconnectingPostHog(true);
    try {
      await apiPost("/posthog/disconnect");
      addToast("PostHog disconnected", "info");
      refetchPostHog();
    } catch (err: any) {
      addToast(err.message ?? "Failed to disconnect", "error");
    } finally {
      setDisconnectingPostHog(false);
    }
  };

  const integrations: Integration[] = [
    {
      key: "apple-ads",
      category: "ads",
      name: "Apple Search Ads",
      description: "Connect Apple Search Ads to see campaign spend and performance next to your ASO data.",
      icon: Megaphone,
      iconBg: "bg-[#000000]",
      iconColor: "text-white",
      connected: !!appleAds?.connected,
      loading: !appleAds,
      connectedAt: appleAds?.connectedAt ?? null,
      detail: null,
      connect: () => setShowAppleAdsModal(true),
      disconnect: handleDisconnectAppleAds,
      disconnecting: disconnectingAppleAds,
      settings: () =>
        appleAds ? <AppleAdsCampaignGroups status={appleAds} onChanged={refetchAppleAds} addToast={addToast} /> : null,
    },
    {
      key: "google-ads",
      category: "ads",
      name: "Google Ads",
      description: "Connect Google Ads to see campaign spend and performance for your Search ads next to your ASO data.",
      icon: Megaphone,
      iconBg: "bg-[#4285F4]",
      iconColor: "text-white",
      connected: !!googleAds?.connected,
      loading: !googleAds,
      connectedAt: googleAds?.connectedAt ?? null,
      detail: googleAds?.customerId ? `Customer ${googleAds.customerId}` : null,
      connect: () => setShowGoogleAdsModal(true),
      disconnect: handleDisconnectGoogleAds,
      disconnecting: disconnectingGoogleAds,
      settings: () => <GoogleAdsCampaignMapping addToast={addToast} />,
    },
    {
      key: "revenuecat",
      category: "analytics",
      name: "RevenueCat",
      description: appName
        ? `Connect RevenueCat for ${appName} to see its subscription and revenue data next to your ASO data. RevenueCat keys are per-app, so connect each app separately.`
        : "Select an app above to connect RevenueCat for it. RevenueCat keys are per-app, so each app needs its own connection.",
      icon: DollarSign,
      iconBg: "bg-[#f05146]",
      iconColor: "text-white",
      connected: !!bundleId && !!revenueCat?.connected,
      loading: !!bundleId && !revenueCat,
      connectedAt: revenueCat?.connectedAt ?? null,
      detail: revenueCat?.projectName ? `Project ${revenueCat.projectName}${appName ? ` for ${appName}` : ""}` : null,
      connect: bundleId ? () => setShowRevenueCatModal(true) : null,
      disconnect: handleDisconnectRevenueCat,
      disconnecting: disconnectingRevenueCat,
      settings: null,
    },
    {
      key: "posthog",
      category: "analytics",
      name: "PostHog",
      description:
        "Connect your PostHog project to see product analytics like funnels, retention and events next to your ASO data.",
      icon: BarChart2,
      iconBg: "bg-[#f9bd2b]",
      iconColor: "text-black/80",
      connected: !!postHog?.connected,
      loading: !postHog,
      connectedAt: postHog?.connectedAt ?? null,
      detail: postHog?.projectName ? `Project ${postHog.projectName}` : null,
      connect: () => setShowPostHogModal(true),
      disconnect: handleDisconnectPostHog,
      disconnecting: disconnectingPostHog,
      settings: null,
    },
  ];

  const selected = integrationKey ? integrations.find((i) => i.key === integrationKey) : undefined;

  return (
    <div>
      {selected ? (
        <IntegrationDetail integration={selected} onBack={() => navigate("/integrations")} />
      ) : (
        <>
          <h1 className={pageTitle}>Integrations</h1>
          <p className={`text-[13px] ${textSecondary} mt-1 mb-6 max-w-xl`}>
            Connect the tools you already use with Marteso.
          </p>

          {INTEGRATION_SECTIONS.map((section) => {
            const items = integrations.filter((i) =>
              section.key === "active" ? i.connected : !i.connected && i.category === section.key,
            );

            if (items.length === 0) return null;

            return (
              <section key={section.key} className="mb-8">
                <h2 className={`text-[17px] font-semibold ${textPrimary}`}>{section.title}</h2>
                <p className={`text-[13px] ${textSecondary} mt-0.5 mb-3`}>{section.description}</p>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {items.map((integration) => (
                    <IntegrationCard
                      key={integration.key}
                      integration={integration}
                      onOpen={() => navigate(`/integrations/${integration.key}`)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </>
      )}

      {showAppleAdsModal && (
        <AppleAdsConnectModal
          onClose={() => setShowAppleAdsModal(false)}
          onConnected={refetchAppleAds}
          addToast={addToast}
        />
      )}

      {showGoogleAdsModal && (
        <GoogleAdsConnectModal
          onClose={() => setShowGoogleAdsModal(false)}
          onConnected={refetchGoogleAds}
          addToast={addToast}
          oauthAvailable={googleAds?.oauthAvailable ?? false}
          oauthRedirectUri={googleAds?.oauthRedirectUri ?? ""}
        />
      )}

      {showRevenueCatModal && bundleId && (
        <RevenueCatConnectModal
          bundleId={bundleId}
          onClose={() => setShowRevenueCatModal(false)}
          onConnected={refetchRevenueCat}
          addToast={addToast}
        />
      )}

      {showPostHogModal && (
        <PostHogConnectModal
          onClose={() => setShowPostHogModal(false)}
          onConnected={refetchPostHog}
          addToast={addToast}
        />
      )}
    </div>
  );
}
