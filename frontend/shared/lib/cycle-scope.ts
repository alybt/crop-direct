import type { Cycle, Deal, Listing, Offer, Stock } from "@/shared/types";

export const ALL_CYCLES = "all";

/** `null` means no projection, `"all"` is the explicit all-cycles view. */
export type CycleSelection = number | typeof ALL_CYCLES | null;

interface ScopeData {
  cycles: Cycle[];
  listings: Listing[];
  offers: Offer[];
  deals: Deal[];
}

export interface CycleScope {
  value: CycleSelection;
  selectedCycle: Cycle | null;
  cycles: Cycle[];
  listings: Listing[];
  offers: Offer[];
  deals: Deal[];
  isAll: boolean;
  isNone: boolean;
}

function stockCycleId(stock?: Stock | null): number | null {
  if (!stock) return null;
  return stock.cycle?.id ?? stock.cycle_id ?? null;
}

export function listingCycleId(listing: Listing): number | null {
  return (
    stockCycleId(listing.stock) ??
    listing.yield_log?.cycle?.id ??
    listing.yield_log?.cycle_id ??
    null
  );
}

export function offerCycleId(offer: Offer): number | null {
  return offer.listing ? listingCycleId(offer.listing) : null;
}

export function dealCycleId(deal: Deal): number | null {
  return deal.offer ? offerCycleId(deal.offer) : null;
}

/**
 * Index endpoints only embed a shallow cycle (usually crop + farmer). Replace
 * it with the full cycle we already fetched so finance helpers can see the
 * expenses, stocks, and calculator for the selected cycle.
 */
function withFullCycle(stock: Stock, cyclesById: Map<number, Cycle>): Stock {
  const id = stockCycleId(stock);
  const full = id === null ? undefined : cyclesById.get(id);
  if (!full || full === stock.cycle) return stock;
  // Keep crop/farmer from the embedded listing cycle and add the full detail.
  const cycle = { ...(stock.cycle ?? {}), ...full } as Cycle;
  return { ...stock, cycle };
}

function hydrateListing(listing: Listing, cyclesById: Map<number, Cycle>): Listing {
  if (!listing.stock) return listing;
  const stock = withFullCycle(listing.stock, cyclesById);
  return stock === listing.stock ? listing : { ...listing, stock };
}

function hydrateOffer(offer: Offer, cyclesById: Map<number, Cycle>): Offer {
  if (!offer.listing) return offer;
  const listing = hydrateListing(offer.listing, cyclesById);
  return listing === offer.listing ? offer : { ...offer, listing };
}

function hydrateDeal(deal: Deal, cyclesById: Map<number, Cycle>): Deal {
  if (!deal.offer) return deal;
  const offer = hydrateOffer(deal.offer, cyclesById);
  return offer === deal.offer ? deal : { ...deal, offer };
}

function matchesSelection(cycleId: number | null, selection: CycleSelection): boolean {
  if (selection === null) return false;
  if (selection === ALL_CYCLES) return true;
  return cycleId === selection;
}

function scopedCycles(cycles: Cycle[], selection: CycleSelection): Cycle[] {
  if (selection === null) return [];
  const sorted = [...cycles].sort((a, b) =>
    (b.date_from ?? "").localeCompare(a.date_from ?? ""),
  );
  if (selection === ALL_CYCLES) return sorted;
  return sorted.filter((cycle) => cycle.id === selection);
}

/**
 * One scope drives every cycle-linked dashboard panel. `null` deliberately
 * empties all cycle data instead of silently falling back to a latest cycle.
 */
export function buildCycleScope(data: ScopeData, selection: CycleSelection): CycleScope {
  const cyclesById = new Map(data.cycles.map((cycle) => [cycle.id, cycle]));
  const selectedCycle =
    selection === null || selection === ALL_CYCLES
      ? null
      : (cyclesById.get(selection) ?? null);

  return {
    value: selection,
    selectedCycle,
    cycles: scopedCycles(data.cycles, selection),
    listings: data.listings
      .map((listing) => hydrateListing(listing, cyclesById))
      .filter((listing) => matchesSelection(listingCycleId(listing), selection)),
    offers: data.offers
      .map((offer) => hydrateOffer(offer, cyclesById))
      .filter((offer) => matchesSelection(offerCycleId(offer), selection)),
    deals: data.deals
      .map((deal) => hydrateDeal(deal, cyclesById))
      .filter((deal) => matchesSelection(dealCycleId(deal), selection)),
    isAll: selection === ALL_CYCLES,
    isNone: selection === null,
  };
}
