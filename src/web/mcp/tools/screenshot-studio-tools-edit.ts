import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerScreenshotStudioLayoutTools } from "./screenshot-studio-tools-layout";
import { registerScreenshotStudioOverlayTools } from "./screenshot-studio-tools-overlays";

export function registerScreenshotStudioEditTools(server: McpServer, userId: string) {
  registerScreenshotStudioLayoutTools(server, userId);
  registerScreenshotStudioOverlayTools(server, userId);
}
