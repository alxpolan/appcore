import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { logger } from "../../../config";
import { configureSubscriptionAvailability } from "../../../services/asc-subscription-availability";
import {
  equalizeSubscriptionPrices,
  fetchSubscriptionPriceEqualizations,
  fetchSubscriptionPrices,
} from "../../../services/asc-subscription-prices";
import {
  completeSubscriptionPriceJob,
  createSubscriptionPriceJob,
  failSubscriptionPriceJob,
  getSubscriptionPriceJob,
  updateSubscriptionPriceJobProgress,
} from "../../../services/subscription-price-jobs";
import {
  createAscClient,
  formatAscError,
  getSettingsWithBundleId,
  hasAscCredentials,
  mcpToolMessages,
} from "./shared";

function ascError(err: any) {
  return {
    content: [
      {
        type: "text" as const,
        text: `ASC error: ${formatAscError(err)}`,
      },
    ],
  };
}

function credentialsMissing() {
  return {
    content: [
      {
        type: "text" as const,
        text: mcpToolMessages.appStoreConnectCredentialsNotConfigured,
      },
    ],
  };
}

function json(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function registerAscSubscriptionPriceTools(server: McpServer, userId: string) {
  // @ts-ignore
  server.registerTool(
    "list_app_subscription_price_points",
    {
      description:
        "List available price points (tier catalog) for a subscription. " +
        "Each price point has an ID, customer price, proceeds, territory, and currency. " +
        "Use these IDs when calling create_app_subscription_price. Filter by territory to limit results.",
      inputSchema: {
        subscriptionId: z.string().describe("Subscription ID from list_app_subscription_groups."),
        territory: z
          .string()
          .optional()
          .describe("Optional territory code (e.g. 'USA', 'DEU') to filter price points."),
      },
    },
    async ({ subscriptionId, territory }) => {
      const { settings } = await getSettingsWithBundleId(userId);
      if (!hasAscCredentials(settings)) return credentialsMissing();

      try {
        const asc = await createAscClient(settings);
        const { data: resp } = await asc.client.get(`/subscriptions/${subscriptionId}/pricePoints`, {
          params: {
            include: "territory",
            "fields[subscriptionPricePoints]": "customerPrice,proceeds,territory",
            "fields[territories]": "currency",
            ...(territory ? { "filter[territory]": territory } : {}),
            limit: 8000,
          },
        });

        const included: any[] = resp.included ?? [];
        const terrMap = new Map<string, any>(included.map((t: any) => [t.id, t]));

        return json(
          (resp.data ?? []).map((pp: any) => {
            const terrId = pp.relationships?.territory?.data?.id ?? null;
            const terr = terrId ? terrMap.get(terrId) : null;

            return {
              id: pp.id,
              customerPrice: pp.attributes?.customerPrice ?? null,
              proceeds: pp.attributes?.proceeds ?? null,
              territory: terrId,
              currency: terr?.attributes?.currency ?? null,
            };
          }),
        );
      } catch (err: any) {
        return ascError(err);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "preview_app_subscription_price_equalization",
    {
      description:
        "Preview the Apple-equalized local price for every territory that a given base (normally USA) price " +
        "point would produce, before applying it with equalize_app_subscription_prices — the same calculation " +
        "App Store Connect's own web UI shows when you pick a starting price for a subscription. " +
        "Use list_app_subscription_price_points first to find a USA price point ID.",
      inputSchema: {
        pricePointId: z.string().describe("Base price point ID from list_app_subscription_price_points."),
      },
    },
    async ({ pricePointId }) => {
      const { settings } = await getSettingsWithBundleId(userId);
      if (!hasAscCredentials(settings)) return credentialsMissing();

      try {
        const asc = await createAscClient(settings);

        return json(await fetchSubscriptionPriceEqualizations(asc, pricePointId));
      } catch (err: any) {
        return ascError(err);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "equalize_app_subscription_prices",
    {
      description:
        "Set a subscription's price for EVERY territory in one call, the way a human does in App Store Connect: " +
        "pick one base (normally USA) price point and let Apple's own equalization data set the rest — no need " +
        "to call create_app_subscription_price once per country. Unlike the web app's 'Smart Pricing' feature, " +
        "this applies Apple's raw equalized price points directly, without any extra per-country multiplier " +
        "adjustment. Use preview_app_subscription_price_equalization first to see the resulting prices. " +
        "Requests to Apple are throttled and retried automatically to avoid rate limiting, so this runs as a " +
        "background job instead of blocking the call — it returns a jobId immediately; poll it with " +
        "get_app_subscription_price_equalization_status until status is done or failed. " +
        "Use overrides to set specific territories to a different customer price than the raw equalization, " +
        "instead of calling create_app_subscription_price separately afterwards. Each key is either a " +
        "territory code (e.g. 'DEU') or a currency code shortcut that applies to every territory sharing that " +
        "currency (e.g. 'EUR' for all Eurozone territories); the value is the exact customer price string to " +
        "look up among that subscription's own price points for each matched territory, e.g. " +
        "{ \"EUR\": \"19.99\", \"GBP\": \"17.99\" }. " +
        "The final status includes a per-territory ok/error result list — some territories can still fail " +
        "individually (e.g. a required future start date), without blocking the rest.",
      inputSchema: {
        subscriptionId: z.string().describe("Subscription ID from list_app_subscription_groups."),
        basePricePointId: z.string().describe("Base price point ID from list_app_subscription_price_points, for USA."),
        startDate: z
          .string()
          .optional()
          .describe("ISO 8601 date when the new prices take effect. Apple may require a specific future date per territory; failed territories report that in their error."),
        preserveCurrentPrice: z
          .boolean()
          .optional()
          .describe(
            "If true, existing subscribers keep their current price in each territory and only new subscribers get the new price.",
          ),
        overrides: z
          .record(z.string(), z.string())
          .optional()
          .describe(
            "Per-territory or per-currency customer price overrides applied on top of the base equalization, " +
              "e.g. { \"EUR\": \"19.99\" } to set every Eurozone territory to the price point whose customer " +
              "price is exactly \"19.99\".",
          ),
      },
    },
    async ({ subscriptionId, basePricePointId, startDate, preserveCurrentPrice, overrides }) => {
      const { settings } = await getSettingsWithBundleId(userId);
      if (!hasAscCredentials(settings)) return credentialsMissing();

      const jobId = createSubscriptionPriceJob();

      void (async () => {
        try {
          const asc = await createAscClient(settings);
          const { equalizations, overrides: overrideResults, results } = await equalizeSubscriptionPrices(
            asc,
            subscriptionId,
            basePricePointId,
            {
              startDate,
              preserveCurrentPrice,
              overrides,
              onProgress: (done, total) => updateSubscriptionPriceJobProgress(jobId, { done, total }),
            },
          );

          let availabilityWarning: string | null = null;

          try {
            await configureSubscriptionAvailability(asc, subscriptionId);
          } catch (err: any) {
            availabilityWarning = `Prices were set, but syncing territory availability failed: ${formatAscError(err)}. Run configure_app_subscription_availability manually.`;
            logger.warn("[asc-subscription-prices] Could not auto-sync availability after price equalization", { err });
          }

          completeSubscriptionPriceJob(jobId, { equalizations, overrides: overrideResults, results, availabilityWarning });
        } catch (err: any) {
          failSubscriptionPriceJob(jobId, formatAscError(err));
        }
      })();

      return json({
        jobId,
        status: "running",
        message: "Applying prices in the background to avoid rate limits. Poll get_app_subscription_price_equalization_status with this jobId for the result.",
      });
    },
  );

  // @ts-ignore
  server.registerTool(
    "get_app_subscription_price_equalization_status",
    {
      description:
        "Poll the status of a price equalization started by equalize_app_subscription_prices. Returns " +
        "status: \"running\" with progress (territories applied so far out of the total), or " +
        "status: \"done\"/\"failed\" with the full per-territory results once finished. Jobs are kept for 1 " +
        "hour after they finish.",
      inputSchema: {
        jobId: z.string().describe("Job ID returned by equalize_app_subscription_prices."),
      },
    },
    async ({ jobId }) => {
      const job = getSubscriptionPriceJob(jobId);

      if (!job) {
        return json({ status: "unknown", error: `Job ${jobId} not found or expired.` });
      }

      if (job.status === "running") {
        return json({ status: "running", progress: job.progress });
      }

      if (job.status === "failed") {
        return json({ status: "failed", error: job.error });
      }

      const results = job.results ?? [];
      const failed = results.filter((r) => !r.ok).length;

      return json({
        status: "done",
        ok: failed === 0,
        applied: results.length - failed,
        failed,
        results,
        ...(job.overrides && job.overrides.length > 0 ? { overrides: job.overrides } : {}),
        ...(job.availabilityWarning ? { availabilityWarning: job.availabilityWarning } : {}),
      });
    },
  );

  // @ts-ignore
  server.registerTool(
    "list_app_subscription_prices",
    {
      description:
        "List the current prices configured for a subscription across all territories, automatically paging " +
        "through every result (not capped at one page) so no territory is silently dropped. Pass territory to " +
        "filter to a single country instead of fetching everything. " +
        "Each entry includes the price ID (for deletion), territory, currency, customer price, proceeds, price point ID, start date, and whether it is preserved.",
      inputSchema: {
        subscriptionId: z.string().describe("Subscription ID from list_app_subscription_groups."),
        territory: z
          .string()
          .optional()
          .describe("Optional territory code (e.g. 'USA', 'DEU') to filter to a single country."),
      },
    },
    async ({ subscriptionId, territory }) => {
      const { settings } = await getSettingsWithBundleId(userId);
      if (!hasAscCredentials(settings)) return credentialsMissing();

      try {
        const asc = await createAscClient(settings);

        return json(await fetchSubscriptionPrices(asc, subscriptionId, { territory }));
      } catch (err: any) {
        return ascError(err);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "create_app_subscription_price",
    {
      description:
        "Set a new price for a subscription in ONE territory. To set prices for every territory at once based " +
        "on a single base price, use equalize_app_subscription_prices instead — this tool only touches the " +
        "territory you pass. " +
        "Provide a pricePointId from list_app_subscription_price_points. " +
        "Optionally set a startDate (ISO 8601) to schedule the price change, or preserveCurrentPrice to keep existing subscribers at their current price.",
      inputSchema: {
        subscriptionId: z.string().describe("Subscription ID from list_app_subscription_groups."),
        pricePointId: z.string().describe("Price point ID from list_app_subscription_price_points."),
        territory: z
          .string()
          .optional()
          .describe("Territory code (e.g. 'USA', 'DEU'). Inferred from the price point if omitted."),
        startDate: z
          .string()
          .optional()
          .describe("ISO 8601 date when the price should take effect. Applies immediately if omitted."),
        preserveCurrentPrice: z
          .boolean()
          .optional()
          .describe(
            "If true, existing subscribers keep their current price and only new subscribers get the new price.",
          ),
      },
    },
    async ({ subscriptionId, pricePointId, territory, startDate, preserveCurrentPrice }) => {
      const { settings } = await getSettingsWithBundleId(userId);
      if (!hasAscCredentials(settings)) return credentialsMissing();

      try {
        const asc = await createAscClient(settings);
        const { data: resp } = await asc.client.post("/subscriptionPrices", {
          data: {
            type: "subscriptionPrices",
            attributes: {
              ...(startDate !== undefined ? { startDate } : {}),
              ...(preserveCurrentPrice !== undefined ? { preserveCurrentPrice } : {}),
            },
            relationships: {
              subscription: {
                data: { type: "subscriptions", id: subscriptionId },
              },
              subscriptionPricePoint: {
                data: {
                  type: "subscriptionPricePoints",
                  id: pricePointId,
                },
              },
              ...(territory
                ? {
                    territory: {
                      data: { type: "territories", id: territory },
                    },
                  }
                : {}),
            },
          },
        });

        let availabilityWarning: string | null = null;

        try {
          await configureSubscriptionAvailability(asc, subscriptionId);
        } catch (err: any) {
          availabilityWarning = `Price was set, but syncing territory availability failed: ${formatAscError(err)}. Run configure_app_subscription_availability manually.`;
          logger.warn("[asc-subscription-prices] Could not auto-sync availability after price set", { err });
        }

        return json({ id: resp.data.id, ok: true, ...(availabilityWarning ? { availabilityWarning } : {}) });
      } catch (err: any) {
        return ascError(err);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "delete_app_subscription_price",
    {
      description:
        "Delete a scheduled or current subscription price. " + "Use list_app_subscription_prices to find the price ID.",
      inputSchema: {
        priceId: z.string().describe("Subscription price ID from list_app_subscription_prices."),
      },
    },
    async ({ priceId }) => {
      const { settings } = await getSettingsWithBundleId(userId);
      if (!hasAscCredentials(settings)) return credentialsMissing();

      try {
        const asc = await createAscClient(settings);

        await asc.client.delete(`/subscriptionPrices/${priceId}`);

        return json({ ok: true });
      } catch (err: any) {
        return ascError(err);
      }
    },
  );
}
