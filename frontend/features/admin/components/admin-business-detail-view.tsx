"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useAsync } from "@/shared/hooks/use-async";
import {
  getFarmBusiness,
  listBranches,
  listCycles,
  listDeals,
  listListings,
} from "@/shared/api/resources";
import {
  cycleCropNamesLabel,
  cycleCropQuantities,
  cycleCropSummary,
  cycleStatusLabel,
  cycleStatusTone,
} from "@/shared/lib/cycles";
import { dealGrossValue } from "@/shared/lib/finance";
import { dateLabel, displayName, num, peso, plainNumber, titleCase } from "@/shared/lib/format";
import { CROP_TYPE_LABELS, HARVEST_MODEL_LABELS } from "@/shared/constants";
import type {
  Branch,
  Crop,
  CropType,
  Cycle,
  Deal,
  FarmBusiness,
  FarmPlanting,
  HarvestModel,
  Listing,
  User,
} from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import {
  ArrowLeft,
  ArrowRight,
  Building,
  Calendar,
  KeyRound,
  Leaf,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Store,
  Users,
} from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/page-header";
import { PageLoading } from "@/shared/ui/spinner";
import { StatCard } from "@/shared/ui/stat-card";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";

interface BusinessDetailData {
  business: FarmBusiness;
  branches: Branch[];
  cycles: Cycle[];
  listings: Listing[];
  deals: Deal[];
}

interface ManagerSummary {
  key: string;
  userId: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  status: string;
  referralCodeUsed?: string | null;
  branches: Branch[];
}

interface CropSummary {
  crop: Crop;
  plantings: FarmPlanting[];
  cyclesCount: number;
}

