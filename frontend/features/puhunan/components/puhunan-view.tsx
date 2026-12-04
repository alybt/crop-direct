"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useBranchWorkspace } from "@/shared/hooks/use-branch-workspace";
import { useAsync } from "@/shared/hooks/use-async";
import { loadFullCycles } from "@/shared/api/aggregate";
import {
  createExpense,
  createWorker,
  deleteExpense,
  deleteWorker,
  listCrops,
  listWorkers,
  updateWorker,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Crop, Cycle, Expense, Worker } from "@/shared/types";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STAGES,
  stageLabel,
} from "@/shared/constants";
import {
  cyclePuhunan,
  cycleYield,
  groupSum,
  puhunanPerKg,
  totalExpenses,
} from "@/shared/lib/finance";
import { dateLabel, kg, num, peso, todayInput } from "@/shared/lib/format";
import { defaultActiveStage, ProductionTimeline } from "./production-timeline";
import {
  cropName,
  cycleCropNamesLabel,
  currentCycle,
} from "@/shared/lib/cycles";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { PersonalNameFields } from "@/shared/ui/personal-name-fields";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { LinkButton } from "@/shared/ui/link-button";
import { CycleFormModal } from "@/shared/ui/cycle-form-modal";
import {
  ALL_CROPS,
  cyclesForCrop,
  type CropSelection,
} from "@/shared/ui/crop-scope-select";
import { HorizontalBars } from "@/shared/ui/charts";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  ChevronDown,
  Leaf,
  Package,
  Pencil,
  Plus,
  Sprout,
  Trash,
  Users,
  Wallet,
} from "@/shared/ui/icons";

