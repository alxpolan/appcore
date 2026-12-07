import { prisma } from "../config";

export const DEFAULT_OPTIMIZATION_LOG_LANES = [
  { key: "PRICE", label: "Preis", color: "#eb6834", darkColor: "#d95926", darkText: false },
  { key: "ADS", label: "Ads", color: "#2a78d6", darkColor: "#3987e5", darkText: false },
  { key: "POSTHOG", label: "PostHog / Paywall", color: "#eda100", darkColor: "#c98500", darkText: true },
  { key: "DESIGN", label: "Paywall Design", color: "#1baf7a", darkColor: "#199e70", darkText: false },
];

const NEXT_LANE_PALETTE = [
  { color: "#8b5cf6", darkColor: "#7c4fe0", darkText: false },
  { color: "#e0527a", darkColor: "#c84669", darkText: false },
  { color: "#0ea5b7", darkColor: "#0c8c9c", darkText: false },
  { color: "#6b7280", darkColor: "#5a6270", darkText: false },
];

export async function getOrSeedOptimizationLogLanes(bundleId: string) {
  const existing = await prisma.optimizationLogLaneConfig.findMany({
    where: { bundleId },
    orderBy: { order: "asc" },
  });

  if (existing.length > 0) return existing;

  await prisma.optimizationLogLaneConfig.createMany({
    data: DEFAULT_OPTIMIZATION_LOG_LANES.map((lane, index) => ({ bundleId, order: index, ...lane })),
  });

  return prisma.optimizationLogLaneConfig.findMany({
    where: { bundleId },
    orderBy: { order: "asc" },
  });
}

function slugifyLaneKey(label: string): string {
  const slug = label
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return slug || "LANE";
}

export async function createOptimizationLogLane(bundleId: string, label: string, color?: string, darkColor?: string, darkText?: boolean) {
  const lanes = await getOrSeedOptimizationLogLanes(bundleId);
  const baseKey = slugifyLaneKey(label);
  const usedKeys = new Set(lanes.map((l) => l.key));

  let key = baseKey;
  let suffix = 2;

  while (usedKeys.has(key)) {
    key = `${baseKey}_${suffix}`;
    suffix += 1;
  }

  const palette = NEXT_LANE_PALETTE[lanes.length % NEXT_LANE_PALETTE.length];
  const maxOrder = lanes.reduce((max, l) => Math.max(max, l.order), -1);

  return prisma.optimizationLogLaneConfig.create({
    data: {
      bundleId,
      key,
      label: label.trim(),
      color: color ?? palette.color,
      darkColor: darkColor ?? palette.darkColor,
      darkText: darkText ?? palette.darkText,
      order: maxOrder + 1,
    },
  });
}
