import { ascRouter } from "./asc-versions";
import { ascClientForUser, handle } from "./asc-shared";
import { RETENTION_OFFER_LIST_FIELDS, toRetentionOffer } from "../../services/asc-retention-offers";
import { buildRetentionMessageOffersLinkBody, toRetentionMessage } from "../../services/asc-retention-messages";

ascRouter.get(
  "/subscriptions/:id/retention-message",
  handle("getRetentionMessage", async (req, res) => {
    const { id } = req.params;
    const asc = await ascClientForUser(req.user!.userId);
    const { data: resp } = await asc.client.get(`/subscriptions/${id}/retentionMessage`);

    if (!resp.data) {
      res.json(null);

      return;
    }

    res.json(toRetentionMessage(resp.data));
  }),
);

ascRouter.get(
  "/subscriptions/:id/retention-message-offers",
  handle("listRetentionMessageOffers", async (req, res) => {
    const { id } = req.params;
    const asc = await ascClientForUser(req.user!.userId);
    const { data: resp } = await asc.client.get(`/subscriptions/${id}/retentionMessageOffers`, {
      params: {
        "fields[retentionOffers]": RETENTION_OFFER_LIST_FIELDS,
        limit: 10,
      },
    });

    res.json((resp.data ?? []).map(toRetentionOffer));
  }),
);

ascRouter.post(
  "/subscriptions/:id/retention-message-offers",
  handle("addRetentionMessageOffers", async (req, res) => {
    const { id } = req.params;
    const { offerIds } = req.body as { offerIds?: string[] };

    let body: ReturnType<typeof buildRetentionMessageOffersLinkBody>;

    try {
      body = buildRetentionMessageOffersLinkBody(offerIds ?? []);
    } catch (err: any) {
      res.status(400).json({ error: err.message ?? "Invalid offer ids" });

      return;
    }

    const asc = await ascClientForUser(req.user!.userId);

    await asc.client.post(`/subscriptions/${id}/relationships/retentionMessageOffers`, body);

    res.json({ ok: true });
  }),
);

ascRouter.delete(
  "/subscriptions/:id/retention-message-offers",
  handle("removeRetentionMessageOffers", async (req, res) => {
    const { id } = req.params;
    const { offerIds } = req.body as { offerIds?: string[] };

    let body: ReturnType<typeof buildRetentionMessageOffersLinkBody>;

    try {
      body = buildRetentionMessageOffersLinkBody(offerIds ?? []);
    } catch (err: any) {
      res.status(400).json({ error: err.message ?? "Invalid offer ids" });

      return;
    }

    const asc = await ascClientForUser(req.user!.userId);

    await asc.client.delete(`/subscriptions/${id}/relationships/retentionMessageOffers`, { data: body });

    res.json({ ok: true });
  }),
);
