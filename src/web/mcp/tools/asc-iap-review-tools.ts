import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { resolveReviewScreenshotFile } from "../../../services/asc-review-screenshots";
import { toIapReviewScreenshot, uploadIapReviewScreenshot } from "../../../services/asc-iap-review-screenshots";
import { consumePendingUpload } from "../../../services/pending-uploads";
import { createAscClient, formatAscError, getSettingsWithBundleId, hasAscCredentials, mcpToolMessages } from "./shared";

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

function invalidInput(err: any) {
  return {
    content: [
      {
        type: "text" as const,
        text: `Invalid input: ${err?.message ?? "unknown error"}`,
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

export function registerAscIapReviewTools(server: McpServer, userId: string) {
  // @ts-ignore
  server.registerTool(
    "get_app_in_app_purchase_review_screenshot",
    {
      description:
        "Get the current App Review screenshot for an in-app purchase product, if any. " +
        "Use list_asc_products first to find the product ID.",
      inputSchema: {
        productDbId: z.string().describe("Product ID from list_asc_products."),
      },
    },
    async ({ productDbId }) => {
      const { settings } = await getSettingsWithBundleId(userId);
      if (!hasAscCredentials(settings)) return credentialsMissing();

      try {
        const asc = await createAscClient(settings);
        const { data: resp } = await asc.client.get(`/inAppPurchases/${productDbId}/appStoreReviewScreenshot`, {
          params: {
            "fields[inAppPurchaseAppStoreReviewScreenshots]":
              "fileName,fileSize,sourceFileChecksum,imageAsset,assetToken,assetType,uploadOperations,assetDeliveryState",
          },
        });

        return json({ screenshot: toIapReviewScreenshot(resp.data) });
      } catch (err: any) {
        if (err?.response?.status === 404) return json({ screenshot: null });

        return ascError(err);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "upload_app_in_app_purchase_review_screenshot",
    {
      description:
        "Upload the App Review screenshot for an in-app purchase product (non-consumable/consumable one-time " +
        "purchase, e.g. a Lifetime unlock) — the same capability subscriptions already have via " +
        "upload_app_subscription_review_screenshot. " +
        "Provide exactly one of uploadId or imageUrl. For uploadId, call create_upload first (PNG or JPEG), " +
        "PUT the image bytes to its uploadUrl, then pass the returned uploadId here. imageUrl is a public " +
        "http(s) URL fetched server-side, as an alternative when the image is already hosted somewhere. " +
        "The image is uploaded through Apple's upload operations and confirmed automatically.",
      inputSchema: {
        productDbId: z.string().describe("Product ID from list_asc_products."),
        uploadId: z
          .string()
          .optional()
          .describe("Upload ID from create_upload, after PUTting the PNG/JPEG bytes to its uploadUrl."),
        imageUrl: z
          .string()
          .optional()
          .describe("A public http(s) URL to fetch the image from, as an alternative to uploadId."),
        fileName: z.string().optional().describe("File name for the screenshot. Derived from the URL when omitted."),
      },
    },
    async ({ productDbId, uploadId, imageUrl, fileName }) => {
      const { settings } = await getSettingsWithBundleId(userId);
      if (!hasAscCredentials(settings)) return credentialsMissing();

      let file;

      try {
        const pending = uploadId ? consumePendingUpload(uploadId) : null;

        if (uploadId && !pending) {
          throw new Error(`Upload ${uploadId} not found, expired, or not yet received — call create_upload again.`);
        }

        file = await resolveReviewScreenshotFile({
          imageBytes: pending ? { bytes: pending.bytes!, contentType: pending.contentType ?? "" } : undefined,
          imageUrl,
          fileName,
        });
      } catch (err: any) {
        return invalidInput(err);
      }

      try {
        const asc = await createAscClient(settings);
        const id = await uploadIapReviewScreenshot(asc, productDbId, file);

        return json({ id, ok: true });
      } catch (err: any) {
        return ascError(err);
      }
    },
  );

  // @ts-ignore
  server.registerTool(
    "delete_app_in_app_purchase_review_screenshot",
    {
      description:
        "Delete the App Review screenshot of an in-app purchase product. " +
        "Use get_app_in_app_purchase_review_screenshot to find the screenshot ID.",
      inputSchema: {
        screenshotId: z.string().describe("Review screenshot ID from get_app_in_app_purchase_review_screenshot."),
      },
    },
    async ({ screenshotId }) => {
      const { settings } = await getSettingsWithBundleId(userId);
      if (!hasAscCredentials(settings)) return credentialsMissing();

      try {
        const asc = await createAscClient(settings);

        await asc.client.delete(`/inAppPurchaseAppStoreReviewScreenshots/${screenshotId}`);

        return json({ ok: true });
      } catch (err: any) {
        return ascError(err);
      }
    },
  );
}
