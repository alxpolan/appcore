import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getAppleSessionCookies } from "../../../services/apple-web-session";
import { createAppForTeam } from "../../../services/asc-app-creation";
import { createAscClient, getSettingsWithBundleId, hasAscCredentials, mcpToolMessages, textResult } from "./shared";

export function registerAscAppCreationTools(server: McpServer, userId: string) {
  // @ts-ignore
  server.registerTool(
    "create_app",
    {
      description:
        "Create a brand new app on App Store Connect (registers the bundle ID if it doesn't exist yet) and " +
        "import it into Marteso. Use list_apps afterward to confirm it was added.",
      inputSchema: {
        name: z.string().describe("The app's display name."),
        bundleId: z.string().describe("The bundle identifier, e.g. com.yourcompany.appname."),
        sku: z.string().describe("A unique SKU for the app, e.g. yourcompany_appname."),
        primaryLocale: z.string().optional().describe("Primary locale, e.g. en-US. Defaults to en-US."),
      },
    },
    async ({ name, bundleId, sku, primaryLocale }: { name: string; bundleId: string; sku: string; primaryLocale?: string }) => {
      const { settings } = await getSettingsWithBundleId(userId);

      if (!hasAscCredentials(settings)) {
        return textResult(mcpToolMessages.appStoreConnectCredentialsNotConfigured);
      }

      const cookies = getAppleSessionCookies();

      if (!cookies) {
        return textResult("Apple web session is not configured (ASC_ANALYTICS_COOKIES).");
      }

      try {
        const asc = await createAscClient(settings);
        const result = await createAppForTeam({
          asc,
          cookies,
          teamId: settings.teamId,
          name,
          bundleId,
          sku,
          primaryLocale: primaryLocale || "en-US",
        });

        return textResult(JSON.stringify(result, null, 2));
      } catch (err: any) {
        return textResult(`ASC error: ${err?.message ?? String(err)}`);
      }
    },
  );
}
