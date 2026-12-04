"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  buildEntityLookup,
  summarizeBranches,
  summarizeBusinesses,
  type AdminScopeMode,
} from "@/features/dashboard/lib/admin-business-scope";
import { cn } from "@/shared/lib/cn";
import { compactPeso, displayName, peso } from "@/shared/lib/format";
import type { Branch, Cycle, Deal, FarmBusiness, Listing } from "@/shared/types";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { HorizontalBars } from "@/shared/ui/charts";
import { EmptyState } from "@/shared/ui/empty-state";
import {
  ArrowRight,
  Building,
  CheckCircle,
  Filter,
  MapPin,
  Search,
  Store,
  Users,
  X,
} from "@/shared/ui/icons";
import { Input, Select } from "@/shared/ui/input";
import { StatCard } from "@/shared/ui/stat-card";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";

interface AdminBusinessOverviewProps {
  businesses: FarmBusiness[];
  branches: Branch[];
  cycles: Cycle[];
  listings: Listing[];
  deals: Deal[];
  mode: AdminScopeMode;
  onModeChange: (mode: AdminScopeMode) => void;
  selectedBusinessId: number | null;
  onSelectBusiness: (id: number | null) => void;
  selectedBranchId: number | null;
  onSelectBranch: (id: number | null) => void;
}

