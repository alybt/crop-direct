"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { loadManagerListings, loadFullCycles } from "@/shared/api/aggregate";
import {
  getCycle,
  listBranches,
  listCycles,
  listDeals,
  listDocuments,
  listDiscountVerifications,
  listFarmBusinesses,
  listListings,
  listOffers,
  listUsers,
} from "@/shared/api/resources";
import { useCycleSelection } from "@/shared/hooks/use-cycle-selection";
import {
  buildCycleScope,
  listingCycleId,
  type CycleScope,
} from "@/shared/lib/cycle-scope";
import { AdminBusinessOverview } from "@/features/dashboard/components/admin-business-overview";
import {
  buildEntityLookup,
  filterEntitiesBySelection,
  type AdminScopeMode,
} from "@/features/dashboard/lib/admin-business-scope";
import type {
  Branch,
  Cycle,
  Deal,
  DiscountVerification,
  DocumentRecord,
  FarmBusiness,
  Listing,
  Offer,
  User,
} from "@/shared/types";
import {
  breakEvenPrice,
  cyclePuhunan,
  cycleYield,
  dealGrossValue,
  dealNetProfit,
  rankOffers,
  totalHarvested,
  totalRemaining,
} from "@/shared/lib/finance";
import {
  dateLabel,
  displayName,
  gradeLabel,
  gradeTone,
  kg,
  num,
  peso,
  titleCase,
} from "@/shared/lib/format";
import {
  cropName,
  cycleCropNamesLabel,
  cycleCropSummary,
  currentCycle,
  cycleDaysRemaining,
  cycleProgress,
  cycleSeasonLabel,
  cycleSeasonYear,
  cycleStatusKey,
  cycleStatusLabel,
  cycleStatusTone,
  groupCyclesByCrop,
} from "@/shared/lib/cycles";
import {
  DEAL_STATUS_LABELS,
  DEAL_STATUS_TONES,
  OFFER_STATUS_LABELS,
  OFFER_STATUS_TONES,
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Progress } from "@/shared/ui/progress";
import { CycleRequired, CycleSelector } from "@/shared/ui/cycle-selector";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  ArrowRight,
  BarChart,
  Building,
  Calculator,
  Calendar,
  CheckCircle,
  Clock,
  Handshake,
  Leaf,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Store,
  Users,
  Wallet,
} from "@/shared/ui/icons";

interface DashboardData {
  cycles: Cycle[];
  listings: Listing[];
  offers: Offer[];
  deals: Deal[];
  users: User[];
  documents: DocumentRecord[];
  branches: Branch[];
  businesses: FarmBusiness[];
  discountVerifications: DiscountVerification[];
}

const emptyData: DashboardData = {
  cycles: [],
  listings: [],
  offers: [],
  deals: [],
  users: [],
  documents: [],
  branches: [],
  businesses: [],
  discountVerifications: [],
};

function isApprovedAccount(user: User | null): boolean {
  if (!user) return false;
  return (
    user.verification === "approved" ||
    user.verification === "verified" ||
    user.seller_status === "approved"
  );
}

