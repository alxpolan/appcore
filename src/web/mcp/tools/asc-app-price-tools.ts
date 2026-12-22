import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  fetchAppPriceEqualizations,
  getAppPriceOverview,
  listAppPricePoints,
  setAppPrices,
} from "../../../services/asc-app-prices";
import {
  couldNotResolveAscAppId,
  createAscClient,
  formatAscError,
  getSettingsWithBundleId,
  hasAscCredentials,
  mcpToolMessages,
  textResult,
} from "./shared";

export function registerAscAppPriceTools(server: McpServer, userId: string) {
  // @ts-ignore
  server.registerTool(
    "list_app_price_points",
    {
      description:
        "List the price points (tier catalog) of one territory for the app itself (not a subscription or IAP). " +
        "Each price point has an ID, customer price, proceeds, territory, and currency. " +
        "Use these IDs when calling set_app_price.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        territory: z.string().describe("3-letter territory code, e.g. 'USA' or 'DEU'."),
      },
    },
    async ({ bundleId, territory }: { bundleId?: string; territory: string }) => {
      const { settings, resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!hasAscCredentials(settings)) return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);

      try {
        const asc = await createAscClient(settings);
        const app = await asc.getApp(resolvedBundleId);

        if (!app) return textResult(couldNotResolveAscAppId(resolvedBundleId));

        return textResult(JSON.stringify(await listAppPricePoints(asc, app.id, territory), null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "get_app_price",
    {
      description:
        "Get the app's current price in every territory: the base territory, and per territory the " +
        "currency, customer price, proceeds, price point ID and whether it is a manual price or " +
        "Apple-equalized from the base price.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
      },
    },
    async ({ bundleId }: { bundleId?: string }) => {
      const { settings, resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!hasAscCredentials(settings)) return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);

      try {
        const asc = await createAscClient(settings);
        const app = await asc.getApp(resolvedBundleId);

        if (!app) return textResult(couldNotResolveAscAppId(resolvedBundleId));

        const overview = await getAppPriceOverview(asc, app.id);

        if (!overview) return textResult("Not configured: this app has no price set yet. Use set_app_price.");

        return textResult(JSON.stringify(overview, null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "preview_app_price_equalization",
    {
      description:
        "Preview the Apple-equalized local price for every territory that a given base price point " +
        "would produce, before applying it with set_app_price. Use list_app_price_points to find a price " +
        "point ID first.",
      inputSchema: {
        pricePointId: z.string().describe("Price point ID from list_app_price_points."),
      },
    },
    async ({ pricePointId }: { pricePointId: string }) => {
      const { settings } = await getSettingsWithBundleId(userId);

      if (!hasAscCredentials(settings)) return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);

      try {
        const asc = await createAscClient(settings);

        return textResult(JSON.stringify(await fetchAppPriceEqualizations(asc, pricePointId), null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "set_app_price",
    {
      description:
        "Set the app's price. The price for the base territory is required; Apple equalizes it to every " +
        "other territory automatically. Optionally pass manualPrices to override the price in specific " +
        "territories. This replaces the whole price schedule: earlier overrides that are not passed again " +
        "go back to the equalized price. Use the free price point (customerPrice '0.0') of the base " +
        "territory to make the app free. Use preview_app_price_equalization first to see the resulting prices.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        pricePointId: z.string().describe("Price point ID from list_app_price_points, for the base territory."),
        baseTerritory: z
          .string()
          .optional()
          .describe("3-letter territory code the price point belongs to. Defaults to 'USA'."),
        manualPrices: z
          .array(
            z.object({
              territory: z.string().describe("3-letter territory code."),
              pricePointId: z.string().describe("Price point ID from list_app_price_points for that territory."),
            }),
          )
          .optional()
          .describe("Optional per-territory overrides, in addition to the base territory price."),
      },
    },
    async ({
      bundleId,
      pricePointId,
      baseTerritory,
      manualPrices,
    }: {
      bundleId?: string;
      pricePointId: string;
      baseTerritory?: string;
      manualPrices?: Array<{ territory: string; pricePointId: string }>;
    }) => {
      const { settings, resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!hasAscCredentials(settings)) return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);

      try {
        const asc = await createAscClient(settings);
        const app = await asc.getApp(resolvedBundleId);

        if (!app) return textResult(couldNotResolveAscAppId(resolvedBundleId));

        const base = (baseTerritory ?? "USA").toUpperCase();
        const overrides = (manualPrices ?? []).filter((p) => p.territory.toUpperCase() !== base);
        const result = await setAppPrices(asc, app.id, base, [{ territory: base, pricePointId }, ...overrides]);

        return textResult(JSON.stringify(result, null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );
}
