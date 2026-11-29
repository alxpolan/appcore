import { prisma } from "../../config";
import { bundleAccess } from "../auth";
import { parseBucketBoundaries } from "../../services/paywall-timing";
import { postHogRouter } from "./posthog";

postHogRouter.get("/paywall-timing-analyses", bundleAccess("query", "bundleId"), async (req, res) => {
  const analyses = await prisma.paywallTimingAnalysis.findMany({
    where: { bundleId: req.bundleApp!.bundleId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  res.json({ analyses });
});

postHogRouter.post("/paywall-timing-analyses", bundleAccess("body", "bundleId"), async (req, res) => {
  const { name, anchorEvent, paywallSource, bucketBoundariesSeconds } = req.body as {
    name?: string;
    anchorEvent?: string;
    paywallSource?: string | null;
    bucketBoundariesSeconds?: unknown;
  };

  const cleanedName = typeof name === "string" ? name.trim() : "";
  const cleanedAnchorEvent = typeof anchorEvent === "string" && anchorEvent.trim() ? anchorEvent.trim() : "$first_event";
  const cleanedPaywallSource = typeof paywallSource === "string" && paywallSource.trim() ? paywallSource.trim() : null;
  const cleanedBoundaries = parseBucketBoundaries(bucketBoundariesSeconds);

  if (!cleanedName) {
    res.status(400).json({ error: "name is required" });

    return;
  }

  if (!cleanedBoundaries) {
    res.status(400).json({ error: "bucketBoundariesSeconds must be a non-empty array of positive numbers" });

    return;
  }

  const bundleId = req.bundleApp!.bundleId;
  const count = await prisma.paywallTimingAnalysis.count({ where: { bundleId } });

  const analysis = await prisma.paywallTimingAnalysis.create({
    data: {
      bundleId,
      name: cleanedName,
      anchorEvent: cleanedAnchorEvent,
      paywallSource: cleanedPaywallSource,
      bucketBoundariesSeconds: cleanedBoundaries,
      sortOrder: count,
    },
  });

  res.json({ analysis });
});

postHogRouter.put("/paywall-timing-analyses/:id", bundleAccess("body", "bundleId"), async (req, res) => {
  const id = req.params.id as string;
  const { name, anchorEvent, paywallSource, bucketBoundariesSeconds } = req.body as {
    name?: string;
    anchorEvent?: string;
    paywallSource?: string | null;
    bucketBoundariesSeconds?: unknown;
  };

  const existing = await prisma.paywallTimingAnalysis.findUnique({ where: { id } });

  if (!existing || existing.bundleId !== req.bundleApp!.bundleId) {
    res.status(404).json({ error: "Analysis not found" });

    return;
  }

  const data: { name?: string; anchorEvent?: string; paywallSource?: string | null; bucketBoundariesSeconds?: number[] } =
    {};

  if (name !== undefined) {
    const cleanedName = typeof name === "string" ? name.trim() : "";

    if (!cleanedName) {
      res.status(400).json({ error: "name cannot be empty" });

      return;
    }

    data.name = cleanedName;
  }

  if (anchorEvent !== undefined) {
    data.anchorEvent = typeof anchorEvent === "string" && anchorEvent.trim() ? anchorEvent.trim() : "$first_event";
  }

  if (paywallSource !== undefined) {
    data.paywallSource = typeof paywallSource === "string" && paywallSource.trim() ? paywallSource.trim() : null;
  }

  if (bucketBoundariesSeconds !== undefined) {
    const cleanedBoundaries = parseBucketBoundaries(bucketBoundariesSeconds);

    if (!cleanedBoundaries) {
      res.status(400).json({ error: "bucketBoundariesSeconds must be a non-empty array of positive numbers" });

      return;
    }

    data.bucketBoundariesSeconds = cleanedBoundaries;
  }

  const analysis = await prisma.paywallTimingAnalysis.update({ where: { id }, data });

  res.json({ analysis });
});

postHogRouter.delete("/paywall-timing-analyses/:id", bundleAccess("body", "bundleId"), async (req, res) => {
  const id = req.params.id as string;
  const existing = await prisma.paywallTimingAnalysis.findUnique({ where: { id } });

  if (!existing || existing.bundleId !== req.bundleApp!.bundleId) {
    res.status(404).json({ error: "Analysis not found" });

    return;
  }

  await prisma.paywallTimingAnalysis.delete({ where: { id } });

  res.json({ ok: true });
});