export function AdminBusinessOverview({
  businesses,
  branches,
  cycles,
  listings,
  deals,
  mode,
  onModeChange,
  selectedBusinessId,
  onSelectBusiness,
  selectedBranchId,
  onSelectBranch,
}: AdminBusinessOverviewProps) {
  const [search, setSearch] = useState("");

  const lookup = useMemo(
    () => buildEntityLookup(businesses, branches, cycles),
    [businesses, branches, cycles],
  );

  const businessRows = useMemo(
    () =>
      summarizeBusinesses(businesses, cycles, listings, deals, lookup).sort(
        (a, b) => b.grossValue - a.grossValue || b.branches.length - a.branches.length,
      ),
    [businesses, cycles, listings, deals, lookup],
  );

  const branchRows = useMemo(
    () =>
      summarizeBranches(branches, cycles, listings, deals, lookup).sort(
        (a, b) => b.grossValue - a.grossValue || b.cycleCount - a.cycleCount,
      ),
    [branches, cycles, listings, deals, lookup],
  );

  const selectedBusinessRow = useMemo(
    () =>
      selectedBusinessId === null
        ? null
        : (businessRows.find((row) => row.business.id === selectedBusinessId) ?? null),
    [businessRows, selectedBusinessId],
  );

  const availableBranchRows = useMemo(() => {
    if (selectedBusinessId === null) return branchRows;
    return branchRows.filter((row) => row.business?.id === selectedBusinessId);
  }, [branchRows, selectedBusinessId]);

  const selectedBranchRow = useMemo(
    () =>
      selectedBranchId === null
        ? null
        : (branchRows.find((row) => row.branch.id === selectedBranchId) ?? null),
    [branchRows, selectedBranchId],
  );

  const filteredBusinessRows = useMemo(() => {
    const base = selectedBusinessRow ? [selectedBusinessRow] : businessRows;
    const term = search.trim().toLowerCase();
    if (!term) return base;
    return base.filter((row) =>
      [
        row.business.business_name,
        row.business.municipality,
        row.business.province,
        row.business.referral_code,
        row.business.owner ? displayName(row.business.owner) : "",
        row.business.owner?.email,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }, [businessRows, search, selectedBusinessRow]);

  const filteredBranchRows = useMemo(() => {
    const base = selectedBranchRow
      ? [selectedBranchRow]
      : availableBranchRows;
    const term = search.trim().toLowerCase();
    if (!term) return base;
    return base.filter((row) =>
      [
        row.branch.name,
        row.branch.address,
        row.business?.business_name,
        row.branch.owner ? displayName(row.branch.owner) : "",
        row.branch.manager ? displayName(row.branch.manager) : "",
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }, [availableBranchRows, search, selectedBranchRow]);

  const hasActiveFilter = selectedBusinessId !== null || selectedBranchId !== null;

  function resetFilters() {
    onSelectBusiness(null);
    onSelectBranch(null);
    setSearch("");
  }

  function handleModeSwitch(nextMode: AdminScopeMode) {
    onModeChange(nextMode);
    if (nextMode === "business") {
      onSelectBranch(null);
    }
  }

  // Summary KPIs for the current view mode & filter
  const kpi = useMemo(() => {
    if (mode === "business") {
      const rows = selectedBusinessRow ? [selectedBusinessRow] : businessRows;
      const totalBranches = rows.reduce((sum, r) => sum + r.branches.length, 0);
      const managedBranches = rows.reduce((sum, r) => sum + r.managedBranchCount, 0);
      const totalManagers = rows.reduce((sum, r) => sum + r.managerCount, 0);
      const totalWorkers = rows.reduce((sum, r) => sum + r.workerCount, 0);
      const totalListings = rows.reduce((sum, r) => sum + r.liveListingCount, 0);
      const totalOpenDeals = rows.reduce((sum, r) => sum + r.openDealCount, 0);
      const totalGross = rows.reduce((sum, r) => sum + r.grossValue, 0);

      return {
        firstLabel: selectedBusinessRow ? "Business in view" : "Registered businesses",
        firstValue: selectedBusinessRow ? selectedBusinessRow.business.business_name : String(rows.length),
        firstHint: selectedBusinessRow
          ? [selectedBusinessRow.business.municipality, selectedBusinessRow.business.province]
              .filter(Boolean)
              .join(", ") || "No location recorded"
          : `${rows.filter((r) => r.branches.length > 0).length} with active branches`,
        secondLabel: "Branches",
        secondValue: String(totalBranches),
        secondHint: `${managedBranches} managed · ${Math.max(0, totalBranches - managedBranches)} unassigned`,
        thirdLabel: "Managers & workers",
        thirdValue: String(totalManagers + totalWorkers),
        thirdHint: `${totalManagers} manager${totalManagers === 1 ? "" : "s"} · ${totalWorkers} worker${totalWorkers === 1 ? "" : "s"}`,
        fourthLabel: "Business deal volume",
        fourthValue: peso(totalGross),
        fourthHint: `${totalOpenDeals} open deal${totalOpenDeals === 1 ? "" : "s"} · ${totalListings} live lot${totalListings === 1 ? "" : "s"}`,
      };
    }

    const rows = selectedBranchRow ? [selectedBranchRow] : availableBranchRows;
    const managedCount = rows.filter((r) => Boolean(r.branch.manager_id)).length;
    const totalCycles = rows.reduce((sum, r) => sum + r.cycleCount, 0);
    const totalListings = rows.reduce((sum, r) => sum + r.liveListingCount, 0);
    const totalOpenDeals = rows.reduce((sum, r) => sum + r.openDealCount, 0);
    const totalGross = rows.reduce((sum, r) => sum + r.grossValue, 0);
    const uniqueBusinesses = new Set(
      rows.map((r) => r.business?.id).filter((id): id is number => id != null),
    );

    return {
      firstLabel: selectedBranchRow ? "Branch in view" : "Branches in scope",
      firstValue: selectedBranchRow ? selectedBranchRow.branch.name : String(rows.length),
      firstHint: selectedBranchRow
        ? selectedBranchRow.business?.business_name ?? "Independent branch"
        : `Across ${uniqueBusinesses.size} business${uniqueBusinesses.size === 1 ? "" : "es"}`,
      secondLabel: "Managed branches",
      secondValue: String(managedCount),
      secondHint: `${Math.max(0, rows.length - managedCount)} awaiting a manager`,
      thirdLabel: "Cycles & live lots",
      thirdValue: `${totalCycles}`,
      thirdHint: `${totalListings} live listing${totalListings === 1 ? "" : "s"}`,
      fourthLabel: "Branch deal volume",
      fourthValue: peso(totalGross),
      fourthHint: `${totalOpenDeals} open deal${totalOpenDeals === 1 ? "" : "s"}`,
    };
  }, [availableBranchRows, businessRows, mode, selectedBranchRow, selectedBusinessRow]);

  const chartData = useMemo(() => {
    if (mode === "business") {
      return businessRows
        .filter((row) => row.grossValue > 0 || row.branches.length > 0)
        .slice(0, 6)
        .map((row) => ({
          label: row.business.business_name,
          value: row.grossValue,
        }));
    }
    return availableBranchRows
      .filter((row) => row.grossValue > 0 || row.cycleCount > 0)
      .slice(0, 6)
      .map((row) => ({
        label: row.branch.name,
        value: row.grossValue,
      }));
  }, [availableBranchRows, businessRows, mode]);

  return (
    <Card className="border-brand-200/70">
      <CardHeader className="border-b border-stone-100 pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
              {mode === "business" ? "Overall business view" : "Branch network view"}
            </p>
            {hasActiveFilter ? (
              <Badge tone="blue" dot>
                Filtered
              </Badge>
            ) : (
              <Badge tone="emerald" dot>
                Overall
              </Badge>
            )}
          </div>
          <CardTitle className="mt-1">
            {mode === "business"
              ? selectedBusinessRow
                ? selectedBusinessRow.business.business_name
                : "All farm businesses"
              : selectedBranchRow
                ? selectedBranchRow.branch.name
                : selectedBusinessRow
                  ? `${selectedBusinessRow.business.business_name} · Branches`
                  : "All branches"}
          </CardTitle>
          <p className="mt-1 text-sm text-stone-500">
            Switch between business-wide and branch-level views, or filter the dashboard to one entity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Switch between businesses and branches view"
            className="inline-flex rounded-xl bg-stone-100 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "business"}
              onClick={() => handleModeSwitch("business")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                mode === "business"
                  ? "bg-white text-stone-900 shadow-sm"
                  : "text-stone-500 hover:text-stone-800",
              )}
            >
              <Building size={14} />
              Businesses
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px]",
                  mode === "business"
                    ? "bg-brand-100 text-brand-800"
                    : "bg-stone-200 text-stone-600",
                )}
              >
                {businesses.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "branch"}
              onClick={() => handleModeSwitch("branch")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                mode === "branch"
                  ? "bg-white text-stone-900 shadow-sm"
                  : "text-stone-500 hover:text-stone-800",
              )}
            >
              <MapPin size={14} />
              Branches
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px]",
                  mode === "branch"
                    ? "bg-brand-100 text-brand-800"
                    : "bg-stone-200 text-stone-600",
                )}
              >
                {branches.length}
              </span>
            </button>
          </div>

          <Link
            href="/admin/businesses"
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
          >
            Directory <ArrowRight size={13} />
          </Link>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {/* Filter controls bar */}
        <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-stone-600">
              <Filter size={13} className="text-brand-700" />
              Filter scope
            </span>

            <div className="w-full sm:max-w-xs">
              <Select
                aria-label="Filter by business"
                value={selectedBusinessId === null ? "" : String(selectedBusinessId)}
                onChange={(event) => {
                  const val = event.target.value ? Number(event.target.value) : null;
                  onSelectBusiness(val);
                  onSelectBranch(null);
                }}
              >
                <option value="">All businesses ({businesses.length})</option>
                {businessRows.map((row) => (
                  <option key={row.business.id} value={row.business.id}>
                    {row.business.business_name} ({row.branches.length} branch
                    {row.branches.length === 1 ? "" : "es"})
                  </option>
                ))}
              </Select>
            </div>

            {mode === "branch" ? (
              <div className="w-full sm:max-w-xs">
                <Select
                  aria-label="Filter by branch"
                  value={selectedBranchId === null ? "" : String(selectedBranchId)}
                  onChange={(event) => {
                    const val = event.target.value ? Number(event.target.value) : null;
                    onSelectBranch(val);
                  }}
                >
                  <option value="">All branches ({availableBranchRows.length})</option>
                  {availableBranchRows.map((row) => (
                    <option key={row.branch.id} value={row.branch.id}>
                      {row.branch.name}
                      {row.business ? ` · ${row.business.business_name}` : ""}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}

            {hasActiveFilter ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                <X size={13} /> Overall
              </Button>
            ) : null}
          </div>

          <div className="relative w-full lg:w-64">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={
                mode === "business"
                  ? "Search business or owner…"
                  : "Search branch, business, manager…"
              }
              className="pl-8"
              aria-label={mode === "business" ? "Search businesses" : "Search branches"}
            />
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={kpi.firstLabel}
            value={kpi.firstValue}
            hint={kpi.firstHint}
            icon={<Building size={17} />}
          />
          <StatCard
            label={kpi.secondLabel}
            value={kpi.secondValue}
            hint={kpi.secondHint}
            icon={<CheckCircle size={17} />}
            tone="emerald"
          />
          <StatCard
            label={kpi.thirdLabel}
            value={kpi.thirdValue}
            hint={kpi.thirdHint}
            icon={<Users size={17} />}
            tone="blue"
          />
          <StatCard
            label={kpi.fourthLabel}
            value={kpi.fourthValue}
            hint={kpi.fourthHint}
            icon={<Store size={17} />}
            tone="mango"
          />
        </div>

        {/* Focused single-business breakdown OR full table */}
        {mode === "business" && selectedBusinessRow ? (
          <FocusedBusinessPanel
            row={selectedBusinessRow}
            branchRows={availableBranchRows}
            onClear={() => onSelectBusiness(null)}
            onInspectBranch={(branchId) => {
              onModeChange("branch");
              onSelectBranch(branchId);
            }}
          />
        ) : mode === "business" ? (
          <div className="grid gap-6 xl:grid-cols-[1.65fr_1fr]">
            <div className="min-w-0 rounded-xl border border-stone-200">
              {filteredBusinessRows.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<Building size={22} />}
                    title="No businesses match"
                    description="Try clearing your search or registering a farm business."
                  />
                </div>
              ) : (
                <TableWrap>
                  <THead>
                    <TR>
                      <TH>Business</TH>
                      <TH>Owner</TH>
                      <TH>Branches</TH>
                      <TH>Team</TH>
                      <TH>Activity</TH>
                      <TH>Deal volume</TH>
                      <TH className="text-right">View</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {filteredBusinessRows.map((row) => (
                      <TR key={row.business.id}>
                        <TD>
                          <Link
                            href={`/admin/businesses/${row.business.id}`}
                            className="font-semibold text-stone-900 hover:text-brand-700 hover:underline"
                          >
                            {row.business.business_name}
                          </Link>
                          <p className="text-xs text-stone-500">
                            {[row.business.municipality, row.business.province]
                              .filter(Boolean)
                              .join(", ") || "No location"}
                          </p>
                        </TD>
                        <TD>
                          <p className="font-medium text-stone-800">
                            {row.business.owner
                              ? displayName(row.business.owner)
                              : row.business.owner_user_id
                                ? `Owner #${row.business.owner_user_id}`
                                : "No owner assigned"}
                          </p>
                          <p className="text-xs text-stone-400">
                            {row.business.owner?.email ?? "—"}
                          </p>
                        </TD>
                        <TD>
                          <Badge tone={row.branches.length > 0 ? "emerald" : "stone"}>
                            {row.branches.length} branch{row.branches.length === 1 ? "" : "es"}
                          </Badge>
                          <p className="mt-1 text-[11px] text-stone-400">
                            {row.managedBranchCount} managed
                          </p>
                        </TD>
                        <TD>
                          <p className="text-xs font-medium text-stone-800">
                            {row.managerCount} manager{row.managerCount === 1 ? "" : "s"}
                          </p>
                          <p className="text-[11px] text-stone-400">
                            {row.workerCount} worker{row.workerCount === 1 ? "" : "s"}
                          </p>
                        </TD>
                        <TD>
                          <p className="text-xs font-medium text-stone-800">
                            {row.cycleCount} cycle{row.cycleCount === 1 ? "" : "s"}
                          </p>
                          <p className="text-[11px] text-stone-400">
                            {row.liveListingCount} live lot{row.liveListingCount === 1 ? "" : "s"}
                          </p>
                        </TD>
                        <TD>
                          <p className="font-semibold text-stone-900">{peso(row.grossValue)}</p>
                          <p className="text-[11px] text-stone-400">
                            {row.openDealCount} open deal{row.openDealCount === 1 ? "" : "s"}
                          </p>
                        </TD>
                        <TD className="text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onSelectBusiness(row.business.id)}
                            >
                              Focus
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                onSelectBusiness(row.business.id);
                                onSelectBranch(null);
                                onModeChange("branch");
                              }}
                            >
                              Branches
                            </Button>
                            <Link
                              href={`/admin/businesses/${row.business.id}`}
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                            >
                              Open <ArrowRight size={12} />
                            </Link>
                          </div>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </TableWrap>
              )}
            </div>

            <div className="rounded-xl border border-stone-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-stone-900">Deal volume by business</p>
                  <p className="text-xs text-stone-500">
                    Gross value of non-cancelled deals across registered businesses.
                  </p>
                </div>
              </div>
              <div className="mt-4">
                {chartData.every((item) => item.value === 0) ? (
                  <p className="text-xs text-stone-400">
                    No deal revenue recorded for businesses yet.
                  </p>
                ) : (
                  <HorizontalBars data={chartData} formatter={compactPeso} />
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-6 xl:grid-cols-[1.65fr_1fr]">
            <div className="min-w-0 rounded-xl border border-stone-200">
              {filteredBranchRows.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<MapPin size={22} />}
                    title="No branches match"
                    description="Adjust the business filter or search query to view branches."
                  />
                </div>
              ) : (
                <TableWrap>
                  <THead>
                    <TR>
                      <TH>Branch</TH>
                      <TH>Business</TH>
                      <TH>Manager</TH>
                      <TH>Activity</TH>
                      <TH>Deal volume</TH>
                      <TH className="text-right">Actions</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {filteredBranchRows.map((row) => {
                      const isFocused = selectedBranchId === row.branch.id;
                      return (
                        <TR
                          key={row.branch.id}
                          className={isFocused ? "bg-brand-50/40" : undefined}
                        >
                          <TD>
                            <Link
                              href={`/branches/${row.branch.id}`}
                              className="font-semibold text-stone-900 hover:text-brand-700"
                            >
                              {row.branch.name}
                            </Link>
                            <p className="text-xs text-stone-500">
                              {row.branch.address || "No address recorded"}
                            </p>
                          </TD>
                          <TD>
                            {row.business ? (
                              <Link
                                href={`/admin/businesses/${row.business.id}`}
                                className="text-xs font-semibold text-brand-700 hover:underline"
                              >
                                {row.business.business_name}
                              </Link>
                            ) : (
                              <span className="text-xs text-stone-400">
                                {row.branch.owner
                                  ? displayName(row.branch.owner)
                                  : `Owner #${row.branch.owner_id}`}
                              </span>
                            )}
                          </TD>
                          <TD>
                            <Badge tone={row.branch.manager ? "emerald" : "amber"} dot>
                              {row.branch.manager
                                ? displayName(row.branch.manager)
                                : "Unassigned"}
                            </Badge>
                          </TD>
                          <TD>
                            <p className="text-xs font-medium text-stone-800">
                              {row.cycleCount} cycle{row.cycleCount === 1 ? "" : "s"}
                            </p>
                            <p className="text-[11px] text-stone-400">
                              {row.liveListingCount} live lot{row.liveListingCount === 1 ? "" : "s"}
                            </p>
                          </TD>
                          <TD>
                            <p className="font-semibold text-stone-900">{peso(row.grossValue)}</p>
                            <p className="text-[11px] text-stone-400">
                              {row.openDealCount} open deal{row.openDealCount === 1 ? "" : "s"}
                            </p>
                          </TD>
                          <TD className="text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant={isFocused ? "primary" : "outline"}
                                onClick={() =>
                                  onSelectBranch(isFocused ? null : row.branch.id)
                                }
                              >
                                {isFocused ? "Focused" : "Focus"}
                              </Button>
                              <Link
                                href={`/branches/${row.branch.id}`}
                                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                              >
                                Open <ArrowRight size={12} />
                              </Link>
                            </div>
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </TableWrap>
              )}
            </div>

            <div className="rounded-xl border border-stone-200 p-4">
              <p className="text-sm font-semibold text-stone-900">Deal volume by branch</p>
              <p className="text-xs text-stone-500">
                Gross deal value attributed to each branch.
              </p>
              <div className="mt-4">
                {chartData.every((item) => item.value === 0) ? (
                  <p className="text-xs text-stone-400">
                    No deal revenue recorded for branches in this scope yet.
                  </p>
                ) : (
                  <HorizontalBars data={chartData} formatter={compactPeso} />
                )}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FocusedBusinessPanel({
  row,
  branchRows,
  onClear,
  onInspectBranch,
}: {
  row: ReturnType<typeof summarizeBusinesses>[number];
  branchRows: ReturnType<typeof summarizeBranches>;
  onClear: () => void;
  onInspectBranch: (branchId: number) => void;
}) {
  const { business } = row;
  const managers = business.managers ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-brand-200 bg-brand-50/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
            Focused business
          </p>
          <Link
            href={`/admin/businesses/${business.id}`}
            className="mt-0.5 inline-flex items-center gap-1.5 text-base font-semibold text-stone-900 hover:text-brand-700 hover:underline"
          >
            {business.business_name}
            <ArrowRight size={14} />
          </Link>
          <p className="mt-0.5 text-xs text-stone-600">
            Owner:{" "}
            {business.owner
              ? displayName(business.owner)
              : business.owner_user_id
                ? `User #${business.owner_user_id}`
                : "No owner assigned"}
            {business.owner?.email ? ` · ${business.owner.email}` : ""}
            {business.referral_code ? ` · Code: ${business.referral_code}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/businesses/${business.id}`}
            className="inline-flex items-center gap-1 rounded-xl bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-800"
          >
            View business <ArrowRight size={12} />
          </Link>
          <Button size="sm" variant="outline" onClick={onClear}>
            All businesses
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="rounded-xl border border-stone-200">
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
            <p className="text-sm font-semibold text-stone-900">
              Branches ({branchRows.length})
            </p>
            <Badge tone="stone">{row.managedBranchCount} managed</Badge>
          </div>
          {branchRows.length === 0 ? (
            <div className="p-5 text-xs text-stone-500">
              No branches registered under this business yet.
            </div>
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Branch</TH>
                  <TH>Manager</TH>
                  <TH>Cycles</TH>
                  <TH>Deal volume</TH>
                  <TH className="text-right">Action</TH>
                </TR>
              </THead>
              <TBody>
                {branchRows.map((branchRow) => (
                  <TR key={branchRow.branch.id}>
                    <TD>
                      <Link
                        href={`/branches/${branchRow.branch.id}`}
                        className="font-semibold text-stone-900 hover:text-brand-700"
                      >
                        {branchRow.branch.name}
                      </Link>
                      <p className="text-xs text-stone-500">
                        {branchRow.branch.address || "No address recorded"}
                      </p>
                    </TD>
                    <TD>
                      <Badge tone={branchRow.branch.manager ? "emerald" : "amber"} dot>
                        {branchRow.branch.manager
                          ? displayName(branchRow.branch.manager)
                          : "Unassigned"}
                      </Badge>
                    </TD>
                    <TD>
                      <span className="text-xs font-medium text-stone-800">
                        {branchRow.cycleCount} cycle{branchRow.cycleCount === 1 ? "" : "s"}
                      </span>
                      <p className="text-[11px] text-stone-400">
                        {branchRow.liveListingCount} live lot
                        {branchRow.liveListingCount === 1 ? "" : "s"}
                      </p>
                    </TD>
                    <TD>
                      <p className="font-semibold text-stone-900">{peso(branchRow.grossValue)}</p>
                      <p className="text-[11px] text-stone-400">
                        {branchRow.openDealCount} open
                      </p>
                    </TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onInspectBranch(branchRow.branch.id)}
                        >
                          Branch view
                        </Button>
                        <Link
                          href={`/branches/${branchRow.branch.id}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                        >
                          Open <ArrowRight size={12} />
                        </Link>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </div>

        <div className="rounded-xl border border-stone-200 p-4">
          <p className="text-sm font-semibold text-stone-900">Team &amp; managers</p>
          <p className="mt-1 text-xs text-stone-500">
            {row.managerCount} manager{row.managerCount === 1 ? "" : "s"} · {row.workerCount}{" "}
            worker{row.workerCount === 1 ? "" : "s"}
          </p>
          <div className="mt-3 space-y-2">
            {managers.length === 0 ? (
              <p className="text-xs text-stone-400">
                No manager role assignments recorded for this business yet.
              </p>
            ) : (
              managers.map((assignment) => (
                <div
                  key={assignment.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-stone-100 bg-stone-50/60 p-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-stone-800">
                      {assignment.user
                        ? displayName(assignment.user)
                        : `User #${assignment.user_id}`}
                    </p>
                    <p className="truncate text-[11px] text-stone-400">
                      {assignment.user?.email ?? "—"}
                    </p>
                  </div>
                  <Badge
                    tone={
                      assignment.status === "approved"
                        ? "emerald"
                        : assignment.status === "pending"
                          ? "amber"
                          : "red"
                    }
                  >
                    {assignment.status}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
