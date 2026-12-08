import crypto from "crypto";
import type { EqualizedPricePoint, SubscriptionPriceApplyResult, SubscriptionPriceOverrideResult } from "./asc-subscription-prices";

export type SubscriptionPriceJobStatus = "running" | "done" | "failed";

export interface SubscriptionPriceJobProgress {
  done: number;
  total: number;
}

export interface SubscriptionPriceJob {
  status: SubscriptionPriceJobStatus;
  progress: SubscriptionPriceJobProgress;
  createdAt: number;
  equalizations: EqualizedPricePoint[] | null;
  overrides: SubscriptionPriceOverrideResult[] | null;
  results: SubscriptionPriceApplyResult[] | null;
  availabilityWarning: string | null;
  error: string | null;
}

const JOB_TTL_MS = 60 * 60_000;
const jobs = new Map<string, SubscriptionPriceJob>();
const jobTimers = new Map<string, NodeJS.Timeout>();

function trackExpiry(jobId: string): void {
  const timer = setTimeout(() => {
    jobs.delete(jobId);
    jobTimers.delete(jobId);
  }, JOB_TTL_MS);

  timer.unref?.();
  jobTimers.set(jobId, timer);
}

export function createSubscriptionPriceJob(): string {
  const jobId = crypto.randomBytes(32).toString("hex");

  jobs.set(jobId, {
    status: "running",
    progress: { done: 0, total: 0 },
    createdAt: Date.now(),
    equalizations: null,
    overrides: null,
    results: null,
    availabilityWarning: null,
    error: null,
  });
  trackExpiry(jobId);

  return jobId;
}

export function updateSubscriptionPriceJobProgress(jobId: string, progress: SubscriptionPriceJobProgress): void {
  const job = jobs.get(jobId);

  if (!job) return;

  job.progress = progress;
}

export function completeSubscriptionPriceJob(
  jobId: string,
  result: {
    equalizations: EqualizedPricePoint[];
    overrides: SubscriptionPriceOverrideResult[];
    results: SubscriptionPriceApplyResult[];
    availabilityWarning?: string | null;
  },
): void {
  const job = jobs.get(jobId);

  if (!job) return;

  job.status = "done";
  job.equalizations = result.equalizations;
  job.overrides = result.overrides;
  job.results = result.results;
  job.availabilityWarning = result.availabilityWarning ?? null;
}

export function failSubscriptionPriceJob(jobId: string, error: string): void {
  const job = jobs.get(jobId);

  if (!job) return;

  job.status = "failed";
  job.error = error;
}

export function getSubscriptionPriceJob(jobId: string): SubscriptionPriceJob | null {
  return jobs.get(jobId) ?? null;
}
