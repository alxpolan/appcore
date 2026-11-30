import type { AppStoreConnectClient } from "./appstore-connect";
import { fetchSubscriptionPrices } from "./asc-subscription-prices";

const DEFAULT_PLAN_TYPE = "UPFRONT";

export interface SubscriptionAvailability {
  planAvailabilityId: string;
  territories: string[];
  availableInNewTerritories: boolean;
}

export async function getSubscriptionAvailability(
  asc: AppStoreConnectClient,
  subscriptionId: string,
): Promise<SubscriptionAvailability | null> {
  const { data: resp } = await asc.client.get(`/subscriptions/${subscriptionId}/planAvailabilities`, {
    params: { include: "availableTerritories", limit: 1 },
  });

  const plan = resp.data?.[0];

  if (!plan) return null;

  const territories: string[] = (resp.included ?? [])
    .filter((i: any) => i.type === "territories")
    .map((t: any) => t.id);

  return {
    planAvailabilityId: plan.id,
    territories,
    availableInNewTerritories: plan.attributes?.availableInNewTerritories ?? false,
  };
}

export async function configureSubscriptionAvailability(
  asc: AppStoreConnectClient,
  subscriptionId: string,
  territories?: string[],
  availableInNewTerritories = true,
): Promise<SubscriptionAvailability> {
  const resolvedTerritories =
    territories ??
    [...new Set((await fetchSubscriptionPrices(asc, subscriptionId)).map((p) => p.territory).filter((t): t is string => !!t))];

  if (resolvedTerritories.length === 0) {
    throw new Error(
      "No territories to set. Configure subscription prices first (they determine the default territory list), or pass territories explicitly.",
    );
  }

  const availableTerritories = { data: resolvedTerritories.map((id) => ({ type: "territories", id })) };
  const existing = await getSubscriptionAvailability(asc, subscriptionId);

  if (existing) {
    await asc.client.patch(`/subscriptionPlanAvailabilities/${existing.planAvailabilityId}`, {
      data: {
        type: "subscriptionPlanAvailabilities",
        id: existing.planAvailabilityId,
        attributes: { availableInNewTerritories },
        relationships: { availableTerritories },
      },
    });

    return { planAvailabilityId: existing.planAvailabilityId, territories: resolvedTerritories, availableInNewTerritories };
  }

  const { data: created } = await asc.client.post("/subscriptionPlanAvailabilities", {
    data: {
      type: "subscriptionPlanAvailabilities",
      attributes: { availableInNewTerritories, planType: DEFAULT_PLAN_TYPE },
      relationships: {
        subscription: { data: { type: "subscriptions", id: subscriptionId } },
        availableTerritories,
      },
    },
  });

  return { planAvailabilityId: created.data.id, territories: resolvedTerritories, availableInNewTerritories };
}
