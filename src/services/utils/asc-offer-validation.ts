export function isOneOf<T extends string>(value: string, allowed: readonly T[]): value is T {
  return (allowed as readonly string[]).includes(value);
}

export function requireNonEmptyTrimmed(value: string, field: string): string {
  const trimmed = value?.trim();

  if (!trimmed) {
    throw new Error(`${field} is required and must not be blank`);
  }

  return trimmed;
}

export function requirePositiveInteger(value: number, field: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${field} must be a positive integer, got "${value}"`);
  }

  return value;
}

export const SUBSCRIPTION_OFFER_MODES = ["PAY_AS_YOU_GO", "PAY_UP_FRONT", "FREE_TRIAL"] as const;

export type SubscriptionOfferMode = (typeof SUBSCRIPTION_OFFER_MODES)[number];

export const SUBSCRIPTION_OFFER_DURATIONS = [
  "THREE_DAYS",
  "ONE_WEEK",
  "TWO_WEEKS",
  "ONE_MONTH",
  "TWO_MONTHS",
  "THREE_MONTHS",
  "SIX_MONTHS",
  "ONE_YEAR",
] as const;

export type SubscriptionOfferDuration = (typeof SUBSCRIPTION_OFFER_DURATIONS)[number];

export const SUBSCRIPTION_OFFER_PLAN_TYPES = ["MONTHLY", "UPFRONT"] as const;

export type SubscriptionOfferPlanType = (typeof SUBSCRIPTION_OFFER_PLAN_TYPES)[number];
