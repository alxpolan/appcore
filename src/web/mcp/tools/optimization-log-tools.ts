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

function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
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
        "each day (every day in range, zero-filled — not just days with activity), trial starts, lifetime " +
        "purchases, direct subscriptions, new users, and the Total Conv / Adjusted Conv cohort counts (see " +
        "get_paywall_timing for how these are computed). Also returns the totals summed across the range. " +
        "Pass entryId to automatically use that Change Log entry's own date range and countries (from " +
        "list_optimization_log_entries) instead of specifying startDate/endDate/country by hand — the easiest " +
        "way to answer 'how did metrics look during this change'.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        entryId: z
          .string()
          .optional()
          .describe(
            "Change Log entry ID, from list_optimization_log_entries. Uses that entry's startDate, endDate " +
              "(or now, if still ongoing) and countries automatically. When set, startDate/endDate/country are ignored.",
          ),
        startDate: z.string().optional().describe("Start date, e.g. '2026-11-01'. Required unless entryId is set."),
        endDate: z.string().optional().describe("End date, e.g. '2026-12-05'. Required unless entryId is set."),
        country: z
          .string()
          .regex(/^[A-Za-z]{2}$/)
          .optional()
          .describe("Only count trials/purchases/new users from this 2-letter country. Ignored if entryId is set."),
      },
    },
    async ({
      bundleId,
      entryId,
      startDate,
      endDate,
      country,
    }: {
      bundleId?: string;
      entryId?: string;
      startDate?: string;
      endDate?: string;
      country?: string;
    }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);

      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      let cleanedStartDate: Date | null;
      let cleanedEndDate: Date | null;
      let countries: string[] | null;
      let entry: { id: string; label: string } | null = null;

      if (entryId) {
        const logEntry = await prisma.optimizationLogEntry.findUnique({ where: { id: entryId } });

        if (!logEntry || logEntry.bundleId !== app.bundleId) return textResult("Entry not found");

        cleanedStartDate = logEntry.startDate;
        cleanedEndDate = logEntry.endDate ?? new Date();
        countries = logEntry.countries.length ? logEntry.countries : null;
        entry = { id: logEntry.id, label: logEntry.label };
      } else {
        if (!startDate || !endDate) return textResult("Either entryId, or both startDate and endDate, are required");

        cleanedStartDate = parseDate(startDate);

        if (!cleanedStartDate) return textResult("startDate is not a valid date");

        cleanedEndDate = parseDate(endDate);

        if (!cleanedEndDate) return textResult("endDate is not a valid date");

        countries = country ? [country.toUpperCase()] : null;
      }

      const counts = await computeOptimizationLogTrialCounts(app.bundleId, cleanedStartDate, cleanedEndDate, countries);

      const totals = counts.reduce(
        (sum, day) => ({
          trials: sum.trials + day.trials,
          lifetimes: sum.lifetimes + day.lifetimes,
          subscriptions: sum.subscriptions + day.subscriptions,
          newUsers: sum.newUsers + day.newUsers,
          totalConv: sum.totalConv + day.totalConv,
          adjustedConv: sum.adjustedConv + day.adjustedConv,
        }),
        { trials: 0, lifetimes: 0, subscriptions: 0, newUsers: 0, totalConv: 0, adjustedConv: 0 },
      );

      return jsonResult({
        entry,
        startDate: toDateOnly(cleanedStartDate),
        endDate: toDateOnly(cleanedEndDate),
        countries,
        totals,
        counts,
      });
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
        notes: z
          .string()
          .optional()
          .describe("Longer free-text detail, only shown when the entry is clicked open (not on the timeline bar)."),
        countries: countriesSchema.optional(),
        startDate: z.string().describe("Start date, e.g. '2026-11-19'."),
        endDate: z.string().optional().describe("End date, e.g. '2026-11-30'. Omit if still ongoing."),
      },
    },
    async ({
      bundleId,
      lane,
      label,
      notes,
      countries,
      startDate,
      endDate,
    }: {
      bundleId?: string;
      lane: OptimizationLogLane;
      label: string;
      notes?: string;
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
          notes: notes?.trim() || null,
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
        notes: z
          .string()
          .nullable()
          .optional()
          .describe("New notes text, only shown when the entry is clicked open. Pass null to clear it."),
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
      notes,
      countries,
      startDate,
      endDate,
    }: {
      bundleId?: string;
      entryId: string;
      lane?: OptimizationLogLane;
      label?: string;
      notes?: string | null;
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
        notes?: string | null;
        countries?: string[];
        startDate?: Date;
        endDate?: Date | null;
      } = {};

      if (lane !== undefined) data.lane = lane;
      if (label !== undefined) data.label = label.trim();
      if (notes !== undefined) data.notes = notes?.trim() || null;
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
