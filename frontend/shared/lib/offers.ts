import type { Offer } from "@/shared/types";
import { OFFER_STATUS_LABELS } from "@/shared/constants";

/** Offer statuses that close a bid but let the buyer bid again on the lot. */
const REOPENED_OFFER_STATUSES = new Set(["rejected", "withdrawn", "expired", "cancelled", "lost"]);

function normalized(value?: string | null): string {
  return (value ?? "").trim().toLowerCase();
}

/** Cancelled deals and refused/returned lots both close the bid. */
export function isCancelledDeal(status?: string | null): boolean {
  return ["cancelled", "returned"].includes(normalized(status));
}

/**
 * An accepted offer is reopened when every deal created from it was cancelled
 * or its lot was returned. An accepted offer with no deal yet is still active.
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
    return "The deal from this offer was closed or its lot was returned. You can submit a new offer below.";
  }

  return `Previous offer: ${OFFER_STATUS_LABELS[normalized(offer.status)] ?? "Closed"}. You can submit a new offer below.`;
}
