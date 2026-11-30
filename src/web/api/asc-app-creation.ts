import { prisma, logger } from "../../config";
import { getAppleSessionCookies } from "../../services/apple-web-session";
import { createAppOnAppStoreConnect } from "../../services/asc-app-creation";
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

    const locale = primaryLocale?.trim() || "en-US";
    const cookies = getAppleSessionCookies();

    if (!cookies) {
      res.status(400).json({ error: "Apple web session is not configured (ASC_ANALYTICS_COOKIES)" });
      return;
    }

    const teamId = req.user!.teamId;
    const asc = await ascClientForUser(req.user!.userId);

    const existingBundle = await asc.findBundleIdResource(bundleId);

    if (!existingBundle) await asc.createBundleIdResource(bundleId, name.trim());

    const created = await createAppOnAppStoreConnect(cookies, {
      name: name.trim(),
      bundleId,
      sku: sku.trim(),
      primaryLocale: locale,
    });

    const app = await prisma.app.upsert({
      where: { bundleId: created.bundleId },
      create: {
        bundleId: created.bundleId,
        name: created.name,
        trackId: BigInt(created.id),
        isOwnApp: true,
        country: "us",
        teamId,
      },
      update: {
        name: created.name,
        trackId: BigInt(created.id),
        isOwnApp: true,
        teamId,
      },
    });

    logger.info(`[asc-app-creation] Created "${created.name}" (${created.bundleId}, ascId ${created.id})`);

    res.json({
      ok: true,
      app: {
        id: app.id,
        name: app.name,
        bundleId: app.bundleId,
        trackId: app.trackId?.toString() ?? null,
        isOwnApp: app.isOwnApp,
      },
      storeUrl: created.storeUrl,
    });
  }),
);
