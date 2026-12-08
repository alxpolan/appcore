import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";
import { logger, prisma } from "../../../config";
import { fetchLatestCommit } from "../../../services/github";
import { runScreenshotGeneration } from "../../../services/generate-screenshots";
import {
  appNotFoundWithListApps,
  getMcpUserTeamId,
  getSettingsWithBundleId,
  isTeamAdmin,
  jsonResult,
  mcpToolMessages,
  registerMutatingTool,
  resolveGithubAccessToken,
  textResult,
  verifyMcpAppAccess,
} from "./shared";

export function registerScreenshotPipelineTools(server: McpServer, userId: string) {
  server.registerTool(
    "list_screenshot_generation_jobs",
    {
      description:
        "List recent screenshot CAPTURE/generation jobs — the git-push-triggered pipeline that produces raw framed " +
        "screenshots per locale and locally — for an app, with status and error. This runs automatically on every " +
        "push UNLESS the app's screenshots are locked (shown here as screenshotsLocked). Not the same as " +
        "list_screenshot_jobs, which lists completed jobs ready for Screenshot Studio editing.",
      inputSchema: {
        bundleId: z.string().optional().describe("App bundle ID. Uses the user's default app if omitted."),
        limit: z.number().int().min(1).max(20).default(10).describe("Max jobs to return (most recent first)."),
      },
    },
    async ({ bundleId, limit }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);
      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);
      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const jobs = await prisma.screenshotJob.findMany({
        where: { appId: app.id, branch: { not: "cpp" } },
        orderBy: { createdAt: "desc" },
        take: limit,
        select: {
          id: true,
          commitSha: true,
          commitMessage: true,
          branch: true,
          pusher: true,
          status: true,
          error: true,
          startedAt: true,
          completedAt: true,
          createdAt: true,
        },
      });

      return jsonResult({ screenshotsLocked: app.screenshotsLocked, jobs });
    },
  );

  server.registerTool(
    "get_screenshot_generation_logs",
    {
      description:
        "Get the full log output for one screenshot capture/generation job. Use list_screenshot_generation_jobs " +
        "first to find the job ID.",
      inputSchema: {
        bundleId: z.string().optional().describe("App bundle ID. Uses the user's default app if omitted."),
        jobId: z.string().describe("Screenshot generation job ID, from list_screenshot_generation_jobs."),
      },
    },
    async ({ bundleId, jobId }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);
      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);
      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const job = await prisma.screenshotJob.findFirst({
        where: { id: jobId, appId: app.id },
        select: { status: true, logs: true, error: true },
      });

      if (!job) return textResult(`Screenshot generation job ${jobId} not found for this app.`);

      return jsonResult({ status: job.status, logs: job.logs ? JSON.parse(job.logs) : [], error: job.error });
    },
  );

  registerMutatingTool(
    server,
    userId,
    "start_screenshot_generation",
    {
      description:
        "Trigger a new screenshot capture/generation run outside the normal pipeline, which already regenerates " +
        "screenshots on every push UNLESS the app's screenshots are locked. Only call this when screenshots are " +
        "locked and you need fresh ones now — if they are not locked, the next push regenerates them anyway and " +
        "this call is redundant. Requires team admin rights.",
      inputSchema: {
        bundleId: z.string().optional().describe("App bundle ID. Uses the user's default app if omitted."),
      },
    },
    async ({ bundleId }) => {
      const { resolvedBundleId } = await getSettingsWithBundleId(userId, bundleId);
      if (!resolvedBundleId) return textResult(mcpToolMessages.noBundleIdProvidedWithDefault);

      const app = await verifyMcpAppAccess(userId, resolvedBundleId);
      if (!app) return textResult(appNotFoundWithListApps(resolvedBundleId));

      const teamId = await getMcpUserTeamId(userId);

      if (!teamId || !(await isTeamAdmin(userId, teamId))) {
        return textResult("Starting a screenshot run requires the team admin role.");
      }

      const token = await resolveGithubAccessToken(app);
      if (typeof token !== "string") return textResult(token.error);

      try {
        const { commitSha, branch } = await fetchLatestCommit(token, app.githubRepoFullName!, app.githubBranch);

        const job = await prisma.screenshotJob.create({
          data: {
            appId: app.id,
            commitSha,
            commitMessage: "[mcp trigger]",
            branch,
            pusher: userId,
            status: "PENDING",
          },
        });

        runScreenshotGeneration(job.id).catch((err) =>
          logger.error(`[mcp] start_screenshot_generation background failure for job ${job.id}: ${err.message}`),
        );

        return jsonResult({
          ok: true,
          jobId: job.id,
          branch,
          commitSha,
          screenshotsLocked: app.screenshotsLocked,
          note: app.screenshotsLocked
            ? "Screenshots are locked, so this manual run was necessary."
            : "Screenshots are NOT locked — the normal pipeline already regenerates them on every push, so this run was likely redundant.",
        });
      } catch (err: any) {
        return textResult(`Failed to start screenshot generation: ${err.message}`);
      }
    },
    {
      summarize: (args) => ({
        summary: `Started a manual screenshot generation run for ${args?.bundleId ?? "the default app"}`,
        entityType: "app",
      }),
    },
  );
}
