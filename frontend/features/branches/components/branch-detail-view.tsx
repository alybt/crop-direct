"use client";

import Link from "next/link";
import { ManagerAssignmentPanel } from "./manager-assignment-panel";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import {
  getBranch,
  createCrop,
  getCycle,
  listCropCategories,
  listCrops,
  listCycles,
  listWorkers,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type {
  Branch,
  Crop,
  CropCategory,
  CropType,
  Cycle,
  FarmPlanting,
  HarvestModel,
  Worker,
} from "@/shared/types";
import {
  CROP_TYPE_LABELS,
  CROP_TYPES,
  HARVEST_MODELS,
  HARVEST_MODEL_LABELS,
} from "@/shared/constants";
import {
  cycleCropNamesLabel,
  cycleCropQuantities,
  cycleCropSummary,
  cycleStatusLabel,
  cycleStatusTone,
} from "@/shared/lib/cycles";
import { cyclePuhunan } from "@/shared/lib/finance";
import { dateLabel, displayName, num, peso, plainNumber, titleCase } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import { CycleFormModal } from "@/shared/ui/cycle-form-modal";
import {
  ArrowLeft,
  ArrowRight,
  Building,
  Calendar,
  Leaf,
  MapPin,
  Plus,
  RefreshCw,
  Users,
} from "@/shared/ui/icons";

interface BranchDetailData {
  branch: Branch;
  cycles: Cycle[];
  crops: Crop[];
  cropCategories: CropCategory[];
  workers: Worker[];
}

interface BranchWorkerRow {
  worker: Worker;
  expenseCount: number;
  expenseTotal: number;
}

interface BranchCropRow {
  crop: Crop;
  plantings: FarmPlanting[];
  cyclesCount: number;
}

export function BranchDetailView({ branchId }: { branchId: number }) {
  const { user, isAdmin, isStaff, isApprovedAccount } = useAuth();
  const { toast } = useToast();
  const { data, setData, loading, error, refetch } =
    useAsync<BranchDetailData | null>(async () => {
      if (!user) return null;
      if (!Number.isInteger(branchId) || branchId < 1) {
        throw new Error("Invalid branch ID.");
      }

      const branch = await getBranch(branchId);
      const [rawCycles, crops, cropCategories, workers] = await Promise.all([
        listCycles({ branch_id: branch.id }),
        listCrops(),
        listCropCategories(),
        listWorkers({ branch_id: branch.id }).catch(() => [] as Worker[]),
      ]);

      const scopedCycles = rawCycles.filter((cycle) => cycle.branch_id === branch.id);
      const cycles = await Promise.all(
        scopedCycles.map((cycle) => getCycle(cycle.id).catch(() => cycle)),
      );

      return { branch, cycles, crops, cropCategories, workers };
    }, [branchId, user?.id, user?.role, user?.active_role]);

  const cyclesByCropId = useMemo(() => {
    const counts = new Map<number, number>();
    for (const cycle of data?.cycles ?? []) {
      for (const { cropId } of cycleCropQuantities(cycle)) {
        if (cropId) counts.set(cropId, (counts.get(cropId) ?? 0) + 1);
      }
    }
    return counts;
  }, [data?.cycles]);

  const branchCropRows = useMemo<BranchCropRow[]>(() => {
    if (!data) return [];
    const map = new Map<number, BranchCropRow>();

    for (const planting of data.branch.plantings ?? []) {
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
      for (const { cropId, name } of cycleCropQuantities(cycle)) {
        if (!cropId) continue;
        const catalogCrop =
          data.crops.find((c) => c.id === cropId) ??
          cycle.crops?.find((c) => (c.pivot?.crop_id ?? c.id) === cropId) ??
          (cycle.crop?.id === cropId ? cycle.crop : undefined);
        const existing = map.get(cropId) ?? {
          crop: catalogCrop ?? { id: cropId, crop_name: name },
          plantings: [],
          cyclesCount: 0,
        };
        existing.cyclesCount += 1;
        map.set(cropId, existing);
      }
    }

    return [...map.values()].sort((a, b) =>
      (a.crop.crop_name ?? "").localeCompare(b.crop.crop_name ?? ""),
    );
  }, [data]);

  const branchWorkers = useMemo<BranchWorkerRow[]>(() => {
    if (!data) return [];
    const map = new Map<number, BranchWorkerRow>();

    for (const worker of data.workers ?? []) {
      map.set(worker.id, { worker, expenseCount: 0, expenseTotal: 0 });
    }

    for (const worker of data.branch.farm_business?.workers ?? []) {
      if (!map.has(worker.id)) {
        map.set(worker.id, { worker, expenseCount: 0, expenseTotal: 0 });
      }
    }

    for (const cycle of data.cycles) {
      for (const expense of cycle.expenses ?? []) {
        if (expense.worker_id && expense.worker) {
          const entry = map.get(expense.worker_id) ?? {
            worker: expense.worker,
            expenseCount: 0,
            expenseTotal: 0,
          };
          entry.expenseCount += 1;
          entry.expenseTotal += num(expense.amount);
          map.set(expense.worker_id, entry);
        }
        for (const item of expense.items ?? []) {
          if (item.worker_id && item.worker) {
            const entry = map.get(item.worker_id) ?? {
              worker: item.worker,
              expenseCount: 0,
              expenseTotal: 0,
            };
            entry.expenseCount += 1;
            entry.expenseTotal += num(item.total_amount);
            map.set(item.worker_id, entry);
          }
        }
      }
    }

    return [...map.values()].sort((a, b) =>
      a.worker.name.localeCompare(b.worker.name),
    );
  }, [data]);

  const [cropOpen, setCropOpen] = useState(false);
  const [cycleOpen, setCycleOpen] = useState(false);
  const [showCatalogue, setShowCatalogue] = useState(false);

  function handleCropSaved(crop: Crop) {
    setData((current) =>
      current
        ? {
            ...current,
            crops: [
              ...current.crops.filter((item) => item.id !== crop.id),
              crop,
            ].sort((a, b) => (a.crop_name ?? "").localeCompare(b.crop_name ?? "")),
          }
        : current,
    );
    setCropOpen(false);
    toast({
      title: `${crop.crop_name} added`,
      description: "The crop is available for future production cycles.",
      variant: "success",
    });
  }

  function handleCycleSaved(cycle: Cycle) {
    setData((current) =>
      current
        ? {
            ...current,
            cycles: [
              ...current.cycles.filter((item) => item.id !== cycle.id),
              cycle,
            ],
          }
        : current,
    );
    setCycleOpen(false);
    toast({
      title: "Cycle created",
      description: `${cycleCropNamesLabel(cycle)} is ready for production tracking.`,
      variant: "success",
    });
  }

  if (!user) return null;
  const hasCurrentBranch = data?.branch.id === branchId;
  if (loading && !hasCurrentBranch) {
    return <PageLoading label="Loading branch details…" />;
  }
  if (error || !hasCurrentBranch) {
    return (
      <div className="space-y-4">
        <Link
          href="/branches"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
        >
          <ArrowLeft size={15} /> Back to branches
        </Link>
        <Alert tone="error" title="Could not load branch">
          {error ?? "The branch could not be found or you may not have access."}
        </Alert>
      </div>
    );
  }

  const { branch, cycles } = data;
  const owner = branch.owner;
  const manager = branch.manager;
  const business = branch.farm_business;
  const isApprovedOwner =
    user.role === "business_owner" && isApprovedAccount && user.id === branch.owner_id;
  const isAssignedManager = user.id === branch.manager_id;
  const canAddCycle = isAdmin || isAssignedManager || isApprovedOwner;
  const canSellBranch =
    isAdmin || (user.seller_status === "approved" && (isApprovedOwner
      || (isAssignedManager && user.role === "manager" && Boolean(branch.manager_can_sell))));

  const workspaceLinks: Array<[string, string]> = [
    ["/puhunan", "Puhunan and workers"],
    ["/break-even", "Break-even"],
    ["/harvest", "Harvest and stock"],
    ["/analytics", "Financial reports"],
    ...(canSellBranch ? ([["/offers", "True-Profit offers"]] as Array<[string, string]>) : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Link
          href="/branches"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
        >
          <ArrowLeft size={15} /> Back to branches
        </Link>
        {business && isStaff ? (
          <Link
            href={`/admin/businesses/${business.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 transition hover:text-brand-800"
          >
            <Building size={15} /> {business.business_name}
          </Link>
        ) : null}
      </div>

      <PageHeader
        eyebrow={`Branch #${branch.id}${business ? ` · ${business.business_name}` : ""}`}
        title={branch.name}
        description={branch.address || "No address recorded"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isAssignedManager ? (
              <Badge tone={canSellBranch ? "emerald" : "amber"} dot>
                {canSellBranch ? "Authorized to sell" : "Inventory-only mode"}
              </Badge>
            ) : null}
            {business && isStaff ? (
              <Link
                href={`/admin/businesses/${business.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-brand-300 hover:text-brand-700"
              >
                <Building size={13} /> Open business
              </Link>
            ) : null}
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
          </div>
        }
      />

      {isAssignedManager && !canSellBranch ? (
        <Alert tone="info" title="Inventory-only mode">
          You can manage production cycles, workers, puhunan expenses, break-even calculations,
          reports, and harvest inventory. Publishing listings and awarding buyer offers unlock once
          the Business Owner grants selling permission.
        </Alert>
      ) : null}

      {canAddCycle ? (
        <div className="flex flex-wrap gap-3">
          {workspaceLinks.map(([href, label]) => (
            <Link
              key={href}
              className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-medium text-brand-800 transition hover:border-brand-300 hover:bg-brand-50/40"
              href={`${href}?branch_id=${branch.id}`}
            >
              {label}
            </Link>
          ))}
        </div>
      ) : null}

      {isApprovedOwner && branch.farm_business_id ? (
        <ManagerAssignmentPanel
          branchId={branch.id}
          managerId={branch.manager_id}
          canSell={Boolean(branch.manager_can_sell)}
          onChange={refetch}
        />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <PersonCard
          title="Branch manager"
          name={manager ? displayName(manager) : "No manager assigned"}
          subtitle={
            manager
              ? branch.manager_can_sell
                ? "Assigned site lead · Authorized to sell"
                : "Assigned site lead · Inventory only"
              : undefined
          }
          email={manager?.email}
          phone={manager?.phone}
          icon={<Users size={17} />}
        />
        <PersonCard
          title="Branch owner & business"
          name={owner ? displayName(owner) : `Owner #${branch.owner_id}`}
          subtitle={business?.business_name ?? owner?.company_name}
          email={owner?.email}
          phone={owner?.phone}
          icon={<Building size={17} />}
          href={business && isStaff ? `/admin/businesses/${business.id}` : undefined}
          linkLabel="View business details"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="#branch-workers"
          className="block rounded-2xl transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
          aria-label="View branch workers"
        >
          <StatCard
            label="Workers"
            value={String(branchWorkers.length)}
            hint={business ? `Under ${business.business_name}` : "Assigned workers"}
            icon={<Users size={17} />}
            tone="violet"
          />
        </Link>
        <div className="block rounded-2xl">
          <StatCard
            label="Manager"
            value={manager ? displayName(manager) : "Unassigned"}
            hint={manager?.email ?? "No manager assigned"}
            icon={<MapPin size={17} />}
            tone={manager ? "emerald" : "amber"}
          />
        </div>
        <Link
          href="#branch-crops"
          className="block rounded-2xl transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
          aria-label="View branch crops"
        >
          <StatCard
            label="Crops"
            value={String(branchCropRows.length)}
            hint={`${branch.plantings?.length ?? 0} planting${(branch.plantings?.length ?? 0) === 1 ? "" : "s"}`}
            icon={<Leaf size={17} />}
            tone="emerald"
          />
        </Link>
        <Link
          href="#cycle-list"
          className="block rounded-2xl transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
          aria-label="View branch cycles"
        >
          <StatCard
            label="Cycles"
            value={String(cycles.length)}
            hint="View cycles"
            icon={<Calendar size={17} />}
            tone="blue"
          />
        </Link>
      </div>

      {/* Workers */}
      <Card id="branch-workers" className="scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Workers</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Workers assigned to {branch.name} and logged on its production cycles.
            </p>
          </div>
          <Badge tone="stone">{branchWorkers.length} workers</Badge>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {branchWorkers.length === 0 ? (
            <div className="px-5 pb-5 sm:px-6">
              <EmptyState
                icon={<Users size={22} />}
                title="No workers recorded"
                description="Add workers from the Puhunan tracker to tag labor expenses on this branch."
              />
            </div>
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Worker</TH>
                  <TH>Role / title</TH>
                  <TH>Salary</TH>
                  <TH>Cycle logs</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {branchWorkers.map(({ worker, expenseCount, expenseTotal }) => (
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
                      {expenseCount > 0 ? (
                        <span className="text-xs font-medium text-stone-800">
                          {expenseCount} log{expenseCount === 1 ? "" : "s"} ({peso(expenseTotal)})
                        </span>
                      ) : (
                        <span className="text-xs text-stone-400">No cycle logs</span>
                      )}
                    </TD>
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

      {/* Branch Crops & Plantings */}
      <Card id="branch-crops" className="scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Branch crops &amp; plantings</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Crops actively planted or produced in cycles at {branch.name}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="stone">{branchCropRows.length} crops</Badge>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowCatalogue((prev) => !prev)}
            >
              {showCatalogue ? "Hide crop library" : `Crop library (${data.crops.length})`}
            </Button>
            {isStaff ? (
              <Button size="sm" onClick={() => setCropOpen(true)}>
                <Plus size={14} /> Add crop
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {branchCropRows.length === 0 ? (
            <div className="px-5 pb-5 sm:px-6">
              <EmptyState
                icon={<Leaf size={22} />}
                title="No crops linked to this branch yet"
                description="Select a crop from the crop library when starting a production cycle."
              />
            </div>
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
                {branchCropRows.map((row) => (
                  <TR key={row.crop.id}>
                    <TD>
                      <p className="font-semibold text-stone-900">
                        {row.crop.crop_name ?? `Crop #${row.crop.id}`}
                      </p>
                      {row.crop.scientific_name ? (
                        <p className="text-xs italic text-stone-400">
                          {row.crop.scientific_name}
                        </p>
                      ) : null}
                    </TD>
                    <TD>
                      <p className="text-xs text-stone-700">
                        {row.crop.category_name ?? row.crop.category?.name ?? "—"}
                      </p>
                      {row.crop.variety?.name ? (
                        <p className="text-[11px] text-stone-400">{row.crop.variety.name}</p>
                      ) : null}
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone="stone">{cropTypeLabel(row.crop.crop_type)}</Badge>
                        <Badge tone="emerald">
                          {harvestModelLabel(row.crop.harvest_model)}
                        </Badge>
                      </div>
                    </TD>
                    <TD>
                      {row.plantings.length === 0 ? (
                        <span className="text-xs text-stone-400">Via cycle</span>
                      ) : (
                        <div className="space-y-1">
                          {row.plantings.map((p) => (
                            <div key={p.id} className="text-xs">
                              <span className="font-medium text-stone-800">
                                {p.batch_label || `Batch #${p.id}`}
                              </span>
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
                      {row.cyclesCount}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      {showCatalogue ? (
        <Card id="crop-details" className="scroll-mt-24">
          <CardHeader>
            <div>
              <CardTitle>Crop library</CardTitle>
              <p className="mt-1 text-sm text-stone-500">
                Available crop definitions for this branch&apos;s production planning.
              </p>
            </div>
            <Badge tone="stone">{data.crops.length} crops</Badge>
          </CardHeader>
          <CardContent className="px-0 pb-0 pt-3">
            {data.crops.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-stone-500 sm:px-6">
                No crops have been added to the library yet.
              </p>
            ) : (
              <TableWrap>
                <THead>
                  <TR>
                    <TH>Crop</TH>
                    <TH>Category</TH>
                    <TH>Scientific name</TH>
                    <TH>Type</TH>
                    <TH>Harvest model</TH>
                    <TH className="text-right">Cycles</TH>
                  </TR>
                </THead>
                <TBody>
                  {data.crops.map((crop) => (
                    <TR key={crop.id}>
                      <TD className="font-semibold text-stone-900">{crop.crop_name}</TD>
                      <TD>{crop.category_name ?? crop.category?.name ?? "—"}</TD>
                      <TD>{crop.scientific_name ?? "—"}</TD>
                      <TD>
                        <Badge tone="stone">{cropTypeLabel(crop.crop_type)}</Badge>
                      </TD>
                      <TD>
                        <Badge tone="emerald">{harvestModelLabel(crop.harvest_model)}</Badge>
                      </TD>
                      <TD className="text-right font-semibold text-stone-900">
                        {cyclesByCropId.get(crop.id) ?? 0}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            )}
          </CardContent>
        </Card>
      ) : null}

      <section id="cycle-list" className="space-y-3 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-stone-900">Production cycles</h2>
            <p className="mt-1 text-sm text-stone-500">
              Production cycles tracked at {branch.name}.
            </p>
          </div>
          {canAddCycle ? (
            <Button
              size="sm"
              onClick={() => setCycleOpen(true)}
              disabled={data.crops.length === 0}
              title={
                data.crops.length === 0
                  ? "No crops are available in the crop library yet."
                  : undefined
              }
            >
              <Plus size={14} /> Add cycle
            </Button>
          ) : null}
        </div>
        {cycles.length === 0 ? (
          <Card>
            <CardContent>
              <p className="text-sm text-stone-500">
                No production cycles are recorded for this branch yet.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {cycles.map((cycle) => (
              <Link
                key={cycle.id}
                href={`/cycles/${cycle.id}?branch_id=${branch.id}`}
                className="block rounded-2xl outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
                aria-label={`View ${cycleCropNamesLabel(cycle)} cycle ${cycle.id}`}
              >
                <Card className="h-full transition hover:border-brand-300 hover:shadow-md">
                  <CardHeader>
                    <div className="min-w-0">
                      <CardTitle className="truncate">
                        {cycleCropNamesLabel(cycle)} · Cycle #{cycle.id}
                      </CardTitle>
                      <p className="mt-1 text-sm text-stone-500">
                        {cycleCropSummary(cycle)}
                      </p>
                    </div>
                    <Badge tone={cycleStatusTone(cycle.status)} dot>
                      {cycleStatusLabel(cycle.status)}
                    </Badge>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between gap-2 text-xs text-stone-500">
                    <span className="flex items-center gap-1.5">
                      <Calendar size={13} />
                      {dateLabel(cycle.starting_date ?? cycle.date_from)} –{" "}
                      {dateLabel(cycle.end_date ?? cycle.date_to)}
                    </span>
                    <span className="font-semibold text-stone-700">
                      {peso(cyclePuhunan(cycle))}
                    </span>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      {isStaff ? (
        <CropFormModal
          open={cropOpen}
          onClose={() => setCropOpen(false)}
          categories={data.cropCategories}
          onSaved={handleCropSaved}
        />
      ) : null}
      {canAddCycle ? (
        <CycleFormModal
          open={cycleOpen}
          onClose={() => setCycleOpen(false)}
          crops={data.crops}
          initialCropId={null}
          managerId={user.id}
          branchId={branch.id}
          onSaved={handleCycleSaved}
        />
      ) : null}
    </div>
  );
}

function cropTypeLabel(value: Crop["crop_type"]): string {
  if (!value) return "—";
  return CROP_TYPE_LABELS[value as CropType] ?? titleCase(value);
}

function harvestModelLabel(value: Crop["harvest_model"]): string {
  if (!value) return "—";
  return HARVEST_MODEL_LABELS[value as HarvestModel] ?? titleCase(value);
}

function CropFormModal({
  open,
  onClose,
  categories,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  categories: CropCategory[];
  onSaved: (crop: Crop) => void;
}) {
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [scientificName, setScientificName] = useState("");
  const [cropType, setCropType] = useState<CropType>("other");
  const [harvestModel, setHarvestModel] =
    useState<HarvestModel>("periodic_harvest");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setCategoryId("");
    setScientificName("");
    setCropType("other");
    setHarvestModel("periodic_harvest");
    setError(null);
  }, [open]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cropName = name.trim();
    if (!cropName) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await createCrop({
          crop_name: cropName,
          crop_category_id: categoryId ? Number(categoryId) : null,
          scientific_name: scientificName.trim() || null,
          crop_type: cropType,
          harvest_model: harvestModel,
        }),
      );
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add crop"
      description="Add a crop type to the library for use in production cycles."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="branch-crop-form"
            loading={saving}
            disabled={!name.trim()}
          >
            Add crop
          </Button>
        </>
      }
    >
      <form id="branch-crop-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field
          label="Crop name"
          required
          hint="Use a name you’ll recognise, such as Mango Tree, Banana, or Cassava."
        >
          <Input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Banana"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Category"
            hint="Optional — group similar produce together."
          >
            <Select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">No category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Scientific name"
            hint="Optional — e.g. Mangifera indica."
          >
            <Input
              value={scientificName}
              onChange={(event) => setScientificName(event.target.value)}
              placeholder="e.g. Musa acuminata"
            />
          </Field>
          <Field label="Crop type" required>
            <Select
              value={cropType}
              onChange={(event) => setCropType(event.target.value as CropType)}
            >
              {CROP_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Harvest model" required>
            <Select
              value={harvestModel}
              onChange={(event) =>
                setHarvestModel(event.target.value as HarvestModel)
              }
            >
              {HARVEST_MODELS.map((model) => (
                <option key={model.value} value={model.value}>
                  {model.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function PersonCard({
  title,
  name,
  subtitle,
  email,
  phone,
  icon,
  href,
  linkLabel,
}: {
  title: string;
  name: string;
  subtitle?: string | null;
  email?: string;
  phone?: string | null;
  icon: React.ReactNode;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <Card>
      <CardHeader>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
            {title}
          </p>
          <CardTitle className="mt-1 flex items-center gap-2">
            <span className="text-brand-700">{icon}</span>
            {name}
          </CardTitle>
          {subtitle ? (
            <p className="mt-1 text-sm text-stone-500">{subtitle}</p>
          ) : null}
        </div>
        {href ? (
          <Link
            href={href}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
          >
            {linkLabel ?? "View"} <ArrowRight size={12} />
          </Link>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-1 text-sm text-stone-600">
        {email ? <p>{email}</p> : null}
        {phone ? <p>{phone}</p> : null}
        {!email && !phone ? (
          <p className="text-stone-400">No contact details recorded.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}