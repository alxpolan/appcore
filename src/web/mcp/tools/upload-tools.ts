import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";
import { env } from "../../../config";
import { createPendingUpload } from "../../../services/pending-uploads";
import { jsonResult } from "./shared";

export function registerUploadTools(server: McpServer, _userId: string) {
  server.registerTool(
    "create_upload",
    {
      description:
        "Create a one-time upload slot for a file too large to pass as base64 (over roughly 200-300 KB). " +
        "Returns an uploadUrl — PUT the raw file bytes to it from a shell, e.g. " +
        "`curl -X PUT --data-binary @file.png -H 'Content-Type: image/png' '<uploadUrl>'`, then pass the " +
        "returned uploadId to the matching tool instead of its base64 parameter: " +
        "upload_app_review_attachment, upload_app_subscription_review_screenshot, " +
        "upload_app_in_app_purchase_review_screenshot, upload_app_subscription_retention_message_image, or " +
        "upload_screenshot_overlay_asset. " +
        "Always pass contentType here rather than relying only on curl's -H flag — curl defaults to " +
        "application/x-www-form-urlencoded for --data-binary if you forget -H, which fails downstream file-type " +
        "validation even though the bytes are fine. The slot expires after 30 minutes if nothing is uploaded to it.",
      inputSchema: {
        fileName: z.string().optional().describe("Original file name, for diagnostics only."),
        contentType: z
          .string()
          .optional()
          .describe(
            "MIME type of the file, e.g. image/png, image/jpeg, video/mp4. Recommended — takes precedence over " +
              "whatever Content-Type the curl PUT ends up sending.",
          ),
      },
    },
    async ({ fileName, contentType }) => {
      const uploadId = createPendingUpload(fileName ?? null, contentType ?? null);
      const uploadUrl = `${env.APP_URL}/api/uploads/${uploadId}`;

      return jsonResult({ uploadId, uploadUrl, expiresInSeconds: 1800 });
    },
  );
}
