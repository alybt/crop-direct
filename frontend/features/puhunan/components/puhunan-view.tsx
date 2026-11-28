"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { loadFullCycles } from "@/shared/api/aggregate";
import {
  createCrop,
  createCycle,
  createExpense,
  createWorker,
  deleteExpense,
  deleteWorker,
  listCrops,
  listCropCategories,
  listWorkers,
  updateWorker,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Crop, CropCategory, CropType, Cycle, Expense, HarvestModel, Worker } from "@/shared/types";
import {
  CROP_TYPES,
  CROP_TYPE_LABELS,
  EXPENSE_CATEGORIES,
  EXPENSE_STAGES,
  HARVEST_MODELS,
  HARVEST_MODEL_LABELS,
  stageLabel,
} from "@/shared/constants";
import {
  cyclePuhunan,
  cycleYield,
  groupSum,
  puhunanPerKg,
  totalExpenses,
} from "@/shared/lib/finance";
import { dateLabel, kg, num, peso, titleCase, todayInput } from "@/shared/lib/format";
import { ProductionTimeline } from "./production-timeline";
import {
  cropName,
  cycleCropNamesLabel,
  cycleCropQuantityLabels,
  currentCycle,
  cycleOptionLabel,
  cycleStatusLabel,
  cycleStatusTone,
  groupCyclesByCrop,
} from "@/shared/lib/cycles";
import {
  ALL_CROPS,
  CropScopeSelect,
  cyclesForCrop,
  type CropSelection,
} from "@/shared/ui/crop-scope-select";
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
import { HorizontalBars } from "@/shared/ui/charts";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  Calendar,
  Leaf,
  Package,
  Pencil,
  Plus,
  Sprout,
  Trash,
  Users,
  Wallet,
} from "@/shared/ui/icons";

function cropTypeLabel(value: Crop["crop_type"]): string {
  if (!value) return "—";
  return CROP_TYPE_LABELS[value as CropType] ?? titleCase(value);
}

function harvestModelLabel(value: Crop["harvest_model"]): string {
  if (!value) return "—";
  return HARVEST_MODEL_LABELS[value as HarvestModel] ?? titleCase(value);
}

