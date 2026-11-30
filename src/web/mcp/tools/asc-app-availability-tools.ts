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
          return textResult("Not configured — this app has no availability set at all yet.");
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
        "Set which territories the app itself is available for sale in. Can only toggle territories " +
        "Apple has already provisioned for this app (check with get_app_availability first) — it cannot " +
        "add new territories to that set. If the app has no availability set up at all yet, or you need " +
        "a territory outside the provisioned set, set it up via the App Availability tab in App Store " +
        "Connect first.",
      inputSchema: {
        bundleId: z
          .string()
          .optional()
          .describe("App bundle ID (e.g. 'com.example.myapp'). Uses the user's default app if omitted."),
        territories: z
          .array(z.string())
          .optional()
          .describe("3-letter territory codes to mark available (e.g. ['USA','DEU','GBR']). Omit to mark all available."),
      },
    },
    async ({ bundleId, territories }: { bundleId?: string; territories?: string[] }) => {
      const { settings, resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);

      if (!hasAscCredentials(settings)) return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);

      try {
        const asc = await createAscClient(settings);
        const app = await asc.getApp(resolvedBundleId);

        if (!app) return textResult(couldNotResolveAscAppId(resolvedBundleId));

        const result = await configureAppAvailability(asc, app.id, territories);

        return textResult(JSON.stringify(result, null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );
}
