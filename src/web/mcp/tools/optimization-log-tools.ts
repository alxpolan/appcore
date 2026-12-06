import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";
import { OptimizationLogLane } from "@prisma/client";
import { prisma } from "../../../config";
import { computeOptimizationLogTrialCounts } from "../../../services/optimization-log-trial-counts";
import {
  appNotFoundWithListApps,
  getSettingsWithBundleId,
  jsonResult,
  mcpToolMessages,
  registerMutatingTool,
  textResult,
  verifyMcpAppAccess,
} from "./shared";

const laneSchema = z
  .enum(["PRICE", "ADS", "POSTHOG", "DESIGN"])
  .describe("Which change-log lane: PRICE, ADS, POSTHOG (flags, paywall type, taps), or DESIGN (paywall design).");

const countriesSchema = z
  .array(z.string().regex(/^[A-Za-z]{2}$/))
  .describe("2-letter country codes this entry applies to, e.g. ['DE', 'US']. Omit or leave empty for all countries.");

function parseDate(value: string): Date | null {
  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

export function registerOptimizationLogTools(server: McpServer, userId: string) {
  // @ts-ignore
  server.registerTool(
    "list_optimization_log_entries",
    {
      description:
        "List the Change Log entries for an app's In-App Optimization page: a timeline of what changed and when, " +
        "across 4 lanes (PRICE, ADS, POSTHOG, DESIGN). Use this to see what price/ads/flag/design changes were " +
        "active on a given date before interpreting a metrics shift.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        lane: laneSchema.optional().describe("Only return entries in this lane. Omit for all lanes."),
        country: z
          .string()
          .regex(/^[A-Za-z]{2}$/)
          .optional()
          .describe("Only return entries scoped to this 2-letter country, plus entries that apply to all countries."),
      },
    },
    async ({ bundleId, lane, country }: { bundleId?: string; lane?: OptimizationLogLane; country?: string }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const entries = await prisma.optimizationLogEntry.findMany({
        where: {
          bundleId: app.bundleId,
          ...(lane ? { lane } : {}),
          ...(country ? { OR: [{ countries: { isEmpty: true } }, { countries: { has: country.toUpperCase() } }] } : {}),
        },
        orderBy: [{ startDate: "asc" }],
      });

      return jsonResult({ entries });
    },
  );

  // @ts-ignore
  server.registerTool(
    "get_optimization_log_trial_counts",
    {
      description:
        "Get the same per-day data behind the Change Log's Trials / +All / Total / Adj. bars for an app: for " +
        "each day, trial starts, lifetime purchases, direct subscriptions, new users, and the Total Conv / " +
        "Adjusted Conv cohort counts (see get_paywall_timing for how these are computed). Pass country to scope " +
        "it to one country, matching the timeline's country filter.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        startDate: z.string().describe("Start date, e.g. '2026-11-01'."),
        endDate: z.string().describe("End date, e.g. '2026-12-05'."),
        country: z
          .string()
          .regex(/^[A-Za-z]{2}$/)
          .optional()
          .describe("Only count trials/purchases/new users from this 2-letter country."),
      },
    },
    async ({
      bundleId,
      startDate,
      endDate,
      country,
    }: {
      bundleId?: string;
      startDate: string;
      endDate: string;
      country?: string;
    }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const cleanedStartDate = parseDate(startDate);

      if (!cleanedStartDate) return textResult("startDate is not a valid date");

      const cleanedEndDate = parseDate(endDate);

      if (!cleanedEndDate) return textResult("endDate is not a valid date");

      const counts = await computeOptimizationLogTrialCounts(
        app.bundleId,
        cleanedStartDate,
        cleanedEndDate,
        country ? country.toUpperCase() : null,
      );

      return jsonResult({ counts });
    },
  );

  registerMutatingTool(
    server,
    userId,
    "create_optimization_log_entry",
    {
      description:
        "Add a Change Log entry to an app's In-App Optimization timeline, e.g. 'Hard Paywall' in the POSTHOG lane " +
        "from 2026-11-19, or 'A/B Price in DE' in the PRICE lane with an end date once it stopped. Leave endDate " +
        "unset for an entry that is still ongoing.",
      inputSchema: {
        bundleId: z.string().optional().describe("App bundle ID. Uses the user's default app if omitted."),
        lane: laneSchema,
        label: z.string().min(1).describe("Short description of the change, e.g. 'Hard Paywall' or 'New ads UK'."),
        countries: countriesSchema.optional(),
        startDate: z.string().describe("Start date, e.g. '2026-11-19'."),
        endDate: z.string().optional().describe("End date, e.g. '2026-11-30'. Omit if still ongoing."),
      },
    },
    async ({
      bundleId,
      lane,
      label,
      countries,
      startDate,
      endDate,
    }: {
      bundleId?: string;
      lane: OptimizationLogLane;
      label: string;
      countries?: string[];
      startDate: string;
      endDate?: string;
    }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const cleanedStartDate = parseDate(startDate);

      if (!cleanedStartDate) return textResult("startDate is not a valid date");

      const cleanedEndDate = endDate ? parseDate(endDate) : null;

      if (endDate && !cleanedEndDate) return textResult("endDate is not a valid date");

      if (cleanedEndDate && cleanedEndDate < cleanedStartDate) {
        return textResult("endDate must be on or after startDate");
      }

      const cleanedCountries = [...new Set((countries ?? []).map((c) => c.toUpperCase()))];

      const entry = await prisma.optimizationLogEntry.create({
        data: {
          bundleId: app.bundleId,
          lane,
          label: label.trim(),
          countries: cleanedCountries,
          startDate: cleanedStartDate,
          endDate: cleanedEndDate,
        },
      });

      return jsonResult({ entry });
    },
    {
      summarize: (args) => ({
        summary: `Added "${args?.label}" to the ${args?.lane} change log for ${args?.bundleId ?? "default app"}`,
        entityType: "optimizationLogEntry",
      }),
    },
  );

  registerMutatingTool(
    server,
    userId,
    "update_optimization_log_entry",
    {
      description: "Update a Change Log entry. Only the fields you pass are changed.",
      inputSchema: {
        bundleId: z.string().optional().describe("App bundle ID. Uses the user's default app if omitted."),
        entryId: z.string().describe("Entry ID, from list_optimization_log_entries."),
        lane: laneSchema.optional(),
        label: z.string().min(1).optional().describe("New label."),
        countries: countriesSchema.optional(),
        startDate: z.string().optional().describe("New start date, e.g. '2026-11-19'."),
        endDate: z.string().nullable().optional().describe("New end date, or null to mark it as still ongoing."),
      },
    },
    async ({
      bundleId,
      entryId,
      lane,
      label,
      countries,
      startDate,
      endDate,
    }: {
      bundleId?: string;
      entryId: string;
      lane?: OptimizationLogLane;
      label?: string;
      countries?: string[];
      startDate?: string;
      endDate?: string | null;
    }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const existing = await prisma.optimizationLogEntry.findUnique({ where: { id: entryId } });

      if (!existing || existing.bundleId !== app.bundleId) return textResult("Entry not found");

      const data: {
        lane?: OptimizationLogLane;
        label?: string;
        countries?: string[];
        startDate?: Date;
        endDate?: Date | null;
      } = {};

      if (lane !== undefined) data.lane = lane;
      if (label !== undefined) data.label = label.trim();
      if (countries !== undefined) data.countries = [...new Set(countries.map((c) => c.toUpperCase()))];

      if (startDate !== undefined) {
        const cleanedStartDate = parseDate(startDate);

        if (!cleanedStartDate) return textResult("startDate is not a valid date");

        data.startDate = cleanedStartDate;
      }

      if (endDate !== undefined) {
        if (endDate === null) {
          data.endDate = null;
        } else {
          const cleanedEndDate = parseDate(endDate);

          if (!cleanedEndDate) return textResult("endDate is not a valid date");

          data.endDate = cleanedEndDate;
        }
      }

      const effectiveStart = data.startDate ?? existing.startDate;
      const effectiveEnd = data.endDate !== undefined ? data.endDate : existing.endDate;

      if (effectiveEnd && effectiveEnd < effectiveStart) {
        return textResult("endDate must be on or after startDate");
      }

      const entry = await prisma.optimizationLogEntry.update({ where: { id: entryId }, data });

      return jsonResult({ entry });
    },
    {
      summarize: (args) => ({
        summary: `Updated optimization log entry ${args?.entryId}`,
        entityType: "optimizationLogEntry",
        entityId: args?.entryId,
      }),
    },
  );

  registerMutatingTool(
    server,
    userId,
    "delete_optimization_log_entry",
    {
      description: "Delete a Change Log entry.",
      inputSchema: {
        bundleId: z.string().optional().describe("App bundle ID. Uses the user's default app if omitted."),
        entryId: z.string().describe("Entry ID, from list_optimization_log_entries."),
      },
    },
    async ({ bundleId, entryId }: { bundleId?: string; entryId: string }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const existing = await prisma.optimizationLogEntry.findUnique({ where: { id: entryId } });

      if (!existing || existing.bundleId !== app.bundleId) return textResult("Entry not found");

      await prisma.optimizationLogEntry.delete({ where: { id: entryId } });

      return jsonResult({ ok: true, entryId });
    },
    {
      summarize: (args) => ({
        summary: `Deleted optimization log entry ${args?.entryId}`,
        entityType: "optimizationLogEntry",
        entityId: args?.entryId,
      }),
    },
  );
}