export function PuhunanView() {
  const { user, isManager } = useAuth();
  const { toast } = useToast();

  const {
    data: cycles,
    loading,
    error,
    refetch,
  } = useAsync<Cycle[]>(() => (user ? loadFullCycles(user.id) : Promise.resolve([])), [user?.id]);
  const {
    data: workers,
    setData: setWorkers,
    loading: workersLoading,
    error: workersError,
    refetch: refetchWorkers,
  } = useAsync<Worker[]>(
    () => (isManager ? listWorkers() : Promise.resolve([])),
    [user?.id, isManager],
  );
  const { data: crops, setData: setCrops } = useAsync<Crop[]>(() => listCrops(), []);
  const { data: cropCategories } = useAsync<CropCategory[]>(() => listCropCategories(), []);

  const [cropId, setCropId] = useState<CropSelection>(ALL_CROPS);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [workerForm, setWorkerForm] = useState<Worker | "add" | null>(null);
  const [workerToDelete, setWorkerToDelete] = useState<Worker | null>(null);
  const [cycleOpen, setCycleOpen] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);

  const cropCycles = useMemo(
    () => cyclesForCrop(cycles ?? [], cropId),
    [cycles, cropId],
  );
  const cropGroups = useMemo(() => groupCyclesByCrop(cycles ?? []), [cycles]);
  const cycleSignature = cropCycles.map((cycle) => cycle.id).sort().join(",");

  useEffect(() => {
    if (cropCycles.length === 0) {
      setSelectedId(null);
      return;
    }
    const preferred = currentCycle(cropCycles) ?? cropCycles[0];
    setSelectedId(preferred.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycleSignature]);

  const selectedCycle = useMemo(
    () => cropCycles.find((cycle) => cycle.id === selectedId) ?? null,
    [cropCycles, selectedId],
  );

  function focusCrop(id: number) {
    const first = (cycles ?? []).find((cycle) => cycle.crop_id === id) ?? null;
    setCropId(id);
    const preferred = currentCycle(cyclesForCrop(cycles ?? [], id)) ?? first;
    setSelectedId(preferred?.id ?? null);
  }

  function handleCropSaved(crop: Crop) {
    setCrops((current) =>
      [...(current ?? []).filter((item) => item.id !== crop.id), crop].sort((a, b) =>
        a.crop_name.localeCompare(b.crop_name),
      ),
    );
    setCropId(crop.id);
    setCropOpen(false);
    setCycleOpen(true);
    toast({
      title: `${crop.crop_name} is ready`,
      description: "Create a cycle for this crop.",
      variant: "success",
    });
  }

  function handleCycleSaved(cycle: Cycle) {
    setCropId(cycle.crop_id);
    setSelectedId(cycle.id);
    setCycleOpen(false);
    void refetch();
    toast({
      title: "Cycle created",
      description: `${cropName(cycle)} is ready for expenses.`,
      variant: "success",
    });
  }

  const expenses = useMemo(
    () =>
      [...(selectedCycle?.expenses ?? [])].sort((a, b) =>
        (b.date ?? b.expense_date ?? "").localeCompare(a.date ?? a.expense_date ?? ""),
      ),
    [selectedCycle],
  );

  const puhunan = selectedCycle ? cyclePuhunan(selectedCycle) : 0;
  const yieldKg = selectedCycle ? cycleYield(selectedCycle) : 0;
  const categories = groupSum(
    expenses,
    (expense) => expense.category ?? "Uncategorized",
    (expense) => Number(expense.amount) || 0,
  );
  const stageTotals = groupSum(
    expenses,
    (expense) => expense.stage ?? "whole_cycle",
    (expense) => Number(expense.amount) || 0,
  );
  const salaryCommitment = (workers ?? []).reduce(
    (total, worker) => total + (Number(worker.salary) || 0),
    0,
  );

  if (loading && !cycles) {
    return <PageLoading label="Loading puhunan records…" />;
  }

  const workersCard = (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Workers</CardTitle>
          <p className="mt-1 text-sm text-stone-500">Optional labor reference for expenses.</p>
        </div>
        <Button variant="outline" size="sm" aria-label="Add worker" title="Add worker" onClick={() => setWorkerForm("add")}>
          <Plus size={14} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {workersError ? (
          <Alert tone="error" title="Could not load workers">
            {workersError}
            <Button variant="outline" size="sm" className="mt-2" onClick={refetchWorkers}>
              Retry
            </Button>
          </Alert>
        ) : null}
        {workersLoading && !workers ? <p className="text-xs text-stone-500">Loading workers…</p> : null}
        {!workersLoading && !workersError && !workers?.length ? (
          <p className="text-xs text-stone-500">No workers yet. Add one to tag labor expenses.</p>
        ) : null}
        {workers?.map((worker) => (
          <div
            key={worker.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 p-3"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-[11px] font-bold text-stone-600">
                {workerNameParts(worker).map((part) => Array.from(part)[0]).join("").toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="break-words text-xs font-semibold text-stone-800">{worker.name}</p>
                <p className="text-[11px] text-stone-500">
                  {worker.salary != null ? `${peso(worker.salary)} salary` : "No salary set"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Badge tone="stone">{worker.expenses_count ?? worker.expenses?.length ?? 0} tags</Badge>
              <Button
                variant="ghost"
                size="icon"
                title="Edit worker"
                aria-label={`Edit ${worker.name}`}
                onClick={() => setWorkerForm(worker)}
              >
                <Pencil size={15} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-red-600 hover:bg-red-50 hover:text-red-700"
                title="Delete worker"
                aria-label={`Delete ${worker.name}`}
                onClick={() => setWorkerToDelete(worker)}
              >
                <Trash size={15} />
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Production costs"
        title="Puhunan tracker"
        description="Track each crop in its own cycle so its puhunan, break-even, and harvest stay separate."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setCropOpen(true)}>
              <Sprout size={14} /> New crop
            </Button>
            <Button variant="outline" size="sm" onClick={() => setCycleOpen(true)}>
              <Leaf size={14} /> New cycle
            </Button>
            <Button size="sm" onClick={() => setExpenseOpen(true)} disabled={!selectedCycle}>
              <Plus size={14} /> Add expense
            </Button>
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load cycles">
          {error}
        </Alert>
      ) : null}

      {cycles && cycles.length === 0 ? (
        <EmptyState
          icon={<Wallet size={22} />}
          title="Start your first crop cycle"
          description="Add a crop type, then create a cycle to keep its expenses, harvest, and listings separate from your other crops."
          action={
            <Button onClick={() => setCycleOpen(true)}>
              <Plus size={15} /> Create crop cycle
            </Button>
          }
        />
      ) : null}

      {!selectedCycle && isManager ? workersCard : null}

      {(crops ?? []).length > 0 ? (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Crop details</CardTitle>
              <p className="mt-1 text-sm text-stone-500">
                Catalogue details for every crop type in your workspace. Select a crop to focus its
                cycles and expenses.
              </p>
            </div>
            <Badge tone="stone">
              {(crops ?? []).length} crop{(crops ?? []).length === 1 ? "" : "s"}
            </Badge>
          </CardHeader>
          <CardContent className="px-0 pb-0 pt-3">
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
                {(crops ?? []).map((crop) => {
                  const cycleCount = (cycles ?? []).filter(
                    (cycle) => cycle.crop_id === crop.id,
                  ).length;
                  return (
                    <TR key={crop.id}>
                      <TD>
                        <button
                          type="button"
                          onClick={() => focusCrop(crop.id)}
                          className="font-semibold text-brand-700 hover:underline"
                        >
                          {crop.crop_name}
                        </button>
                      </TD>
                      <TD>{crop.category_name ?? crop.category?.name ?? "—"}</TD>
                      <TD>{crop.scientific_name ?? "—"}</TD>
                      <TD>
                        <Badge tone="stone">{cropTypeLabel(crop.crop_type)}</Badge>
                      </TD>
                      <TD>
                        <Badge tone="emerald">{harvestModelLabel(crop.harvest_model)}</Badge>
                      </TD>
                      <TD className="text-right font-semibold text-stone-900">{cycleCount}</TD>
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>
          </CardContent>
        </Card>
      ) : null}

      {selectedCycle ? (
        <>
          <Card>
            <CardContent className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="grid w-full gap-4 sm:grid-cols-2 lg:max-w-2xl">
                <CropScopeSelect
                  crops={crops ?? []}
                  cycles={cycles ?? []}
                  value={cropId}
                  onChange={setCropId}
                />
                <Field label="Cycle in view">
                  <Select
                    value={selectedId ?? ""}
                    onChange={(event) => setSelectedId(Number(event.target.value))}
                  >
                    {cropCycles.length === 0 ? (
                      <option value="">No cycle for this crop</option>
                    ) : (
                      cropCycles.map((cycle) => (
                        <option key={cycle.id} value={cycle.id}>
                          {cycleOptionLabel(cycle)}
                        </option>
                      ))
                    )}
                  </Select>
                </Field>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="emerald" dot>
                  {cycleCropNamesLabel(selectedCycle)}
                </Badge>
                <Badge tone={cycleStatusTone(selectedCycle.status)} dot>
                  {cycleStatusLabel(selectedCycle.status)}
                </Badge>
                <Badge tone="stone">
                  <Calendar size={12} /> Planned cycle dates {dateLabel(selectedCycle.date_from)} –{" "}
                  {dateLabel(selectedCycle.date_to)}
                </Badge>
                {cycleCropQuantityLabels(selectedCycle).map((label, index) => (
                  <Badge tone="stone" key={`${selectedCycle.id}-${index}`}>
                    <Leaf size={12} /> {label}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total puhunan"
              value={peso(puhunan)}
              hint={`${expenses.length} recorded expense${expenses.length === 1 ? "" : "s"}`}
              icon={<Wallet size={17} />}
            />
            <StatCard
              label="Puhunan per kilo"
              value={`${peso(puhunanPerKg(selectedCycle))} / kg`}
              hint={`Based on ${kg(yieldKg)} expected or harvested`}
              icon={<Package size={17} />}
              tone="mango"
            />
            <StatCard
              label="Largest cost bucket"
              value={categories[0]?.label ?? "—"}
              hint={categories[0] ? peso(categories[0].value) : "Add an expense to see"}
              icon={<Wallet size={17} />}
              tone="violet"
            />
            <StatCard
              label="Worker salary commitment"
              value={peso(salaryCommitment)}
              hint={`${workers?.length ?? 0} worker${(workers?.length ?? 0) === 1 ? "" : "s"} on record`}
              icon={<Users size={17} />}
              tone="blue"
            />
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Crops in production</CardTitle>
                <p className="mt-1 text-sm text-stone-500">
                  Each crop has its own cycles, expenses, and harvest. Pick one to switch workspace.
                </p>
              </div>
              <Badge tone="emerald">{cropGroups.length} crop types</Badge>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {cropGroups.map((group) => {
                const active = currentCycle(group.cycles) ?? group.cycles[0];
                const invested = group.cycles.reduce(
                  (total, cycle) => total + cyclePuhunan(cycle),
                  0,
                );
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => focusCrop(group.id)}
                    className={`rounded-xl border p-4 text-left transition hover:border-brand-300 hover:shadow-sm ${
                      cropId === group.id
                        ? "border-brand-300 bg-brand-50/60"
                        : "border-stone-200 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                        <Sprout size={16} className="text-brand-700" /> {group.name}
                      </span>
                      <Badge tone="stone">
                        {group.cycles.length} cycle{group.cycles.length === 1 ? "" : "s"}
                      </Badge>
                    </div>
                    <p className="mt-2 text-xs text-stone-500">
                      {active
                        ? `Current cycle #${active.id} · ${cycleStatusLabel(active.status)}`
                        : "No cycle yet"}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-stone-900">{peso(invested)}</p>
                    <p className="text-[11px] text-stone-400">Total puhunan in this crop</p>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Expense log</CardTitle>
                  <p className="mt-1 text-sm text-stone-500">
                    Costs feed directly into break-even and true net profit.
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setExpenseOpen(true)}>
                  <Plus size={14} /> Add
                </Button>
              </CardHeader>
              <CardContent className="px-0 pb-0 pt-3">
                {expenses.length === 0 ? (
                  <div className="px-5 pb-5 sm:px-6">
                    <EmptyState
                      icon={<Wallet size={22} />}
                      title="No expenses recorded"
                      description="Add fertilizer, labor, hauling, and other costs to build an accurate puhunan."
                      action={
                        <Button size="sm" onClick={() => setExpenseOpen(true)}>
                          <Plus size={14} /> Add first expense
                        </Button>
                      }
                    />
                  </div>
                ) : (
                  <TableWrap>
                    <THead>
                      <TR>
                        <TH>Date</TH>
                        <TH>Stage</TH>
                        <TH>Category / supplier</TH>
                        <TH>Worker</TH>
                        <TH className="text-right">Amount</TH>
                        <TH />
                      </TR>
                    </THead>
                    <TBody>
                      {expenses.map((expense) => (
                        <TR key={expense.id}>
                          <TD className="whitespace-nowrap">
                            {dateLabel(expense.date ?? expense.expense_date)}
                          </TD>
                          <TD>
                            <Badge tone="stone">{stageLabel(expense.stage)}</Badge>
                          </TD>
                          <TD>
                            <span className="font-medium text-stone-800">
                              {expense.category ?? "Uncategorized"}
                            </span>
                            {expense.supplier_name ? (
                              <span className="mt-0.5 block text-[11px] text-stone-400">
                                {expense.supplier_name}
                              </span>
                            ) : null}
                          </TD>
                          <TD>
                            {expense.worker?.name ??
                              expense.items?.find((item) => item.worker)?.worker?.name ??
                              "—"}
                          </TD>
                          <TD className="text-right font-semibold text-stone-900">
                            {peso(expense.amount)}
                          </TD>
                          <TD className="text-right">
                            <DeleteExpenseButton
                              expense={expense}
                              onDeleted={() => {
                                toast({ title: "Expense removed", variant: "success" });
                                refetch();
                                if (isManager) refetchWorkers();
                              }}
                            />
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </TableWrap>
                )}
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Cost breakdown</CardTitle>
                </CardHeader>
                <CardContent>
                  <HorizontalBars data={categories} formatter={(value) => peso(value)} />
                </CardContent>
              </Card>

              {isManager ? workersCard : null}
            </div>
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Production timeline &amp; expense records</CardTitle>
                <p className="mt-1 text-sm text-stone-500">
                  Planning through harvest, with each expense broken into quantity × rate lines.
                </p>
              </div>
              <Badge tone="emerald">{stageLabel(selectedCycle.stage)}</Badge>
            </CardHeader>
            <CardContent className="space-y-5">
              <ProductionTimeline
                key={selectedCycle.id}
                cycle={selectedCycle}
                totals={stageTotals}
                canEdit={isManager}
                onSaved={refetch}
              />

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-400">
                  Expense line items
                </p>
                {expenses.length === 0 ? (
                  <p className="text-sm text-stone-500">
                    No expense records yet. Add one to see stage-by-stage details.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {expenses.map((expense) => (
                      <div
                        key={expense.id}
                        className="rounded-xl border border-stone-200 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="stone">{stageLabel(expense.stage)}</Badge>
                            <span className="text-xs font-medium text-stone-600">
                              {dateLabel(expense.date ?? expense.expense_date)}
                            </span>
                            <span className="text-xs text-stone-500">
                              {expense.supplier_name ?? "No supplier recorded"}
                            </span>
                          </div>
                          <span className="text-sm font-semibold text-stone-900">
                            {peso(expense.amount)}
                          </span>
                        </div>
                        {expense.notes ? (
                          <p className="mt-2 text-xs text-stone-500">{expense.notes}</p>
                        ) : null}
                        <div className="mt-3 space-y-1.5">
                          {(expense.items ?? []).map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2 text-xs"
                            >
                              <span className="font-medium text-stone-700">
                                {item.description ?? item.category ?? "Expense line"}
                              </span>
                              <span className="text-stone-500">
                                {num(item.qty)} × {peso(item.unit_price)}
                              </span>
                              <span className="font-semibold text-stone-900">
                                {peso(item.total_amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Cycle totals</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl bg-stone-50 p-4">
                <p className="text-xs font-medium text-stone-500">Direct expenses</p>
                <p className="mt-1 text-lg font-semibold text-stone-900">
                  {peso(totalExpenses(selectedCycle.expenses))}
                </p>
              </div>
              <div className="rounded-xl bg-stone-50 p-4">
                <p className="text-xs font-medium text-stone-500">Stored total puhunan</p>
                <p className="mt-1 text-lg font-semibold text-stone-900">
                  {peso(selectedCycle.total_puhunan)}
                </p>
              </div>
              <div className="rounded-xl bg-brand-50 p-4">
                <p className="text-xs font-medium text-brand-700">Effective puhunan used</p>
                <p className="mt-1 text-lg font-semibold text-brand-800">{peso(puhunan)}</p>
                <p className="mt-0.5 text-[11px] text-brand-700">
                  Expense log takes priority when available.
                </p>
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}

      <ExpenseModal
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        cycle={selectedCycle}
        workers={isManager ? workers ?? [] : []}
        onSaved={() => {
          setExpenseOpen(false);
          toast({ title: "Expense recorded", variant: "success" });
          refetch();
          if (isManager) refetchWorkers();
        }}
      />

      {isManager && workerForm ? (
        <WorkerModal
          worker={workerForm === "add" ? undefined : workerForm}
          onClose={() => setWorkerForm(null)}
          onSaved={(savedWorker) => {
            const editing = workerForm !== "add";
            setWorkerForm(null);
            setWorkers((current) => {
              const list = current ?? [];
              return editing
                ? list.map((worker) => worker.id === savedWorker.id ? { ...worker, ...savedWorker } : worker)
                : [...list, savedWorker];
            });
            toast({ title: editing ? "Worker updated" : "Worker added", variant: "success" });
            refetchWorkers();
            if (editing) refetch();
          }}
          onError={(message) => toast({ title: message, variant: "error" })}
        />
      ) : null}

      {isManager && workerToDelete ? (
        <DeleteWorkerModal
          worker={workerToDelete}
          onClose={() => setWorkerToDelete(null)}
          onDeleted={() => {
            setWorkers((current) => current?.filter((worker) => worker.id !== workerToDelete.id) ?? []);
            setWorkerToDelete(null);
            toast({ title: "Worker deleted", variant: "success" });
            refetchWorkers();
            refetch();
          }}
          onError={(message) => toast({ title: message, variant: "error" })}
        />
      ) : null}

      <CropModal
        open={cropOpen}
        onClose={() => setCropOpen(false)}
        categories={cropCategories ?? []}
        onSaved={handleCropSaved}
      />

      <CycleModal
        open={cycleOpen}
        onClose={() => setCycleOpen(false)}
        crops={crops ?? []}
        initialCropId={cropId === ALL_CROPS ? null : cropId}
        managerId={user?.id ?? 0}
        onCropCreated={handleCropSaved}
        onSaved={handleCycleSaved}
      />
    </div>
  );
}

function DeleteExpenseButton({
  expense,
  onDeleted,
}: {
  expense: Expense;
  onDeleted: () => void;
}) {
  const [loading, setLoading] = useState(false);

  async function handleDelete() {
    if (!window.confirm("Remove this expense? Break-even and profit will be recalculated.")) return;
    setLoading(true);
    try {
      await deleteExpense(expense.id);
      onDeleted();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      loading={loading}
      onClick={handleDelete}
      className="text-stone-400 hover:text-red-600"
      aria-label="Delete expense"
    >
      {!loading ? <Trash size={15} /> : null}
    </Button>
  );
}

interface ExpenseLine {
  category: string;
  description: string;
  qty: string;
  unitPrice: string;
  workerId: string;
}

function newExpenseLine(): ExpenseLine {
  return {
    category: EXPENSE_CATEGORIES[0],
    description: "",
    qty: "1",
    unitPrice: "",
    workerId: "",
  };
}

function ExpenseModal({
  open,
  onClose,
  cycle,
  workers,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  cycle: Cycle | null;
  workers: Worker[];
  onSaved: () => void;
}) {
  const [stage, setStage] = useState<string>(EXPENSE_STAGES[0].value);
  const [supplier, setSupplier] = useState("");
  const [date, setDate] = useState(todayInput());
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<ExpenseLine[]>([newExpenseLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStage(EXPENSE_STAGES[0].value);
      setSupplier("");
      setDate(todayInput());
      setNotes("");
      setLines([newExpenseLine()]);
      setError(null);
    }
  }, [open]);

  const total = lines.reduce(
    (sum, line) => sum + (Number(line.qty) || 0) * (Number(line.unitPrice) || 0),
    0,
  );

  function updateLine(index: number, patch: Partial<ExpenseLine>) {
    setLines((current) =>
      current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)),
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cycle) return;

    if (total <= 0) {
      setError("Add at least one line with a quantity and unit price.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await createExpense({
        cycle_id: cycle.id,
        stage,
        supplier_name: supplier.trim() || null,
        date: date || null,
        notes: notes.trim() || null,
        expense_date: date || null,
        category: lines[0]?.category,
        amount: Number(total.toFixed(2)),
        worker_id: lines[0]?.workerId ? Number(lines[0].workerId) : null,
        items: lines.map((line) => ({
          category: line.category,
          description: line.description.trim() || null,
          qty: Number(line.qty) || 0,
          unit_price: Number(line.unitPrice) || 0,
          total_amount: Number(((Number(line.qty) || 0) * (Number(line.unitPrice) || 0)).toFixed(2)),
          worker_id: line.workerId ? Number(line.workerId) : null,
          expense_date: date || null,
        })),
      });
      onSaved();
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
      title="Record an expense"
      description={cycle ? `Charged to ${cycle.crop?.crop_name ?? "this cycle"}.` : undefined}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="expense-form" loading={saving}>
            Save expense
          </Button>
        </>
      }
    >
      <form id="expense-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Production stage" required>
            <Select value={stage} onChange={(event) => setStage(event.target.value)}>
              {EXPENSE_STAGES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Expense date" required>
            <Input
              type="date"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
        </div>

        <Field label="Supplier / payee" hint="Optional.">
          <Input
            value={supplier}
            onChange={(event) => setSupplier(event.target.value)}
            placeholder="Sibugay Local Supplier"
          />
        </Field>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Line items</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setLines((current) => [...current, newExpenseLine()])}
            >
              <Plus size={14} /> Add line
            </Button>
          </div>

          <div className="space-y-3">
            {lines.map((line, index) => (
              <div key={index} className="space-y-3 rounded-xl border border-stone-200 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Category">
                    <Select
                      value={line.category}
                      onChange={(event) => updateLine(index, { category: event.target.value })}
                    >
                      {EXPENSE_CATEGORIES.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Description" hint="Optional.">
                    <Input
                      value={line.description}
                      onChange={(event) => updateLine(index, { description: event.target.value })}
                      placeholder="Medicine, bagging paper, hauling…"
                    />
                  </Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Qty">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.qty}
                      onChange={(event) => updateLine(index, { qty: event.target.value })}
                    />
                  </Field>
                  <Field label="Rate (₱)">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unitPrice}
                      onChange={(event) => updateLine(index, { unitPrice: event.target.value })}
                      placeholder="0.00"
                    />
                  </Field>
                  <Field label="Worker">
                    <Select
                      value={line.workerId}
                      onChange={(event) => updateLine(index, { workerId: event.target.value })}
                    >
                      <option value="">No worker</option>
                      {workers.map((worker) => (
                        <option key={worker.id} value={worker.id}>
                          {worker.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                {lines.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-stone-400 hover:text-red-600"
                    onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                  >
                    <Trash size={13} /> Remove line
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <Field label="Notes" hint="Optional context for this record.">
          <Input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="e.g. Interview figure, includes travel"
          />
        </Field>

        <div className="flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-brand-700">
            Total amount
          </span>
          <span className="text-lg font-semibold text-brand-900">{peso(total)}</span>
        </div>
      </form>
    </Modal>
  );
}

function workerNameParts(worker?: Worker): [string, string] {
  if (!worker) return ["", ""];
  if (worker.first_name != null) return [worker.first_name, worker.last_name ?? ""];

  const [first, ...rest] = worker.name.trim().split(/\s+/);
  return [first, rest.join(" ")];
}

function WorkerModal({
  worker,
  onClose,
  onSaved,
  onError,
}: {
  worker?: Worker;
  onClose: () => void;
  onSaved: (worker: Worker) => void;
  onError: (message: string) => void;
}) {
  const [initialFirstName, initialLastName] = workerNameParts(worker);
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [salary, setSalary] = useState(worker?.salary?.toString() ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const first = firstName.trim();
    const last = lastName.trim();
    if (!first || !last) {
      setError("First name and last name are required.");
      return;
    }
    if (Array.from(first).length > 100 || Array.from(last).length > 100) {
      setError("First name and last name must each be 100 characters or fewer.");
      return;
    }
    if (Array.from(`${first} ${last}`).length > 150) {
      setError("First and last name together may not exceed 150 characters.");
      return;
    }
    const amount = salary === "" ? null : Number(salary);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 99999999.99)) {
      setError("Enter a salary between ₱0 and ₱99,999,999.99.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = { first_name: first, last_name: last, salary: amount };
      onSaved(worker ? await updateWorker(worker.id, payload) : await createWorker(payload));
    } catch (reason: unknown) {
      const message = getErrorMessage(reason);
      setError(message);
      onError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => { if (!saving) onClose(); }}
      dismissible={!saving}
      title={worker ? "Edit worker" : "Add a worker"}
      description="Workers are optional. Use them to tag labor expenses."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="worker-form" loading={saving}>
            {worker ? "Save Changes" : "Add worker"}
          </Button>
        </>
      }
    >
      <form id="worker-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" required>
            <Input
              required
              autoComplete="given-name"
              disabled={saving}
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
            />
          </Field>
          <Field label="Last name" required>
            <Input
              required
              autoComplete="family-name"
              disabled={saving}
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Salary (₱)" hint="Optional reference amount.">
          <Input
            type="number"
            min="0"
            max="99999999.99"
            step="0.01"
            disabled={saving}
            value={salary}
            onChange={(event) => setSalary(event.target.value)}
            placeholder="12000.00"
          />
        </Field>
      </form>
    </Modal>
  );
}

function DeleteWorkerModal({
  worker,
  onClose,
  onDeleted,
  onError,
}: {
  worker: Worker;
  onClose: () => void;
  onDeleted: () => void;
  onError: (message: string) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteWorker(worker.id);
      onDeleted();
    } catch (reason: unknown) {
      const message = getErrorMessage(reason);
      setError(message);
      onError(message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => { if (!deleting) onClose(); }}
      dismissible={!deleting}
      title="Delete worker"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={deleting}>Cancel</Button>
          <Button variant="danger" onClick={handleDelete} loading={deleting}>Delete Worker</Button>
        </>
      }
    >
      <p className="mb-2 break-words text-sm font-semibold text-stone-900">{worker.name}</p>
      <p className="text-sm text-stone-600">
        Are you sure you want to delete this worker? Existing expense records will be retained, but their association with this worker will be removed. This action cannot be undone.
      </p>
      {error ? <div className="mt-3"><Alert tone="error">{error}</Alert></div> : null}
    </Modal>
  );
}

function CropModal({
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
  const [harvestModel, setHarvestModel] = useState<HarvestModel>("periodic_harvest");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setCategoryId("");
      setScientificName("");
      setCropType("other");
      setHarvestModel("periodic_harvest");
      setError(null);
    }
  }, [open]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cropNameValue = name.trim();
    if (!cropNameValue) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await createCrop({
          crop_name: cropNameValue,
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
      title="New crop"
      description="Add any harvestable produce — fruit, vegetables, grains, or herbs — then create a cycle for it."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="crop-form" loading={saving} disabled={!name.trim()}>
            Add crop
          </Button>
        </>
      }
    >
      <form id="crop-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field
          label="Crop name"
          required
          hint="Use a name you'll recognise, such as Mango Tree, Banana, or Cassava."
        >
          <Input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Banana"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" hint="Optional — group similar produce together.">
            <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">No category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Scientific name" hint="Optional — e.g. Mangifera indica.">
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
              onChange={(event) => setHarvestModel(event.target.value as HarvestModel)}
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

const CYCLE_DATE_ORDER_ERROR = "Planned cycle end date must be on or after the planned cycle start date.";

function localDateInput(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function calendarDay(value: string): number | null {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) return null;
  return timestamp / 86_400_000;
}

function CycleModal({
  open,
  onClose,
  crops,
  initialCropId,
  managerId,
  onCropCreated,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  crops: Crop[];
  initialCropId: number | null;
  managerId: number;
  onCropCreated: (crop: Crop) => void;
  onSaved: (cycle: Cycle) => void;
}) {
  const [cropRows, setCropRows] = useState<Array<{ cropId: string; quantity: string }>>([]);
  const [newCropName, setNewCropName] = useState("");
  const [creatingCrop, setCreatingCrop] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);
  const [totalPuhunan, setTotalPuhunan] = useState("");
  const [startingDate, setStartingDate] = useState(localDateInput);
  const [endDate, setEndDate] = useState("");
  const [endDateCleared, setEndDateCleared] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCropRows([
        {
          cropId: initialCropId ? String(initialCropId) : crops[0] ? String(crops[0].id) : "",
          quantity: "",
        },
      ]);
      setNewCropName("");
      setCropError(null);
      setTotalPuhunan("");
      setStartingDate(localDateInput());
      setEndDate("");
      setEndDateCleared(false);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCropId]);

  const startDay = calendarDay(startingDate);
  const endDay = calendarDay(endDate);
  const datesReversed = startDay !== null && endDay !== null && endDay < startDay;
  const lengthDays = startDay !== null && endDay !== null && !datesReversed ? endDay - startDay + 1 : null;
  const cropIds = cropRows.map((row) => row.cropId);
  const cropsValid = cropIds.length > 0 && new Set(cropIds).size === cropIds.length
    && cropIds.every((id) => crops.some((crop) => String(crop.id) === id));
  const quantitiesValid = cropRows.every(({ quantity }) => {
    const value = Number(quantity);
    return Number.isSafeInteger(value) && value >= 0;
  });
  const puhunanValid = Number.isFinite(Number(totalPuhunan)) && Number(totalPuhunan) >= 0;
  const canSubmit = lengthDays !== null && cropsValid && quantitiesValid && puhunanValid && !creatingCrop;
  const endDateError = datesReversed || endDateCleared ? CYCLE_DATE_ORDER_ERROR
    : endDate && endDay === null ? "Enter a valid planned cycle end date." : undefined;

  function changeStartDate(value: string) {
    const day = calendarDay(value);
    setStartingDate(value);
    if (day !== null && endDay !== null && endDay < day) {
      setEndDate("");
      setEndDateCleared(true);
    }
  }

  function updateCropRow(index: number, patch: { cropId?: string; quantity?: string }) {
    setCropRows((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  async function handleCreateCrop() {
    const name = newCropName.trim();
    if (!name) return;
    setCreatingCrop(true);
    setCropError(null);
    try {
      const created = await createCrop({ crop_name: name });
      onCropCreated(created);
      setCropRows((rows) => {
        const emptyIndex = rows.findIndex((row) => !row.cropId);
        if (emptyIndex === -1) {
          return [...rows, { cropId: String(created.id), quantity: "" }];
        }
        return rows.map((row, index) =>
          index === emptyIndex ? { ...row, cropId: String(created.id) } : row,
        );
      });
      setNewCropName("");
    } catch (reason: unknown) {
      setCropError(getErrorMessage(reason));
    } finally {
      setCreatingCrop(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !canSubmit || !event.currentTarget.reportValidity()) return;
    setSaving(true);
    setError(null);

    const crops = cropRows.map((row) => ({
      crop_id: Number(row.cropId),
      quantity: row.quantity ? Number(row.quantity) : null,
    }));
    const totalQuantity = crops.reduce((total, row) => total + (row.quantity ?? 0), 0);

    try {
      const cycle = await createCycle({
        crop_id: crops[0].crop_id,
        farmer_id: managerId,
        // Legacy consumers still read tree_count; keep it as the cycle total.
        tree_count: totalQuantity > 0 ? totalQuantity : null,
        crops,
        total_puhunan: totalPuhunan ? Number(totalPuhunan) : null,
        status: "planning",
        starting_date: startingDate,
        end_date: endDate,
      });
      onSaved(cycle);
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
      title="New production cycle"
      description="Group one or more crops under a single cycle; each keeps its own tree/plant count."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="cycle-form"
            loading={saving}
            disabled={!canSubmit}
          >
            Create cycle
          </Button>
        </>
      }
    >
      <form id="cycle-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field
          label="Crops in this cycle"
          required
          hint="Pick one or more crops, then set each tree/plant count."
        >
          <div className="space-y-2">
            {cropRows.map((row, index) => (
              <div
                key={index}
                className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_120px_auto] sm:items-end"
              >
                <Select
                  required
                  value={row.cropId}
                  onChange={(event) => updateCropRow(index, { cropId: event.target.value })}
                  aria-label={`Crop ${index + 1}`}
                >
                  <option value="">Select a crop</option>
                  {crops.map((crop) => (
                    <option
                      key={crop.id}
                      value={crop.id}
                      disabled={cropRows.some(
                        (other, otherIndex) =>
                          otherIndex !== index && other.cropId === String(crop.id),
                      )}
                    >
                      {crop.crop_name}
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  min="0"
                  value={row.quantity}
                  onChange={(event) => updateCropRow(index, { quantity: event.target.value })}
                  placeholder="Quantity"
                  aria-label={`Quantity for crop ${index + 1}`}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setCropRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index))
                  }
                  disabled={cropRows.length === 1}
                  aria-label={`Remove crop ${index + 1}`}
                >
                  <Trash size={14} />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              onClick={() => setCropRows((rows) => [...rows, { cropId: "", quantity: "" }])}
              disabled={cropRows.length >= crops.length}
            >
              <Plus size={14} /> Add another crop
            </Button>
          </div>
        </Field>
        <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
            Add another crop type
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input
              value={newCropName}
              onChange={(event) => setNewCropName(event.target.value)}
              placeholder="e.g. Banana"
              aria-label="New crop name"
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleCreateCrop}
              loading={creatingCrop}
              disabled={!newCropName.trim()}
            >
              <Sprout size={14} /> Add crop
            </Button>
          </div>
          {cropError ? <p className="mt-2 text-xs text-red-600">{cropError}</p> : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starting puhunan (₱)" hint="Optional — expenses will override.">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={totalPuhunan}
              onChange={(event) => setTotalPuhunan(event.target.value)}
              placeholder="30500.00"
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Planned cycle start" required
            error={startingDate && startDay === null ? "Enter a valid planned cycle start date." : undefined}>
            <Input
              type="date"
              required
              min="1000-01-01"
              max="9999-12-31"
              aria-label="Planned cycle start"
              value={startingDate}
              onChange={(event) => changeStartDate(event.target.value)}
            />
          </Field>
          <Field label="Planned cycle end" required>
            <Input
              type="date"
              required
              min={startDay === null ? "1000-01-01" : startingDate}
              max="9999-12-31"
              aria-label="Planned cycle end"
              aria-invalid={Boolean(endDateError)}
              aria-describedby={endDateError ? "cycle-end-date-error" : undefined}
              value={endDate}
              onChange={(event) => {
                setEndDate(event.target.value);
                setEndDateCleared(false);
              }}
            />
            {endDateError ? <p id="cycle-end-date-error" role="alert" className="text-xs font-medium text-red-600">{endDateError}</p> : null}
          </Field>
        </div>
        {lengthDays != null ? <p className="text-sm text-stone-500">Planned cycle length {lengthDays} days</p> : null}
      </form>
    </Modal>
  );
}
