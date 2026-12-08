import {
  isOneOf,
  requireNonEmptyTrimmed,
  requirePositiveInteger,
  SUBSCRIPTION_OFFER_DURATIONS,
  SUBSCRIPTION_OFFER_MODES,
  SUBSCRIPTION_OFFER_PLAN_TYPES,
  type SubscriptionOfferDuration,
  type SubscriptionOfferMode,
  type SubscriptionOfferPlanType,
} from "./utils/asc-offer-validation";

export const RETENTION_OFFER_MODES = SUBSCRIPTION_OFFER_MODES;

export type RetentionOfferMode = SubscriptionOfferMode;

export const RETENTION_OFFER_DURATIONS = SUBSCRIPTION_OFFER_DURATIONS;

export type RetentionOfferDuration = SubscriptionOfferDuration;

export const RETENTION_OFFER_PLAN_TYPES = SUBSCRIPTION_OFFER_PLAN_TYPES;

export type RetentionOfferPlanType = SubscriptionOfferPlanType;

export const RETENTION_OFFER_LIST_FIELDS =
  "referenceName,offerId,duration,offerMode,periodCount,customerEligibilityPaidSubscriptionDurationInMonths,customerEligibilityWaitBetweenOffersInMonths,targetSubscriptionPlanType,prices";

export interface RetentionOfferInput {
  subscriptionId: string;
  referenceName: string;
  offerId: string;
  duration: string;
  offerMode: string;
  periodCount: number;
  customerEligibilityPaidSubscriptionDurationInMonths: number;
  customerEligibilityWaitBetweenOffersInMonths?: number | null;
  targetSubscriptionPlanType?: string | null;
  priceIds: readonly string[];
}

export interface RetentionOfferUpdateInput {
  id: string;
  customerEligibilityPaidSubscriptionDurationInMonths?: number | null;
  customerEligibilityWaitBetweenOffersInMonths?: number | null;
}

export interface RetentionOffer {
  id: string;
  referenceName: string;
  offerId: string;
  duration: string;
  offerMode: string;
  periodCount: number;
  customerEligibilityPaidSubscriptionDurationInMonths: number;
  customerEligibilityWaitBetweenOffersInMonths: number | null;
  targetSubscriptionPlanType: string | null;
  priceIds: string[];
}

function isKnownMode(mode: string): mode is RetentionOfferMode {
  return isOneOf(mode, RETENTION_OFFER_MODES);
}

function isKnownDuration(duration: string): duration is RetentionOfferDuration {
  return isOneOf(duration, RETENTION_OFFER_DURATIONS);
}

function isKnownPlanType(planType: string): planType is RetentionOfferPlanType {
  return isOneOf(planType, RETENTION_OFFER_PLAN_TYPES);
}

export function buildRetentionOfferBody(input: RetentionOfferInput) {
  const referenceName = requireNonEmptyTrimmed(input.referenceName, "referenceName");
  const offerId = requireNonEmptyTrimmed(input.offerId, "offerId");

  if (!isKnownMode(input.offerMode)) {
    throw new Error(`Unknown offerMode "${input.offerMode}". Expected one of: ${RETENTION_OFFER_MODES.join(", ")}`);
  }

  if (!isKnownDuration(input.duration)) {
    throw new Error(`Unknown duration "${input.duration}". Expected one of: ${RETENTION_OFFER_DURATIONS.join(", ")}`);
  }

  requirePositiveInteger(input.periodCount, "periodCount");
  requirePositiveInteger(
    input.customerEligibilityPaidSubscriptionDurationInMonths,
    "customerEligibilityPaidSubscriptionDurationInMonths",
  );

  if (
    input.customerEligibilityWaitBetweenOffersInMonths !== undefined &&
    input.customerEligibilityWaitBetweenOffersInMonths !== null
  ) {
    requirePositiveInteger(
      input.customerEligibilityWaitBetweenOffersInMonths,
      "customerEligibilityWaitBetweenOffersInMonths",
    );
  }

  if (
    input.targetSubscriptionPlanType !== undefined &&
    input.targetSubscriptionPlanType !== null &&
    !isKnownPlanType(input.targetSubscriptionPlanType)
  ) {
    throw new Error(
      `Unknown targetSubscriptionPlanType "${input.targetSubscriptionPlanType}". Expected one of: ${RETENTION_OFFER_PLAN_TYPES.join(", ")}`,
    );
  }

  const priceIds = (input.priceIds ?? []).filter((id) => id?.trim());

  if (priceIds.length === 0) {
    throw new Error("priceIds must contain at least one retention offer price id");
  }

  return {
    data: {
      type: "retentionOffers",
      attributes: {
        referenceName,
        offerId,
        duration: input.duration,
        offerMode: input.offerMode,
        periodCount: input.periodCount,
        customerEligibilityPaidSubscriptionDurationInMonths:
          input.customerEligibilityPaidSubscriptionDurationInMonths,
        ...(input.customerEligibilityWaitBetweenOffersInMonths !== undefined
          ? { customerEligibilityWaitBetweenOffersInMonths: input.customerEligibilityWaitBetweenOffersInMonths }
          : {}),
        ...(input.targetSubscriptionPlanType !== undefined
          ? { targetSubscriptionPlanType: input.targetSubscriptionPlanType }
          : {}),
      },
      relationships: {
        subscription: {
          data: { type: "subscriptions", id: input.subscriptionId },
        },
        prices: {
          data: priceIds.map((_, i) => ({ type: "retentionOfferPrices", id: `\${retentionOfferPrice${i + 1}}` })),
        },
      },
    },
    included: priceIds.map((pricePointId, i) => ({
      type: "retentionOfferPrices",
      id: `\${retentionOfferPrice${i + 1}}`,
      relationships: {
        subscriptionPricePoint: { data: { type: "subscriptionPricePoints", id: pricePointId } },
      },
    })),
  };
}

