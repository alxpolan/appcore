import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";
import { prisma } from "../../../config";
import { decryptNullable } from "../../../config/encryption";
import { DEFAULT_BUCKET_BOUNDARIES_SECONDS, parseBucketBoundaries } from "../../../services/paywall-timing";
import { runPaywallTimingRawReport, runPaywallTimingReport } from "../../../services/paywall-timing-report";
import { parseAudienceFilters, resolveDateRange } from "../../../services/posthog-audience";
import {
  appNotFoundWithListApps,
  getSettingsWithBundleId,
  jsonResult,
  mcpToolMessages,
  registerMutatingTool,
  textResult,
  verifyMcpAppAccess,
} from "./shared";
import { rangeSchema } from "./ads-tools-shared";

const bucketBoundariesSchema = z
  .array(z.number().positive())
  .optional()
  .describe(
    "Bucket boundaries in seconds, ascending, e.g. [60, 300, 900, 3600] for 1m/5m/15m/1h. Defaults to " +
      "[60, 300, 900, 3600] if omitted.",
  );

interface AnalysisContext {
  bundleId: string;
  posthogHost: string;
  posthogApiKey: string;
  posthogProjectId: string;
  anchorEvent: string;
  paywallSource: string | null;
  savedBoundaries?: number[];
}

async function resolvePaywallTimingContext(
  userId: string,
  args: { bundleId?: string; analysisId?: string; anchorEvent?: string; paywallSource?: string },
): Promise<AnalysisContext | { error: string }> {
  const { resolvedBundleId } = await getSettingsWithBundleId(userId, args.bundleId);

  if (!resolvedBundleId) return { error: mcpToolMessages.noBundleIdProvidedWithDefault };

  const app = await verifyMcpAppAccess(userId, resolvedBundleId);

  if (!app) return { error: appNotFoundWithListApps(resolvedBundleId) };

  const teamSettings = await prisma.teamSettings.findUnique({ where: { teamId: app.teamId! } });

  if (
    !teamSettings?.posthogConnectedAt ||
    !teamSettings.posthogHost ||
    !teamSettings.posthogApiKey ||
    !teamSettings.posthogProjectId
  ) {
    return { error: "PostHog is not connected. Set it up in Marteso settings." };
  }

  let effectiveAnchorEvent = args.anchorEvent;
  let effectivePaywallSource = args.paywallSource ?? null;
  let savedBoundaries: number[] | undefined;

  if (args.analysisId) {
    const saved = await prisma.paywallTimingAnalysis.findUnique({ where: { id: args.analysisId } });

    if (!saved || saved.bundleId !== app.bundleId) return { error: "Analysis not found" };

    effectiveAnchorEvent = effectiveAnchorEvent ?? saved.anchorEvent;
    effectivePaywallSource = args.paywallSource !== undefined ? effectivePaywallSource : saved.paywallSource;
    savedBoundaries = saved.bucketBoundariesSeconds as number[];
  }

  const apiKey = decryptNullable(teamSettings.posthogApiKey);

  if (!apiKey) return { error: "PostHog API key unavailable" };

  return {
    bundleId: app.bundleId,
    posthogHost: teamSettings.posthogHost,
    posthogApiKey: apiKey,
    posthogProjectId: teamSettings.posthogProjectId,
    anchorEvent: effectiveAnchorEvent?.trim() || "$first_event",
    paywallSource: effectivePaywallSource?.trim() || null,
    savedBoundaries,
  };
}