export function DashboardView() {
  const { user, canSell } = useAuth();
  const [adminScopeMode, setAdminScopeMode] = useState<AdminScopeMode>("business");
  const [selectedBusinessId, setSelectedBusinessId] = useState<number | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<number | null>(null);
  const [greetingText, setGreetingText] = useState("Welcome back");

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 12) setGreetingText("Good morning");
    else if (hour < 18) setGreetingText("Good afternoon");
    else setGreetingText("Good evening");
  }, []);

  const approved = isApprovedAccount(user);
  const hasManagedBranch = Boolean(user?.managed_branch_id);
  const isSellerRole = user?.role === "farmer" || user?.role === "manager";
  const isInventoryOnlyManager =
    user?.role === "manager" && hasManagedBranch && !canSell;

  const { data, loading, error, refetch } = useAsync<DashboardData>(async () => {
    if (!user) return emptyData;

    if (user.role === "farmer") {
      // Pending farmers can set up farm cycles & puhunan; selling unlocks after approval.
      if (!approved) {
        const cycles = await loadFullCycles(user.id);
        return { ...emptyData, cycles };
      }

      const [cycles, listings, deals, offers] = await Promise.all([
        loadFullCycles(user.id),
        loadManagerListings(user.id),
        listDeals(),
        listOffers(),
      ]);
      const listingIds = new Set(listings.map((listing) => listing.id));
      return {
        ...emptyData,
        cycles,
        listings,
        offers: offers.filter((offer) => listingIds.has(offer.listing_id)),
        deals: deals.filter((deal) => deal.offer && listingIds.has(deal.offer.listing_id)),
      };
    }

    if (user.role === "manager") {
      const branchId = user.managed_branch_id ?? undefined;
      if (!branchId && user.seller_status !== "approved") return emptyData;
      const [cycles, listings, deals, offers] = await Promise.all([
        loadFullCycles(user.id, branchId),
        loadManagerListings(user.id, branchId),
        listDeals().catch(() => [] as Deal[]),
        listOffers().catch(() => [] as Offer[]),
      ]);
      const listingIds = new Set(listings.map((listing) => listing.id));
      return {
        ...emptyData,
        cycles,
        listings,
        offers: offers.filter((offer) => listingIds.has(offer.listing_id)),
        deals: deals.filter((deal) => deal.offer && listingIds.has(deal.offer.listing_id)),
      };
    }

    if (user.role === "buyer") {
      const [offers, deals, listings] = await Promise.all([
        listOffers({ buyer_id: user.id }),
        listDeals(),
        listListings({ status: "available" }),
      ]);
      const buyerDeals = deals.filter((deal) => deal.offer?.buyer_id === user.id);
      const cycles = new Map<number, Cycle>();
      for (const listing of [
        ...listings,
        ...offers.map((offer) => offer.listing),
        ...buyerDeals.map((deal) => deal.offer?.listing),
      ]) {
        const cycle = listing?.stock?.cycle;
        if (cycle) cycles.set(cycle.id, cycle);
      }

      return {
        ...emptyData,
        offers,
        listings,
        deals: buyerDeals,
        cycles: [...cycles.values()],
      };
    }

    if (user.role === "business_owner") {
      if (!approved) return emptyData;
      const [branches, allDeals, allListings, allCycles] = await Promise.all([
        listBranches(),
        listDeals(),
        listListings(),
        listCycles(),
      ]);
      const branchIds = new Set(branches.map((branch) => branch.id));
      const managerIds = new Set(
        branches
          .map((branch) => branch.manager_id)
          .filter((id): id is number => id !== null && id !== undefined),
      );
      const visibleIds = new Set([user.id, ...managerIds]);
      const listings = allListings.filter((listing) => {
        const listingBranchId =
          listing.stock?.cycle?.branch_id ??
          listing.stock?.cycle?.farm_planting?.branch_id ??
          listing.forecast_cycle?.branch_id;
        if (listingBranchId != null && branchIds.has(listingBranchId)) {
          return true;
        }
        const farmerId = listing.stock?.cycle?.farmer_id;
        return farmerId !== null && farmerId !== undefined && visibleIds.has(farmerId);
      });
      const listingIds = new Set(listings.map((listing) => listing.id));
      const deals = allDeals.filter(
        (deal) => Boolean(deal.offer) && listingIds.has(deal.offer!.listing_id),
      );
      const cycles = await Promise.all(allCycles.map((cycle) => getCycle(cycle.id)));

      return { ...emptyData, branches, listings, deals, cycles };
    }

    const isAdmin = user.role === "admin";
    const [users, documents, deals, listings, discountVerifications, cycles, businesses, branches] = await Promise.all([
      listUsers(),
      listDocuments(),
      listDeals(),
      listListings(),
      listDiscountVerifications({ status: "pending" }),
      isAdmin ? listCycles() : Promise.resolve([]),
      isAdmin ? listFarmBusinesses() : Promise.resolve([]),
      isAdmin ? listBranches() : Promise.resolve([]),
    ]);
    return {
      ...emptyData,
      users,
      documents,
      deals,
      listings,
      discountVerifications,
      cycles,
      businesses,
      branches,
    };
  }, [
    user?.id,
    user?.role,
    user?.seller_status,
    user?.verification,
    user?.managed_branch_id,
    user?.managed_branch_can_sell,
  ]);

  const isAdmin = user?.role === "admin";
  const source = useMemo(() => data ?? emptyData, [data]);
  const adminLookup = useMemo(
    () => buildEntityLookup(source.businesses, source.branches, source.cycles),
    [source.businesses, source.branches, source.cycles],
  );
  const scopedSource = useMemo(() => {
    if (!isAdmin) return source;
    const filtered = filterEntitiesBySelection(
      source,
      adminScopeMode,
      selectedBusinessId,
      selectedBranchId,
      adminLookup,
    );
    return { ...source, ...filtered };
  }, [isAdmin, source, adminScopeMode, selectedBusinessId, selectedBranchId, adminLookup]);

  const { selection, setSelection } = useCycleSelection(scopedSource.cycles);
  const scope = useMemo(() => buildCycleScope(scopedSource, selection), [scopedSource, selection]);

  if (!user) return null;

  if (user.role === "manager" && !hasManagedBranch && !approved) {
    return (
      <div className="space-y-4">
        <PageHeader
          eyebrow={greetingText}
          title={`${user.first_name}, your manager account is pending`}
          description="Your business owner needs to approve your branch assignment before you can access branch cycles."
        />
        <Alert tone="warning" title="Waiting for business owner approval">
          Check your profile to review your manager applications, accept a private invitation code,
          or inspect your submitted documents.
          <div className="mt-3">
            <LinkButton href="/profile" variant="outline" size="sm">
              Open profile
            </LinkButton>
          </div>
        </Alert>
      </div>
    );
  }

  if (loading && !data) {
    return <PageLoading label="Loading your dashboard…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={greetingText}
        title={
          user.role === "admin"
            ? "System overview"
            : user.role === "assistant"
              ? "Admin workspace"
              : `${user.first_name}, here is your farm today`
        }
        description={roleDescription(user.role, user.managed_branch_name)}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            {user.role === "manager" && user.managed_branch_id ? (
              <LinkButton href={`/branches/${user.managed_branch_id}`} variant="outline" size="sm">
                <Building size={14} /> {user.managed_branch_name ?? "Assigned branch"}
              </LinkButton>
            ) : null}
            {isSellerRole ? (
              <LinkButton href="/puhunan" size="sm">
                <Plus size={14} /> Record expense
              </LinkButton>
            ) : user.role === "buyer" ? (
              <LinkButton href="/marketplace" size="sm">
                <Store size={14} /> Browse listings
              </LinkButton>
            ) : user.role === "business_owner" ? (
              approved ? (
                <LinkButton href="/branches" size="sm">
                  <Building size={14} /> Manage branches
                </LinkButton>
              ) : (
                <LinkButton href="/profile" size="sm">
                  <ShieldCheck size={14} /> Open profile
                </LinkButton>
              )
            ) : (
              <LinkButton href="/admin/users" size="sm">
                <Users size={14} /> Manage users
              </LinkButton>
            )}
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load dashboard">
          {error}
        </Alert>
      ) : null}

      {isInventoryOnlyManager ? (
        <Alert tone="info" title="Inventory-only branch access">
          You are operating{" "}
          <strong>{user.managed_branch_name ?? `Branch #${user.managed_branch_id}`}</strong> in
          inventory-only mode. You can manage cycles, stages, workers, puhunan, break-even,
          reports, and harvest inventory. Publishing listings and reviewing offers unlock when the
          Business Owner grants selling permission.
        </Alert>
      ) : null}

      {user.role !== "admin" && user.role !== "assistant" ? (
        <CycleSelector cycles={scopedSource.cycles} selection={selection} onSelect={setSelection} />
      ) : null}

      {data ? (
        isSellerRole ? (
          <ManagerDashboard
            scope={scope}
            isPendingFarmer={user.role === "farmer" && !approved}
            isInventoryOnly={isInventoryOnlyManager}
          />
        ) : user.role === "buyer" ? (
          <BuyerDashboard scope={scope} user={user} />
        ) : user.role === "business_owner" ? (
          <BusinessOwnerDashboard data={data} scope={scope} user={user} />
        ) : (
          <AdminDashboard
            data={data}
            scope={scope}
            isAdmin={isAdmin}
            adminScopeMode={adminScopeMode}
            onAdminScopeModeChange={setAdminScopeMode}
            selectedBusinessId={selectedBusinessId}
            onSelectBusiness={setSelectedBusinessId}
            selectedBranchId={selectedBranchId}
            onSelectBranch={setSelectedBranchId}
          />
        )
      ) : null}
    </div>
  );
}

function roleDescription(role: User["role"], branchName?: string | null): string {
  if (role === "farmer") {
    return "Track your farm cycles, puhunan, break-even price, harvest, and buyer offers.";
  }
  if (role === "manager") {
    return branchName
      ? `A live view of puhunan, stages, harvest inventory, and performance for ${branchName}.`
      : "A live view of puhunan, harvest, offers, and deals across your branch crop cycles.";
  }
  if (role === "buyer") {
    return "Track your private offers, commitments, and verified marketplace opportunities.";
  }
  if (role === "business_owner") {
    return "One place for your branches, crop portfolios, assigned managers, and marketplace activity.";
  }
  if (role === "admin") {
    return "Platform-wide view of user reviews, farm businesses, and marketplace operations.";
  }
  return "Review user accounts, marketplace activity, and discount verification requests.";
}

