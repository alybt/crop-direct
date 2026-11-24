import { updateListing, updateStock } from "@/shared/api/resources";
import { num, round } from "@/shared/lib/format";
import type { Listing, Stock } from "@/shared/types";

/** Only open listings hold kilos away from the harvest stock. */
export function canCancelListing(listing: Listing): boolean {
  return (listing.status ?? "available").trim().toLowerCase() === "available";
}

/** Listing + current stock = remaining stock. */
export function listingRestock(listing: Listing, stock: Stock) {
  const listingKg = num(listing.quantity_kg);
  const currentKg = num(stock.quantity_remaining_kg);
  return { listingKg, currentKg, restoredKg: round(currentKg + listingKg) };
}

/**
 * Take a lot off the marketplace and give its kilos back to the grade stock.
 * Returns the new remaining stock so callers can show the adjustment.
 */
export async function cancelListingAndRestoreStock(
  listing: Listing,
  stock: Stock,
): Promise<number> {
  const { restoredKg } = listingRestock(listing, stock);
  await updateListing(listing.id, { status: "cancelled" });
  await updateStock(stock.id, { quantity_remaining_kg: restoredKg });
  return restoredKg;
}
