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
  deleteWorker,
  listCrops,
  listWorkers,
  updateWorker,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Cycle, Expense, Worker } from "@/shared/types";
import { EXPENSE_CATEGORIES } from "@/shared/constants";
import {
  cyclePuhunan,
  cycleYield,
  groupSum,
  puhunanPerKg,
  totalExpenses,
} from "@/shared/lib/finance";
import { addDaysInput, dateLabel, kg, peso, todayInput } from "@/shared/lib/format";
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
  Pencil,
  Plus,
  Trash,
  Users,
  Wallet,
} from "@/shared/ui/icons";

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
  const { data: crops } = useAsync(() => listCrops(), []);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [workerForm, setWorkerForm] = useState<Worker | "add" | null>(null);
  const [workerToDelete, setWorkerToDelete] = useState<Worker | null>(null);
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
        (b.expense_date ?? "").localeCompare(a.expense_date ?? ""),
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

      {!selectedCycle && isManager ? workersCard : null}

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
                        <TH>Category</TH>
                        <TH>Worker</TH>
                        <TH className="text-right">Amount</TH>
                        <TH />
                      </TR>
                    </THead>
                    <TBody>
                      {expenses.map((expense) => (
                        <TR key={expense.id}>
                          <TD className="whitespace-nowrap">{dateLabel(expense.expense_date)}</TD>
                          <TD>
                            <span className="font-medium text-stone-800">
                              {expense.category ?? "Uncategorized"}
                            </span>
                          </TD>
                          <TD>{expense.worker?.name ?? "—"}</TD>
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
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayInput());
  const [workerId, setWorkerId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCategory(EXPENSE_CATEGORIES[0]);
      setAmount("");
      setDate(todayInput());
      setWorkerId("");
      setError(null);
    }
  }, [open]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cycle) return;
    setSaving(true);
    setError(null);
    try {
      await createExpense({
        cycle_id: cycle.id,
        category,
        amount: Number(amount),
        expense_date: date || null,
        worker_id: workerId ? Number(workerId) : null,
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
        <Field label="Category" required>
          <Select value={category} onChange={(event) => setCategory(event.target.value)}>
            {EXPENSE_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (₱)" required>
            <Input
              type="number"
              min="0"
              step="0.01"
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
            />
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
        <Field label="Worker" hint="Optional — tag labor costs to a worker.">
          <Select value={workerId} onChange={(event) => setWorkerId(event.target.value)}>
            <option value="">No specific worker</option>
            {workers.map((worker) => (
              <option key={worker.id} value={worker.id}>
                {worker.name}
              </option>
            ))}
          </Select>
        </Field>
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
  const [dateFrom, setDateFrom] = useState(todayInput());
  const [dateTo, setDateTo] = useState(addDaysInput(120));
  const [status, setStatus] = useState("ongoing");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCropId(crops[0] ? String(crops[0].id) : "");
      setTreeCount("");
      setTotalPuhunan("");
      setDateFrom(todayInput());
      setDateTo(addDaysInput(120));
      setStatus("ongoing");
      setError(null);
    }
  }, [open, crops]);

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
        date_from: dateFrom || null,
        date_to: dateTo || null,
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
          <Field label="Date from" required>
            <Input
              type="date"
              required
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </Field>
          <Field label="Date to" required>
            <Input
              type="date"
              required
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </Field>
        </div>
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