/**
 * Farmers, managers, and business owners run several crops at once. This card keeps the
 * crop-level view visible even when the dashboard itself is scoped to one cycle.
 */
function CropPortfolio({ scope }: { scope: CycleScope }) {
  if (scope.isNone) return null;

  const groups = groupCyclesByCrop(scope.cycles);
  if (groups.length === 0) return null;

  const listingCounts = new Map<number, number>();
  for (const listing of scope.listings) {
    const cycleId = listingCycleId(listing);
    if (cycleId === null) continue;
    listingCounts.set(cycleId, (listingCounts.get(cycleId) ?? 0) + 1);
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Crop portfolio</CardTitle>
          <p className="mt-1 text-sm text-stone-500">
            Each crop keeps its own cycles, puhunan, harvest, and listings.
          </p>
        </div>
        <Badge tone="emerald">
          {groups.length} crop{groups.length === 1 ? "" : "s"}
        </Badge>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {groups.map((group) => {
          const active = currentCycle(group.cycles) ?? group.cycles[0] ?? null;
          const invested = group.cycles.reduce(
            (total, cycle) => total + cyclePuhunan(cycle),
            0,
          );
          const harvested = group.cycles.reduce(
            (total, cycle) => total + totalHarvested(cycle.stocks),
            0,
          );
          const remaining = group.cycles.reduce(
            (total, cycle) => total + totalRemaining(cycle.stocks),
            0,
          );
          const listings = group.cycles.reduce(
            (total, cycle) => total + (listingCounts.get(cycle.id) ?? 0),
            0,
          );

          return (
            <div key={group.id} className="rounded-xl border border-stone-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                  <Sprout size={16} className="text-brand-700" /> {group.name}
                </span>
                <Badge tone="stone">
                  {group.cycles.length} cycle{group.cycles.length === 1 ? "" : "s"}
                </Badge>
              </div>
              {active ? (
                <p className="mt-2 text-xs text-stone-500">
                  {currentCycle(group.cycles) ? "Active" : "Latest"} cycle #{active.id} ·{" "}
                  {cycleStatusLabel(active.status)}
                </p>
              ) : null}
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-stone-400">Puhunan</p>
                  <p className="mt-0.5 font-semibold text-stone-900">{peso(invested)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-stone-400">Harvested</p>
                  <p className="mt-0.5 font-semibold text-stone-900">{kg(harvested)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-stone-400">On hand</p>
                  <p className="mt-0.5 font-semibold text-stone-900">{kg(remaining)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-stone-400">Listings</p>
                  <p className="mt-0.5 font-semibold text-stone-900">{listings}</p>
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Farmer / Manager                                                           */
/* -------------------------------------------------------------------------- */

function ManagerDashboard({
  scope,
  isPendingFarmer = false,
  isInventoryOnly = false,
}: {
  scope: CycleScope;
  isPendingFarmer?: boolean;
  isInventoryOnly?: boolean;
}) {
  if (scope.isNone) return <CycleRequired />;

  const sellingLocked = isPendingFarmer || isInventoryOnly;
  const cycles = scope.cycles;
  const activeCycle = scope.selectedCycle;
  const currentStocks = activeCycle?.stocks ?? [];
  const currentStockHarvested = totalHarvested(currentStocks);
  const currentStockRemaining = totalRemaining(currentStocks);
  const currentPuhunan = activeCycle ? cyclePuhunan(activeCycle) : 0;
  const currentYield = activeCycle ? cycleYield(activeCycle) : 0;
  const currentBreakEven = breakEvenPrice(currentPuhunan, currentYield);
  const currentProgress = activeCycle ? cycleProgress(activeCycle) : 0;
  const daysRemaining = activeCycle ? cycleDaysRemaining(activeCycle) : null;
  const activeCycleOngoing = activeCycle
    ? cycleStatusKey(activeCycle.status) === "ongoing"
    : false;
  const activeSeason = activeCycle ? cycleSeasonYear(activeCycle) : null;

  const statusCounts = new Map<string, number>();
  for (const cycle of cycles) {
    const key = cycleStatusKey(cycle.status);
    statusCounts.set(key, (statusCounts.get(key) ?? 0) + 1);
  }
  const order = ["planning", "ongoing", "harvested", "ended", "archived"];
  const shownStatuses = [...statusCounts.entries()].sort(([a], [b]) => {
    const aIndex = order.indexOf(a);
    const bIndex = order.indexOf(b);
    return (aIndex === -1 ? order.length : aIndex) - (bIndex === -1 ? order.length : bIndex);
  });

  const totalPuhunan = cycles.reduce((total, cycle) => total + cyclePuhunan(cycle), 0);
  const totalYield = cycles.reduce((total, cycle) => total + cycleYield(cycle), 0);
  const avgBreakEven = breakEvenPrice(totalPuhunan, totalYield);
  const pendingOffers = scope.offers.filter((offer) => offer.status === "pending");
  const ranked = rankOffers(pendingOffers);
  const activeDeals = scope.deals.filter(
    (deal) => !["cancelled", "returned", "completed"].includes(deal.status ?? ""),
  );
  const projectedProfit = activeDeals.reduce((total, deal) => total + dealNetProfit(deal), 0);
  const harvested = cycles.reduce((total, cycle) => total + totalHarvested(cycle.stocks), 0);
  const remaining = cycles.reduce((total, cycle) => total + totalRemaining(cycle.stocks), 0);

  const quickActions = isPendingFarmer
    ? [
        { href: "/puhunan", label: "Add expense", icon: Wallet },
        { href: "/break-even", label: "Set price", icon: Calculator },
        { href: "/marketplace", label: "Marketplace", icon: Store },
        { href: "/profile", label: "Documents", icon: ShieldCheck },
      ]
    : [
        { href: "/puhunan", label: "Add expense", icon: Wallet },
        { href: "/harvest", label: isInventoryOnly ? "Manage inventory" : "Log harvest", icon: Package },
        { href: "/break-even", label: "Set price", icon: Calculator },
        { href: "/analytics", label: "Analytics", icon: BarChart },
      ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total puhunan"
          value={peso(totalPuhunan)}
          hint={`${cycles.length} production cycle${cycles.length === 1 ? "" : "s"}`}
          icon={<Wallet size={17} />}
        />
        <StatCard
          label="Break-even price"
          value={`${peso(avgBreakEven)} / kg`}
          hint={`${kg(totalYield)} projected or harvested`}
          icon={<Calculator size={17} />}
          tone="mango"
        />
        <StatCard
          label="Open offers"
          value={sellingLocked ? (isInventoryOnly ? "Inventory only" : "Locked") : String(pendingOffers.length)}
          hint={
            isPendingFarmer
              ? "Unlocks after approval"
              : isInventoryOnly
                ? "Requires owner selling permission"
                : `${ranked.filter((entry) => !entry.belowBreakEven).length} at or above break-even`
          }
          icon={<Handshake size={17} />}
          tone="blue"
        />
        <StatCard
          label={isInventoryOnly ? "Harvest stock on hand" : "Projected true net profit"}
          value={
            isPendingFarmer
              ? "—"
              : isInventoryOnly
                ? kg(remaining)
                : peso(projectedProfit)
          }
          hint={
            isPendingFarmer
              ? "Selling unlocks after approval"
              : isInventoryOnly
                ? `${kg(harvested)} harvested total`
                : `${activeDeals.length} active deal${activeDeals.length === 1 ? "" : "s"}`
          }
          icon={isInventoryOnly ? <Package size={17} /> : <BarChart size={17} />}
          tone="violet"
        />
      </div>

      <CropPortfolio scope={scope} />

      {activeCycle ? (
        <Card>
          <CardHeader>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700">
                {activeCycleOngoing ? "Current cycle" : "Selected cycle"}
              </p>
              <CardTitle className="mt-1">
                {activeCycleOngoing ? "You're in: " : "In view: "}
                {cycleCropNamesLabel(activeCycle)}
              </CardTitle>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-stone-500">
                <Calendar size={13} />
                {dateLabel(activeCycle.date_from)} – {dateLabel(activeCycle.date_to)}
                <span className="text-stone-300">·</span>
                {cycleSeasonLabel(activeSeason, cycles)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <Badge tone={cycleStatusTone(activeCycle.status)} dot>
                {cycleStatusLabel(activeCycle.status)}
              </Badge>
              <span className="text-[11px] text-stone-400">
                {cycleCropSummary(activeCycle)}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-stone-400">Puhunan</p>
                <p className="mt-1 text-sm font-semibold text-stone-900">{peso(currentPuhunan)}</p>
              </div>
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-stone-400">Break-even</p>
                <p className="mt-1 text-sm font-semibold text-brand-700">
                  {peso(currentBreakEven)}/kg
                </p>
              </div>
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-stone-400">Harvested</p>
                <p className="mt-1 text-sm font-semibold text-stone-900">
                  {kg(currentStockHarvested)}
                </p>
              </div>
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-[10px] uppercase tracking-wide text-stone-400">Stock on hand</p>
                <p className="mt-1 text-sm font-semibold text-stone-900">
                  {kg(currentStockRemaining)}
                </p>
              </div>
            </div>

            <Progress
              value={currentProgress}
              tone={cycleStatusKey(activeCycle.status) === "ended" ? "mango" : "brand"}
              label={
                daysRemaining === null
                  ? "Cycle progress"
                  : daysRemaining >= 0
                    ? `${daysRemaining} day${daysRemaining === 1 ? "" : "s"} left in this cycle`
                    : `Cycle ended ${Math.abs(daysRemaining)} day${Math.abs(daysRemaining) === 1 ? "" : "s"} ago`
              }
              showValue
            />

            <div className="rounded-xl border border-stone-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                  Stock by grade
                </p>
                <p className="text-xs text-stone-500">
                  <span className="font-semibold text-stone-900">
                    {kg(currentStockRemaining)}
                  </span>{" "}
                  remaining of {kg(currentStockHarvested)} harvested
                </p>
              </div>
              {currentStocks.length === 0 ? (
                <p className="mt-3 rounded-lg bg-stone-50 p-3 text-xs text-stone-500">
                  No harvest logged for this cycle yet.{" "}
                  {!isPendingFarmer ? (
                    <Link
                      href="/harvest"
                      className="font-semibold text-brand-700 hover:text-brand-800"
                    >
                      Record harvest →
                    </Link>
                  ) : (
                    <span>Harvest listings unlock after account approval.</span>
                  )}
                </p>
              ) : (
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {currentStocks.map((stock) => {
                    const stockHarvested = num(stock.quantity_harvested_kg);
                    const stockRemaining = num(stock.quantity_remaining_kg);
                    const moved = Math.max(0, stockHarvested - stockRemaining);
                    return (
                      <div
                        key={stock.id}
                        className="rounded-lg border border-stone-100 bg-stone-50/70 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone={gradeTone(stock.quality_grade)}>
                            {gradeLabel(stock.quality_grade)}
                          </Badge>
                          <span className="text-xs font-semibold text-stone-900">
                            {kg(stockRemaining)}
                          </span>
                        </div>
                        <p className="mt-2 text-[11px] text-stone-500">
                          {kg(stockHarvested)} harvested · {kg(moved)} moved
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
              <span className="text-[11px] text-stone-500">
                {currentStocks.length} grade lot{currentStocks.length === 1 ? "" : "s"} ·{" "}
                {cycleSeasonLabel(activeSeason, cycles)}
              </span>
              <div className="flex items-center gap-3">
                {!isPendingFarmer ? (
                  <Link
                    href="/harvest"
                    className="text-[11px] font-semibold text-brand-700 hover:text-brand-800"
                  >
                    Open harvest →
                  </Link>
                ) : null}
                <Link
                  href="/puhunan"
                  className="text-[11px] font-semibold text-brand-700 hover:text-brand-800"
                >
                  View puhunan →
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>{scope.isAll ? "All cycles" : "Selected cycle"}</CardTitle>
              <p className="mt-1 text-sm text-stone-500">
                {scope.isAll
                  ? "Every cycle in scope, with its current status and stock."
                  : "The cycle selected above, with its current status and stock."}
              </p>
            </div>
            <LinkButton href="/puhunan" variant="outline" size="sm">
              Manage <ArrowRight size={13} />
            </LinkButton>
          </CardHeader>
          <CardContent className="space-y-3">
            {cycles.length === 0 ? (
              <EmptyState
                icon={<Leaf size={22} />}
                title="No production cycle yet"
                description="Create your first crop cycle and start recording expenses to see your break-even price."
                action={
                  <LinkButton href="/puhunan" size="sm">
                    <Plus size={14} /> Create cycle
                  </LinkButton>
                }
              />
            ) : (
              <>
                <div className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-stone-50/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                    {scope.isAll ? `${cycles.length} cycles in view` : "Cycle in view"}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {shownStatuses.map(([status, count]) => (
                      <Badge key={status} tone={cycleStatusTone(status)} dot>
                        {cycleStatusLabel(status)} · {count}
                      </Badge>
                    ))}
                  </div>
                </div>

                {cycles.map((cycle) => {
                  const puhunan = cyclePuhunan(cycle);
                  const yieldKg = cycleYield(cycle);
                  const breakEven = breakEvenPrice(puhunan, yieldKg);
                  const cycleHarvested = totalHarvested(cycle.stocks);
                  const cycleRemaining = totalRemaining(cycle.stocks);
                  const soldRatio =
                    cycleHarvested > 0
                      ? ((cycleHarvested - cycleRemaining) / cycleHarvested) * 100
                      : 0;
                  const isCurrent = activeCycle?.id === cycle.id;

                  return (
                    <div
                      key={cycle.id}
                      className={`rounded-xl border p-4 transition ${
                        isCurrent
                          ? "border-brand-300 bg-brand-50/30"
                          : "border-stone-200 bg-stone-50/50 hover:border-brand-200 hover:bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-stone-900">
                              {cropName(cycle)}
                            </p>
                            {isCurrent ? (
                              <Badge tone="blue">
                                {activeCycleOngoing ? "Active" : "Selected"}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-500">
                            <Calendar size={12} />
                            {dateLabel(cycle.date_from)} – {dateLabel(cycle.date_to)}
                          </p>
                        </div>
                        <Badge tone={cycleStatusTone(cycle.status)} dot>
                          {cycleStatusLabel(cycle.status)}
                        </Badge>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-stone-400">
                            Puhunan
                          </p>
                          <p className="mt-0.5 font-semibold text-stone-900">{peso(puhunan)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-stone-400">
                            Break-even
                          </p>
                          <p className="mt-0.5 font-semibold text-brand-700">
                            {peso(breakEven)}/kg
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-stone-400">
                            Harvested
                          </p>
                          <p className="mt-0.5 font-semibold text-stone-900">
                            {kg(cycleHarvested)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-stone-400">
                            Stock left
                          </p>
                          <p className="mt-0.5 font-semibold text-stone-900">
                            {kg(cycleRemaining)}
                          </p>
                        </div>
                      </div>

                      <Progress
                        className="mt-3"
                        value={soldRatio}
                        tone="brand"
                        label={`${kg(cycleHarvested - cycleRemaining)} moved · ${kg(cycleRemaining)} remaining`}
                        showValue
                      />

                      <div className="mt-3 flex items-center justify-between">
                        <span className="text-[11px] text-stone-500">
                          {cycleCropSummary(cycle)}
                        </span>
                        <Link
                          href={isPendingFarmer ? "/puhunan" : "/harvest"}
                          className="text-[11px] font-semibold text-brand-700 hover:text-brand-800"
                        >
                          {isPendingFarmer ? "Open puhunan →" : "Open harvest →"}
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Offers to review</CardTitle>
              {!sellingLocked ? (
                <Link href="/offers" className="text-xs font-semibold text-brand-700">
                  View all
                </Link>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2.5">
              {isPendingFarmer ? (
                <div className="rounded-xl border border-dashed border-stone-200 p-4 text-center">
                  <p className="text-xs font-medium text-stone-600">Selling locked until approved</p>
                  <p className="mt-1 text-[11px] text-stone-400">
                    Once your ID is approved, you can publish listings and review private offers here.
                  </p>
                </div>
              ) : isInventoryOnly ? (
                <div className="rounded-xl border border-dashed border-stone-200 p-4 text-center">
                  <p className="text-xs font-medium text-stone-600">Inventory-only mode</p>
                  <p className="mt-1 text-[11px] text-stone-400">
                    Ask your Business Owner to grant selling permission to publish listings and
                    review buyer offers.
                  </p>
                </div>
              ) : ranked.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 p-4 text-center">
                  <p className="text-xs font-medium text-stone-600">No pending offers</p>
                  <p className="mt-1 text-[11px] text-stone-400">
                    Publish a listing from your harvest to receive private bids.
                  </p>
                </div>
              ) : (
                ranked.slice(0, 3).map((entry) => (
                  <div
                    key={entry.offer.id}
                    className="flex items-center gap-3 rounded-xl border border-stone-200 p-3"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-[11px] font-bold text-white">
                      {entry.rank}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-stone-800">
                        {displayName(entry.offer.buyer)}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {peso(entry.offer.offered_price_per_kg)}/kg · {kg(entry.quantity)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-stone-900">
                        {peso(entry.trueNetProfit)}
                      </p>
                      <p className="text-[10px] text-stone-400">true net</p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quick actions</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.href}
                    href={action.href}
                    className="flex flex-col gap-2 rounded-xl border border-stone-200 p-3 text-xs font-semibold text-stone-700 transition hover:border-brand-300 hover:bg-brand-50/40 hover:text-brand-800"
                  >
                    <Icon size={17} className="text-brand-700" />
                    {action.label}
                  </Link>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>

      {!isPendingFarmer ? (
        <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
          {!isInventoryOnly ? (
            <Card>
              <CardHeader>
                <CardTitle>Active deals</CardTitle>
                <Link href="/deals" className="text-xs font-semibold text-brand-700">
                  View all
                </Link>
              </CardHeader>
              <CardContent className="px-0 pb-0 pt-3">
                {activeDeals.length === 0 ? (
                  <div className="px-5 pb-5 sm:px-6">
                    <EmptyState
                      icon={<Handshake size={22} />}
                      title="No active deals"
                      description="Accept an offer from the offers page to start a locked-in deal."
                    />
                  </div>
                ) : (
                  <TableWrap>
                    <THead>
                      <TR>
                        <TH>Buyer</TH>
                        <TH>Price</TH>
                        <TH>Gross value</TH>
                        <TH>Status</TH>
                        <TH>Delivery</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {activeDeals.slice(0, 5).map((deal) => (
                        <TR key={deal.id}>
                          <TD>
                            <Link
                              href={`/deals/${deal.id}`}
                              className="font-semibold text-stone-900 hover:text-brand-700"
                            >
                              {displayName(deal.offer?.buyer)}
                            </Link>
                          </TD>
                          <TD>
                            {peso(deal.agreed_price_per_kg ?? deal.offer?.offered_price_per_kg)}/kg
                          </TD>
                          <TD className="font-semibold text-stone-900">
                            {peso(dealGrossValue(deal))}
                          </TD>
                          <TD>
                            <Badge tone={DEAL_STATUS_TONES[deal.status ?? ""] ?? "stone"}>
                              {DEAL_STATUS_LABELS[deal.status ?? ""] ?? titleCase(deal.status)}
                            </Badge>
                          </TD>
                          <TD>{dateLabel(deal.delivery_date)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </TableWrap>
                )}
              </CardContent>
            </Card>
          ) : null}

          <Card className={isInventoryOnly ? "xl:col-span-2" : undefined}>
            <CardHeader>
              <CardTitle>Inventory snapshot</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-xs text-stone-500">Harvested</p>
                    <p className="text-2xl font-semibold tracking-tight text-stone-900">
                      {kg(harvested)}
                    </p>
                  </div>
                  <Badge tone="amber">{kg(remaining)} remaining</Badge>
                </div>
                <Progress
                  value={harvested > 0 ? ((harvested - remaining) / harvested) * 100 : 0}
                  tone="brand"
                  label="Share already moved"
                  showValue
                />
                <div className="space-y-2 border-t border-stone-100 pt-3">
                  {scope.listings.slice(0, 3).map((listing) => (
                    <div
                      key={listing.id}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-stone-700">
                          {gradeLabel(listing.stock?.quality_grade)}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {kg(listing.quantity_kg)} listed
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold text-stone-900">
                        {peso(listing.asking_price_per_kg)}/kg
                      </span>
                    </div>
                  ))}
                  {scope.listings.length === 0 ? (
                    <p className="text-xs text-stone-400">No listings in this cycle yet.</p>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Buyer                                                                      */
/* -------------------------------------------------------------------------- */

function BuyerDashboard({ scope, user }: { scope: CycleScope; user: User }) {
  const offers = [...scope.offers].sort((a, b) => b.id - a.id);
  const openOffers = offers.filter((offer) => offer.status === "pending");
  const acceptedOffers = offers.filter((offer) => offer.status === "accepted");
  const activeDeals = scope.deals.filter(
    (deal) => !["cancelled", "returned", "completed"].includes(deal.status ?? ""),
  );
  const committed = activeDeals.reduce((total, deal) => total + dealGrossValue(deal), 0);
  const verification = user.verification ?? "unverified";
  const approved = isApprovedAccount(user);
  const recommended = scope.listings.slice(0, 4);
  const verificationAlert = !approved ? (
    <Alert
      tone={verification === "rejected" ? "error" : "warning"}
      title={`Buyer verification: ${VERIFICATION_LABELS[verification] ?? "Not submitted"}`}
      action={
        <LinkButton href="/profile" size="sm" variant="outline">
          Manage documents
        </LinkButton>
      }
    >
      {verification === "rejected"
        ? "Your documents were rejected. Upload updated documents from your profile to resubmit."
        : "An admin is reviewing your documents. You can browse listings now; submitting offers unlocks once approved."}
    </Alert>
  ) : null;

  if (scope.isNone) {
    return (
      <div className="space-y-6">
        {verificationAlert}
        <CycleRequired />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {verificationAlert}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Open offers"
          value={String(openOffers.length)}
          hint={`${offers.length} total offers submitted`}
          icon={<Handshake size={17} />}
        />
        <StatCard
          label="Awarded offers"
          value={String(acceptedOffers.length)}
          hint="Ready to become deals"
          icon={<CheckCircle size={17} />}
          tone="mango"
        />
        <StatCard
          label="Active deals"
          value={String(activeDeals.length)}
          hint="In progress or awaiting payment"
          icon={<ShieldCheck size={17} />}
          tone="blue"
        />
        <StatCard
          label="Committed value"
          value={peso(committed)}
          hint="Gross value of active deals"
          icon={<BarChart size={17} />}
          tone="violet"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recommended lots</CardTitle>
              <p className="mt-1 text-sm text-stone-500">
                {scope.isAll
                  ? "Available listings across all cycles."
                  : `Available listings in ${scope.selectedCycle?.crop?.crop_name ?? "this cycle"} cycle #${scope.selectedCycle?.id ?? ""}.`}
              </p>
            </div>
            <LinkButton href="/marketplace" variant="outline" size="sm">
              Marketplace <ArrowRight size={13} />
            </LinkButton>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {recommended.length === 0 ? (
              <div className="sm:col-span-2">
                <EmptyState
                  icon={<Store size={22} />}
                  title="No listings available"
                  description="New crop lots will appear here as soon as sellers publish them."
                />
              </div>
            ) : (
              recommended.map((listing) => (
                <Link
                  key={listing.id}
                  href={`/marketplace/${listing.id}`}
                  className="rounded-xl border border-stone-200 p-4 transition hover:border-brand-300 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Badge tone="emerald">{gradeLabel(listing.stock?.quality_grade)}</Badge>
                    <span className="text-xs font-semibold text-stone-900">
                      {peso(listing.asking_price_per_kg)}/kg
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-stone-900">
                    {listing.stock?.cycle ? cropName(listing.stock.cycle) : "Crop lot"}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {kg(listing.quantity_kg)} available
                  </p>
                  <p className="mt-2 text-[11px] text-stone-400">
                    {listing.stock?.cycle?.farmer
                      ? `Seller: ${displayName(listing.stock.cycle.farmer)}`
                      : "Seller details on listing"}
                  </p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Offer activity</CardTitle>
            <Link href="/offers" className="text-xs font-semibold text-brand-700">
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {offers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-200 p-4 text-center">
                <p className="text-xs font-medium text-stone-600">No offers yet</p>
                <p className="mt-1 text-[11px] text-stone-400">
                  Find a lot in the marketplace and submit your first private offer.
                </p>
              </div>
            ) : (
              offers.slice(0, 5).map((offer) => (
                <div
                  key={offer.id}
                  className="flex items-center gap-3 rounded-xl border border-stone-200 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-stone-800">
                      {offer.listing?.stock?.cycle
                        ? cropName(offer.listing.stock.cycle)
                        : "Crop lot"}{" "}
                      · {gradeLabel(offer.listing?.stock?.quality_grade)}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {peso(offer.offered_price_per_kg)}/kg ·{" "}
                      {kg(offer.requested_quantity_kg ?? offer.listing?.quantity_kg)}
                    </p>
                  </div>
                  <Badge tone={OFFER_STATUS_TONES[offer.status ?? ""] ?? "stone"}>
                    {OFFER_STATUS_LABELS[offer.status ?? ""] ?? titleCase(offer.status)}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>My deals</CardTitle>
          <Link href="/deals" className="text-xs font-semibold text-brand-700">
            Manage deals
          </Link>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {scope.deals.length === 0 ? (
            <div className="px-5 pb-5 sm:px-6">
              <EmptyState
                icon={<Handshake size={22} />}
                title="No deals in this cycle"
                description="Once a seller accepts your offer, the deal and downpayment steps will appear here."
              />
            </div>
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Listing</TH>
                  <TH>Agreed price</TH>
                  <TH>Gross value</TH>
                  <TH>Status</TH>
                  <TH>Delivery</TH>
                </TR>
              </THead>
              <TBody>
                {scope.deals.slice(0, 6).map((deal) => (
                  <TR key={deal.id}>
                    <TD>
                      <Link
                        href={`/deals/${deal.id}`}
                        className="font-semibold text-stone-900 hover:text-brand-700"
                      >
                        {deal.offer?.listing?.stock?.cycle
                          ? cropName(deal.offer.listing.stock.cycle)
                          : "Crop lot"}
                      </Link>
                    </TD>
                    <TD>
                      {peso(deal.agreed_price_per_kg ?? deal.offer?.offered_price_per_kg)}/kg
                    </TD>
                    <TD className="font-semibold text-stone-900">{peso(dealGrossValue(deal))}</TD>
                    <TD>
                      <Badge tone={DEAL_STATUS_TONES[deal.status ?? ""] ?? "stone"}>
                        {DEAL_STATUS_LABELS[deal.status ?? ""] ?? titleCase(deal.status)}
                      </Badge>
                    </TD>
                    <TD>{dateLabel(deal.delivery_date)}</TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Business owner                                                             */
/* -------------------------------------------------------------------------- */

function BusinessOwnerDashboard({
  data,
  scope,
  user,
}: {
  data: DashboardData;
  scope: CycleScope;
  user: User;
}) {
  const approved = isApprovedAccount(user);
  const branches = data.branches;
  const managed = branches.filter((branch) => branch.manager_id).length;
  const openDeals = scope.deals.filter(
    (deal) => !["cancelled", "returned", "completed"].includes(deal.status ?? ""),
  );
  const cycleHint = scope.isNone
    ? "Cycle figures hidden"
    : scope.isAll
      ? "Across all branch cycles"
      : `Cycle #${scope.selectedCycle?.id ?? ""}`;

  return (
    <div className="space-y-6">
      {!approved ? (
        <Alert tone="warning" title="Business approval pending">
          Your documents are{" "}
          {VERIFICATION_LABELS[user.verification ?? "pending"]?.toLowerCase()}. An admin needs to
          approve them before you can create branches and invite managers.
        </Alert>
      ) : null}

      {approved && scope.isNone ? (
        <Alert tone="info" title="No active cycle">
          Branch details stay visible, but cycle-linked marketplace figures are hidden until you
          pick a cycle above.
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Branches" value={String(branches.length)} icon={<Building size={17} />} />
        <StatCard
          label="Managed"
          value={String(managed)}
          hint="Branches with a manager"
          icon={<CheckCircle size={17} />}
          tone="emerald"
        />
        <StatCard
          label="Open deals"
          value={scope.isNone || !approved ? "—" : String(openDeals.length)}
          hint={approved ? cycleHint : "Unlocks after approval"}
          icon={<Handshake size={17} />}
          tone="blue"
        />
        <StatCard
          label="Live listings"
          value={
            scope.isNone || !approved
              ? "—"
              : String(scope.listings.filter((listing) => listing.status === "available").length)
          }
          hint={approved ? cycleHint : "Unlocks after approval"}
          icon={<Store size={17} />}
          tone="mango"
        />
      </div>

      {approved ? <CropPortfolio scope={scope} /> : null}

      <Card>
        <CardHeader>
          <CardTitle>Your branch network</CardTitle>
          {approved ? (
            <Link
              href="/branches"
              className="text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              Open branches →
            </Link>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {!approved ? (
            <EmptyState
              icon={<Building size={22} />}
              title="Branches locked while pending"
              description="Once an administrator approves your business papers, you can create branches and invite one manager per branch."
              action={
                <LinkButton href="/profile" size="sm" variant="outline">
                  Review documents
                </LinkButton>
              }
            />
          ) : branches.length === 0 ? (
            <EmptyState
              icon={<Building size={22} />}
              title="No branches yet"
              description="Add a branch and invite or assign its manager from the branches page."
              action={
                <Link
                  href="/branches"
                  className="text-sm font-semibold text-brand-700 hover:underline"
                >
                  Go to branches
                </Link>
              }
            />
          ) : (
            branches.slice(0, 5).map((branch) => (
              <Link
                key={branch.id}
                href={`/branches/${branch.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5 transition hover:border-brand-300"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-stone-900">{branch.name}</p>
                  <p className="text-[11px] text-stone-500">
                    {branch.address || "No address recorded"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={branch.manager ? "emerald" : "amber"} dot>
                    {branch.manager ? displayName(branch.manager) : "Unassigned"}
                  </Badge>
                  {branch.manager_id ? (
                    <Badge tone={branch.manager_can_sell ? "blue" : "stone"}>
                      {branch.manager_can_sell ? "Can sell" : "Inventory only"}
                    </Badge>
                  ) : null}
                </div>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Admin / Assistant                                                          */
/* -------------------------------------------------------------------------- */

function AdminDashboard({
  data,
  scope,
  isAdmin,
  adminScopeMode,
  onAdminScopeModeChange,
  selectedBusinessId,
  onSelectBusiness,
  selectedBranchId,
  onSelectBranch,
}: {
  data: DashboardData;
  scope: CycleScope;
  isAdmin: boolean;
  adminScopeMode: AdminScopeMode;
  onAdminScopeModeChange: (mode: AdminScopeMode) => void;
  selectedBusinessId: number | null;
  onSelectBusiness: (id: number | null) => void;
  selectedBranchId: number | null;
  onSelectBranch: (id: number | null) => void;
}) {
  const pendingAccounts = data.users.filter(
    (u) => u.role !== "admin" && u.role !== "assistant" && u.verification === "pending",
  );
  const pendingDocs = data.documents.filter((doc) => !doc.status || doc.status === "pending");
  const documentsByUser = new Map<number, DocumentRecord[]>();
  for (const document of data.documents) {
    const userDocuments = documentsByUser.get(document.user_id) ?? [];
    userDocuments.push(document);
    documentsByUser.set(document.user_id, userDocuments);
  }
  const pendingUserReviews = data.users.filter((account) => {
    const documents = documentsByUser.get(account.id) ?? [];
    if (documents.some((document) => !document.status || document.status === "pending")) return true;
    if (account.verification === "rejected" || account.verification === "verified") return false;
    if (documents.some((document) => document.status === "rejected")) return false;
    if (documents.length > 0 && documents.every((document) => document.status === "approved")) return false;
    return true;
  });
  const activeListings = (isAdmin ? scope.listings : data.listings).filter(
    (listing) => listing.status === "available",
  );
  const openDeals = (isAdmin ? scope.deals : data.deals).filter(
    (deal) => !["cancelled", "returned", "completed"].includes(deal.status ?? ""),
  );
  const activeCycles = data.cycles.filter(
    (cycle) => !["ended", "cancelled", "archived"].includes(cycleStatusKey(cycle.status)),
  );
  const pendingDiscounts = data.discountVerifications;
  const recentUsers = [...data.users]
    .filter((account) => Boolean(account.created_at))
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .slice(0, 5);
  const recentDeals = [...data.deals].sort((a, b) => b.id - a.id).slice(0, 6);
  return (
    <div className="space-y-6">
      {isAdmin ? (
        <AdminBusinessOverview
          businesses={data.businesses}
          branches={data.branches}
          cycles={data.cycles}
          listings={data.listings}
          deals={data.deals}
          mode={adminScopeMode}
          onModeChange={onAdminScopeModeChange}
          selectedBusinessId={selectedBusinessId}
          onSelectBusiness={onSelectBusiness}
          selectedBranchId={selectedBranchId}
          onSelectBranch={onSelectBranch}
        />
      ) : null}
      <section aria-labelledby="admin-attention-title">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="admin-attention-title" className="text-lg font-semibold text-stone-900">
              Needs attention
            </h2>
            <p className="mt-1 text-sm text-stone-500">Review items that are waiting for staff action.</p>
          </div>
          <Link href="/admin/users" className="text-xs font-semibold text-brand-700 hover:text-brand-900">
            Open User Management <ArrowRight size={13} className="inline" />
          </Link>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {[
            {
              href: "/admin/users",
              label: "User reviews",
              count: pendingUserReviews.length,
              detail: "Accounts awaiting review",
              icon: Users,
              tone: "blue" as const,
            },
            {
              href: "/admin/users",
              label: "Documents",
              count: pendingDocs.length,
              detail: "Verification documents pending",
              icon: ShieldCheck,
              tone: "mango" as const,
            },
            {
              href: "/admin/discount-verifications",
              label: "Discount requests",
              count: pendingDiscounts.length,
              detail: "Requests awaiting decision",
              icon: CheckCircle,
              tone: "violet" as const,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-4 transition hover:border-brand-300 hover:shadow-sm"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-600">
                  <Icon size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-stone-900">{item.label}</span>
                  <span className="mt-0.5 block text-xs text-stone-500">{item.detail}</span>
                </span>
                <Badge tone={item.count > 0 ? item.tone : "emerald"}>{item.count}</Badge>
              </Link>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="platform-snapshot-title">
        <h2 id="platform-snapshot-title" className="mb-3 text-lg font-semibold text-stone-900">
          Platform snapshot
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            label="Registered users"
            value={String(data.users.length)}
            hint="All user accounts"
            icon={<Users size={17} />}
          />
          {isAdmin ? (
            <>
            <StatCard
              label="Farm businesses"
              value={String(data.businesses.length)}
              hint={`${data.branches.length} branches registered`}
              icon={<Building size={17} />}
              tone="emerald"
            />
            <StatCard
              label="Active production cycles"
              value={String(activeCycles.length)}
              hint={`${data.cycles.length} cycles total`}
              icon={<Sprout size={17} />}
              tone="mango"
            />
            </>
          ) : null}
          <StatCard
            label="Open deals"
            value={String(openDeals.length)}
            hint="Platform-wide, across all cycles"
            icon={<Handshake size={17} />}
            tone="violet"
          />
          <StatCard
            label="Live listings"
            value={String(activeListings.length)}
            hint="Available in the marketplace"
            icon={<Store size={17} />}
            tone="blue"
          />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent registrations</CardTitle>
              <p className="mt-1 text-sm text-stone-500">Newest accounts by registration date.</p>
            </div>
            <Link href="/admin/users" className="text-xs font-semibold text-brand-700">
              View users
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentUsers.length === 0 ? (
              <EmptyState
                icon={<Users size={22} />}
                title="No recent registration data"
                description="New accounts will appear here when registration dates are available."
              />
            ) : (
              recentUsers.map((account) => (
                <div key={account.id} className="flex items-center gap-3 rounded-xl border border-stone-200 p-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-[11px] font-bold text-stone-600">
                    {account.first_name[0]}{account.last_name[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-stone-800">{displayName(account)}</p>
                    <p className="truncate text-[11px] text-stone-400">{account.email}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-stone-500">{dateLabel(account.created_at)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Latest deal records</CardTitle>
              <p className="mt-1 text-sm text-stone-500">Platform-wide deals across all production cycles.</p>
            </div>
            <Link href="/deals" className="text-xs font-semibold text-brand-700">
              View all
            </Link>
          </CardHeader>
          <CardContent className="px-0 pb-0 pt-3">
            {recentDeals.length === 0 ? (
              <div className="px-5 pb-5 sm:px-6">
                <EmptyState
                  icon={<Handshake size={22} />}
                  title="No deals yet"
                  description="New marketplace deals will appear here."
                />
              </div>
            ) : (
              <TableWrap>
                <THead>
                  <TR>
                    <TH>Buyer</TH>
                    <TH>Gross</TH>
                    <TH>Status</TH>
                    <TH>Delivery</TH>
                  </TR>
                </THead>
                <TBody>
                  {recentDeals.map((deal) => (
                      <TR key={deal.id}>
                        <TD>
                          <Link
                            href={`/deals/${deal.id}`}
                            className="font-semibold text-stone-900 hover:text-brand-700"
                          >
                            Deal #{deal.id}
                          </Link>
                          <p className="text-[11px] text-stone-500">{displayName(deal.offer?.buyer)}</p>
                        </TD>
                        <TD>{peso(dealGrossValue(deal))}</TD>
                        <TD>
                          <Badge tone={DEAL_STATUS_TONES[deal.status ?? ""] ?? "stone"}>
                            {DEAL_STATUS_LABELS[deal.status ?? ""] ?? titleCase(deal.status)}
                          </Badge>
                        </TD>
                        <TD>{dateLabel(deal.delivery_date)}</TD>
                      </TR>
                  ))}
                </TBody>
              </TableWrap>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Verification queue</CardTitle>
            <Link href="/admin/verifications" className="text-xs font-semibold text-brand-700">
              Open queue
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {pendingAccounts.length === 0 ? (
              <p className="text-xs text-stone-400">No accounts waiting for review.</p>
            ) : (
              pendingAccounts.slice(0, 5).map((account) => {
                const verification = account.verification ?? "pending";
                return (
                  <div
                    key={account.id}
                    className="flex items-center gap-3 rounded-xl border border-stone-200 p-3"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-stone-100 text-[11px] font-bold text-stone-600">
                      {account.first_name[0]}
                      {account.last_name[0]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-stone-800">
                        {displayName(account)}
                      </p>
                      <p className="truncate text-[11px] text-stone-400">{account.email}</p>
                    </div>
                    <Badge tone={VERIFICATION_TONES[verification] ?? "stone"}>
                      {VERIFICATION_LABELS[verification] ?? "Pending"}
                    </Badge>
                  </div>
                );
              })
            )}
            {pendingDocs.length > 0 ? (
              <div className="flex items-center gap-2 rounded-lg bg-amber-50 p-2.5 text-[11px] font-medium text-amber-800">
                <Clock size={14} /> {pendingDocs.length} document
                {pendingDocs.length === 1 ? "" : "s"} waiting for review
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {isAdmin ? (
        <section aria-labelledby="business-operations-title" className="space-y-3">
          <div>
            <h2 id="business-operations-title" className="text-lg font-semibold text-stone-900">
              Business and branch operations
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              Explore registered businesses and their branch-level activity.
            </p>
          </div>
          <AdminBusinessOverview
            businesses={data.businesses}
            branches={data.branches}
            cycles={data.cycles}
            listings={data.listings}
            deals={data.deals}
            mode={adminScopeMode}
            onModeChange={onAdminScopeModeChange}
            selectedBusinessId={selectedBusinessId}
            onSelectBusiness={onSelectBusiness}
            selectedBranchId={selectedBranchId}
            onSelectBranch={onSelectBranch}
          />
        </section>
      ) : null}

    </div>
  );
}