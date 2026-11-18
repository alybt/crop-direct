"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { loadFullCycles } from "@/shared/api/aggregate";
import {
  createCycle,
  createExpense,
  createWorker,
  deleteExpense,
  listCrops,
  listWorkers,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Cycle, Expense, Worker } from "@/shared/types";
import {
  CYCLE_STAGES,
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
import { addDaysInput, dateLabel, kg, num, peso, todayInput } from "@/shared/lib/format";
import { cycleStatusLabel, cycleStatusTone } from "@/shared/lib/cycles";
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
  Plus,
  Trash,
  Users,
  Wallet,
} from "@/shared/ui/icons";

export function PuhunanView() {
  const { user } = useAuth();
  const { toast } = useToast();

  const {
    data: cycles,
    loading,
    error,
    refetch,
  } = useAsync<Cycle[]>(() => (user ? loadFullCycles(user.id) : Promise.resolve([])), [user?.id]);
  const { data: workers, refetch: refetchWorkers } = useAsync<Worker[]>(() => listWorkers(), []);
  const { data: crops } = useAsync(() => listCrops(), []);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [workerOpen, setWorkerOpen] = useState(false);
  const [cycleOpen, setCycleOpen] = useState(false);

  useEffect(() => {
    if (cycles && cycles.length > 0) {
      const exists = cycles.some((cycle) => cycle.id === selectedId);
      if (!exists) setSelectedId(cycles[0].id);
    }
  }, [cycles, selectedId]);

  const selectedCycle = useMemo(
    () => cycles?.find((cycle) => cycle.id === selectedId) ?? null,
    [cycles, selectedId],
  );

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
    (expense) => stageLabel(expense.stage),
    (expense) => Number(expense.amount) || 0,
  );
  const salaryCommitment = (workers ?? []).reduce(
    (total, worker) => total + (Number(worker.salary) || 0),
    0,
  );

  if (loading && !cycles) {
    return <PageLoading label="Loading puhunan records…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Production costs"
        title="Puhunan tracker"
        description="Record every cost per cycle so your break-even price reflects the real investment — not a rough estimate."
        actions={
          <>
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
          title="Start your first production cycle"
          description="A cycle groups your expenses, harvest, and listings for one mango season. Create one to begin tracking puhunan."
          action={
            <Button onClick={() => setCycleOpen(true)}>
              <Plus size={15} /> Create production cycle
            </Button>
          }
        />
      ) : null}

      {selectedCycle ? (
        <>
          <Card>
            <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="w-full sm:max-w-sm">
                <Field label="Active cycle">
                  <Select
                    value={selectedId ?? ""}
                    onChange={(event) => setSelectedId(Number(event.target.value))}
                  >
                    {(cycles ?? []).map((cycle) => (
                      <option key={cycle.id} value={cycle.id}>
                        {cycle.crop?.crop_name ?? "Mango cycle"} · {dateLabel(cycle.date_from)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={cycleStatusTone(selectedCycle.status)} dot>
                  {cycleStatusLabel(selectedCycle.status)}
                </Badge>
                <Badge tone="stone">
                  <Calendar size={12} /> {dateLabel(selectedCycle.date_from)} –{" "}
                  {dateLabel(selectedCycle.date_to)}
                </Badge>
                {selectedCycle.tree_count ? (
                  <Badge tone="stone">
                    <Leaf size={12} /> {selectedCycle.tree_count} trees
                  </Badge>
                ) : null}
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

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Workers</CardTitle>
                    <p className="mt-1 text-sm text-stone-500">Optional labor reference for expenses.</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setWorkerOpen(true)}>
                    <Plus size={14} />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {(workers ?? []).length === 0 ? (
                    <p className="text-xs text-stone-400">
                      No workers yet. Add one to tag labor expenses.
                    </p>
                  ) : (
                    (workers ?? []).map((worker) => (
                      <div
                        key={worker.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 p-3"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-stone-100 text-[11px] font-bold text-stone-600">
                            {worker.name
                              .split(" ")
                              .slice(0, 2)
                              .map((part) => part[0])
                              .join("")}
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-stone-800">{worker.name}</p>
                            <p className="text-[11px] text-stone-400">
                              {worker.salary ? `${peso(worker.salary)} salary` : "No salary set"}
                            </p>
                          </div>
                        </div>
                        <Badge tone="stone">{worker.expenses?.length ?? 0} tags</Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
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
              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {CYCLE_STAGES.map((stage) => {
                  const total = stageTotals.find((entry) => entry.label === stage.label)?.value ?? 0;
                  const active = selectedCycle.stage === stage.value;

                  return (
                    <div
                      key={stage.value}
                      className={`rounded-xl border p-3 ${
                        active
                          ? "border-brand-300 bg-brand-50"
                          : "border-stone-200 bg-stone-50"
                      }`}
                    >
                      <p className="text-xs font-semibold text-stone-800">{stage.label}</p>
                      <p className="mt-1 text-[11px] leading-4 text-stone-500">{stage.detail}</p>
                      <p className="mt-2 text-xs font-semibold text-brand-700">{peso(total)}</p>
                    </div>
                  );
                })}
              </div>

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
        workers={workers ?? []}
        onSaved={() => {
          setExpenseOpen(false);
          toast({ title: "Expense recorded", variant: "success" });
          refetch();
        }}
      />

      <WorkerModal
        open={workerOpen}
        onClose={() => setWorkerOpen(false)}
        onSaved={() => {
          setWorkerOpen(false);
          toast({ title: "Worker added", variant: "success" });
          refetchWorkers();
        }}
      />

      <CycleModal
        open={cycleOpen}
        onClose={() => setCycleOpen(false)}
        crops={crops ?? []}
        managerId={user?.id ?? 0}
        onSaved={(cycle) => {
          setCycleOpen(false);
          setSelectedId(cycle.id);
          toast({ title: "Production cycle created", variant: "success" });
          refetch();
        }}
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

function WorkerModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [salary, setSalary] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setSalary("");
      setError(null);
    }
  }, [open]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createWorker({ name: name.trim(), salary: salary ? Number(salary) : null });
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
      title="Add a worker"
      description="Workers are optional. Use them to tag labor expenses."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="worker-form" loading={saving}>
            Add worker
          </Button>
        </>
      }
    >
      <form id="worker-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Full name" required>
          <Input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Danilo Ramos"
          />
        </Field>
        <Field label="Salary (₱)" hint="Optional reference amount.">
          <Input
            type="number"
            min="0"
            step="0.01"
            value={salary}
            onChange={(event) => setSalary(event.target.value)}
            placeholder="12000.00"
          />
        </Field>
      </form>
    </Modal>
  );
}

function CycleModal({
  open,
  onClose,
  crops,
  managerId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  crops: { id: number; crop_name: string }[];
  managerId: number;
  onSaved: (cycle: Cycle) => void;
}) {
  const [cropId, setCropId] = useState("");
  const [treeCount, setTreeCount] = useState("");
  const [totalPuhunan, setTotalPuhunan] = useState("");
  const [startingDate, setStartingDate] = useState(todayInput());
  const [endDate, setEndDate] = useState(addDaysInput(105));
  const [stage, setStage] = useState<string>(CYCLE_STAGES[0].value);
  const [status, setStatus] = useState("ongoing");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCropId(crops[0] ? String(crops[0].id) : "");
      setTreeCount("");
      setTotalPuhunan("");
      setStartingDate(todayInput());
      setEndDate(addDaysInput(105));
      setStage(CYCLE_STAGES[0].value);
      setStatus("ongoing");
      setError(null);
    }
  }, [open, crops]);

  const lengthDays =
    startingDate && endDate
      ? Math.max(0, Math.round((new Date(endDate).getTime() - new Date(startingDate).getTime()) / 86_400_000))
      : null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const cycle = await createCycle({
        crop_id: Number(cropId),
        farmer_id: managerId,
        tree_count: treeCount ? Number(treeCount) : null,
        total_puhunan: totalPuhunan ? Number(totalPuhunan) : null,
        status,
        stage,
        length_days: lengthDays,
        starting_date: startingDate || null,
        end_date: endDate || null,
        date_from: startingDate || null,
        date_to: endDate || null,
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
      description="Group one mango season's expenses, harvest, and listings."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="cycle-form" loading={saving}>
            Create cycle
          </Button>
        </>
      }
    >
      <form id="cycle-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Crop" required>
          <Select
            required
            value={cropId}
            onChange={(event) => setCropId(event.target.value)}
          >
            <option value="">Select a crop</option>
            {crops.map((crop) => (
              <option key={crop.id} value={crop.id}>
                {crop.crop_name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tree count" hint="Optional">
            <Input
              type="number"
              min="1"
              value={treeCount}
              onChange={(event) => setTreeCount(event.target.value)}
              placeholder="80"
            />
          </Field>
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
          <Field label="Starting date" required>
            <Input
              type="date"
              required
              value={startingDate}
              onChange={(event) => setStartingDate(event.target.value)}
            />
          </Field>
          <Field label="End date" required>
            <Input
              type="date"
              required
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Production stage" hint={`Planned cycle length: ${lengthDays ?? 0} days`}>
          <Select value={stage} onChange={(event) => setStage(event.target.value)}>
            {CYCLE_STAGES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label} — {item.detail}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="planning">Planning</option>
            <option value="ongoing">Ongoing</option>
            <option value="harvested">Harvested</option>
            <option value="ended">Ended</option>
            <option value="archived">Archived</option>
          </Select>
        </Field>
      </form>
    </Modal>
  );
}
