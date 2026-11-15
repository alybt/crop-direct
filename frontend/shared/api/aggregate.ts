import { getCycle, listCycles, listListings } from "@/shared/api/resources";
import type { Cycle, Listing } from "@/shared/types";

/**
 * Cycles from the index endpoint do not include expenses or stocks. This helper
 * fetches the full detail for every cycle owned by a farmer.
 */
export async function loadFullCycles(farmerId: number): Promise<Cycle[]> {
  const cycles = await listCycles({ farmer_id: farmerId });
  if (cycles.length === 0) return [];
  return Promise.all(cycles.map((cycle) => getCycle(cycle.id)));
}

/**
 * Listing index includes stock.cycle.farmer, so we can safely filter to the
 * current farmer without relying on cross-feature state.
 */
export async function loadFarmerListings(farmerId: number): Promise<Listing[]> {
  const listings = await listListings();
  return listings.filter((listing) => listing.stock?.cycle?.farmer_id === farmerId);
}
