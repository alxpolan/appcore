import { prisma } from "../../config";
import { bundleAccess } from "../auth";
import { computeOptimizationLogTrialCounts } from "../../services/optimization-log-trial-counts";
import { createOptimizationLogLane, getOrSeedOptimizationLogLanes } from "../../services/optimization-log-lanes";
import { postHogRouter } from "./posthog";

async function parseLane(bundleId: string, value: unknown): Promise<string | null> {
  if (typeof value !== "string" || !value) return null;

  const lanes = await getOrSeedOptimizationLogLanes(bundleId);

  return lanes.some((l) => l.key === value) ? value : null;
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function parseCountries(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((v) => typeof v === "string")) return null;

  const cleaned = [...new Set(value.map((v) => v.trim().toUpperCase()).filter(Boolean))];

  return cleaned.every((v) => /^[A-Z]{2}$/.test(v)) ? cleaned : null;
}

postHogRouter.get("/optimization-log", bundleAccess("query", "bundleId"), async (req, res) => {
  const entries = await prisma.optimizationLogEntry.findMany({
    where: { bundleId: req.bundleApp!.bundleId },
    orderBy: [{ startDate: "asc" }],
  });

  res.json({ entries });
});

postHogRouter.get("/optimization-log/lanes", bundleAccess("query", "bundleId"), async (req, res) => {
  const lanes = await getOrSeedOptimizationLogLanes(req.bundleApp!.bundleId);

  res.json({ lanes });
});

postHogRouter.post("/optimization-log/lanes", bundleAccess("body", "bundleId"), async (req, res) => {
  const { label } = req.body as { label?: string };
  const cleanedLabel = typeof label === "string" ? label.trim() : "";

  if (!cleanedLabel) {
    res.status(400).json({ error: "label is required" });

    return;
  }

  const lane = await createOptimizationLogLane(req.bundleApp!.bundleId, cleanedLabel);

  res.json({ lane });
});

postHogRouter.get("/optimization-log/trial-counts", bundleAccess("query", "bundleId"), async (req, res) => {
  const { start, end, country } = req.query as { start?: string; end?: string; country?: string };

  const startDate = parseDate(start);
  const endDate = parseDate(end);

  if (!startDate || !endDate) {
    res.status(400).json({ error: "start and end must be valid dates" });

    return;
  }

  const bundleId = req.bundleApp!.bundleId;
  const countries = country ? [country.toUpperCase()] : null;

  const counts = await computeOptimizationLogTrialCounts(bundleId, startDate, endDate, countries);

  res.json({ counts });
});

postHogRouter.post("/optimization-log", bundleAccess("body", "bundleId"), async (req, res) => {
  const { lane, label, notes, countries, startDate, endDate } = req.body as {
    lane?: string;
    label?: string;
    notes?: string | null;
    countries?: string[];
    startDate?: string;
    endDate?: string | null;
  };

  const bundleId = req.bundleApp!.bundleId;
  const cleanedLane = await parseLane(bundleId, lane);
  const cleanedLabel = typeof label === "string" ? label.trim() : "";
  const cleanedNotes = typeof notes === "string" && notes.trim() ? notes.trim() : null;
  const cleanedCountries = countries !== undefined ? parseCountries(countries) : [];
  const cleanedStartDate = parseDate(startDate);
  const cleanedEndDate = endDate ? parseDate(endDate) : null;

  if (!cleanedLane) {
    const lanes = await getOrSeedOptimizationLogLanes(bundleId);

    res.status(400).json({ error: `lane must be one of: ${lanes.map((l) => l.key).join(", ")}` });

    return;
  }

  if (!cleanedLabel) {
    res.status(400).json({ error: "label is required" });

    return;
  }

  if (cleanedCountries === null) {
    res.status(400).json({ error: "countries must be an array of 2-letter country codes" });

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
      bundleId,
      lane: cleanedLane,
      label: cleanedLabel,
      notes: cleanedNotes,
      countries: cleanedCountries,
      startDate: cleanedStartDate,
      endDate: cleanedEndDate,
    },
  });

  res.json({ entry });
});

postHogRouter.put("/optimization-log/:id", bundleAccess("body", "bundleId"), async (req, res) => {
  const id = req.params.id as string;
  const { lane, label, notes, countries, startDate, endDate } = req.body as {
    lane?: string;
    label?: string;
    notes?: string | null;
    countries?: string[];
    startDate?: string;
    endDate?: string | null;
  };

  const existing = await prisma.optimizationLogEntry.findUnique({ where: { id } });

  if (!existing || existing.bundleId !== req.bundleApp!.bundleId) {
    res.status(404).json({ error: "Entry not found" });

    return;
  }

  const data: {
    lane?: string;
    label?: string;
    notes?: string | null;
    countries?: string[];
    startDate?: Date;
    endDate?: Date | null;
  } = {};

  if (lane !== undefined) {
    const cleanedLane = await parseLane(req.bundleApp!.bundleId, lane);

    if (!cleanedLane) {
      const lanes = await getOrSeedOptimizationLogLanes(req.bundleApp!.bundleId);

      res.status(400).json({ error: `lane must be one of: ${lanes.map((l) => l.key).join(", ")}` });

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

  if (notes !== undefined) {
    data.notes = typeof notes === "string" && notes.trim() ? notes.trim() : null;
  }

  if (countries !== undefined) {
    const cleanedCountries = parseCountries(countries);

    if (cleanedCountries === null) {
      res.status(400).json({ error: "countries must be an array of 2-letter country codes" });

      return;
    }

    data.countries = cleanedCountries;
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
