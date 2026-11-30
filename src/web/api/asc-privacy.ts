import { prisma } from "../../config";
import { bundleAccess } from "../auth";
import { ascRouter } from "./asc-versions";
import { handle } from "./asc-shared";
import { getLiveIrisEnv } from "../../services/apple-web-session";
import {
  createAppDataUsage,
  dataUsagePurposesUrl,
  deleteAppDataUsage,
  getDataUsagePublishState,
  irisFetch,
  listAppDataUsages,
  listDataUsageCategories,
  resolveIrisSession,
} from "../../services/asc-privacy";

async function resolveAdamId(bundleId: string): Promise<string | null> {
  const app = await prisma.app.findUnique({ where: { bundleId }, select: { trackId: true } });

  if (!app?.trackId) return null;

  return String(app.trackId);
}

function irisRouteError(res: any, err: any, fallback: string): void {
  if (err?.name === "WebSessionExpiredError") {
    res.status(401).json({ error: "APPLE_SESSION_EXPIRED" });

    return;
  }

  res.status(400).json({ error: err?.message ?? fallback });
}

async function catalogIds(session: ReturnType<typeof resolveIrisSession>, adamId: string, url: string) {
  const data = await irisFetch(session, adamId, "GET", url);

  return ((data?.data ?? []) as any[]).map((entry) => {
    if (typeof entry?.id !== "string") {
      throw new Error("ASC iris catalog response has an entry without an id");
    }

    return entry.id;
  });
}

ascRouter.get(
  "/privacy/data-usages",
  bundleAccess("query"),
  handle("listAppDataUsages", async (req, res) => {
    const bundleId = req.query.bundleId as string;

    if (!bundleId) {
      res.status(400).json({ error: "bundleId is required" });
      return;
    }

    const adamId = await resolveAdamId(req.bundleApp!.bundleId);

    if (!adamId) {
      res.status(400).json({ error: "App has no iTunes track ID yet - sync the app first" });
      return;
    }

    let session: ReturnType<typeof resolveIrisSession>;
    try {
      session = resolveIrisSession(getLiveIrisEnv());
    } catch (err: any) {
      res.status(400).json({ error: err.message ?? "Apple web session is not configured" });

      return;
    }

    try {
      const [usages, publishState] = await Promise.all([
        listAppDataUsages(session, adamId),
        getDataUsagePublishState(session, adamId),
      ]);

      res.json({ usages, publishState });
    } catch (err: any) {
      irisRouteError(res, err, "Could not load data usages");

      return;
    }
  }),
);

ascRouter.get(
  "/privacy/catalogs",
  bundleAccess("query"),
  handle("getPrivacyCatalogs", async (req, res) => {
    const bundleId = req.query.bundleId as string;

    if (!bundleId) {
      res.status(400).json({ error: "bundleId is required" });
      return;
    }

    const adamId = await resolveAdamId(req.bundleApp!.bundleId);

    if (!adamId) {
      res.status(400).json({ error: "App has no iTunes track ID yet - sync the app first" });
      return;
    }

    let session: ReturnType<typeof resolveIrisSession>;
    try {
      session = resolveIrisSession(getLiveIrisEnv());
    } catch (err: any) {
      res.status(400).json({ error: err.message ?? "Apple web session is not configured" });

      return;
    }

    try {
      const [categories, purposes] = await Promise.all([
        listDataUsageCategories(session, adamId),
        catalogIds(session, adamId, dataUsagePurposesUrl()),
      ]);

      res.json({ categories, purposes });
    } catch (err: any) {
      irisRouteError(res, err, "Could not load catalogs");

      return;
    }
  }),
);

ascRouter.post(
  "/privacy/data-usages",
  bundleAccess("body"),
  handle("createAppDataUsage", async (req, res) => {
    const { bundleId, categoryId, purposeId, dataProtectionId } = req.body as {
      bundleId?: string;
      categoryId?: string;
      purposeId?: string;
      dataProtectionId?: string;
    };

    if (!bundleId) {
      res.status(400).json({ error: "bundleId is required" });
      return;
    }

    const adamId = await resolveAdamId(req.bundleApp!.bundleId);

    if (!adamId) {
      res.status(400).json({ error: "App has no iTunes track ID yet - sync the app first" });
      return;
    }

    let session: ReturnType<typeof resolveIrisSession>;
    try {
      session = resolveIrisSession(getLiveIrisEnv());
    } catch (err: any) {
      res.status(400).json({ error: err.message ?? "Apple web session is not configured" });

      return;
    }

    try {
      res.status(201).json(await createAppDataUsage(session, adamId, categoryId ?? "", purposeId, dataProtectionId));
    } catch (err: any) {
      irisRouteError(res, err, "Invalid data usage");

      return;
    }
  }),
);

ascRouter.delete(
  "/privacy/data-usages/:id",
  bundleAccess("query"),
  handle("deleteAppDataUsage", async (req, res) => {
    const { id } = req.params;

    if (typeof id !== "string" || !id) {
      res.status(400).json({ error: "usage id is required" });
      return;
    }

    const adamId = await resolveAdamId(req.bundleApp!.bundleId);

    if (!adamId) {
      res.status(400).json({ error: "App has no iTunes track ID yet - sync the app first" });
      return;
    }

    let session: ReturnType<typeof resolveIrisSession>;
    try {
      session = resolveIrisSession(getLiveIrisEnv());
    } catch (err: any) {
      res.status(400).json({ error: err.message ?? "Apple web session is not configured" });

      return;
    }

    try {
      await deleteAppDataUsage(session, adamId, id);

      res.json({ ok: true });
    } catch (err: any) {
      irisRouteError(res, err, "Could not delete data usage");

      return;
    }
  }),
);
