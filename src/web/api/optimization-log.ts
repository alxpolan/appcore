import { OptimizationLogLane } from "@prisma/client";
import { prisma } from "../../config";
import { bundleAccess } from "../auth";
import { postHogRouter } from "./posthog";

const LANES = Object.values(OptimizationLogLane);

function parseLane(value: unknown): OptimizationLogLane | null {
  return typeof value === "string" && (LANES as string[]).includes(value) ? (value as OptimizationLogLane) : null;
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

postHogRouter.get("/optimization-log", bundleAccess("query", "bundleId"), async (req, res) => {
  const entries = await prisma.optimizationLogEntry.findMany({
    where: { bundleId: req.bundleApp!.bundleId },
    orderBy: [{ startDate: "asc" }],
  });

  res.json({ entries });
});

postHogRouter.get("/optimization-log/trial-counts", bundleAccess("query", "bundleId"), async (req, res) => {
  const { start, end } = req.query as { start?: string; end?: string };

  const startDate = parseDate(start);
  const endDate = parseDate(end);

  if (!startDate || !endDate) {
    res.status(400).json({ error: "start and end must be valid dates" });

    return;
  }

  const transactions = await prisma.revenueCatTransaction.findMany({
    where: {
      bundleId: req.bundleApp!.bundleId,
      eventType: { in: ["INITIAL_PURCHASE", "NON_RENEWING_PURCHASE"] },
      occurredAt: { gte: startDate, lte: endDate },
    },
    select: { occurredAt: true, eventType: true, periodType: true },
  });

  interface DayCounts {
    trials: number;
    lifetimes: number;
    subscriptions: number;
  }

  const countsByDay = new Map<string, DayCounts>();

  for (const tx of transactions) {
    const day = tx.occurredAt.toISOString().slice(0, 10);
    const dayCounts = countsByDay.get(day) ?? { trials: 0, lifetimes: 0, subscriptions: 0 };

    if (tx.eventType === "NON_RENEWING_PURCHASE") {
      dayCounts.lifetimes += 1;
    } else if (tx.periodType === "TRIAL") {
      dayCounts.trials += 1;
    } else {
      dayCounts.subscriptions += 1;
    }

    countsByDay.set(day, dayCounts);
  }

  const counts = Array.from(countsByDay.entries())
    .map(([date, dayCounts]) => ({ date, ...dayCounts }))
    .sort((a, b) => a.date.localeCompare(b.date));

  res.json({ counts });
});

postHogRouter.post("/optimization-log", bundleAccess("body", "bundleId"), async (req, res) => {
  const { lane, label, startDate, endDate } = req.body as {
    lane?: string;
    label?: string;
    startDate?: string;
    endDate?: string | null;
  };

  const cleanedLane = parseLane(lane);
  const cleanedLabel = typeof label === "string" ? label.trim() : "";
  const cleanedStartDate = parseDate(startDate);
  const cleanedEndDate = endDate ? parseDate(endDate) : null;

  if (!cleanedLane) {
    res.status(400).json({ error: `lane must be one of: ${LANES.join(", ")}` });

    return;
  }

  if (!cleanedLabel) {
    res.status(400).json({ error: "label is required" });

    return;
  }

  if (!cleanedStartDate) {
    res.status(400).json({ error: "startDate is required" });

    return;
  }

  if (endDate && !cleanedEndDate) {
    res.status(400).json({ error: "endDate is not a valid date" });

    return;
  }

  if (cleanedEndDate && cleanedEndDate < cleanedStartDate) {
    res.status(400).json({ error: "endDate must be on or after startDate" });

    return;
  }

  const entry = await prisma.optimizationLogEntry.create({
    data: {
      bundleId: req.bundleApp!.bundleId,
      lane: cleanedLane,
      label: cleanedLabel,
      startDate: cleanedStartDate,
      endDate: cleanedEndDate,
    },
  });

  res.json({ entry });
});

postHogRouter.put("/optimization-log/:id", bundleAccess("body", "bundleId"), async (req, res) => {
  const id = req.params.id as string;
  const { lane, label, startDate, endDate } = req.body as {
    lane?: string;
    label?: string;
    startDate?: string;
    endDate?: string | null;
  };

  const existing = await prisma.optimizationLogEntry.findUnique({ where: { id } });

  if (!existing || existing.bundleId !== req.bundleApp!.bundleId) {
    res.status(404).json({ error: "Entry not found" });

    return;
  }

  const data: { lane?: OptimizationLogLane; label?: string; startDate?: Date; endDate?: Date | null } = {};

  if (lane !== undefined) {
    const cleanedLane = parseLane(lane);

    if (!cleanedLane) {
      res.status(400).json({ error: `lane must be one of: ${LANES.join(", ")}` });

      return;
    }

    data.lane = cleanedLane;
  }

  if (label !== undefined) {
    const cleanedLabel = typeof label === "string" ? label.trim() : "";

    if (!cleanedLabel) {
      res.status(400).json({ error: "label cannot be empty" });

      return;
    }

    data.label = cleanedLabel;
  }

  if (startDate !== undefined) {
    const cleanedStartDate = parseDate(startDate);

    if (!cleanedStartDate) {
      res.status(400).json({ error: "startDate is not a valid date" });

      return;
    }

    data.startDate = cleanedStartDate;
  }

  if (endDate !== undefined) {
    data.endDate = endDate ? parseDate(endDate) : null;

    if (endDate && !data.endDate) {
      res.status(400).json({ error: "endDate is not a valid date" });

      return;
    }
  }

  const effectiveStart = data.startDate ?? existing.startDate;
  const effectiveEnd = data.endDate !== undefined ? data.endDate : existing.endDate;

  if (effectiveEnd && effectiveEnd < effectiveStart) {
    res.status(400).json({ error: "endDate must be on or after startDate" });

    return;
  }

  const entry = await prisma.optimizationLogEntry.update({ where: { id }, data });

  res.json({ entry });
});

postHogRouter.delete("/optimization-log/:id", bundleAccess("body", "bundleId"), async (req, res) => {
  const id = req.params.id as string;
  const existing = await prisma.optimizationLogEntry.findUnique({ where: { id } });

  if (!existing || existing.bundleId !== req.bundleApp!.bundleId) {
    res.status(404).json({ error: "Entry not found" });

    return;
  }

  await prisma.optimizationLogEntry.delete({ where: { id } });

  res.json({ ok: true });
});
