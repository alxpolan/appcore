import { OptimizationLogLane } from "@prisma/client";
import { prisma } from "../../config";
import { bundleAccess } from "../auth";
import { latestSubscriptionByUser, trialCancelled } from "../../services/paywall-timing";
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

postHogRouter.get("/optimization-log/trial-counts", bundleAccess("query", "bundleId"), async (req, res) => {
  const { start, end, country } = req.query as { start?: string; end?: string; country?: string };

  const startDate = parseDate(start);
  const endDate = parseDate(end);

  if (!startDate || !endDate) {
    res.status(400).json({ error: "start and end must be valid dates" });

    return;
  }

  const bundleId = req.bundleApp!.bundleId;
  const countryFilter = country ? country.toUpperCase() : null;

  interface DayCounts {
    trials: number;
    lifetimes: number;
    subscriptions: number;
    newUsers: number;
    totalConv: number;
    adjustedConv: number;
  }

  function emptyDayCounts(): DayCounts {
    return { trials: 0, lifetimes: 0, subscriptions: 0, newUsers: 0, totalConv: 0, adjustedConv: 0 };
  }

  const countsByDay = new Map<string, DayCounts>();

  const familySharedCustomers = await prisma.revenueCatCustomer.findMany({
    where: { bundleId, isFamilyShared: true },
    select: { customerId: true },
  });

  const familySharedIds = familySharedCustomers.map((c) => c.customerId);

  const transactions = await prisma.revenueCatTransaction.findMany({
    where: {
      bundleId,
      eventType: { in: ["INITIAL_PURCHASE", "NON_RENEWING_PURCHASE"] },
      occurredAt: { gte: startDate, lte: endDate },
      ...(familySharedIds.length ? { customerId: { notIn: familySharedIds } } : {}),
      ...(countryFilter ? { country: countryFilter } : {}),
    },
    select: { occurredAt: true, eventType: true, periodType: true },
  });

  for (const tx of transactions) {
    const day = tx.occurredAt.toISOString().slice(0, 10);
    const dayCounts = countsByDay.get(day) ?? emptyDayCounts();

    if (tx.eventType === "NON_RENEWING_PURCHASE") {
      dayCounts.lifetimes += 1;
    } else if (tx.periodType === "TRIAL") {
      dayCounts.trials += 1;
    } else {
      dayCounts.subscriptions += 1;
    }

    countsByDay.set(day, dayCounts);
  }

  const newUserRows = await prisma.revenueCatCustomer.findMany({
    where: {
      bundleId,
      isFamilyShared: false,
      firstSeenAt: { gte: startDate, lte: endDate },
      ...(countryFilter ? { country: countryFilter } : {}),
    },
    select: { customerId: true, firstSeenAt: true },
  });

  const cohortDayByCustomer = new Map<string, string>();

  for (const row of newUserRows) {
    if (!row.firstSeenAt) continue;

    const day = row.firstSeenAt.toISOString().slice(0, 10);
    const dayCounts = countsByDay.get(day) ?? emptyDayCounts();

    dayCounts.newUsers += 1;
    countsByDay.set(day, dayCounts);
    cohortDayByCustomer.set(row.customerId, day);
  }

  const cohortCustomerIds = [...cohortDayByCustomer.keys()];

  interface CohortTransaction {
    eventType: string;
    periodType: string;
    isTrialConversion: boolean;
    proceedsUsd: number;
    occurredAt: Date;
  }

  const [cohortTxs, subscriptionRows] = await Promise.all([
    prisma.revenueCatTransaction.findMany({
      where: { bundleId, customerId: { in: cohortCustomerIds } },
      select: { customerId: true, eventType: true, periodType: true, isTrialConversion: true, proceedsUsd: true, occurredAt: true },
    }),
    prisma.revenueCatSubscription.findMany({
      where: { bundleId, customerId: { in: cohortCustomerIds } },
      select: {
        customerId: true,
        autoRenewalStatus: true,
        givesAccess: true,
        currentPeriodEndsAt: true,
        endsAt: true,
        startsAt: true,
      },
    }),
  ]);

  const txsByCustomer = new Map<string, CohortTransaction[]>();

  for (const tx of cohortTxs) {
    const list = txsByCustomer.get(tx.customerId) ?? [];

    list.push(tx);
    txsByCustomer.set(tx.customerId, list);
  }

  const subscriptionByCustomer = latestSubscriptionByUser(subscriptionRows);

  for (const customerId of cohortCustomerIds) {
    const txs = txsByCustomer.get(customerId) ?? [];
    const trialTx = txs.find((tx) => tx.eventType === "INITIAL_PURCHASE" && tx.periodType === "TRIAL");
    const trialStarted = trialTx !== undefined;
    const converted = txs.some((tx) => tx.isTrialConversion || tx.proceedsUsd > 0);
    const directSubConverted = converted && !trialStarted;

    if (!trialStarted && !directSubConverted) continue;

    const cancelled = trialStarted
      ? trialCancelled({
          trialStarted: true,
          converted,
          trialStartAt: trialTx!.occurredAt,
          subscription: subscriptionByCustomer.get(customerId) ?? null,
        })
      : false;

    const day = cohortDayByCustomer.get(customerId)!;
    const dayCounts = countsByDay.get(day)!;

    dayCounts.totalConv += 1;
    if (!cancelled) dayCounts.adjustedConv += 1;
  }

  const counts = Array.from(countsByDay.entries())
    .map(([date, dayCounts]) => ({ date, ...dayCounts }))
    .sort((a, b) => a.date.localeCompare(b.date));

  res.json({ counts });
});

postHogRouter.post("/optimization-log", bundleAccess("body", "bundleId"), async (req, res) => {
  const { lane, label, countries, startDate, endDate } = req.body as {
    lane?: string;
    label?: string;
    countries?: string[];
    startDate?: string;
    endDate?: string | null;
  };

  const cleanedLane = parseLane(lane);
  const cleanedLabel = typeof label === "string" ? label.trim() : "";
  const cleanedCountries = countries !== undefined ? parseCountries(countries) : [];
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
      bundleId: req.bundleApp!.bundleId,
      lane: cleanedLane,
      label: cleanedLabel,
      countries: cleanedCountries,
      startDate: cleanedStartDate,
      endDate: cleanedEndDate,
    },
  });

  res.json({ entry });
});

postHogRouter.put("/optimization-log/:id", bundleAccess("body", "bundleId"), async (req, res) => {
  const id = req.params.id as string;
  const { lane, label, countries, startDate, endDate } = req.body as {
    lane?: string;
    label?: string;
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
    lane?: OptimizationLogLane;
    label?: string;
    countries?: string[];
    startDate?: Date;
    endDate?: Date | null;
  } = {};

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
