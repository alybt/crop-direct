import type { Offer } from "@/shared/types";

/** Offer statuses that close a bid but let the buyer bid again on the lot. */
const REOPENED_OFFER_STATUSES = new Set(["rejected", "withdrawn", "expired", "cancelled"]);

function normalized(value?: string | null): string {
  return (value ?? "").trim().toLowerCase();
}

export function isCancelledDeal(status?: string | null): boolean {
  return normalized(status) === "cancelled";
}

/**
 * An accepted offer is reopened when every deal created from it was cancelled.
 * An accepted offer with no deal yet is still considered active.
 */
export function offerWasReopened(offer: Offer): boolean {
  const status = normalized(offer.status);

  if (REOPENED_OFFER_STATUSES.has(status)) {
    return true;
  }

  if (status !== "accepted") {
    return false;
  }

  const deals = offer.deals ?? [];

  return deals.length > 0 && deals.every((deal) => isCancelledDeal(deal.status));
}

export function isActiveOffer(offer: Offer): boolean {
  const status = normalized(offer.status);

  if (status === "pending") {
    return true;
  }

  if (status === "accepted") {
    return !offerWasReopened(offer);
  }

  return false;
}

/** Newest first, so a stale rejected bid cannot hide a later active bid. */
export function latestBuyerOffer(offers: Offer[], buyerId?: number): Offer | undefined {
  return offers
    .filter((offer) => offer.buyer_id === buyerId)
    .sort((left, right) => right.id - left.id)[0];
}

export function buyerCanSubmitOffer(offers: Offer[], buyerId?: number): boolean {
  return !offers.some((offer) => offer.buyer_id === buyerId && isActiveOffer(offer));
}

export function offerClosedMessage(offer: Offer): string {
  if (offerWasReopened(offer) && normalized(offer.status) === "accepted") {
    return "The deal from this offer was cancelled. You can submit a new offer below.";
  }

  return `Your previous offer was ${normalized(offer.status) || "closed"}. You can submit a new offer below.`;
}
