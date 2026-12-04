import { listingCycleId } from "@/shared/lib/cycle-scope";
import { dealGrossValue } from "@/shared/lib/finance";
import type { Branch, Cycle, Deal, FarmBusiness, Listing } from "@/shared/types";

export type AdminScopeMode = "business" | "branch";

export interface EntityLookup {
  businessesById: Map<number, FarmBusiness>;
  branchesById: Map<number, Branch>;
  branchToBusinessId: Map<number, number>;
  businessBranches: Map<number, Branch[]>;
  businessUserIds: Map<number, Set<number>>;
  cyclesById: Map<number, Cycle>;
}

export interface BusinessSummaryRow {
  business: FarmBusiness;
  branches: Branch[];
  managedBranchCount: number;
  unassignedBranchCount: number;
  managerCount: number;
  workerCount: number;
  cycleCount: number;
  activeCycleCount: number;
  liveListingCount: number;
  dealCount: number;
  openDealCount: number;
  grossValue: number;
}

export interface BranchSummaryRow {
  branch: Branch;
  business: FarmBusiness | null;
  cycleCount: number;
  activeCycleCount: number;
  liveListingCount: number;
  dealCount: number;
  openDealCount: number;
  grossValue: number;
}

export function isOpenDeal(deal: Deal): boolean {
  return !["cancelled", "returned", "completed"].includes(deal.status ?? "");
}

export function isActiveRevenueDeal(deal: Deal): boolean {
  return !["cancelled", "returned"].includes(deal.status ?? "");
}

function isOngoingCycle(cycle: Cycle): boolean {
  const status = (cycle.status ?? "").trim().toLowerCase();
  return !status || ["ongoing", "active", "in progress", "in_progress", "planning"].includes(status);
}

/** Build fast lookup tables connecting businesses, branches, managers, and cycles. */
export function buildEntityLookup(
  businesses: FarmBusiness[],
  branches: Branch[],
  cycles: Cycle[],
): EntityLookup {
  const businessesById = new Map(businesses.map((b) => [b.id, b]));
  const branchesById = new Map(branches.map((b) => [b.id, b]));
  const ownerToBusinessId = new Map<number, number>();
  for (const business of businesses) {
    if (business.owner_user_id != null && !ownerToBusinessId.has(business.owner_user_id)) {
      ownerToBusinessId.set(business.owner_user_id, business.id);
    }
  }

  const branchToBusinessId = new Map<number, number>();
  const businessBranches = new Map<number, Branch[]>(businesses.map((b) => [b.id, []]));
  const businessUserIds = new Map<number, Set<number>>();

  for (const business of businesses) {
    const ids = new Set<number>();
    if (business.owner_user_id != null) ids.add(business.owner_user_id);
    for (const assignment of business.managers ?? []) {
      if (assignment.status === "approved" && assignment.user_id) {
        ids.add(assignment.user_id);
      }
    }
    for (const embeddedBranch of business.branches ?? []) {
      if (embeddedBranch.manager_id) ids.add(embeddedBranch.manager_id);
    }
    businessUserIds.set(business.id, ids);
  }

  for (const branch of branches) {
    const businessId =
      branch.farm_business_id ??
      branch.farm_business?.id ??
      ownerToBusinessId.get(branch.owner_id) ??
      null;

    if (businessId !== null) {
      branchToBusinessId.set(branch.id, businessId);
      const list = businessBranches.get(businessId) ?? [];
      list.push(branch);
      businessBranches.set(businessId, list);

      if (branch.manager_id) {
        const users = businessUserIds.get(businessId) ?? new Set<number>();
        users.add(branch.manager_id);
        businessUserIds.set(businessId, users);
      }
    }
  }

  const cyclesById = new Map(cycles.map((cycle) => [cycle.id, cycle]));

  return {
    businessesById,
    branchesById,
    branchToBusinessId,
    businessBranches,
    businessUserIds,
    cyclesById,
  };
}

export function cycleMatchesBranch(cycle: Cycle, branch: Branch): boolean {
  const plantingBranchId = cycle.farm_planting?.branch_id;
  if (plantingBranchId != null) {
    return plantingBranchId === branch.id;
  }
  return branch.manager_id != null && cycle.farmer_id === branch.manager_id;
}

export function cycleMatchesBusiness(
  cycle: Cycle,
  businessId: number,
  lookup: EntityLookup,
): boolean {
  const plantingBusinessId = cycle.farm_planting?.business_id;
  if (plantingBusinessId != null) {
    return plantingBusinessId === businessId;
  }
  const plantingBranchId = cycle.farm_planting?.branch_id;
  if (plantingBranchId != null) {
    return lookup.branchToBusinessId.get(plantingBranchId) === businessId;
  }
  return lookup.businessUserIds.get(businessId)?.has(cycle.farmer_id) ?? false;
}

function resolveListingCycle(listing: Listing, lookup: EntityLookup): Cycle | undefined {
  const embedded = listing.stock?.cycle ?? listing.yield_log?.cycle ?? undefined;
  const id = listingCycleId(listing);
  if (id !== null) {
    const full = lookup.cyclesById.get(id);
    if (full) return full;
  }
  return embedded ?? undefined;
}

export function listingMatchesBranch(
  listing: Listing,
  branch: Branch,
  lookup: EntityLookup,
): boolean {
  const plantingBranchId = listing.yield_log?.planting?.branch_id;
  if (plantingBranchId != null) {
    return plantingBranchId === branch.id;
  }
  const cycle = resolveListingCycle(listing, lookup);
  if (cycle) {
    return cycleMatchesBranch(cycle, branch);
  }
  return false;
}