export function registerPaywallTimingTools(server: McpServer, userId: string) {
  // @ts-ignore
  server.registerTool(
    "list_paywall_timing_analyses",
    {
      description:
        "List the saved 'time to paywall vs conversion' analyses for an app (the In-App Optimization Lab page). " +
        "Each analysis has its own anchor event, optional paywall source filter, and bucket time boundaries. Use " +
        "get_paywall_timing with one of these IDs to run it, or create new ones with create_paywall_timing_analysis.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
      },
    },
    async ({ bundleId }: { bundleId?: string }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const analyses = await prisma.paywallTimingAnalysis.findMany({
        where: { bundleId: app.bundleId },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      });

      return jsonResult({ analyses });
    },
  );

  registerMutatingTool(
    server,
    userId,
    "create_paywall_timing_analysis",
    {
      description:
        "Create a new saved 'time to paywall vs conversion' analysis for the In-App Optimization Lab page. " +
        "Several can exist per app, each with its own anchor event, paywall source filter, and bucket times.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        name: z.string().min(1).describe("Display name for the analysis, e.g. 'Time to paywall vs conversion'."),
        anchorEvent: z
          .string()
          .optional()
          .describe("PostHog event the free-usage time is measured from. Defaults to '$first_event'."),
        paywallSource: z
          .string()
          .optional()
          .describe(
            "Only count paywall_shown events whose 'source' property matches this value, e.g. excludes a " +
              "paywall manually opened from Settings. Omit to count every source.",
          ),
        bucketBoundariesSeconds: bucketBoundariesSchema,
      },
    },
    async ({
      bundleId,
      name,
      anchorEvent,
      paywallSource,
      bucketBoundariesSeconds,
    }: {
      bundleId?: string;
      name: string;
      anchorEvent?: string;
      paywallSource?: string;
      bucketBoundariesSeconds?: number[];
    }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const cleanedBoundaries = parseBucketBoundaries(bucketBoundariesSeconds ?? DEFAULT_BUCKET_BOUNDARIES_SECONDS);

      if (!cleanedBoundaries) {
        return textResult("bucketBoundariesSeconds must be a non-empty array of positive numbers");
      }

      const count = await prisma.paywallTimingAnalysis.count({ where: { bundleId: app.bundleId } });
      const analysis = await prisma.paywallTimingAnalysis.create({
        data: {
          bundleId: app.bundleId,
          name: name.trim(),
          anchorEvent: anchorEvent?.trim() || "$first_event",
          paywallSource: paywallSource?.trim() || null,
          bucketBoundariesSeconds: cleanedBoundaries,
          sortOrder: count,
        },
      });

      return jsonResult({ analysis });
    },
    {
      summarize: (args) => ({
        summary: `Created paywall timing analysis "${args?.name}" for ${args?.bundleId ?? "default app"}`,
        entityType: "paywallTimingAnalysis",
      }),
    },
  );

  registerMutatingTool(
    server,
    userId,
    "update_paywall_timing_analysis",
    {
      description: "Update a saved paywall timing analysis. Only the fields you pass are changed.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID. Uses the user's default app if omitted."),
        analysisId: z.string().describe("Analysis ID, from list_paywall_timing_analyses."),
        name: z.string().min(1).optional().describe("New display name."),
        anchorEvent: z.string().optional().describe("New anchor event."),
        paywallSource: z
          .string()
          .nullable()
          .optional()
          .describe("New paywall source filter. Pass null or an empty string to clear it (count every source)."),
        bucketBoundariesSeconds: bucketBoundariesSchema,
      },
    },
    async ({
      bundleId,
      analysisId,
      name,
      anchorEvent,
      paywallSource,
      bucketBoundariesSeconds,
    }: {
      bundleId?: string;
      analysisId: string;
      name?: string;
      anchorEvent?: string;
      paywallSource?: string | null;
      bucketBoundariesSeconds?: number[];
    }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const existing = await prisma.paywallTimingAnalysis.findUnique({ where: { id: analysisId } });

      if (!existing || existing.bundleId !== app.bundleId) return textResult("Analysis not found");

      const data: { name?: string; anchorEvent?: string; paywallSource?: string | null; bucketBoundariesSeconds?: number[] } =
        {};

      if (name !== undefined) data.name = name.trim();
      if (anchorEvent !== undefined) data.anchorEvent = anchorEvent.trim() || "$first_event";
      if (paywallSource !== undefined) data.paywallSource = paywallSource?.trim() || null;

      if (bucketBoundariesSeconds !== undefined) {
        const cleanedBoundaries = parseBucketBoundaries(bucketBoundariesSeconds);

        if (!cleanedBoundaries) {
          return textResult("bucketBoundariesSeconds must be a non-empty array of positive numbers");
        }

        data.bucketBoundariesSeconds = cleanedBoundaries;
      }

      const analysis = await prisma.paywallTimingAnalysis.update({ where: { id: analysisId }, data });

      return jsonResult({ analysis });
    },
    {
      summarize: (args) => ({
        summary: `Updated paywall timing analysis ${args?.analysisId}`,
        entityType: "paywallTimingAnalysis",
        entityId: args?.analysisId,
      }),
    },
  );

  registerMutatingTool(
    server,
    userId,
    "delete_paywall_timing_analysis",
    {
      description: "Delete a saved paywall timing analysis.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID. Uses the user's default app if omitted."),
        analysisId: z.string().describe("Analysis ID, from list_paywall_timing_analyses."),
      },
    },
    async ({ bundleId, analysisId }: { bundleId?: string; analysisId: string }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const existing = await prisma.paywallTimingAnalysis.findUnique({ where: { id: analysisId } });

      if (!existing || existing.bundleId !== app.bundleId) return textResult("Analysis not found");

      await prisma.paywallTimingAnalysis.delete({ where: { id: analysisId } });

      return jsonResult({ ok: true, analysisId });
    },
    {
      summarize: (args) => ({
        summary: `Deleted paywall timing analysis ${args?.analysisId}`,
        entityType: "paywallTimingAnalysis",
        entityId: args?.analysisId,
      }),
    },
  );

  // @ts-ignore
  server.registerTool(
    "get_paywall_timing",
    {
      description:
        "Run a 'time to paywall vs conversion' analysis for all users of an app: buckets users by how long they " +
        "explored for free before their first paywall view, and shows direct-purchase and trial conversion, an " +
        "adjusted conversion rate, and trial cancellation (read from RevenueCat's real auto-renew status, not a " +
        "guess). Pass analysisId to reuse a saved analysis's anchor event / paywall source / bucket times from " +
        "list_paywall_timing_analyses, or pass those fields directly for an ad-hoc run — explicit fields override " +
        "the saved analysis's values. Family-shared subscribers are always excluded.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        analysisId: z
          .string()
          .optional()
          .describe("Saved analysis ID, from list_paywall_timing_analyses, to reuse its configuration."),
        anchorEvent: z
          .string()
          .optional()
          .describe("Event the free-usage time is measured from. Defaults to '$first_event'."),
        paywallSource: z
          .string()
          .optional()
          .describe("Only count paywall_shown events whose 'source' property matches this value."),
        bucketBoundariesSeconds: bucketBoundariesSchema,
        ...rangeSchema,
        country: z.string().optional().describe("Only count users whose RevenueCat country matches, e.g. 'DE'."),
        platform: z.string().optional().describe("Only count users on this platform, e.g. 'ios' or 'android'."),
        appVersion: z.string().optional().describe("Only count users on this exact app version string."),
      },
    },
    async ({
      bundleId,
      analysisId,
      anchorEvent,
      paywallSource,
      bucketBoundariesSeconds,
      days,
      period,
      startDate,
      endDate,
      country,
      platform,
      appVersion,
    }) => {
      const ctx = await resolvePaywallTimingContext(userId, { bundleId, analysisId, anchorEvent, paywallSource });

      if ("error" in ctx) return textResult(ctx.error);

      const cleanedBoundaries = parseBucketBoundaries(
        bucketBoundariesSeconds ?? ctx.savedBoundaries ?? DEFAULT_BUCKET_BOUNDARIES_SECONDS,
      );

      if (!cleanedBoundaries) {
        return textResult("bucketBoundariesSeconds must be a non-empty array of positive numbers");
      }

      const range = resolveDateRange(
        { days: days != null ? String(days) : undefined, period, startDate, endDate },
        new Date(),
      );

      if ("error" in range) return textResult(range.error);

      const report = await runPaywallTimingReport({
        bundleId: ctx.bundleId,
        posthogHost: ctx.posthogHost,
        posthogApiKey: ctx.posthogApiKey,
        posthogProjectId: ctx.posthogProjectId,
        anchorEvent: ctx.anchorEvent,
        paywallSource: ctx.paywallSource,
        bucketBoundariesSeconds: cleanedBoundaries,
        since: range.since,
        until: range.until,
        audienceFilters: parseAudienceFilters({ country, platform, appVersion }),
      });

      return jsonResult(report);
    },
  );

  // @ts-ignore
  server.registerTool(
    "get_paywall_timing_raw",
    {
      description:
        "Get the raw, per-user list behind a 'time to paywall vs conversion' analysis: one row per trial start " +
        "or direct purchase, each with the exact (unbucketed) number of seconds between the anchor event and " +
        "the first paywall view, whether it converted, and whether RevenueCat reports the trial as cancelled. " +
        "Use this for detail/export; use get_paywall_timing for the aggregated bucket table. Pass analysisId to " +
        "reuse a saved analysis's anchor event / paywall source, or pass those fields directly. Family-shared " +
        "subscribers are always excluded.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        analysisId: z
          .string()
          .optional()
          .describe("Saved analysis ID, from list_paywall_timing_analyses, to reuse its configuration."),
        anchorEvent: z
          .string()
          .optional()
          .describe("Event the free-usage time is measured from. Defaults to '$first_event'."),
        paywallSource: z
          .string()
          .optional()
          .describe("Only count paywall_shown events whose 'source' property matches this value."),
        ...rangeSchema,
        country: z.string().optional().describe("Only count users whose RevenueCat country matches, e.g. 'DE'."),
        platform: z.string().optional().describe("Only count users on this platform, e.g. 'ios' or 'android'."),
        appVersion: z.string().optional().describe("Only count users on this exact app version string."),
      },
    },
    async ({
      bundleId,
      analysisId,
      anchorEvent,
      paywallSource,
      days,
      period,
      startDate,
      endDate,
      country,
      platform,
      appVersion,
    }) => {
      const ctx = await resolvePaywallTimingContext(userId, { bundleId, analysisId, anchorEvent, paywallSource });

      if ("error" in ctx) return textResult(ctx.error);

      const range = resolveDateRange(
        { days: days != null ? String(days) : undefined, period, startDate, endDate },
        new Date(),
      );

      if ("error" in range) return textResult(range.error);

      const report = await runPaywallTimingRawReport({
        bundleId: ctx.bundleId,
        posthogHost: ctx.posthogHost,
        posthogApiKey: ctx.posthogApiKey,
        posthogProjectId: ctx.posthogProjectId,
        anchorEvent: ctx.anchorEvent,
        paywallSource: ctx.paywallSource,
        since: range.since,
        until: range.until,
        audienceFilters: parseAudienceFilters({ country, platform, appVersion }),
      });

      return jsonResult(report);
    },
  );
}
