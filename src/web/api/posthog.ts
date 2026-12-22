import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma, logger } from "../../config";
import { requireAuth, requireTeamAdmin, loadTeamSettings, bundleAccess, memberAllowedApp, verifyAppOwnership } from "../auth";
import { decryptNullable, encrypt } from "../../config/encryption";
import { listPostHogProjects, normalizePostHogHost, queryPostHogHogQL } from "../../services/posthog";
import { computeMilestoneCompletions, type MilestoneDefinition, type MilestoneVariant } from "../../services/posthog-milestones";
import { DEFAULT_BUCKET_BOUNDARIES_SECONDS, MATURITY_DAYS } from "../../services/paywall-timing";
import { runPaywallTimingRawReport, runPaywallTimingReport } from "../../services/paywall-timing-report";
import { loadAudience, parseAudienceFilters, resolveDateRange } from "../../services/posthog-audience";

export const postHogRouter = Router();

postHogRouter.use(requireAuth);

postHogRouter.get("/status", loadTeamSettings, async (req, res) => {
  const s = req.teamSettings;

  res.json({
    connected: !!s?.posthogConnectedAt,
    host: s?.posthogHost ?? null,
    organizationName: s?.posthogOrganizationName ?? null,
    projectId: s?.posthogProjectId ?? null,
    projectName: s?.posthogProjectName ?? null,
    connectedAt: s?.posthogConnectedAt?.toISOString() ?? null,
  });
});

const APP_NAME_LOOKBACK_DAYS = 90;

postHogRouter.get("/app-names", loadTeamSettings, async (req, res) => {
  const s = req.teamSettings;

  if (!s?.posthogConnectedAt || !s.posthogHost || !s.posthogApiKey || !s.posthogProjectId) {
    res.status(400).json({ error: "PostHog is not connected" });

    return;
  }

  const apiKey = decryptNullable(s.posthogApiKey);

  if (!apiKey) {
    res.status(400).json({ error: "PostHog API key unavailable" });

    return;
  }

  try {
    const apps = await prisma.app.findMany({
      where: { teamId: req.user!.teamId, isOwnApp: true },
      select: { id: true, name: true, displayName: true, postHogAppName: true },
      orderBy: { name: "asc" },
    });
    const visible =
      req.user!.role === "ADMIN"
        ? apps
        : (
            await Promise.all(
              apps.map(async (app) => ({
                app,
                allowed: await memberAllowedApp(req.user!.userId, req.user!.teamId, app.id),
              })),
            )
          )
            .filter(({ allowed }) => allowed)
            .map(({ app }) => app);
    const { results } = await queryPostHogHogQL(
      s.posthogHost,
      apiKey,
      s.posthogProjectId,
      `SELECT properties.$app_name AS app_name, count() AS events FROM events WHERE timestamp > now() - INTERVAL ${APP_NAME_LOOKBACK_DAYS} DAY AND properties.$app_name IS NOT NULL GROUP BY app_name ORDER BY events DESC LIMIT 100`,
      {},
    );
    const appNames = results.map((row) => {
      const [name, events] = row;

      if (typeof name !== "string" || typeof events !== "number") {
        throw new Error("PostHog returned an unexpected app name row");
      }

      return { name, events };
    });

    res.json({ apps: visible, appNames, lookbackDays: APP_NAME_LOOKBACK_DAYS });
  } catch (err) {
    logger.error("[posthog] app names failed", { err: String((err as Error)?.message ?? err) });
    res.status(500).json({ error: "Failed to load PostHog app names" });
  }
});

postHogRouter.post("/app-name", async (req, res) => {
  if (!(await requireTeamAdmin(req, res))) return;

  const { appId, appName } = req.body as { appId?: string; appName?: string | null };

  if (!appId) {
    res.status(400).json({ error: "appId is required" });

    return;
  }

  const app = await verifyAppOwnership(req, res, appId);

  if (!app) return;

  const postHogAppName = typeof appName === "string" && appName.trim() !== "" ? appName.trim() : null;

  await prisma.app.update({ where: { id: app.id }, data: { postHogAppName } });

  res.json({ ok: true, appId: app.id, postHogAppName });
});