export function listingMatchesBusiness(
  listing: Listing,
  businessId: number,
  lookup: EntityLookup,
): boolean {
  const plantingBusinessId = listing.yield_log?.planting?.business_id;
  if (plantingBusinessId != null) {
    return plantingBusinessId === businessId;
  }
  const plantingBranchId = listing.yield_log?.planting?.branch_id;
  if (plantingBranchId != null) {
    return lookup.branchToBusinessId.get(plantingBranchId) === businessId;
  }
  const cycle = resolveListingCycle(listing, lookup);
  if (cycle) {
    return cycleMatchesBusiness(cycle, businessId, lookup);
  }
  return false;
}

export function dealMatchesBranch(
  deal: Deal,
  branch: Branch,
  lookup: EntityLookup,
): boolean {
  const listing = deal.offer?.listing;
  return listing ? listingMatchesBranch(listing, branch, lookup) : false;
}

export function dealMatchesBusiness(
  deal: Deal,
  businessId: number,
  lookup: EntityLookup,
): boolean {
  const listing = deal.offer?.listing;
  return listing ? listingMatchesBusiness(listing, businessId, lookup) : false;
}

export function summarizeBusinesses(
  businesses: FarmBusiness[],
  cycles: Cycle[],
  listings: Listing[],
  deals: Deal[],
  lookup: EntityLookup,
): BusinessSummaryRow[] {
  return businesses.map((business) => {
    const bizBranches = lookup.businessBranches.get(business.id) ?? [];
    const managedBranchCount = bizBranches.filter((b) => Boolean(b.manager_id)).length;
    const unassignedBranchCount = Math.max(0, bizBranches.length - managedBranchCount);

    const uniqueManagers = new Set<number>();
    for (const m of business.managers ?? []) {
      if (m.status === "approved" && m.user_id) uniqueManagers.add(m.user_id);
    }
    for (const b of bizBranches) {
      if (b.manager_id) uniqueManagers.add(b.manager_id);
    }

    const managerCount = Math.max(
      uniqueManagers.size,
      business.managers_count ?? 0,
    );
    const workerCount = business.workers_count ?? business.workers?.length ?? 0;

    const bizCycles = cycles.filter((c) => cycleMatchesBusiness(c, business.id, lookup));
    const bizListings = listings.filter((l) => listingMatchesBusiness(l, business.id, lookup));
    const bizDeals = deals.filter((d) => dealMatchesBusiness(d, business.id, lookup));
    const revenueDeals = bizDeals.filter(isActiveRevenueDeal);

    return {
      business,
      branches: bizBranches,
      managedBranchCount,
      unassignedBranchCount,
      managerCount,
      workerCount,
      cycleCount: bizCycles.length,
      activeCycleCount: bizCycles.filter(isOngoingCycle).length,
      liveListingCount: bizListings.filter((l) => l.status === "available").length,
      dealCount: bizDeals.length,
      openDealCount: bizDeals.filter(isOpenDeal).length,
      grossValue: revenueDeals.reduce((sum, deal) => sum + dealGrossValue(deal), 0),
    };
  });
}

export function summarizeBranches(
  branches: Branch[],
  cycles: Cycle[],
  listings: Listing[],
  deals: Deal[],
  lookup: EntityLookup,
): BranchSummaryRow[] {
  return branches.map((branch) => {
    const businessId = lookup.branchToBusinessId.get(branch.id) ?? null;
    const business =
      (businessId !== null ? lookup.businessesById.get(businessId) : undefined) ??
      branch.farm_business ??
      null;

    const branchCycles = cycles.filter((c) => cycleMatchesBranch(c, branch));
    const branchListings = listings.filter((l) => listingMatchesBranch(l, branch, lookup));
    const branchDeals = deals.filter((d) => dealMatchesBranch(d, branch, lookup));
    const revenueDeals = branchDeals.filter(isActiveRevenueDeal);

    return {
      branch,
      business,
      cycleCount: branchCycles.length,
      activeCycleCount: branchCycles.filter(isOngoingCycle).length,
      liveListingCount: branchListings.filter((l) => l.status === "available").length,
      dealCount: branchDeals.length,
      openDealCount: branchDeals.filter(isOpenDeal).length,
      grossValue: revenueDeals.reduce((sum, deal) => sum + dealGrossValue(deal), 0),
    };
  });
}

/**
 * Filter cycles, listings, and deals to a selected business or branch.
 * When both are null, returns the unfiltered overall arrays.
 */
export function filterEntitiesBySelection(
  data: { cycles: Cycle[]; listings: Listing[]; deals: Deal[] },
  mode: AdminScopeMode,
  selectedBusinessId: number | null,
  selectedBranchId: number | null,
  lookup: EntityLookup,
): { cycles: Cycle[]; listings: Listing[]; deals: Deal[] } {
  if (mode === "branch" && selectedBranchId !== null) {
    const branch = lookup.branchesById.get(selectedBranchId);
    if (!branch) return data;
    return {
      cycles: data.cycles.filter((c) => cycleMatchesBranch(c, branch)),
      listings: data.listings.filter((l) => listingMatchesBranch(l, branch, lookup)),
      deals: data.deals.filter((d) => dealMatchesBranch(d, branch, lookup)),
    };
  }

  if (selectedBusinessId !== null) {
    return {
      cycles: data.cycles.filter((c) => cycleMatchesBusiness(c, selectedBusinessId, lookup)),
      listings: data.listings.filter((l) => listingMatchesBusiness(l, selectedBusinessId, lookup)),
      deals: data.deals.filter((d) => dealMatchesBusiness(d, selectedBusinessId, lookup)),
    };
  }

  return data;
}
