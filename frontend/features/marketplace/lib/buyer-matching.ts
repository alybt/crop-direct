import type { Listing } from "@/shared/types";
import { listingAvailable } from "@/shared/lib/finance";
import { num } from "@/shared/lib/format";

export interface BuyerRequirements {
  crop: string;
  variety: string;
  location: string;
  quantity: string;
  budgetPerKg: string;
  neededBy: string;
}

export const emptyBuyerRequirements: BuyerRequirements = {
  crop: "", variety: "", location: "", quantity: "", budgetPerKg: "", neededBy: "",
};

function normalized(value?: string | null) {
  return value?.trim().toLowerCase() ?? "";
}

export function scoreListing(listing: Listing, requirements: BuyerRequirements, today: string) {
  const cycle = listing.stock?.cycle ?? listing.forecast_cycle;
  const available = listing.forecast_cycle_id ? num(listing.quantity_kg) : listingAvailable(listing);
  if ((!listing.stock && !listing.forecast_cycle_id) || (!listing.forecast_cycle_id && listing.bidding_closed) || available <= 0) return null;
  const crop = normalized(requirements.crop);
  const variety = normalized(requirements.variety);
  const location = normalized(requirements.location);
  const area = [cycle?.farmer?.city_municipality, cycle?.farmer?.province, cycle?.farmer?.region]
    .map(normalized).filter(Boolean).join(", ");
  const cropMatches = Boolean(crop && normalized(cycle?.crop?.crop_name) === crop);
  const varietyMatches = Boolean(variety && normalized(cycle?.crop?.variety?.name) === variety);
  const checks = [
    [Boolean(crop), cropMatches],
    [Boolean(variety), varietyMatches],
    [Boolean(location), Boolean(location && area.includes(location))],
    [Boolean(requirements.quantity), available >= Number(requirements.quantity)],
    [Boolean(requirements.budgetPerKg), listing.asking_price_per_kg != null && num(listing.asking_price_per_kg) <= Number(requirements.budgetPerKg)],
    [Boolean(requirements.neededBy), requirements.neededBy >= today && (!listing.expected_harvest_on || listing.expected_harvest_on <= requirements.neededBy)],
  ].filter(([requested]) => requested);
  const score = checks.filter(([, matches]) => matches).length;
  if (checks.length === 0) return null;
  if (score === checks.length) return { label: "Exact match", score } as const;
  if (score === 0 || ((crop || variety) && !cropMatches && !varietyMatches)) return null;
  return { label: "Similar listing", score } as const;
}

export function matchesMarketFilters(listing: Listing, filters: {
  minimumKg: string;
  maximumPrice: string;
  logistics: string;
}): boolean {
  const { minimumKg, maximumPrice, logistics } = filters;
  const harvested = Boolean(listing.stock && !listing.forecast_cycle_id && !listing.bidding_closed);
  const price = listing.asking_price_per_kg;

  return (!minimumKg || (harvested && listingAvailable(listing) >= Number(minimumKg)))
    && (!maximumPrice || (harvested && price != null
      && Math.max(num(price), num(listing.minimum_bid_per_kg)) <= Number(maximumPrice)))
    && (logistics === "all" || Boolean(listing.is_transportation_avail) === (logistics === "delivery"));
}
