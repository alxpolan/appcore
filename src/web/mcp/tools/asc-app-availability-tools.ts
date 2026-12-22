import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { configureAppAvailability, getAppAvailability } from "../../../services/asc-app-availability";
import {
  couldNotResolveAscAppId,
  createAscClient,
  formatAscError,
  getSettingsWithBundleId,
  hasAscCredentials,
  mcpToolMessages,
  textResult,
} from "./shared";

export function registerAscAppAvailabilityTools(server: McpServer, userId: string) {
  // @ts-ignore
  server.registerTool(
    "get_app_availability",
    {
      description:
        "Check which territories an app itself is set up to be sold in (separate from any subscription's " +
        "own availability).",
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

        const availability = await getAppAvailability(asc, app.id);

        if (!availability) {
          return textResult("Not configured: this app has no availability set yet. configure_app_availability can create it.");
        }

        return textResult(JSON.stringify(availability, null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "configure_app_availability",
    {
      description:
        "Set which territories the app itself is available for sale in. Territories not listed are made " +
        "unavailable. If the app has no availability set up yet, it is created with exactly the listed " +
        "territories. Check the current state with get_app_availability first.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        territories: z
          .array(z.string())
          .optional()
          .describe("3-letter territory codes to mark available (e.g. ['USA','DEU','GBR']). Omit to mark all available."),
        availableInNewTerritories: z
          .boolean()
          .optional()
          .describe("Only used when availability is created for the first time: make the app available in territories Apple adds later. Defaults to true."),
      },
    },
    async ({
      bundleId,
      territories,
      availableInNewTerritories,
    }: {
      bundleId?: string;
      territories?: string[];
      availableInNewTerritories?: boolean;
    }) => {
      const { settings, resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!hasAscCredentials(settings)) return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);

      try {
        const asc = await createAscClient(settings);
        const app = await asc.getApp(resolvedBundleId);

        if (!app) return textResult(couldNotResolveAscAppId(resolvedBundleId));

        const result = await configureAppAvailability(asc, app.id, territories, availableInNewTerritories !== false);

        return textResult(JSON.stringify(result, null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );
}
