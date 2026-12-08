import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";
import { logger, prisma } from "../../../config";
import { fetchLatestCommit } from "../../../services/github";
import { runBuildJob } from "../../../services/build-binary";
import {
  jsonResult,
  registerMutatingTool,
  requireTeamAdmin,
  resolveGithubAccessToken,
  resolveMcpApp,
  textResult,
} from "./shared";

export function registerBuildTools(server: McpServer, userId: string) {
  server.registerTool(
    "list_builds",
    {
      description:
        "List recent binary build jobs (Fastlane/gym) for an app: status, version, build number and error summary. " +
        "Builds already run automatically on every push to the linked GitHub branch — use start_build to force an " +
        "extra run, which is normally only useful right after renewing mobile provisioning certificates/profiles, " +
        "since the next ordinary push will rebuild anyway.",
      inputSchema: {
        bundleId: z.string().optional().describe("App bundle ID. Uses the user's default app if omitted."),
        limit: z.number().int().min(1).max(20).default(10).describe("Max builds to return (most recent first)."),
      },
    },
    async ({ bundleId, limit }) => {
      const app = await resolveMcpApp(userId, bundleId);
      if ("error" in app) return textResult(app.error);

      const jobs = await prisma.buildJob.findMany({
        where: { appId: app.id },
        orderBy: { createdAt: "desc" },
        take: limit,
        select: {
          id: true,
          branch: true,
          commitSha: true,
          status: true,
          errors: true,
          errorSummary: true,
          version: true,
          buildNumber: true,
          startedAt: true,
          completedAt: true,
          createdAt: true,
        },
      });

      return jsonResult({ builds: jobs.map((j) => ({ ...j, errors: j.errors ? JSON.parse(j.errors) : [] })) });
    },
  );

  server.registerTool(
    "get_build_logs",
    {
      description:
        "Get the full log output for one binary build job. Use list_builds first to find the job ID. " +
        "This pipeline has no live/incremental logging — logs is always empty while the job is PENDING or " +
        "RUNNING and only fills in once it finishes (COMPLETED or FAILED), so don't treat an empty result as " +
        "a sign the build is stuck.",
      inputSchema: {
        bundleId: z.string().optional().describe("App bundle ID. Uses the user's default app if omitted."),
        jobId: z.string().describe("Build job ID, from list_builds."),
      },
    },
    async ({ bundleId, jobId }) => {
      const app = await resolveMcpApp(userId, bundleId);
      if ("error" in app) return textResult(app.error);

      const job = await prisma.buildJob.findFirst({
        where: { id: jobId, appId: app.id },
        select: { status: true, logs: true, errors: true, errorSummary: true },
      });

      if (!job) return textResult(`Build job ${jobId} not found for this app.`);

      return jsonResult({
        status: job.status,
        logs: job.logs ? JSON.parse(job.logs) : [],
        errors: job.errors ? JSON.parse(job.errors) : [],
        errorSummary: job.errorSummary,
        ...(job.status === "PENDING" || job.status === "RUNNING"
          ? {
              note:
                "This build pipeline has no live/incremental logging — logs is always empty while status is " +
                "PENDING or RUNNING, and only gets filled in once the whole remote build finishes (status " +
                "COMPLETED or FAILED). An empty logs array here does not mean the build is stuck; poll " +
                "list_builds again later to check status.",
            }
          : {}),
      });
    },
  );

  registerMutatingTool(
    server,
    userId,
    "start_build",
    {
      description:
        "Trigger a new binary build run outside the normal pipeline, which already builds on every push to the " +
        "linked GitHub branch. Only call this right after renewing mobile provisioning certificates/profiles for " +
        "this app, to get the fresh signing into a build immediately — otherwise the next push will rebuild anyway " +
        "and this call is redundant. Requires team admin rights.",
      inputSchema: {
        bundleId: z.string().optional().describe("App bundle ID. Uses the user's default app if omitted."),
      },
    },
    async ({ bundleId }) => {
      const app = await resolveMcpApp(userId, bundleId);
      if ("error" in app) return textResult(app.error);

      const adminError = await requireTeamAdmin(userId, app.teamId!, "Starting a build");
      if (adminError) return adminError;

      const token = await resolveGithubAccessToken(app);
      if (typeof token !== "string") return textResult(token.error);

      try {
        const { commitSha, branch } = await fetchLatestCommit(token, app.githubRepoFullName!, app.githubBranch);

        runBuildJob(app.id, {
          repoUrl: `https://github.com/${app.githubRepoFullName}.git`,
          accessToken: token,
          branch,
          appName: app.name,
          bundleId: app.bundleId,
          commitSha,
        }).catch((err) => logger.error(`[mcp] start_build background failure for app ${app.id}: ${err.message}`));

        return jsonResult({ ok: true, branch, commitSha, note: "Build started — poll list_builds for status." });
      } catch (err: any) {
        return textResult(`Failed to start build: ${err.message}`);
      }
    },
    {
      summarize: (args) => ({
        summary: `Started a manual binary build for ${args?.bundleId ?? "the default app"}`,
        entityType: "app",
      }),
    },
  );
}