postHogRouter.post("/connect", async (req, res) => {
  try {
    if (!(await requireTeamAdmin(req, res))) return;
    const teamId = req.user!.teamId!;

    const { apiKey, host, projectId } = req.body as Record<string, string>;

    if (!apiKey || !host) {
      res.status(400).json({ error: "host and apiKey are required" });

      return;
    }

    let normalizedHost: string;
    try {
      normalizedHost = normalizePostHogHost(host);
    } catch (err: any) {
      res.status(400).json({ error: err.message });

      return;
    }

    let projects: { projectId: string; projectName: string; organizationName: string }[];
    try {
      projects = await listPostHogProjects(normalizedHost, apiKey);
    } catch (err: any) {
      logger.warn("[posthog] credential verification failed", {
        err: String(err?.message ?? err),
        status: err?.response?.status,
        body: err?.response?.data,
      });
      res.status(400).json({ error: "Could not verify this API key with PostHog. Double-check the host and key and try again." });

      return;
    }

    let selected = projects.find((p) => p.projectId === projectId);

    if (!selected) {
      if (projectId) {
        res.status(400).json({ error: "That project isn't accessible with this API key." });

        return;
      }

      if (projects.length > 1) {
        res.json({ needsProjectSelection: true, projects });

        return;
      }

      selected = projects[0];
    }

    const connectedAt = new Date();

    await prisma.teamSettings.upsert({
      where: { teamId },
      create: {
        teamId,
        posthogHost: normalizedHost,
        posthogApiKey: encrypt(apiKey),
        posthogOrganizationName: selected.organizationName,
        posthogProjectId: selected.projectId,
        posthogProjectName: selected.projectName,
        posthogConnectedAt: connectedAt,
      },
      update: {
        posthogHost: normalizedHost,
        posthogApiKey: encrypt(apiKey),
        posthogOrganizationName: selected.organizationName,
        posthogProjectId: selected.projectId,
        posthogProjectName: selected.projectName,
        posthogConnectedAt: connectedAt,
      },
    });

    res.json({
      ok: true,
      projectId: selected.projectId,
      projectName: selected.projectName,
      connectedAt: connectedAt.toISOString(),
    });
  } catch (err: any) {
    logger.error("[posthog] connect error", { err: String(err?.message ?? err) });
    res.status(500).json({ error: err.message });
  }
});