export function buildRetentionOfferUpdateBody(input: RetentionOfferUpdateInput) {
  const attributes: Record<string, number | null> = {};

  if (input.customerEligibilityPaidSubscriptionDurationInMonths !== undefined) {
    const value = input.customerEligibilityPaidSubscriptionDurationInMonths;

    if (value !== null) {
      requirePositiveInteger(value, "customerEligibilityPaidSubscriptionDurationInMonths");
    }

    attributes.customerEligibilityPaidSubscriptionDurationInMonths = value;
  }

  if (input.customerEligibilityWaitBetweenOffersInMonths !== undefined) {
    const value = input.customerEligibilityWaitBetweenOffersInMonths;

    if (value !== null) {
      requirePositiveInteger(value, "customerEligibilityWaitBetweenOffersInMonths");
    }

    attributes.customerEligibilityWaitBetweenOffersInMonths = value;
  }

  return {
    data: {
      type: "retentionOffers",
      id: input.id,
      attributes,
    },
  };
}

export function toRetentionOffer(raw: any): RetentionOffer {
  const attributes = raw?.attributes;

  if (!attributes) {
    throw new Error("ASC retentionOffers response missing required attributes");
  }

  if (typeof raw?.id !== "string" || typeof attributes.referenceName !== "string") {
    throw new Error("ASC retentionOffers response missing required id or referenceName");
  }

  if (typeof attributes.offerId !== "string") {
    throw new Error("ASC retentionOffers response missing required offerId");
  }

  if (typeof attributes.duration !== "string" || typeof attributes.offerMode !== "string") {
    throw new Error("ASC retentionOffers response missing required duration or offerMode");
  }

  if (typeof attributes.periodCount !== "number") {
    throw new Error("ASC retentionOffers response missing required periodCount");
  }

  if (typeof attributes.customerEligibilityPaidSubscriptionDurationInMonths !== "number") {
    throw new Error("ASC retentionOffers response missing required customerEligibilityPaidSubscriptionDurationInMonths");
  }

  const priceLinks = raw.relationships?.prices?.data;
  const priceIds = Array.isArray(priceLinks) ? priceLinks.map((price: any) => price.id) : [];

  return {
    id: raw.id,
    referenceName: attributes.referenceName,
    offerId: attributes.offerId,
    duration: attributes.duration,
    offerMode: attributes.offerMode,
    periodCount: attributes.periodCount,
    customerEligibilityPaidSubscriptionDurationInMonths: attributes.customerEligibilityPaidSubscriptionDurationInMonths,
    customerEligibilityWaitBetweenOffersInMonths: attributes.customerEligibilityWaitBetweenOffersInMonths ?? null,
    targetSubscriptionPlanType: attributes.targetSubscriptionPlanType ?? null,
    priceIds,
  };
}
