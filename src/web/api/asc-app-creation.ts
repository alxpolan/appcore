import { logger } from "../../config";
import { getAppleSessionCookies } from "../../services/apple-web-session";
import { createAppForTeam } from "../../services/asc-app-creation";
import { ascRouter } from "./asc-versions";
import { ascClientForUser, handle } from "./asc-shared";

ascRouter.post(
  "/create",
  handle("createApp", async (req, res) => {
    const { name, bundleId, sku, primaryLocale } = req.body as {
      name?: string;
      bundleId?: string;
      sku?: string;
      primaryLocale?: string;
    };

    if (!name?.trim() || !bundleId?.trim() || !sku?.trim()) {
      res.status(400).json({ error: "name, bundleId and sku are required" });
      return;
    }

    const cookies = getAppleSessionCookies();

    if (!cookies) {
      res.status(400).json({ error: "Apple web session is not configured (ASC_ANALYTICS_COOKIES)" });
      return;
    }

    const asc = await ascClientForUser(req.user!.userId);
    const result = await createAppForTeam({
      asc,
      cookies,
      teamId: req.user!.teamId,
      name: name.trim(),
      bundleId: bundleId.trim(),
      sku: sku.trim(),
      primaryLocale: primaryLocale?.trim() || "en-US",
    });

    logger.info(`[asc-app-creation] Created "${result.app.name}" (${result.app.bundleId}, ascId ${result.app.trackId})`);

    res.json({ ok: true, ...result });
  }),
);
