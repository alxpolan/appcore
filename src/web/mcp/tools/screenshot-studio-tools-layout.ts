import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  DEFAULT_STUDIO_STYLE,
  normalizeDeviceScale,
  normalizeHexColor,
  normalizeRotation,
  normalizeStudioOffset,
  normalizeTitleBoxSize,
  normalizeTitleScale,
  normalizeTitleLineHeight,
  type StudioStyle,
} from "../../../services/screenshot-studio";
import { registerMutatingTool, textResult } from "./shared";
import { loadJobWithAccess } from "./screenshot-studio-tools-reads";
import { applyShotStylePatch } from "./screenshot-studio-tools-edit-shared";

export function registerScreenshotStudioLayoutTools(server: McpServer, userId: string) {
  registerMutatingTool(
    server,
    userId,
    "update_screenshot_layout",
    {
      description:
        "Reposition, resize, or rotate the device frame and/or caption on one screenshot, and/or change its " +
        "device frame color or background gradient colors in the shared Studio draft. No rendering or revision is created. Call save_screenshot_revision explicitly when ready. Only the fields you pass are changed — " +
        "everything else (including any overlays already on the shot) is kept as-is. Applies to every locale that " +
        "has this screenshot unless you pass locales. Use get_screenshot_studio_overview first to see the current " +
        "layout and exact basename, list_screenshot_bezels to see valid deviceFrame values, and view_app_screenshot " +
        "afterwards to confirm the result.",
      inputSchema: {
        jobId: z.string().describe("Screenshot job ID, from list_screenshot_jobs."),
        basename: z.string().describe("Screenshot filename, e.g. '01_Home.png' (from get_screenshot_studio_overview)."),
        locales: z
          .array(z.string()).min(1)
          .optional()
          .describe("Locales to apply to, e.g. ['en-US']. Defaults to every locale that has this screenshot."),
        offsetX: z
          .number()
          .optional()
          .describe("Device frame horizontal offset in pixels, positive = right. Range -2048..2048."),
        offsetY: z
          .number()
          .optional()
          .describe("Device frame vertical offset in pixels, positive = down. Range -2048..2048."),
        deviceScale: z.number().optional().describe("Device frame scale multiplier, 1 = default. Range 0.2..2."),
        rotation: z.number().optional().describe("Device frame rotation in degrees, -180..180."),
        titleOffsetX: z
          .number()
          .optional()
          .describe("Caption horizontal offset in pixels, positive = right. Range -2048..2048."),
        titleOffsetY: z
          .number()
          .optional()
          .describe("Caption vertical offset in pixels, positive = down. Range -2048..2048."),
        titleScale: z.number().optional().describe("Caption font scale multiplier, 1 = default. Range 0.2..3."),
        titleLineHeight: z.number().min(1).max(2.5).optional().describe("Caption line spacing multiplier, 1.2 = default. Range 1..2.5."),
        titleBoxW: z.number().optional().describe("Caption wrap box width in pixels, 0 = auto-size. Range 0..4096."),
        titleBoxH: z.number().optional().describe("Caption wrap box height in pixels, 0 = auto-size. Range 0..4096."),
        titleRotation: z.number().optional().describe("Caption rotation in degrees, -180..180."),
        deviceFrame: z
          .string()
          .optional()
          .describe(
            "Device frame color/file from list_screenshot_bezels (e.g. 'iphone-15-pro-black.png'). Pass an empty " +
              "string to reset to the default frame for this device.",
          ),
        bgColor1: z
          .string()
          .optional()
          .describe("Background gradient start color as a hex code, e.g. '#667eea'."),
        bgColor2: z
          .string()
          .optional()
          .describe("Background gradient end color as a hex code, e.g. '#764ba2'. Same as bgColor1 for a flat color."),
      },
    },
    async (args: {
      jobId: string;
      basename: string;
      locales?: string[];
      offsetX?: number;
      offsetY?: number;
      deviceScale?: number;
      rotation?: number;
      titleOffsetX?: number;
      titleOffsetY?: number;
      titleScale?: number;
      titleLineHeight?: number;
      titleBoxW?: number;
      titleBoxH?: number;
      titleRotation?: number;
      deviceFrame?: string;
      bgColor1?: string;
      bgColor2?: string;
    }) => {
      const { jobId, basename, locales } = args;
      const { job, app } = await loadJobWithAccess(userId, jobId);

      if (!job || !app) {
        return textResult(`Screenshot job not found: ${jobId}`);
      }

      const hasField =
        args.offsetX !== undefined ||
        args.offsetY !== undefined ||
        args.deviceScale !== undefined ||
        args.rotation !== undefined ||
        args.titleOffsetX !== undefined ||
        args.titleOffsetY !== undefined ||
        args.titleScale !== undefined ||
        args.titleLineHeight !== undefined ||
        args.titleBoxW !== undefined ||
        args.titleBoxH !== undefined ||
        args.titleRotation !== undefined ||
        args.deviceFrame !== undefined ||
        args.bgColor1 !== undefined ||
        args.bgColor2 !== undefined;

      if (!hasField) {
        return textResult("Provide at least one field to change.");
      }

      const { targetLocales } = await applyShotStylePatch(jobId, basename, locales, (current) => {
        const next: Partial<StudioStyle> = { ...current };

        if (args.offsetX !== undefined) next.offsetX = normalizeStudioOffset(args.offsetX);
        if (args.offsetY !== undefined) next.offsetY = normalizeStudioOffset(args.offsetY);
        if (args.deviceScale !== undefined) next.deviceScale = normalizeDeviceScale(args.deviceScale);
        if (args.rotation !== undefined) next.rotation = normalizeRotation(args.rotation);
        if (args.titleOffsetX !== undefined) next.titleOffsetX = normalizeStudioOffset(args.titleOffsetX);
        if (args.titleOffsetY !== undefined) next.titleOffsetY = normalizeStudioOffset(args.titleOffsetY);
        if (args.titleScale !== undefined) next.titleScale = normalizeTitleScale(args.titleScale);
        if (args.titleLineHeight !== undefined) next.titleLineHeight = normalizeTitleLineHeight(args.titleLineHeight);
        if (args.titleBoxW !== undefined) next.titleBoxW = normalizeTitleBoxSize(args.titleBoxW);
        if (args.titleBoxH !== undefined) next.titleBoxH = normalizeTitleBoxSize(args.titleBoxH);
        if (args.titleRotation !== undefined) next.titleRotation = normalizeRotation(args.titleRotation);

        if (args.deviceFrame !== undefined) {
          if (args.deviceFrame.length === 0) delete next.deviceFrame;
          else next.deviceFrame = args.deviceFrame.slice(0, 120);
        }

        if (args.bgColor1 !== undefined) next.bgColor1 = normalizeHexColor(args.bgColor1, current.bgColor1 ?? DEFAULT_STUDIO_STYLE.bgColor1);
        if (args.bgColor2 !== undefined) next.bgColor2 = normalizeHexColor(args.bgColor2, current.bgColor2 ?? DEFAULT_STUDIO_STYLE.bgColor2);

        return next;
      }, userId);

      return textResult(
        `Draft layout updated for job ${jobId}. ${basename} → ${targetLocales.join(", ")}. ` +
          "No revision was created. Use view_app_screenshot to preview, then save_screenshot_revision when ready.",
      );
    },
    {
      action: "mcp.update_screenshot_layout",
      summarize: (args) => ({
        summary: `Updated layout for ${args.basename} in job ${args.jobId}`,
        entityType: "ScreenshotJob",
        entityId: args.jobId,
      }),
    },
  );
}