export function AdminBusinessDetailView({ businessId }: { businessId: number }) {
  const { user, isStaff } = useAuth();

  const { data, loading, error, refetch } = useAsync<BusinessDetailData | null>(async () => {
    if (!user) return null;
    if (!Number.isInteger(businessId) || businessId < 1) {
      throw new Error("Invalid business ID.");
    }

    const business = await getFarmBusiness(businessId);
    const canFetchOps = user.role === "admin" || user.role === "business_owner";

    const [allBranches, allCycles, allListings, allDeals] = await Promise.all([
      canFetchOps ? listBranches() : Promise.resolve([]),
      canFetchOps ? listCycles() : Promise.resolve([]),
      canFetchOps ? listListings() : Promise.resolve([]),
      canFetchOps ? listDeals() : Promise.resolve([]),
    ]);

    const branchMap = new Map<number, Branch>();
    for (const b of business.branches ?? []) {
      branchMap.set(b.id, b);
    }
    for (const b of allBranches) {
      const matches =
        b.farm_business_id === business.id ||
        (!b.farm_business_id && b.owner_id === business.owner_user_id);
      if (matches) {
        branchMap.set(b.id, { ...(branchMap.get(b.id) ?? {}), ...b });
      }
    }
    const branches = [...branchMap.values()].sort((a, b) => a.id - b.id);

    const branchIds = new Set(branches.map((b) => b.id));
    const userIds = new Set<number>();
    if (business.owner_user_id != null) userIds.add(business.owner_user_id);
    for (const m of business.managers ?? []) {
      if (m.status === "approved" && m.user_id) userIds.add(m.user_id);
    }
    for (const b of branches) {
      if (b.manager_id) userIds.add(b.manager_id);
    }

    const cycles = allCycles.filter((cycle) => {
      if (cycle.farm_planting?.business_id != null) {
        return cycle.farm_planting.business_id === business.id;
      }
      if (cycle.farm_planting?.branch_id != null) {
        return branchIds.has(cycle.farm_planting.branch_id);
      }
      return userIds.has(cycle.farmer_id);
    });
    const cycleIds = new Set(cycles.map((c) => c.id));

    const listings = allListings.filter((listing) => {
      if (listing.yield_log?.planting?.business_id != null) {
        return listing.yield_log.planting.business_id === business.id;
      }
      if (listing.yield_log?.planting?.branch_id != null) {
        return branchIds.has(listing.yield_log.planting.branch_id);
      }
      const cid =
        listing.stock?.cycle?.id ??
        listing.stock?.cycle_id ??
        listing.yield_log?.cycle?.id ??
        listing.yield_log?.cycle_id ??
        null;
      return cid !== null && cycleIds.has(cid);
    });
    const listingIds = new Set(listings.map((l) => l.id));

    const deals = allDeals.filter(
      (deal) => Boolean(deal.offer) && listingIds.has(deal.offer!.listing_id),
    );

    return { business, branches, cycles, listings, deals };
  }, [businessId, user?.id, user?.role]);

  const managers = useMemo<ManagerSummary[]>(() => {
    if (!data) return [];
    const byUserId = new Map<number, ManagerSummary>();

    for (const assignment of data.business.managers ?? []) {
      const uid = assignment.user_id;
      byUserId.set(uid, {
        key: `role-${assignment.id}`,
        userId: uid,
        name: assignment.user ? displayName(assignment.user) : `User #${uid}`,
        email: assignment.user?.email,
        phone: assignment.user?.phone,
        status: assignment.status,
        referralCodeUsed: assignment.referral_code_used,
        branches: [],
      });
    }

    for (const branch of data.branches) {
      if (!branch.manager_id) continue;
      const existing = byUserId.get(branch.manager_id);
      if (existing) {
        existing.branches.push(branch);
        if (!existing.phone && branch.manager?.phone) existing.phone = branch.manager.phone;
        if (!existing.email && branch.manager?.email) existing.email = branch.manager.email;
      } else {
        byUserId.set(branch.manager_id, {
          key: `branch-mgr-${branch.manager_id}`,
          userId: branch.manager_id,
          name: branch.manager ? displayName(branch.manager) : `Manager #${branch.manager_id}`,
          email: branch.manager?.email,
          phone: branch.manager?.phone,
          status: "approved",
          branches: [branch],
        });
      }
    }

    return [...byUserId.values()];
  }, [data]);

  const cropSummaries = useMemo<CropSummary[]>(() => {
    if (!data) return [];
    const map = new Map<number, CropSummary>();

    for (const planting of data.business.plantings ?? []) {
      if (!planting.crop) continue;
      const existing = map.get(planting.crop.id) ?? {
        crop: planting.crop,
        plantings: [],
        cyclesCount: 0,
      };
      existing.plantings.push(planting);
      map.set(planting.crop.id, existing);
    }

    for (const cycle of data.cycles) {
      const entries = cycleCropQuantities(cycle);
      if (entries.length === 0 && cycle.crop) {
        const existing = map.get(cycle.crop.id) ?? {
          crop: cycle.crop,
          plantings: [],
          cyclesCount: 0,
        };
        existing.cyclesCount += 1;
        map.set(cycle.crop.id, existing);
        continue;
      }
      for (const entry of entries) {
        if (!entry.cropId) continue;
        const matchedCrop =
          cycle.crops?.find((c) => (c.pivot?.crop_id ?? c.id) === entry.cropId) ??
          (cycle.crop?.id === entry.cropId ? cycle.crop : undefined);
        const existing = map.get(entry.cropId) ?? {
          crop: matchedCrop ?? { id: entry.cropId, crop_name: entry.name },
          plantings: [],
          cyclesCount: 0,
        };
        existing.cyclesCount += 1;
        map.set(entry.cropId, existing);
      }
    }

    return [...map.values()].sort((a, b) =>
      (a.crop.crop_name ?? "").localeCompare(b.crop.crop_name ?? ""),
    );
  }, [data]);

  if (!user) return null;

  const hasCurrentBusiness = data?.business.id === businessId;
  if (loading && !hasCurrentBusiness) {
    return <PageLoading label="Loading business details…" />;
  }

  if (error || !hasCurrentBusiness) {
    return (
      <div className="space-y-4">
        <Link
          href={isStaff ? "/admin/businesses" : "/dashboard"}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
        >
          <ArrowLeft size={15} /> {isStaff ? "Back to businesses" : "Back to dashboard"}
        </Link>
        <Alert tone="error" title="Could not load business">
          {error ?? "The business could not be found or you may not have access."}
        </Alert>
      </div>
    );
  }

  const { business, branches, cycles, listings, deals } = data;
  const owner: User | undefined = business.owner;
  const workers = business.workers ?? [];
  const plantings = business.plantings ?? [];
  const managedBranchCount = branches.filter((b) => Boolean(b.manager_id)).length;
  const activeWorkersCount = workers.filter(
    (w) => (w.status ?? "active").toLowerCase() === "active",
  ).length;
  const activeListings = listings.filter((l) => l.status === "available");
  const revenueDeals = deals.filter(
    (d) => !["cancelled", "returned"].includes(d.status ?? ""),
  );
  const grossDealValue = revenueDeals.reduce((sum, d) => sum + dealGrossValue(d), 0);
  const locationText =
    [business.municipality, business.province].filter(Boolean).join(", ") ||
    "No location recorded";

  const businessAddress = [
    business.street,
    business.barangay,
    business.municipality,
    business.province,
    business.region,
    business.postal_code,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        {isStaff ? (
          <Link
            href="/admin/businesses"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
          >
            <ArrowLeft size={15} /> All businesses
          </Link>
        ) : null}
      </div>

      <PageHeader
        eyebrow={`Business #${business.id}`}
        title={business.business_name}
        description={locationText}
        actions={
          <Button variant="outline" size="sm" onClick={refetch}>
            <RefreshCw size={14} /> Refresh
          </Button>
        }
      />

      {/* Business Profile & Owner Contact */}
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Business description
              </p>
              <CardTitle className="mt-1 flex items-center gap-2">
                <Building size={17} className="text-brand-700" />
                {business.business_name}
              </CardTitle>
            </div>
            {business.referral_code ? (
              <Badge tone="emerald">
                <KeyRound size={12} /> {business.referral_code}
              </Badge>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                  Location
                </p>
                <p className="mt-1 flex items-center gap-1.5 font-medium text-stone-800">
                  <MapPin size={13} className="shrink-0 text-brand-700" />
                  {locationText}
                </p>
              </div>
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                  Registered
                </p>
                <p className="mt-1 font-medium text-stone-800">
                  {business.created_at ? dateLabel(business.created_at) : "—"}
                </p>
              </div>
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                  Business type
                </p>
                <p className="mt-1 font-medium text-stone-800">
                  {business.business_type || "Farm business"}
                </p>
              </div>
              <div className="rounded-xl bg-stone-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                  TIN / DTI
                </p>
                <p className="mt-1 font-medium text-stone-800">
                  {business.tin_dti_number || "Not recorded"}
                </p>
              </div>
              <div className="rounded-xl bg-stone-50 p-3 sm:col-span-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                  Business address
                </p>
                <p className="mt-1 font-medium text-stone-800">
                  {businessAddress || "Not recorded"}
                </p>
              </div>
            </div>
            {business.latitude != null && business.longitude != null ? (
              <p className="text-xs text-stone-500">
                Coordinates: {String(business.latitude)}, {String(business.longitude)}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Business owner
              </p>
              <CardTitle className="mt-1 flex items-center gap-2">
                <Users size={17} className="text-brand-700" />
                {owner ? displayName(owner) : business.owner_user_id ? `Owner #${business.owner_user_id}` : "No owner assigned"}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-stone-600">
            {owner?.email ? (
              <p className="flex items-center gap-2">
                <Mail size={14} className="shrink-0 text-stone-400" />
                {owner.email}
              </p>
            ) : null}
            {owner?.phone ? (
              <p className="flex items-center gap-2">
                <Phone size={14} className="shrink-0 text-stone-400" />
                {owner.phone}
              </p>
            ) : null}
            {!owner?.email && !owner?.phone ? (
              <p className="text-xs text-stone-400">No owner contact details recorded.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="#business-managers" className="block rounded-2xl transition hover:-translate-y-0.5">
          <StatCard
            label="Managers"
            value={String(managers.length)}
            hint={`${managers.filter((m) => m.status === "approved").length} approved`}
            icon={<Users size={17} />}
            tone="blue"
          />
        </Link>
        <Link href="#business-branches" className="block rounded-2xl transition hover:-translate-y-0.5">
          <StatCard
            label="Branches"
            value={String(branches.length)}
            hint={`${managedBranchCount} managed · ${Math.max(0, branches.length - managedBranchCount)} unassigned`}
            icon={<Building size={17} />}
          />
        </Link>
        <Link href="#business-workers" className="block rounded-2xl transition hover:-translate-y-0.5">
          <StatCard
            label="Workers"
            value={String(workers.length)}
            hint={`${activeWorkersCount} active`}
            icon={<Users size={17} />}
            tone="emerald"
          />
        </Link>
        <Link href="#business-crops" className="block rounded-2xl transition hover:-translate-y-0.5">
          <StatCard
            label="Crops & deal volume"
            value={String(cropSummaries.length)}
            hint={`${cycles.length} cycles · ${peso(grossDealValue)}`}
            icon={<Leaf size={17} />}
            tone="mango"
          />
        </Link>
      </div>

      {/* Managers */}
      <Card id="business-managers" className="scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Managers</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Approved or pending managers linked to {business.business_name}.
            </p>
          </div>
          <Badge tone="stone">{managers.length} managers</Badge>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {managers.length === 0 ? (
            <div className="px-5 pb-5 sm:px-6">
              <EmptyState
                icon={<Users size={22} />}
                title="No managers yet"
                description="No managers have been assigned to this business or its branches."
              />
            </div>
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Manager</TH>
                  <TH>Contact</TH>
                  <TH>Assigned branches</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {managers.map((manager) => (
                  <TR key={manager.key}>
                    <TD className="font-semibold text-stone-900">{manager.name}</TD>
                    <TD>
                      <p className="text-xs text-stone-700">{manager.email || "—"}</p>
                      {manager.phone ? (
                        <p className="text-[11px] text-stone-400">{manager.phone}</p>
                      ) : null}
                    </TD>
                    <TD>
                      {manager.branches.length === 0 ? (
                        <span className="text-xs text-stone-400">No branch assigned</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {manager.branches.map((branch) => (
                            <Link
                              key={branch.id}
                              href={`/branches/${branch.id}`}
                              className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                            >
                              {branch.name}
                            </Link>
                          ))}
                        </div>
                      )}
                    </TD>
                    <TD>
                      <Badge
                        tone={
                          manager.status === "approved"
                            ? "emerald"
                            : manager.status === "pending"
                              ? "amber"
                              : "red"
                        }
                        dot
                      >
                        {manager.status}
                      </Badge>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      {/* Branches */}
      <Card id="business-branches" className="scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Branches</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Click a branch to view its manager, workers, crops, and production cycles.
            </p>
          </div>
          <Badge tone="stone">{branches.length} branches</Badge>
        </CardHeader>
        <CardContent>
          {branches.length === 0 ? (
            <EmptyState
              icon={<Building size={22} />}
              title="No branches yet"
              description="This business does not have any branches registered."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {branches.map((branch) => {
                const branchPlantingCount = plantings.filter(
                  (p) => p.branch_id === branch.id,
                ).length;
                const branchCycles = cycles.filter((c) =>
                  c.farm_planting?.branch_id != null
                    ? c.farm_planting.branch_id === branch.id
                    : branch.manager_id != null && c.farmer_id === branch.manager_id,
                );

                return (
                  <Link
                    key={branch.id}
                    href={`/branches/${branch.id}`}
                    className="group block rounded-xl border border-stone-200 p-4 transition hover:border-brand-300 hover:bg-brand-50/20 hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-stone-900 group-hover:text-brand-700">
                          {branch.name}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-stone-500">
                          <MapPin size={12} className="shrink-0" />
                          {branch.address || "No address recorded"}
                        </p>
                      </div>
                      <Badge tone={branch.manager_id ? "emerald" : "amber"} dot>
                        {branch.manager ? displayName(branch.manager) : "Unassigned"}
                      </Badge>
                    </div>

                    <div className="mt-3 space-y-2 text-xs text-stone-500">
                      <p>
                        <span className="font-medium text-stone-600">Manager:</span>{" "}
                        {branch.manager ? displayName(branch.manager) : "Unassigned"}
                      </p>
                      <div>
                        <p className="font-medium text-stone-600">
                          Cycles ({branchCycles.length})
                        </p>
                        {branchCycles.length === 0 ? (
                          <p className="text-stone-400">No cycles recorded.</p>
                        ) : (
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {branchCycles.slice(0, 3).map((cycle) => (
                              <span
                                key={cycle.id}
                                className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-700"
                              >
                                {cycleCropNamesLabel(cycle)} #{cycle.id}
                                <Badge tone={cycleStatusTone(cycle.status)} className="!px-1.5 !py-0 !text-[10px]">
                                  {cycleStatusLabel(cycle.status)}
                                </Badge>
                              </span>
                            ))}
                            {branchCycles.length > 3 ? (
                              <span className="inline-flex items-center rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-500">
                                +{branchCycles.length - 3} more
                              </span>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-xs text-stone-500">
                      <span>
                        {branchPlantingCount} planting{branchPlantingCount === 1 ? "" : "s"} ·{" "}
                        {branchCycles.length} cycle{branchCycles.length === 1 ? "" : "s"}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-brand-700">
                        View branch <ArrowRight size={12} />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Workers */}
      <Card id="business-workers" className="scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Workers</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Field and operational workers employed under {business.business_name}.
            </p>
          </div>
          <Badge tone="stone">{workers.length} workers</Badge>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {workers.length === 0 ? (
            <div className="px-5 pb-5 sm:px-6">
              <EmptyState
                icon={<Users size={22} />}
                title="No workers yet"
                description="No workers have been added to this business."
              />
            </div>
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Worker</TH>
                  <TH>Role / title</TH>
                  <TH>Salary</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {workers.map((worker) => (
                  <TR key={worker.id}>
                    <TD className="font-semibold text-stone-900">
                      {worker.first_name || worker.last_name
                        ? displayName({
                            first_name: worker.first_name ?? worker.name,
                            middle_name: worker.middle_name,
                            last_name: worker.last_name ?? "",
                          })
                        : worker.name}
                    </TD>
                    <TD>{worker.role_title || "Worker"}</TD>
                    <TD>{worker.salary != null ? peso(worker.salary) : "—"}</TD>
                    <TD>
                      <Badge
                        tone={
                          (worker.status ?? "active").toLowerCase() === "active"
                            ? "emerald"
                            : "stone"
                        }
                        dot
                      >
                        {titleCase(worker.status ?? "active")}
                      </Badge>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      {/* Crops & Plantings */}
      <Card id="business-crops" className="scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Crops &amp; plantings</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Crops grown across {business.business_name}&apos;s branches and production cycles.
            </p>
          </div>
          <Badge tone="stone">{cropSummaries.length} crops</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          {cropSummaries.length === 0 ? (
            <EmptyState
              icon={<Leaf size={22} />}
              title="No crops recorded"
              description="No plantings or crop cycles have been linked to this business yet."
            />
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Crop</TH>
                  <TH>Category / variety</TH>
                  <TH>Type &amp; harvest</TH>
                  <TH>Plantings</TH>
                  <TH className="text-right">Cycles</TH>
                </TR>
              </THead>
              <TBody>
                {cropSummaries.map((item) => (
                  <TR key={item.crop.id}>
                    <TD>
                      <p className="font-semibold text-stone-900">
                        {item.crop.crop_name ?? `Crop #${item.crop.id}`}
                      </p>
                      {item.crop.scientific_name ? (
                        <p className="text-xs italic text-stone-400">
                          {item.crop.scientific_name}
                        </p>
                      ) : null}
                    </TD>
                    <TD>
                      <p className="text-xs text-stone-700">
                        {item.crop.category?.name ?? item.crop.category_name ?? "—"}
                      </p>
                      {item.crop.variety?.name ? (
                        <p className="text-[11px] text-stone-400">{item.crop.variety.name}</p>
                      ) : null}
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-1.5">
                        {item.crop.crop_type ? (
                          <Badge tone="stone">
                            {CROP_TYPE_LABELS[item.crop.crop_type as CropType] ??
                              titleCase(item.crop.crop_type)}
                          </Badge>
                        ) : null}
                        {item.crop.harvest_model ? (
                          <Badge tone="emerald">
                            {HARVEST_MODEL_LABELS[item.crop.harvest_model as HarvestModel] ??
                              titleCase(item.crop.harvest_model)}
                          </Badge>
                        ) : null}
                      </div>
                    </TD>
                    <TD>
                      {item.plantings.length === 0 ? (
                        <span className="text-xs text-stone-400">Via cycle</span>
                      ) : (
                        <div className="space-y-1">
                          {item.plantings.map((p) => (
                            <div key={p.id} className="text-xs">
                              <span className="font-medium text-stone-800">
                                {p.batch_label || `Batch #${p.id}`}
                              </span>
                              {p.branch ? (
                                <>
                                  {" · "}
                                  <Link
                                    href={`/branches/${p.branch.id}`}
                                    className="font-medium text-brand-700 hover:underline"
                                  >
                                    {p.branch.name}
                                  </Link>
                                </>
                              ) : null}
                              <p className="text-[11px] text-stone-400">
                                {p.current_alive_count != null
                                  ? `${plainNumber(p.current_alive_count, 0)} plants`
                                  : "Count N/A"}
                                {p.area_hectares != null
                                  ? ` · ${plainNumber(num(p.area_hectares), 2)} ha`
                                  : ""}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </TD>
                    <TD className="text-right font-semibold text-stone-900">
                      {item.cyclesCount}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      {/* Production Cycles & Marketplace Summary */}
      <Card id="business-cycles" className="scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Production cycles &amp; marketplace</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              {cycles.length} cycle{cycles.length === 1 ? "" : "s"} · {activeListings.length} live
              listing{activeListings.length === 1 ? "" : "s"} · {revenueDeals.length} active/completed
              deal{revenueDeals.length === 1 ? "" : "s"} ({peso(grossDealValue)})
            </p>
          </div>
          <Badge tone="blue">
            <Store size={12} /> {listings.length} listings
          </Badge>
        </CardHeader>
        <CardContent>
          {cycles.length === 0 ? (
            <EmptyState
              icon={<Calendar size={22} />}
              title="No production cycles yet"
              description="No cycles have been recorded for this business yet."
            />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {cycles.map((cycle) => (
                <Link
                  key={cycle.id}
                  href={`/cycles/${cycle.id}`}
                  className="block rounded-xl border border-stone-200 p-4 transition hover:border-brand-300 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-stone-900">
                        {cycleCropNamesLabel(cycle)} · Cycle #{cycle.id}
                      </p>
                      <p className="mt-0.5 text-xs text-stone-500">{cycleCropSummary(cycle)}</p>
                    </div>
                    <Badge tone={cycleStatusTone(cycle.status)} dot>
                      {cycleStatusLabel(cycle.status)}
                    </Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                    <span className="flex items-center gap-1">
                      <Calendar size={12} />
                      {dateLabel(cycle.starting_date ?? cycle.date_from)} –{" "}
                      {dateLabel(cycle.end_date ?? cycle.date_to)}
                    </span>
                    {cycle.farmer ? (
                      <span>Manager: {displayName(cycle.farmer)}</span>
                    ) : null}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
