import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAscSubscriptionGroupTools } from "./asc-subscription-groups";
import { registerAscSubscriptionsTools } from "./asc-subscription-subscriptions";
import { registerAscSubscriptionPriceTools } from "./asc-subscription-prices";
import { registerAscSubscriptionAvailabilityTools } from "./asc-subscription-availability-tools";
import { registerAscSubscriptionRetentionOfferTools } from "./asc-subscription-retention-offers";
import { registerAscSubscriptionRetentionMessageTools } from "./asc-subscription-retention-messages";
import { registerAscSubscriptionReviewTools } from "./asc-subscription-review";
import { registerAscSubscriptionWinBackOfferTools } from "./asc-subscription-win-back-offers";

export function registerAscSubscriptionTools(server: McpServer, userId: string) {
  registerAscSubscriptionGroupTools(server, userId);
  registerAscSubscriptionsTools(server, userId);
  registerAscSubscriptionPriceTools(server, userId);
  registerAscSubscriptionAvailabilityTools(server, userId);
  registerAscSubscriptionRetentionOfferTools(server, userId);
  registerAscSubscriptionRetentionMessageTools(server, userId);
  registerAscSubscriptionReviewTools(server, userId);
  registerAscSubscriptionWinBackOfferTools(server, userId);
}
