import type { Request, Response } from "express";
import { configureAppAvailability, getAppAvailability, listAllTerritories } from "../../services/asc-app-availability";
import {
  fetchAppPriceEqualizations,
  getAppPriceOverview,
  listAppPricePoints,
  setAppPrices,
} from "../../services/asc-app-prices";
import type { AppStoreConnectClient } from "../../services/appstore-connect";
import { ascClientForUser, handle } from "./asc-shared";
import { ascRouter } from "./asc-versions";

async function resolveAscAppId(
  req: Request,
  res: Response,
  bundleId: unknown,
): Promise<{ asc: AppStoreConnectClient; appId: string } | null> {
  if (typeof bundleId !== "string" || !bundleId) {
    res.status(400).json({ error: "bundleId is required" });

    return null;
  }

  const asc = await ascClientForUser(req.user!.userId);
  const app = await asc.getApp(bundleId);

  if (!app) {
    res.status(404).json({ error: "App not found in App Store Connect" });

    return null;
  }

  return { asc, appId: app.id };
}

ascRouter.get(
  "/app-pricing",
  handle("getAppPricing", async (req, res) => {
    const resolved = await resolveAscAppId(req, res, req.query.bundleId);

    if (!resolved) return;

    const [availability, price] = await Promise.all([
      getAppAvailability(resolved.asc, resolved.appId),
      getAppPriceOverview(resolved.asc, resolved.appId),
    ]);

    const territories = availability
      ? availability.territories.map((t) => t.territory)
      : await listAllTerritories(resolved.asc);

    res.json({ availability, price, territories });
  }),
);

ascRouter.get(
  "/app-pricing/price-points",
  handle("listAppPricePoints", async (req, res) => {
    const territory = req.query.territory;

    if (typeof territory !== "string" || !territory) {
      res.status(400).json({ error: "territory is required" });

      return;
    }

    const resolved = await resolveAscAppId(req, res, req.query.bundleId);

    if (!resolved) return;

    res.json(await listAppPricePoints(resolved.asc, resolved.appId, territory));
  }),
);

ascRouter.get(
  "/app-pricing/equalizations",
  handle("previewAppPriceEqualizations", async (req, res) => {
    const pricePointId = req.query.pricePointId;

    if (typeof pricePointId !== "string" || !pricePointId) {
      res.status(400).json({ error: "pricePointId is required" });

      return;
    }

    const asc = await ascClientForUser(req.user!.userId);

    res.json(await fetchAppPriceEqualizations(asc, pricePointId));
  }),
);

ascRouter.put(
  "/app-pricing/availability",
  handle("configureAppAvailability", async (req, res) => {
    const { bundleId, territories, availableInNewTerritories } = req.body as {
      bundleId?: string;
      territories?: unknown;
      availableInNewTerritories?: boolean;
    };

    if (!Array.isArray(territories) || territories.some((t) => typeof t !== "string")) {
      res.status(400).json({ error: "territories must be an array of territory codes" });

      return;
    }

    const resolved = await resolveAscAppId(req, res, bundleId);

    if (!resolved) return;

    res.json(
      await configureAppAvailability(
        resolved.asc,
        resolved.appId,
        territories as string[],
        availableInNewTerritories !== false,
      ),
    );
  }),
);

ascRouter.put(
  "/app-pricing/prices",
  handle("setAppPrices", async (req, res) => {
    const { bundleId, baseTerritory, manualPrices } = req.body as {
      bundleId?: string;
      baseTerritory?: string;
      manualPrices?: Array<{ territory?: string; pricePointId?: string }>;
    };

    if (!baseTerritory || !Array.isArray(manualPrices) || manualPrices.length === 0) {
      res.status(400).json({ error: "baseTerritory and a non-empty manualPrices array are required" });

      return;
    }

    if (manualPrices.some((p) => !p.territory || !p.pricePointId)) {
      res.status(400).json({ error: "Every manual price needs territory and pricePointId" });

      return;
    }

    const resolved = await resolveAscAppId(req, res, bundleId);

    if (!resolved) return;

    res.json(
      await setAppPrices(
        resolved.asc,
        resolved.appId,
        baseTerritory,
        manualPrices as Array<{ territory: string; pricePointId: string }>,
      ),
    );
  }),
);
