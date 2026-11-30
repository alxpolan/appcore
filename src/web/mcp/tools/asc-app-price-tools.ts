import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  fetchAppPriceEqualizations,
  getAppPriceSchedule,
  listAppPricePoints,
  setAppPrice,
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
        "List available price points (tier catalog) for the app itself (not a subscription or IAP). " +
        "Each price point has an ID, customer price, proceeds, territory, and currency. " +
        "Use these IDs when calling set_app_price. Filter by territory to limit results.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        territory: z
          .string()
          .optional()
          .describe("Optional territory code (e.g. 'USA', 'DEU') to filter price points."),
      },
    },
    async ({ bundleId, territory }: { bundleId?: string; territory?: string }) => {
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
        "Get the app's current price schedule: the base territory, its manually set price(s), and the " +
        "total number of territories with an Apple-equalized automatic price derived from it.",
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

        const schedule = await getAppPriceSchedule(asc, app.id);

        if (!schedule) return textResult("Not configured — this app has no price schedule at all yet.");

        return textResult(JSON.stringify(schedule, null, 2));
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
        "Set the app's price. Apple equalizes this to every other territory automatically — you don't " +
        "need to set a price per territory. Pass pricePointId 10000 (free tier, customerPrice '0.0') to " +
        "make the app free. Use preview_app_price_equalization first to see the resulting prices " +
        "elsewhere before applying.",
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
      },
    },
    async ({
      bundleId,
      pricePointId,
      baseTerritory,
    }: {
      bundleId?: string;
      pricePointId: string;
      baseTerritory?: string;
    }) => {
      const { settings, resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!hasAscCredentials(settings)) return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);

      try {
        const asc = await createAscClient(settings);
        const app = await asc.getApp(resolvedBundleId);

        if (!app) return textResult(couldNotResolveAscAppId(resolvedBundleId));

        const result = await setAppPrice(asc, app.id, pricePointId, baseTerritory);

        return textResult(JSON.stringify(result, null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );
}
