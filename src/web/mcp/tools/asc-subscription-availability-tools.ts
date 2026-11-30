import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  configureSubscriptionAvailability,
  getSubscriptionAvailability,
} from "../../../services/asc-subscription-availability";
import {
  createAscClient,
  formatAscError,
  getSettingsWithBundleId,
  hasAscCredentials,
  mcpToolMessages,
  textResult,
} from "./shared";

export function registerAscSubscriptionAvailabilityTools(server: McpServer, userId: string) {
  // @ts-ignore
  server.registerTool(
    "get_app_subscription_availability",
    {
      description:
        "Check which territories a subscription is set up to be sold in. A subscription stuck at " +
        "'Missing Metadata' with no obvious cause is usually missing this — availability must be set " +
        "explicitly, it does not default to 'everywhere' when you create the subscription or its prices.",
      inputSchema: {
        subscriptionId: z.string().describe("Subscription ID from list_app_subscription_groups."),
      },
    },
    async ({ subscriptionId }: { subscriptionId: string }) => {
      const { settings } = await getSettingsWithBundleId(userId);

      if (!hasAscCredentials(settings)) return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);

      try {
        const asc = await createAscClient(settings);
        const availability = await getSubscriptionAvailability(asc, subscriptionId);

        if (!availability) {
          return textResult("Not configured — this subscription has no availability set at all yet.");
        }

        return textResult(JSON.stringify(availability, null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "configure_app_subscription_availability",
    {
      description:
        "Set which territories a subscription is available for sale in. Call this after creating a " +
        "subscription and its prices — without it, the subscription stays stuck at 'Missing Metadata' " +
        "and cannot be submitted for review. By default, uses every territory that already has a price " +
        "configured (via create_app_subscription_price / smart pricing); pass territories explicitly to " +
        "override that.",
      inputSchema: {
        subscriptionId: z.string().describe("Subscription ID from list_app_subscription_groups."),
        territories: z
          .array(z.string())
          .optional()
          .describe(
            "3-letter territory codes (e.g. ['USA','DEU','GBR']). Omit to use every territory that already has a price configured.",
          ),
        availableInNewTerritories: z
          .boolean()
          .optional()
          .describe("Whether to auto-include territories Apple adds to the App Store later. Defaults to true."),
      },
    },
    async ({
      subscriptionId,
      territories,
      availableInNewTerritories,
    }: {
      subscriptionId: string;
      territories?: string[];
      availableInNewTerritories?: boolean;
    }) => {
      const { settings } = await getSettingsWithBundleId(userId);

      if (!hasAscCredentials(settings)) return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);

      try {
        const asc = await createAscClient(settings);
        const result = await configureSubscriptionAvailability(
          asc,
          subscriptionId,
          territories,
          availableInNewTerritories ?? true,
        );

        return textResult(JSON.stringify(result, null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${formatAscError(err)}`);
      }
    },
  );
}
