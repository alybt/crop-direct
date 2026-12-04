import { getCycle, listCycles, listListings } from "@/shared/api/resources";
import type { Cycle, Listing } from "@/shared/types";

/**
 * Cycles from the index endpoint do not include expenses or stocks. This helper
 * fetches the full detail for every cycle owned by a manager or branch.
 */
export async function loadFullCycles(managerId: number, branchId?: number): Promise<Cycle[]> {
  const cycles = await listCycles(branchId ? { branch_id: branchId } : { farmer_id: managerId });
  if (cycles.length === 0) return [];
  return Promise.all(cycles.map((cycle) => getCycle(cycle.id)));
}

/**
 * Listing index includes stock.cycle, yield_log.planting, and forecast_cycle,
 * so we can safely filter to the active branch or solo manager.
 */
export async function loadManagerListings(managerId: number, branchId?: number): Promise<Listing[]> {
  const listings = await listListings();
  return listings.filter((listing) => {
    if (branchId) {
      return (
        listing.stock?.cycle?.branch_id === branchId ||
        listing.stock?.cycle?.farm_planting?.branch_id === branchId ||
        listing.yield_log?.planting?.branch_id === branchId ||
        listing.forecast_cycle?.branch_id === branchId
      );
    }
    return (
      listing.stock?.cycle?.farmer_id === managerId ||
      listing.forecast_cycle?.farmer_id === managerId
    );
  });
}