export function PuhunanView() {
  const { user, isManager: sellerMode, isStaff } = useAuth();
  const branchId = useBranchWorkspace();
  const isManager = sellerMode || Boolean(branchId);
  const { toast } = useToast();

  const {
    data: cycles,
    loading,
    error,
    refetch,
  } = useAsync<Cycle[]>(
    () => (user ? loadFullCycles(user.id, branchId) : Promise.resolve([])),
    [user?.id, branchId],
  );
  const {
    data: workers,
    setData: setWorkers,
    loading: workersLoading,
    error: workersError,
    refetch: refetchWorkers,
  } = useAsync<Worker[]>(
    () => (isManager ? listWorkers({ branch_id: branchId }) : Promise.resolve([])),
    [user?.id, isManager, branchId],
  );
  const { data: crops } = useAsync<Crop[]>(() => listCrops(), []);

  const [cropId, setCropId] = useState<CropSelection>(ALL_CROPS);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activeStage, setActiveStage] = useState<string>("planning");
  const [showAllStageRecords, setShowAllStageRecords] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [workerForm, setWorkerForm] = useState<Worker | "add" | null>(null);
  const [workerToDelete, setWorkerToDelete] = useState<Worker | null>(null);
  const [cycleOpen, setCycleOpen] = useState(false);
  const [cycleEditOpen, setCycleEditOpen] = useState(false);

  const availableCycles = useMemo(() => cyclesForCrop(cycles ?? [], cropId), [cycles, cropId]);
  const cycleSignature = availableCycles
    .map((cycle) => cycle.id)
    .sort()
    .join(",");

  useEffect(() => {
    if (availableCycles.length === 0) {
      setSelectedId(null);
      return;
    }
    const preferred = currentCycle(availableCycles) ?? availableCycles[0];
    setSelectedId((current) =>
      availableCycles.some((cycle) => cycle.id === current) ? current : preferred.id,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycleSignature]);

  const selectedCycle = useMemo(
    () => availableCycles.find((cycle) => cycle.id === selectedId) ?? null,
    [availableCycles, selectedId],
  );

  useEffect(() => {
    if (!selectedCycle) return;
    setActiveStage(defaultActiveStage(selectedCycle));
    setShowAllStageRecords(false);
  }, [selectedCycle?.id]);

  function handleCycleSaved(cycle: Cycle) {
    const editing = (cycles ?? []).some((item) => item.id === cycle.id);
    if (cyclesForCrop([cycle], cropId).length === 0) setCropId(cycle.crop_id);
    setSelectedId(cycle.id);
    setCycleOpen(false);
    setCycleEditOpen(false);
    void refetch();
    toast({
      title: editing ? "Cycle updated" : "Cycle created",
      description: editing
        ? `${cropName(cycle)} cycle details were saved.`
        : `${cropName(cycle)} is ready for expenses.`,
      variant: "success",
    });
  }

  const expenses = useMemo(
    () =>
      [...(selectedCycle?.expenses ?? [])].sort((a, b) =>
        (b.date ?? b.expense_date ?? "").localeCompare(
          a.date ?? a.expense_date ?? "",
        ),
      ),
    [selectedCycle],
  );

  const timelineExpenses = useMemo(() => {
    if (showAllStageRecords) return expenses;
    return expenses.filter((expense) => expense.stage === activeStage);
  }, [expenses, activeStage, showAllStageRecords]);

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
          <p className="mt-1 text-sm text-stone-500">
            Optional labor reference for expenses.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-label="Add worker"
          title="Add worker"
          onClick={() => setWorkerForm("add")}
        >
          <Plus size={14} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {workersError ? (
          <Alert tone="error" title="Could not load workers">
            {workersError}
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={refetchWorkers}
            >
              Retry
            </Button>
          </Alert>
        ) : null}
        {workersLoading && !workers ? (
          <p className="text-xs text-stone-500">Loading workers…</p>
        ) : null}
        {!workersLoading && !workersError && !workers?.length ? (
          <p className="text-xs text-stone-500">
            No workers yet. Add one to tag labor expenses.
          </p>
        ) : null}
        {workers?.map((worker) => (
          <div
            key={worker.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 p-3"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-[11px] font-bold text-stone-600">
                {workerNameParts(worker)
                  .map((part) => Array.from(part)[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="break-words text-xs font-semibold text-stone-800">
                  {worker.name}
                </p>
                <p className="text-[11px] text-stone-500">
                  {worker.salary != null
                    ? `${peso(worker.salary)} salary`
                    : "No salary set"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Badge tone="stone">
                {worker.expenses_count ?? worker.expenses?.length ?? 0} tags
              </Badge>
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
        actions={
          <>
            {cycles?.length && crops?.length ? (
              <div className="relative w-full sm:w-44">
                <Select
                  id="puhunan-crop-filter"
                  className="h-8 rounded-lg py-0 text-[11px] font-medium text-stone-600"
                  value={cropId === ALL_CROPS ? ALL_CROPS : String(cropId)}
                  onChange={(event) => {
                    const value = event.target.value;
                    setCropId(value === ALL_CROPS ? ALL_CROPS : Number(value));
                  }}
                  aria-label="Filter by crop workspace"
                >
                  <option value={ALL_CROPS}>All crops ({crops.length})</option>
                  {crops.map((crop) => (
                    <option key={crop.id} value={crop.id}>
                      {crop.crop_name ?? `Crop #${crop.id}`}
                    </option>
                  ))}
                </Select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500"
                  size={14}
                />
              </div>
            ) : null}
            {cycles?.length ? (
              <div className="relative w-full sm:w-52">
                <Select
                  id="puhunan-cycle-filter"
                  className="h-8 rounded-lg py-0 text-[11px] font-medium text-stone-600"
                  value={selectedId == null ? "" : String(selectedId)}
                  onChange={(event) =>
                    setSelectedId(Number(event.target.value))
                  }
                  aria-label="Filter by cycle"
                >
                  {availableCycles.map((cycle) => (
                    <option key={cycle.id} value={cycle.id}>
                      Cycle #{cycle.id} · {cycleCropNamesLabel(cycle)}
                    </option>
                  ))}
                </Select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500"
                  size={14}
                />
              </div>
            ) : null}
            {selectedCycle && isManager ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCycleEditOpen(true)}
              >
                <Pencil size={14} /> Edit cycle
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCycleOpen(true)}
              disabled={!crops?.length}
            >
              <Leaf size={14} /> New cycle
            </Button>
            <Button
              size="sm"
              onClick={() => setExpenseOpen(true)}
              disabled={!selectedCycle}
            >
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
          description={
            crops?.length
              ? "Select a crop from the crop library and create a cycle to track expenses, stages, harvest, and profit."
              : "No crops are available in the crop library yet. Ask an administrator to add crops before starting a cycle."
          }
          action={
            crops?.length ? (
              <Button onClick={() => setCycleOpen(true)}>
                <Plus size={15} /> Create crop cycle
              </Button>
            ) : isStaff ? (
              <LinkButton href="/admin/crops">
                <Sprout size={15} /> Open crop library
              </LinkButton>
            ) : undefined
          }
        />
      ) : null}

      {!selectedCycle && isManager ? workersCard : null}

      {selectedCycle ? (
        <>
          {/* Production Timeline & Stage Expense Records (Top) */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Production timeline &amp; expense records</CardTitle>
                <p className="mt-1 text-sm text-stone-500">
                  Track each stage from planning through harvest and inspect its expense records
                  below.
                </p>
              </div>
              <Badge tone="emerald" dot>
                {stageLabel(selectedCycle.stage)}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-5">
              <ProductionTimeline
                key={selectedCycle.id}
                cycle={selectedCycle}
                totals={stageTotals}
                canEdit={isManager}
                branchId={branchId}
                activeStage={activeStage}
                onSelectStage={(nextStage) => {
                  setActiveStage(nextStage);
                  setShowAllStageRecords(false);
                }}
                onSaved={refetch}
              />

              <div className="border-t border-stone-100 pt-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                    {showAllStageRecords
                      ? `All expense records (${expenses.length})`
                      : `${stageLabel(activeStage)} expense records (${timelineExpenses.length})`}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant={showAllStageRecords ? "outline" : "secondary"}
                      size="sm"
                      onClick={() => setShowAllStageRecords(false)}
                    >
                      {stageLabel(activeStage)}
                    </Button>
                    <Button
                      type="button"
                      variant={showAllStageRecords ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => setShowAllStageRecords(true)}
                    >
                      All stages ({expenses.length})
                    </Button>
                  </div>
                </div>

                {timelineExpenses.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50/60 px-4 py-3 text-sm text-stone-500">
                    {showAllStageRecords
                      ? "No expense records yet. Add an expense to see stage-by-stage details."
                      : `No expenses recorded under ${stageLabel(activeStage)} yet.`}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {timelineExpenses.map((expense) => (
                      <div
                        key={expense.id}
                        className="rounded-xl border border-stone-200 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="stone">
                              {stageLabel(expense.stage)}
                            </Badge>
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
                          <p className="mt-2 text-xs text-stone-500">
                            {expense.notes}
                          </p>
                        ) : null}
                        <div className="mt-3 space-y-1.5">
                          {(expense.items ?? []).map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2 text-xs"
                            >
                              <span className="font-medium text-stone-700">
                                {item.description ??
                                  item.category ??
                                  "Expense line"}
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
              hint={
                categories[0]
                  ? peso(categories[0].value)
                  : "Add an expense to see"
              }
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

          <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Expense log</CardTitle>
                  <p className="mt-1 text-sm text-stone-500">
                    Costs feed directly into break-even and true net profit.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setExpenseOpen(true)}
                >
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
                            <Badge tone="stone">
                              {stageLabel(expense.stage)}
                            </Badge>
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
                              expense.items?.find((item) => item.worker)?.worker
                                ?.name ??
                              "—"}
                          </TD>
                          <TD className="text-right font-semibold text-stone-900">
                            {peso(expense.amount)}
                          </TD>
                          <TD className="text-right">
                            <DeleteExpenseButton
                              expense={expense}
                              onDeleted={() => {
                                toast({
                                  title: "Expense removed",
                                  variant: "success",
                                });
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
                  <HorizontalBars
                    data={categories}
                    formatter={(value) => peso(value)}
                  />
                </CardContent>
              </Card>

              {isManager ? workersCard : null}
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Cycle totals</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl bg-stone-50 p-4">
                <p className="text-xs font-medium text-stone-500">
                  Direct expenses
                </p>
                <p className="mt-1 text-lg font-semibold text-stone-900">
                  {peso(totalExpenses(selectedCycle.expenses))}
                </p>
              </div>
              <div className="rounded-xl bg-stone-50 p-4">
                <p className="text-xs font-medium text-stone-500">
                  Stored total puhunan
                </p>
                <p className="mt-1 text-lg font-semibold text-stone-900">
                  {peso(selectedCycle.total_puhunan)}
                </p>
              </div>
              <div className="rounded-xl bg-brand-50 p-4">
                <p className="text-xs font-medium text-brand-700">
                  Effective puhunan used
                </p>
                <p className="mt-1 text-lg font-semibold text-brand-800">
                  {peso(puhunan)}
                </p>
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
        defaultStage={activeStage}
        workers={isManager ? (workers ?? []) : []}
        onSaved={() => {
          setExpenseOpen(false);
          toast({ title: "Expense recorded", variant: "success" });
          refetch();
          if (isManager) refetchWorkers();
        }}
      />

      {isManager && workerForm ? (
        <WorkerModal
          branchId={branchId}
          worker={workerForm === "add" ? undefined : workerForm}
          onClose={() => setWorkerForm(null)}
          onSaved={(savedWorker) => {
            const editing = workerForm !== "add";
            setWorkerForm(null);
            setWorkers((current) => {
              const list = current ?? [];
              return editing
                ? list.map((worker) =>
                    worker.id === savedWorker.id
                      ? { ...worker, ...savedWorker }
                      : worker,
                  )
                : [...list, savedWorker];
            });
            toast({
              title: editing ? "Worker updated" : "Worker added",
              variant: "success",
            });
            refetchWorkers();
            if (editing) refetch();
          }}
          onError={(message) => toast({ title: message, variant: "error" })}
        />
      ) : null}

      {isManager && workerToDelete ? (
        <DeleteWorkerModal
          branchId={branchId}
          worker={workerToDelete}
          onClose={() => setWorkerToDelete(null)}
          onDeleted={() => {
            setWorkers(
              (current) =>
                current?.filter((worker) => worker.id !== workerToDelete.id) ??
                [],
            );
            setWorkerToDelete(null);
            toast({ title: "Worker deleted", variant: "success" });
            refetchWorkers();
            refetch();
          }}
          onError={(message) => toast({ title: message, variant: "error" })}
        />
      ) : null}

      <CycleFormModal
        open={cycleOpen}
        onClose={() => setCycleOpen(false)}
        crops={crops ?? []}
        initialCropId={cropId === ALL_CROPS ? selectedCycle?.crop_id ?? null : cropId}
        managerId={user?.id ?? 0}
        branchId={branchId}
        onSaved={handleCycleSaved}
      />
      {selectedCycle ? (
        <CycleFormModal
          open={cycleEditOpen}
          onClose={() => setCycleEditOpen(false)}
          crops={crops ?? []}
          initialCropId={selectedCycle.crop_id}
          managerId={selectedCycle.farmer_id}
          branchId={selectedCycle.branch_id ?? branchId}
          cycle={selectedCycle}
          onSaved={handleCycleSaved}
        />
      ) : null}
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
    if (
      !window.confirm(
        "Remove this expense? Break-even and profit will be recalculated.",
      )
    )
      return;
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
  defaultStage,
  workers,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  cycle: Cycle | null;
  defaultStage?: string;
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
      const validDefault = EXPENSE_STAGES.some((item) => item.value === defaultStage)
        ? (defaultStage as string)
        : EXPENSE_STAGES[0].value;
      setStage(validDefault);
      setSupplier("");
      setDate(todayInput());
      setNotes("");
      setLines([newExpenseLine()]);
      setError(null);
    }
  }, [open, defaultStage]);

  const total = lines.reduce(
    (sum, line) =>
      sum + (Number(line.qty) || 0) * (Number(line.unitPrice) || 0),
    0,
  );

  function updateLine(index: number, patch: Partial<ExpenseLine>) {
    setLines((current) =>
      current.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line,
      ),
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
          total_amount: Number(
            ((Number(line.qty) || 0) * (Number(line.unitPrice) || 0)).toFixed(
              2,
            ),
          ),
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
      description={
        cycle
          ? `Charged to ${cycle.crop?.crop_name ?? "this cycle"}.`
          : undefined
      }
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
            <Select
              value={stage}
              onChange={(event) => setStage(event.target.value)}
            >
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
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Line items
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                setLines((current) => [...current, newExpenseLine()])
              }
            >
              <Plus size={14} /> Add line
            </Button>
          </div>

          <div className="space-y-3">
            {lines.map((line, index) => (
              <div
                key={index}
                className="space-y-3 rounded-xl border border-stone-200 p-3"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Category">
                    <Select
                      value={line.category}
                      onChange={(event) =>
                        updateLine(index, { category: event.target.value })
                      }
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
                      onChange={(event) =>
                        updateLine(index, { description: event.target.value })
                      }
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
                      onChange={(event) =>
                        updateLine(index, { qty: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Rate (₱)">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unitPrice}
                      onChange={(event) =>
                        updateLine(index, { unitPrice: event.target.value })
                      }
                      placeholder="0.00"
                    />
                  </Field>
                  <Field label="Worker">
                    <Select
                      value={line.workerId}
                      onChange={(event) =>
                        updateLine(index, { workerId: event.target.value })
                      }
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
                    onClick={() =>
                      setLines((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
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
          <span className="text-lg font-semibold text-brand-900">
            {peso(total)}
          </span>
        </div>
      </form>
    </Modal>
  );
}

function workerNameParts(worker?: Worker): [string, string, string] {
  if (!worker) return ["", "", ""];
  if (worker.first_name != null) {
    return [worker.first_name, worker.middle_name ?? "", worker.last_name ?? ""];
  }

  const [first, ...rest] = worker.name.trim().split(/\s+/);
  return [first, "", rest.join(" ")];
}

function WorkerModal({
  branchId,
  worker,
  onClose,
  onSaved,
  onError,
}: {
  branchId?: number;
  worker?: Worker;
  onClose: () => void;
  onSaved: (worker: Worker) => void;
  onError: (message: string) => void;
}) {
  const [initialFirstName, initialMiddleName, initialLastName] = workerNameParts(worker);
  const [firstName, setFirstName] = useState(initialFirstName);
  const [middleName, setMiddleName] = useState(initialMiddleName);
  const [lastName, setLastName] = useState(initialLastName);
  const [salary, setSalary] = useState(worker?.salary?.toString() ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const first = firstName.trim();
    const middle = middleName.trim();
    const last = lastName.trim();
    if (!first || !last) {
      setError("First name and last name are required.");
      return;
    }
    if ([first, middle, last].some((part) => Array.from(part).length > 100)) {
      setError("Each name field must be 100 characters or fewer.");
      return;
    }
    const fullName = [first, middle, last].filter(Boolean).join(" ").replace(/\s+/gu, " ");
    if (Array.from(fullName).length > 150) {
      setError("The full name may not exceed 150 characters.");
      return;
    }
    const amount = salary === "" ? null : Number(salary);
    if (
      amount !== null &&
      (!Number.isFinite(amount) || amount < 0 || amount > 99999999.99)
    ) {
      setError("Enter a salary between ₱0 and ₱99,999,999.99.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        first_name: first,
        middle_name: middle || null,
        last_name: last,
        salary: amount,
      };
      onSaved(
        worker
          ? await updateWorker(worker.id, { ...payload, branch_id: branchId })
          : await createWorker({ ...payload, branch_id: branchId }),
      );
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
      onClose={() => {
        if (!saving) onClose();
      }}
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
        <PersonalNameFields
          firstName={firstName}
          middleName={middleName}
          lastName={lastName}
          setFirstName={setFirstName}
          setMiddleName={setMiddleName}
          setLastName={setLastName}
          disabled={saving}
        />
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
  branchId,
  worker,
  onClose,
  onDeleted,
  onError,
}: {
  branchId?: number;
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
      await deleteWorker(worker.id, branchId);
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
      onClose={() => {
        if (!deleting) onClose();
      }}
      dismissible={!deleting}
      title="Delete worker"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDelete} loading={deleting}>
            Delete Worker
          </Button>
        </>
      }
    >
      <p className="mb-2 break-words text-sm font-semibold text-stone-900">
        {worker.name}
      </p>
      <p className="text-sm text-stone-600">
        Are you sure you want to delete this worker? Existing expense records
        will be retained, but their association with this worker will be
        removed. This action cannot be undone.
      </p>
      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}
    </Modal>
  );
}