postHogRouter.post("/disconnect", async (req, res) => {
  try {
    if (!(await requireTeamAdmin(req, res))) return;
    const teamId = req.user!.teamId!;

    await prisma.teamSettings.updateMany({
      where: { teamId },
      data: {
        posthogHost: null,
        posthogApiKey: null,
        posthogOrganizationName: null,
        posthogProjectId: null,
        posthogProjectName: null,
        posthogConnectedAt: null,
      },
    });

    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

postHogRouter.get("/milestones", bundleAccess("query", "bundleId"), async (req, res) => {
  const milestones = (req.bundleApp!.postHogMilestones as MilestoneDefinition[] | null) ?? [];
  const variants = (req.bundleApp!.postHogMilestoneVariants as MilestoneVariant[] | null) ?? [];

  res.json({ milestones, variants });
});

postHogRouter.put("/milestones", bundleAccess("body", "bundleId"), async (req, res) => {
  try {
    const ownApp = req.bundleApp!;
    const { milestones, variants } = req.body as { milestones: unknown; variants?: unknown };

    if (!Array.isArray(milestones)) {
      res.status(400).json({ error: "milestones must be an array" });

      return;
    }

    const cleaned: MilestoneDefinition[] = [];

    for (const entry of milestones as Record<string, unknown>[]) {
      const eventName = typeof entry?.eventName === "string" ? entry.eventName.trim() : "";
      const label = typeof entry?.label === "string" ? entry.label.trim() : "";
      const minCount = Number(entry?.minCount);

      if (!eventName || !label || !Number.isFinite(minCount) || minCount < 1) {
        res.status(400).json({ error: "Each milestone needs an event name, a label and a minimum count of at least 1" });

        return;
      }

      cleaned.push({ eventName, label, minCount: Math.trunc(minCount), splitByVariant: entry?.splitByVariant !== false });
    }

    const cleanedVariants: MilestoneVariant[] = [];

    if (variants !== undefined) {
      if (!Array.isArray(variants)) {
        res.status(400).json({ error: "variants must be an array" });

        return;
      }

      for (const entry of variants as Record<string, unknown>[]) {
        const label = typeof entry?.label === "string" ? entry.label.trim() : "";
        const flagKey = typeof entry?.flagKey === "string" ? entry.flagKey.trim() : "";
        const flagValue = typeof entry?.flagValue === "string" ? entry.flagValue.trim() : "";

        if (!label || !flagKey || !flagValue) {
          res.status(400).json({ error: "Each variant needs a label, a flag key and a flag value" });

          return;
        }

        cleanedVariants.push({ key: `${flagKey}::${flagValue}`, label, flagKey, flagValue });
      }

      await prisma.app.update({
        where: { id: ownApp.id },
        data: {
          postHogMilestones: cleaned as unknown as Prisma.InputJsonValue,
          postHogMilestoneVariants: cleanedVariants as unknown as Prisma.InputJsonValue,
        },
      });

      res.json({ ok: true, milestones: cleaned, variants: cleanedVariants });

      return;
    }

    await prisma.app.update({
      where: { id: ownApp.id },
      data: { postHogMilestones: cleaned as unknown as Prisma.InputJsonValue },
    });

    res.json({ ok: true, milestones: cleaned });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

function parseCommonPaywallTimingParams(q: Record<string, string | undefined>) {
  const anchorEvent = typeof q.anchorEvent === "string" && q.anchorEvent.length > 0 ? q.anchorEvent : "$first_event";
  const paywallSource = typeof q.paywallSource === "string" && q.paywallSource.length > 0 ? q.paywallSource : null;
  const maturityDaysRaw = typeof q.maturityDays === "string" ? parseInt(q.maturityDays, 10) : NaN;
  const maturityDays = Number.isFinite(maturityDaysRaw) ? Math.min(365, Math.max(1, maturityDaysRaw)) : MATURITY_DAYS;

  return { anchorEvent, paywallSource, maturityDays };
}

postHogRouter.get("/paywall-timing", loadTeamSettings, bundleAccess("query", "bundleId"), async (req, res) => {
  const s = req.teamSettings;

  if (!s?.posthogConnectedAt || !s.posthogHost || !s.posthogApiKey || !s.posthogProjectId) {
    res.status(400).json({ error: "PostHog is not connected" });

    return;
  }

  try {
    const bundleId = req.bundleApp!.bundleId;
    const apiKey = decryptNullable(s.posthogApiKey);

    if (!apiKey) {
      res.status(400).json({ error: "PostHog API key unavailable" });

      return;
    }

    const q = req.query as Record<string, string | undefined>;
    const range = resolveDateRange(q, new Date());

    if ("error" in range) {
      res.status(400).json({ error: range.error });

      return;
    }

    const { anchorEvent, paywallSource, maturityDays } = parseCommonPaywallTimingParams(q);

    const bucketBoundariesSeconds =
      typeof q.buckets === "string" && q.buckets.length > 0
        ? q.buckets
            .split(",")
            .map((n) => parseInt(n, 10))
            .filter((n) => Number.isFinite(n) && n > 0)
        : DEFAULT_BUCKET_BOUNDARIES_SECONDS;

    if (bucketBoundariesSeconds.length === 0) {
      res.status(400).json({ error: "buckets must contain at least one positive number of seconds" });

      return;
    }

    const report = await runPaywallTimingReport({
      bundleId,
      posthogHost: s.posthogHost,
      posthogApiKey: apiKey,
      posthogProjectId: s.posthogProjectId,
      anchorEvent,
      paywallSource,
      bucketBoundariesSeconds,
      since: range.since,
      until: range.until,
      audienceFilters: parseAudienceFilters(q),
      maturityDays,
    });

    res.json({ ok: true, ...report });
  } catch (err) {
    logger.error("[posthog] paywall timing failed", { err: String((err as Error)?.message ?? err) });
    res.status(500).json({ error: "Failed to compute paywall timing" });
  }
});

postHogRouter.get("/paywall-timing/raw", loadTeamSettings, bundleAccess("query", "bundleId"), async (req, res) => {
  const s = req.teamSettings;

  if (!s?.posthogConnectedAt || !s.posthogHost || !s.posthogApiKey || !s.posthogProjectId) {
    res.status(400).json({ error: "PostHog is not connected" });

    return;
  }

  try {
    const bundleId = req.bundleApp!.bundleId;
    const apiKey = decryptNullable(s.posthogApiKey);

    if (!apiKey) {
      res.status(400).json({ error: "PostHog API key unavailable" });

      return;
    }

    const q = req.query as Record<string, string | undefined>;
    const range = resolveDateRange(q, new Date());

    if ("error" in range) {
      res.status(400).json({ error: range.error });

      return;
    }

    const { anchorEvent, paywallSource, maturityDays } = parseCommonPaywallTimingParams(q);

    const report = await runPaywallTimingRawReport({
      bundleId,
      posthogHost: s.posthogHost,
      posthogApiKey: apiKey,
      posthogProjectId: s.posthogProjectId,
      anchorEvent,
      paywallSource,
      since: range.since,
      until: range.until,
      audienceFilters: parseAudienceFilters(q),
      maturityDays,
    });

    res.json({ ok: true, ...report });
  } catch (err) {
    logger.error("[posthog] paywall timing raw failed", { err: String((err as Error)?.message ?? err) });
    res.status(500).json({ error: "Failed to compute raw paywall timing data" });
  }
});

postHogRouter.get("/engagement", loadTeamSettings, bundleAccess("query", "bundleId"), async (req, res) => {
  const s = req.teamSettings;
  const app = req.bundleApp!;

  if (!s?.posthogConnectedAt || !s.posthogHost || !s.posthogApiKey || !s.posthogProjectId) {
    res.json({ available: false, reason: "no-posthog", totalUsers: 0, milestones: [], variants: [] });

    return;
  }

  if (!app.revenueCatConnectedAt) {
    res.json({ available: false, reason: "no-revenuecat", totalUsers: 0, milestones: [], variants: [] });

    return;
  }

  const milestoneDefs = (app.postHogMilestones as MilestoneDefinition[] | null) ?? [];

  try {
    const apiKey = decryptNullable(s.posthogApiKey);

    if (!apiKey) {
      res.status(400).json({ error: "PostHog API key unavailable" });

      return;
    }

    const q = req.query as Record<string, string | undefined>;
    const range = resolveDateRange(q, new Date());

    if ("error" in range) {
      res.status(400).json({ error: range.error });

      return;
    }

    const { distinctIds, filterOptions, capped, excludedFamilyShared } = await loadAudience(
      app.bundleId,
      range.since,
      range.until,
      parseAudienceFilters(q),
    );

    if (milestoneDefs.length === 0) {
      res.json({ available: true, reason: "no-milestones", totalUsers: 0, filterOptions, milestones: [], variants: [] });

      return;
    }

    if (distinctIds.length === 0) {
      res.json({
        available: true,
        totalUsers: 0,
        filterOptions,
        milestones: milestoneDefs.map((m) => ({ ...m, completed: 0 })),
        variants: [],
        capped,
        excludedFamilyShared,
      });

      return;
    }

    const variantDefs = (app.postHogMilestoneVariants as MilestoneVariant[] | null) ?? [];
    const { milestones, variants } = await computeMilestoneCompletions(
      s.posthogHost,
      apiKey,
      s.posthogProjectId,
      distinctIds,
      milestoneDefs,
      variantDefs,
      app.postHogAppName,
    );

    res.json({
      available: true,
      totalUsers: distinctIds.length,
      filterOptions,
      milestones,
      variants,
      capped,
      excludedFamilyShared,
    });
  } catch (err) {
    logger.error("[posthog] engagement failed", { err: String((err as Error)?.message ?? err) });
    res.status(500).json({ error: "Failed to compute engagement" });
  }
});
