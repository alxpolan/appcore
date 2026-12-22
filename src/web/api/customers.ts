import { Router } from "express";
import { logger } from "../../config";
import { decryptNullable } from "../../config/encryption";
import { bundleAccess, loadTeamSettings } from "../auth";
import {
  CUSTOMER_LIFECYCLES,
  type CustomerLifecycle,
  getCustomerActivity,
  getCustomerDetail,
  listCustomers,
} from "../../services/revenuecat-customers";

export const customersRouter = Router();

customersRouter.get("/", bundleAccess("query", "bundleId"), async (req, res) => {
  const app = req.bundleApp!;

  if (!app.revenueCatConnectedAt) {
    res.json({ available: false, reason: "no-revenuecat" });

    return;
  }

  const q = req.query as Record<string, string | undefined>;
  const lifecycle = q.lifecycle as CustomerLifecycle | undefined;

  if (lifecycle && !CUSTOMER_LIFECYCLES.includes(lifecycle)) {
    res.status(400).json({ error: `Unknown lifecycle ${lifecycle}` });

    return;
  }

  const page = Math.max(0, Number.parseInt(q.page ?? "0", 10) || 0);

  try {
    res.json({ available: true, ...(await listCustomers(app.bundleId, { search: q.search, lifecycle, page })) });
  } catch (err) {
    logger.error("[customers] list failed", { err: String((err as Error)?.message ?? err) });
    res.status(500).json({ error: "Failed to load customers" });
  }
});

customersRouter.get("/:customerId", bundleAccess("query", "bundleId"), async (req, res) => {
  try {
    const detail = await getCustomerDetail(req.bundleApp!.bundleId, String(req.params.customerId));

    if (!detail) {
      res.status(404).json({ error: "Customer not found" });

      return;
    }

    res.json(detail);
  } catch (err) {
    logger.error("[customers] detail failed", { err: String((err as Error)?.message ?? err) });
    res.status(500).json({ error: "Failed to load customer" });
  }
});

customersRouter.get("/:customerId/activity", loadTeamSettings, bundleAccess("query", "bundleId"), async (req, res) => {
  const s = req.teamSettings;

  if (!s?.posthogConnectedAt || !s.posthogHost || !s.posthogApiKey || !s.posthogProjectId) {
    res.json({ available: false, reason: "no-posthog" });

    return;
  }

  const apiKey = decryptNullable(s.posthogApiKey);

  if (!apiKey) {
    res.status(400).json({ error: "PostHog API key unavailable" });

    return;
  }

  try {
    const activity = await getCustomerActivity(
      { host: s.posthogHost, apiKey, projectId: s.posthogProjectId },
      String(req.params.customerId),
      req.bundleApp!.postHogAppName,
    );

    res.json({ available: true, ...activity });
  } catch (err) {
    logger.error("[customers] activity failed", { err: String((err as Error)?.message ?? err) });
    res.status(500).json({ error: "Failed to load PostHog activity" });
  }
});
