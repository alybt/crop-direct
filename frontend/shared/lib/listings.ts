import { updateListing } from "@/shared/api/resources";
import { gradeLabel, num, round } from "@/shared/lib/format";
import type { Listing, Stock } from "@/shared/types";

/** Only open listings hold kilos away from the harvest stock. */
export function canCancelListing(listing: Listing): boolean {
  return ["available", "active", "paused"].includes(
    (listing.status ?? "available").trim().toLowerCase(),
  );
}

/** Listing + current stock = remaining stock. */
export function listingRestock(listing: Listing, stock: Stock) {
  const component = listing.components?.find((item) => item.stock_id === stock.id);
  const listingKg = num(component?.quantity_kg);
  const currentKg = num(stock.quantity_remaining_kg);
  return { listingKg, currentKg, restoredKg: round(currentKg + listingKg) };
}

export function listingGradeLabel(listing: Listing): string {
  const components = listing.components ?? [];
  if (components.length < 2) {
    return gradeLabel(components[0]?.stock?.quality_grade ?? listing.stock?.quality_grade);
  }

  const grades = [...new Set(components.map((component) => gradeLabel(component.stock?.quality_grade)))];
  return grades.length > 1 ? "Mixed grades" : `${grades[0]} · ${components.length} batches`;
}

export function listingStockQuantity(listing: Listing, stockId: number): number {
  const component = listing.components?.find((item) => item.stock_id === stockId);
  return num(component?.quantity_kg ?? listing.quantity_kg);
}

/** Crop label for a listing, including crops in composed/mixed-stock listings. */
export function listingCropLabel(listing?: Listing): string {
  if (!listing) return "Mango lot";

  const names = new Set<string>();
  const cycles = [
    listing.stock?.cycle,
    ...(listing.components ?? [])
      .map((component) => component.stock?.cycle)
      .filter((cycle): cycle is NonNullable<typeof cycle> => Boolean(cycle)),
  ];

  for (const cycle of cycles) {
    if (!cycle) continue;
    const crops = cycle.crops ?? [];
    if (crops.length > 0) {
      crops.forEach((crop) => { if (crop.crop_name) names.add(crop.crop_name); });
    } else if (cycle.crop?.crop_name) {
      names.add(cycle.crop.crop_name);
    }
  }

  const labels = [...names].filter(Boolean);
  if (labels.length === 0) return "Mango lot";
  if (labels.length === 1) return `${labels[0]} lot`;
  return `${labels.join(" + ")} mixed lot`;
}

/**
 * Cancel a listing. The backend restores each source component atomically.
 */
export async function cancelListingAndRestoreStock(
  listing: Listing,
  stock: Stock,
): Promise<number> {
  const { restoredKg } = listingRestock(listing, stock);
  await updateListing(listing.id, { status: "cancelled" });
  return restoredKg;
}
