import crypto from "crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  getStudioWorkspace,
  normalizeStudioOverlays,
  overlayAssetExists,
  saveStudioOverlayFromBytes,
  saveStudioOverlayFromUrl,
  studioRawImageSize,
} from "../../../services/screenshot-studio";
import { consumePendingUpload } from "../../../services/pending-uploads";
import { registerMutatingTool, textResult } from "./shared";
import { loadJobWithAccess } from "./screenshot-studio-tools-reads";
import { applyShotStylePatch } from "./screenshot-studio-tools-edit-shared";

export function registerScreenshotStudioOverlayTools(server: McpServer, userId: string) {
  registerMutatingTool(
    server,
    userId,
    "upload_screenshot_overlay_asset",
    {
      description:
        "Upload an image once so it can be placed as an overlay on many screenshots and locales without " +
        "resending the image data each time. Returns an assetId — pass it to add_screenshot_overlay's assetId " +
        "field instead of uploadId/imageUrl on every subsequent call for this job.",
      inputSchema: {
        jobId: z.string().describe("Screenshot job ID, from list_screenshot_jobs."),
        uploadId: z
          .string()
          .optional()
          .describe(
            "Upload ID from create_upload, after PUTting the image bytes (PNG, JPEG, or WebP, under 6 MB) to " +
              "its uploadUrl. Provide this or imageUrl, not both.",
          ),
        imageUrl: z
          .string()
          .optional()
          .describe("A public http(s) URL to fetch the image from, as an alternative to uploadId."),
      },
    },
    async (args: { jobId: string; uploadId?: string; imageUrl?: string }) => {
      const { jobId, uploadId, imageUrl } = args;
      const { job, app } = await loadJobWithAccess(userId, jobId);

      if (!job || !app) {
        return textResult(`Screenshot job not found: ${jobId}`);
      }

      if ((uploadId ? 1 : 0) + (imageUrl ? 1 : 0) !== 1) {
        return textResult("Provide exactly one of uploadId or imageUrl.");
      }

      let overlay: { id: string; url: string };

      if (imageUrl) {
        overlay = await saveStudioOverlayFromUrl(jobId, imageUrl);
      } else {
        const pending = consumePendingUpload(uploadId!);

        if (!pending) {
          return textResult(`Upload ${uploadId} not found, expired, or not yet received — call create_upload again.`);
        }

        overlay = await saveStudioOverlayFromBytes(jobId, pending.bytes!);
      }

      return textResult(
        `Uploaded. assetId "${overlay.id}". Pass this as assetId to add_screenshot_overlay to place it on any ` +
          "number of screenshots in this job without resending the image.",
      );
    },
    {
      action: "mcp.upload_screenshot_overlay_asset",
      summarize: (args) => ({
        summary: `Uploaded overlay asset for job ${args.jobId}`,
        entityType: "ScreenshotJob",
        entityId: args.jobId,
      }),
    },
  );

  registerMutatingTool(
    server,
    userId,
    "add_screenshot_overlay",
    {
      description:
        "Add an image overlay (sticker, badge, extra graphic, etc.) on top of one or more screenshots and " +
        "update the shared Studio draft, without rendering or creating revisions. Call save_screenshot_revision explicitly when ready. Applies to every locale that has each screenshot unless you " +
        "pass locales. Supply the image as uploadId (from create_upload), imageUrl (a public http(s) URL, fetched " +
        "server-side), or assetId (from upload_screenshot_overlay_asset or a previous add_screenshot_overlay " +
        "call) — assetId is the cheapest way to place the same image on many screenshots. Use " +
        "get_screenshot_studio_overview first to see each screenshot's nativeSize, and view_app_screenshot " +
        "afterwards to confirm the result. The response has two different ids, don't mix them up: an assetId " +
        "(the uploaded image file — reuse it via the assetId field on later calls) and one overlayId per " +
        "screenshot it was placed on (each placement is independent — pass that exact basename + overlayId to " +
        "update_screenshot_overlay / delete_screenshot_overlay; the same assetId placed on 5 screenshots " +
        "produces 5 different overlayIds).",
      inputSchema: {
        jobId: z.string().describe("Screenshot job ID, from list_screenshot_jobs."),
        basename: z
          .string()
          .optional()
          .describe("Screenshot filename, e.g. '01_Home.png' (from get_screenshot_studio_overview). Use this or basenames."),
        basenames: z
          .array(z.string())
          .max(50)
          .optional()
          .describe("Multiple screenshot filenames to place the same overlay on in one call. Use this or basename."),
        locales: z
          .array(z.string()).min(1)
          .optional()
          .describe("Locales to apply to, e.g. ['en-US']. Defaults to every locale that has each screenshot."),
        uploadId: z
          .string()
          .optional()
          .describe(
            "Upload ID from create_upload, after PUTting the overlay image bytes (PNG, JPEG, or WebP, under 6 MB) " +
              "to its uploadUrl. Provide exactly one of uploadId, imageUrl, or assetId.",
          ),
        imageUrl: z
          .string()
          .optional()
          .describe("A public http(s) URL to fetch the overlay image from, as an alternative to uploadId."),
        assetId: z
          .string()
          .optional()
          .describe(
            "Reuse an already-uploaded image instead of resending it — from upload_screenshot_overlay_asset or " +
              "the id returned by a previous add_screenshot_overlay call on this job.",
          ),
        x: z
          .number()
          .optional()
          .describe(
            "Overlay center X in pixels, same coordinate space as each screenshot's native size (origin top-left). " +
              "Defaults to that screenshot's horizontal center.",
          ),
        y: z
          .number()
          .optional()
          .describe(
            "Overlay center Y in pixels, same coordinate space as each screenshot's native size (origin top-left). " +
              "Defaults to that screenshot's vertical center.",
          ),
        scale: z.number().optional().describe("Overlay scale multiplier, 1 = the image's native size. Default 1."),
        rotation: z.number().optional().describe("Overlay rotation in degrees, -180..180. Default 0."),
      },
    },
    async (args: {
      jobId: string;
      basename?: string;
      basenames?: string[];
      locales?: string[];
      uploadId?: string;
      imageUrl?: string;
      assetId?: string;
      x?: number;
      y?: number;
      scale?: number;
      rotation?: number;
    }) => {
      const { jobId, locales } = args;
      const { job, app } = await loadJobWithAccess(userId, jobId);

      if (!job || !app) {
        return textResult(`Screenshot job not found: ${jobId}`);
      }

      const basenames = args.basenames && args.basenames.length > 0 ? args.basenames : args.basename ? [args.basename] : [];

      if (basenames.length === 0) {
        return textResult("Provide basename or basenames.");
      }

      const sourceCount = (args.uploadId ? 1 : 0) + (args.imageUrl ? 1 : 0) + (args.assetId ? 1 : 0);

      if (sourceCount !== 1) {
        return textResult("Provide exactly one of uploadId, imageUrl, or assetId.");
      }

      let overlay: { id: string; url: string };

      if (args.assetId) {
        const url = await overlayAssetExists(jobId, args.assetId);

        if (!url) {
          return textResult(
            `Overlay asset "${args.assetId}" not found for job ${jobId}. Upload it first with ` +
              "upload_screenshot_overlay_asset.",
          );
        }

        overlay = { id: args.assetId, url };
      } else if (args.imageUrl) {
        overlay = await saveStudioOverlayFromUrl(jobId, args.imageUrl);
      } else {
        const pending = consumePendingUpload(args.uploadId!);

        if (!pending) {
          return textResult(`Upload ${args.uploadId} not found, expired, or not yet received — call create_upload again.`);
        }

        overlay = await saveStudioOverlayFromBytes(jobId, pending.bytes!);
      }

      const placed: string[] = [];
      const skipped: string[] = [];

      for (const basename of basenames) {
        let x = args.x;
        let y = args.y;

        if (x === undefined || y === undefined) {
          const size = await studioRawImageSize(jobId, basename);

          if (!size) {
            skipped.push(`${basename} (no native size, pass x/y explicitly)`);
            continue;
          }

          x = x ?? size.w / 2;
          y = y ?? size.h / 2;
        }

        const placementId = crypto.randomUUID();

        try {
          const { targetLocales } = await applyShotStylePatch(jobId, basename, locales, (current) => {
            const existing = Array.isArray(current.overlays) ? current.overlays : [];
            const merged = normalizeStudioOverlays([
              ...existing,
              { id: placementId, url: overlay.url, x, y, scale: args.scale ?? 1, rotation: args.rotation ?? 0 },
            ]);
            const next = { ...current };

            if (merged.length > 0) next.overlays = merged;
            else delete next.overlays;

            return next;
          }, userId);

          placed.push(`${basename} (overlayId "${placementId}", locales: ${targetLocales.join(", ")})`);
        } catch (err) {
          skipped.push(`${basename} (${(err as Error).message})`);
        }
      }

      if (placed.length === 0) {
        return textResult(`Overlay uploaded (assetId "${overlay.id}") but could not be placed. ${skipped.join("; ")}`);
      }

      return textResult(
        `Overlay placed, assetId "${overlay.id}" (reuse this with add_screenshot_overlay's assetId field for more ` +
          "screenshots without resending the image). Each screenshot below got its own overlayId — use that " +
          "with basename when calling update_screenshot_overlay / delete_screenshot_overlay, since the same " +
          "assetId can be placed on many screenshots independently. " +
          `Draft updated for job ${jobId}. Placed on: ${placed.join("; ")}. No revision was created.` +
          (skipped.length > 0 ? ` Skipped: ${skipped.join("; ")}.` : "") +
          " Use view_app_screenshot to see the result.",
      );
    },
    {
      action: "mcp.add_screenshot_overlay",
      summarize: (args) => ({
        summary: `Added overlay to ${args.basenames?.join(", ") ?? args.basename ?? "screenshot"} in job ${args.jobId}`,
        entityType: "ScreenshotJob",
        entityId: args.jobId,
      }),
    },
  );

  registerMutatingTool(
    server,
    userId,
    "update_screenshot_overlay",
    {
      description:
        "Reposition, rescale, or rotate an existing image overlay on one screenshot as a " +
        "draft edit, without rendering or creating a revision. Call save_screenshot_revision explicitly when ready. Only the fields you pass are changed. Use get_screenshot_studio_overview to find the " +
        "overlay's id under that shot's layout.overlays.",
      inputSchema: {
        jobId: z.string().describe("Screenshot job ID, from list_screenshot_jobs."),
        basename: z.string().describe("Screenshot filename, e.g. '01_Home.png' (from get_screenshot_studio_overview)."),
        overlayId: z.string().describe("The overlay's id, from get_screenshot_studio_overview or add_screenshot_overlay."),
        locales: z
          .array(z.string()).min(1)
          .optional()
          .describe("Locales to apply to, e.g. ['en-US']. Defaults to every locale that has this screenshot."),
        x: z.number().optional().describe("New overlay center X in pixels (native screenshot coordinate space)."),
        y: z.number().optional().describe("New overlay center Y in pixels (native screenshot coordinate space)."),
        scale: z.number().optional().describe("New overlay scale multiplier, 1 = the image's native size."),
        rotation: z.number().optional().describe("New overlay rotation in degrees, -180..180."),
      },
    },
    async (args: {
      jobId: string;
      basename: string;
      overlayId: string;
      locales?: string[];
      x?: number;
      y?: number;
      scale?: number;
      rotation?: number;
    }) => {
      const { jobId, basename, overlayId, locales } = args;
      const { job, app } = await loadJobWithAccess(userId, jobId);

      if (!job || !app) {
        return textResult(`Screenshot job not found: ${jobId}`);
      }

      const { targetLocales } = await applyShotStylePatch(jobId, basename, locales, (current) => {
        const existing = Array.isArray(current.overlays) ? current.overlays : [];
        const index = existing.findIndex((overlay) => overlay.id === overlayId);

        if (index === -1) throw new Error(`Overlay "${overlayId}" not found on "${basename}".`);

        const prev = existing[index];
        const updated = [...existing];

        updated[index] = {
          ...prev,
          x: args.x ?? prev.x,
          y: args.y ?? prev.y,
          scale: args.scale ?? prev.scale,
          rotation: args.rotation ?? prev.rotation,
        };

        const next = { ...current, overlays: normalizeStudioOverlays(updated) };

        return next;
      }, userId);

      return textResult(
        `Draft overlay "${overlayId}" updated for job ${jobId}. ${basename} → ${targetLocales.join(", ")}. ` +
          "No revision was created. Preview with view_app_screenshot; save with save_screenshot_revision.",
      );
    },
    {
      action: "mcp.update_screenshot_overlay",
      summarize: (args) => ({
        summary: `Updated overlay ${args.overlayId} on ${args.basename} in job ${args.jobId}`,
        entityType: "ScreenshotJob",
        entityId: args.jobId,
      }),
    },
  );

  registerMutatingTool(
    server,
    userId,
    "delete_screenshot_overlay",
    {
      description:
        "Remove an image overlay from one screenshot in the shared Studio draft, without rendering or creating revisions. Call save_screenshot_revision explicitly when ready. The underlying " +
        "uploaded image is retained for other languages, earlier revisions and reuse — the same " +
        "assetId can be placed on several screenshots independently, via add_screenshot_overlay's basenames field " +
        "or repeated calls.",
      inputSchema: {
        jobId: z.string().describe("Screenshot job ID, from list_screenshot_jobs."),
        basename: z.string().describe("Screenshot filename, e.g. '01_Home.png' (from get_screenshot_studio_overview)."),
        overlayId: z.string().describe("The overlay's id, from get_screenshot_studio_overview or add_screenshot_overlay."),
        locales: z
          .array(z.string()).min(1)
          .optional()
          .describe("Locales to apply to, e.g. ['en-US']. Defaults to every locale that has this screenshot."),
      },
    },
    async (args: { jobId: string; basename: string; overlayId: string; locales?: string[] }) => {
      const { jobId, basename, overlayId, locales } = args;
      const { job, app } = await loadJobWithAccess(userId, jobId);

      if (!job || !app) {
        return textResult(`Screenshot job not found: ${jobId}`);
      }

      const before = await getStudioWorkspace(jobId);
      const removedOverlay = before.locales
        .filter((locale) => !locales || locales.includes(locale.locale))
        .flatMap((locale) => locale.styles[basename]?.overlays ?? [])
        .find((overlay) => overlay.id === overlayId);

      if (!removedOverlay) {
        return textResult(`Overlay "${overlayId}" not found on "${basename}".`);
      }

      const { targetLocales } = await applyShotStylePatch(jobId, basename, locales, (current) => {
        const existing = Array.isArray(current.overlays) ? current.overlays : [];
        const remaining = existing.filter((overlay) => overlay.id !== overlayId);
        const next = { ...current };

        if (remaining.length > 0) next.overlays = remaining;
        else delete next.overlays;

        return next;
      }, userId);

      return textResult(
        `Draft overlay "${overlayId}" removed for job ${jobId}. ${basename} → ${targetLocales.join(", ")}. No revision was created.` +
          " The uploaded image was retained for reuse and earlier revisions.",
      );
    },
    {
      action: "mcp.delete_screenshot_overlay",
      summarize: (args) => ({
        summary: `Removed overlay ${args.overlayId} from ${args.basename} in job ${args.jobId}`,
        entityType: "ScreenshotJob",
        entityId: args.jobId,
      }),
    },
  );
}
