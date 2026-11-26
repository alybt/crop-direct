import { getCycle, getDeal, getListing, listDeals, listListings } from "@/shared/api/resources";
import type { Cycle, Deal, DealInspection, Listing, User } from "@/shared/types";
import { num } from "@/shared/lib/format";
import { isTransportAdjustment } from "@/shared/lib/finance";

function mergeDealListing(full: Deal, listing: Listing | undefined): Deal {
  if (!listing || !full.offer) return full;

  const mergedListing: Listing = {
    ...listing,
    ...full.offer.listing,
    stock: full.offer.listing?.stock ?? listing.stock,
  };

  if (listing.stock?.cycle && mergedListing.stock) {
    mergedListing.stock = {
      ...mergedListing.stock,
      cycle: {
        ...listing.stock.cycle,
        ...mergedListing.stock.cycle,
        farmer: listing.stock.cycle.farmer,
      },
    };
  }

  return { ...full, offer: { ...full.offer, listing: mergedListing } };
}

function mergeDealCycle(full: Deal, cycle: Cycle | undefined): Deal {
  const listing = full.offer?.listing;
  if (!cycle || !full.offer || !listing?.stock) return full;

  return {
    ...full,
    offer: {
      ...full.offer,
      listing: {
        ...listing,
        stock: {
          ...listing.stock,
          cycle: {
            ...listing.stock.cycle,
            ...cycle,
            farmer: cycle.farmer ?? listing.stock.cycle?.farmer,
            crop: cycle.crop ?? listing.stock.cycle?.crop,
          },
        },
      },
    },
  };
}

/**
 * Deal detail does not include the listing's manager. Load the listing as well
 * so seller-only workflow actions can be shown to the right person. The cycle
 * is loaded too because break-even needs its expenses and harvested yield.
 */
export async function loadDealDetail(dealId: number): Promise<Deal> {
  const full = await getDeal(dealId);
  if (!full.offer?.listing_id) return full;
  const listing = await getListing(full.offer.listing_id).catch(() => undefined);
  const merged = mergeDealListing(full, listing);
  const cycleId = merged.offer?.listing?.stock?.cycle?.id;
  if (!cycleId) return merged;
  const cycle = await getCycle(cycleId).catch(() => undefined);
  return mergeDealCycle(merged, cycle);
}

/**
 * Deal index does not include payments, inspections, or adjustments. This
 * helper filters deals for the signed-in user and loads the full detail so
 * financial summaries and workflow controls stay accurate.
 */
export async function loadDealsForUser(user: User): Promise<Deal[]> {
  const [deals, listings] = await Promise.all([listDeals(), listListings()]);
  const listingMap = new Map<number, Listing>(listings.map((listing) => [listing.id, listing]));

  let relevant = deals;
  if (user.role === "buyer") {
    relevant = deals.filter((deal) => deal.offer?.buyer_id === user.id);
  } else if (user.role === "manager") {
    const ownListingIds = new Set(
      listings
        .filter((listing) => listing.stock?.cycle?.farmer_id === user.id)
        .map((listing) => listing.id),
    );
    relevant = deals.filter(
      (deal) => deal.offer && ownListingIds.has(deal.offer.listing_id),
    );
  }

  return Promise.all(
    relevant.map(async (deal) => {
      const full = await getDeal(deal.id).catch(() => deal);
      return mergeDealListing(full, listingMap.get(full.offer?.listing_id ?? -1));
    }),
  );
}

export function dealStatus(deal: Deal): string {
  return deal.status ?? "pending_downpayment";
}

export const DEAL_STEPS = [
  { value: "pending_downpayment", label: "Offer accepted" },
  { value: "locked", label: "Downpayment locked" },
  { value: "in_transit", label: "In transit" },
  { value: "at_center", label: "Arrived at center" },
  { value: "checking", label: "Checking the goods" },
  { value: "inspected", label: "Checked by bidder" },
  { value: "completed", label: "Completed" },
] as const;

export function stepIndex(status: string): number {
  if (status === "buyer_confirmed" || status === "discount_pending") return 0;
  if (status === "discount_approved" || status === "discount_rejected") return 1;
  const index = DEAL_STEPS.findIndex((step) => step.value === status);
  if (index >= 0) return index;
  if (status === "cancelled" || status === "returned") return -1;
  return 0;
}

export function dealInspections(deal: Deal): DealInspection[] {
  return deal.dealInspections ?? deal.deal_inspections ?? [];
}

export function latestAdjustment(deal: Deal) {
  return [...(deal.adjustments ?? [])]
    .filter((adjustment) => !isTransportAdjustment(adjustment))
    .sort((a, b) => b.id - a.id)[0];
}

export function dealQuantityLabel(deal: Deal): number {
  return num(deal.offer?.listing?.quantity_kg);
}
