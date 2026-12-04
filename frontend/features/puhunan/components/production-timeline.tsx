"use client";

import { useState } from "react";
import { getErrorMessage } from "@/shared/api/client";
import { updateProductionStage, type StageChange } from "@/shared/api/resources";
import { CYCLE_STAGES } from "@/shared/constants";
import { peso } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";
import type { Cycle, ProductionStage } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { LinkButton } from "@/shared/ui/link-button";
import { Modal } from "@/shared/ui/modal";
import { CheckCircle } from "@/shared/ui/icons";

type Stage = (typeof CYCLE_STAGES)[number];
type Edit = {
  stage: Stage;
  action: StageChange["action"];
  record?: ProductionStage;
  suggestedStart: string;
};

const ACTION_LABELS = {
  start: "Start Stage",
  schedule: "Edit Schedule",
  complete: "Mark as Completed",
  correct: "Correct Dates",
};

const STATUS_BADGES = {
  not_started: { label: "Not Started", tone: "stone" },
  in_progress: { label: "In Progress", tone: "blue" },
  overdue: { label: "Overdue", tone: "amber" },
  completed: { label: "Completed", tone: "emerald" },
} as const;

const calendarLabel = new Intl.DateTimeFormat("en-PH", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

const manilaDate = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function displayDate(value?: string | null): string {
  return value ? calendarLabel.format(new Date(`${value}T00:00:00Z`)) : "—";
}

function today() {
  const parts = manilaDate.formatToParts(new Date());
  return ["year", "month", "day"]
    .map((part) => parts.find(({ type }) => type === part)?.value)
    .join("-");
}

function varianceLabel(days: number) {
  if (days === 0) return "On schedule";
  const count = Math.abs(days);
  return `${count} ${count === 1 ? "day" : "days"} ${days < 0 ? "ahead of" : "behind"} schedule`;
}

export function defaultActiveStage(cycle: Cycle): string {
  const records = new Map(cycle.production_stages?.map((record) => [record.stage, record]));
  const inProgress = CYCLE_STAGES.find((stage) => {
    const rec = records.get(stage.value);
    return rec && !rec.actual_end_date;
  });
  if (inProgress) return inProgress.value;

  const firstUnstarted = CYCLE_STAGES.find((stage) => !records.has(stage.value));
  if (firstUnstarted) return firstUnstarted.value;

  return CYCLE_STAGES[CYCLE_STAGES.length - 1].value;
}

export function ProductionTimeline({
  cycle,
  totals,
  canEdit,
  branchId,
  activeStage,
  onSelectStage,
  onSaved,
}: {
  cycle: Cycle;
  totals: { label: string; value: number }[];
  canEdit: boolean;
  branchId?: number;
  activeStage?: string;
  onSelectStage?: (stage: string) => void;
  onSaved: () => void;
}) {
  const [internalStage, setInternalStage] = useState<string>(() => defaultActiveStage(cycle));
  const [edit, setEdit] = useState<Edit | null>(null);

  const selectedStageValue = activeStage ?? internalStage;
  const selectStage = (value: string) => {
    if (onSelectStage) onSelectStage(value);
    else setInternalStage(value);
  };

  const businessToday = today();
  const legacyPosition = CYCLE_STAGES.findIndex((stage) => stage.value === cycle.stage);
  const cycleStart = (cycle.starting_date ?? cycle.date_from)?.slice(0, 10);
  const harvestLogged = Boolean(cycle.stocks?.length);
  const records = new Map(cycle.production_stages?.map((record) => [record.stage, record]));
  const effectiveBranchId = branchId ?? cycle.branch_id ?? undefined;
  const harvestHref = effectiveBranchId ? `/harvest?branch_id=${effectiveBranchId}` : "/harvest";

  const selectedIndex = Math.max(
    0,
    CYCLE_STAGES.findIndex((stage) => stage.value === selectedStageValue),
  );
  const stage = CYCLE_STAGES[selectedIndex];
  const record = records.get(stage.value);
  const preceding = CYCLE_STAGES[selectedIndex - 1];
  const previous = preceding ? records.get(preceding.value) : undefined;
  const harvest = stage.value === "harvest";
  const mayOverlap = stage.value === "maintenance";
  const unfinished = CYCLE_STAGES.slice(0, selectedIndex).find((earlier) => {
    const prior = records.get(earlier.value);
    return prior && !prior.actual_end_date && !(mayOverlap && earlier.value === "bagging");
  });
  const missingPredecessor = preceding && !previous && selectedIndex > legacyPosition;
  const startBlocked = unfinished
    ? `Complete ${unfinished.label} first.`
    : missingPredecessor
      ? `${mayOverlap ? "Start" : "Complete"} ${preceding.label} first.`
      : null;
  const suggestedStart =
    previous?.actual_end_date ??
    (mayOverlap ? previous?.start_date : undefined) ??
    (selectedIndex === 0 && cycleStart && cycleStart <= businessToday ? cycleStart : businessToday);
  const status = STATUS_BADGES[record?.status ?? "not_started"];
  const open = (action: Edit["action"]) => setEdit({ stage, action, record, suggestedStart });
  const estimated = record?.estimated_duration_days;
  const actual = record?.actual_duration_days;
  const variance = record?.schedule_variance_days;
  const stageExpense = totals.find((item) => item.label === stage.value)?.value ?? 0;

  return (
    <div className="space-y-5">
      {/* Horizontal Status Stepper */}
      <div className="overflow-x-auto pb-1">
        <ol className="flex min-w-[600px] items-start justify-between px-2 pt-2">
          {CYCLE_STAGES.map((item, index) => {
            const itemRecord = records.get(item.value);
            const itemStatus = itemRecord?.status ?? "not_started";
            const isCompleted = itemStatus === "completed";
            const isInProgress = itemStatus === "in_progress";
            const isOverdue = itemStatus === "overdue";
            const isSelected = item.value === stage.value;
            const isLast = index === CYCLE_STAGES.length - 1;
            const itemExpense = totals.find((t) => t.label === item.value)?.value ?? 0;

            return (
              <li key={item.value} className="relative flex flex-1 flex-col items-center text-center">
                {/* Connector line to next stage */}
                {!isLast ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute left-[calc(50%+24px)] right-[calc(-50%+24px)] top-5 border-t-2",
                      isCompleted
                        ? "border-solid border-brand-600"
                        : "border-dashed border-stone-300",
                    )}
                  />
                ) : null}

                <button
                  type="button"
                  onClick={() => selectStage(item.value)}
                  className="group relative z-10 flex flex-col items-center focus:outline-none"
                  aria-current={isSelected ? "step" : undefined}
                >
                  <span
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-full border-2 text-xs font-bold transition",
                      isCompleted
                        ? "border-brand-600 bg-brand-600 text-white"
                        : isOverdue
                          ? "border-amber-500 bg-amber-50 text-amber-800"
                          : isInProgress
                            ? "border-brand-600 bg-brand-50 text-brand-800"
                            : "border-stone-300 bg-white text-stone-500 group-hover:border-brand-400 group-hover:text-brand-700",
                      isSelected && "ring-4 ring-brand-600/20",
                    )}
                  >
                    {isCompleted ? <CheckCircle size={18} /> : index + 1}
                  </span>

                  <span
                    className={cn(
                      "mt-2 max-w-[104px] text-xs font-semibold leading-tight",
                      isSelected
                        ? "text-brand-800"
                        : isCompleted || isInProgress
                          ? "text-stone-900"
                          : "text-stone-500 group-hover:text-stone-800",
                    )}
                  >
                    {item.label}
                  </span>

                  <span className="mt-0.5 text-[10px] font-medium text-stone-400">
                    {itemExpense > 0 ? peso(itemExpense) : STATUS_BADGES[itemStatus].label}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Selected Stage Details & Actions */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-stone-900">
              Stage {selectedIndex + 1}: {stage.label}
            </h3>
            <Badge tone={status.tone} dot>
              {status.label}
            </Badge>
          </div>

          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              {!record ? (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={Boolean(startBlocked)}
                    onClick={() => open("start")}
                  >
                    {ACTION_LABELS.start}
                  </Button>
                  {startBlocked ? (
                    <span className="text-xs text-stone-500">{startBlocked}</span>
                  ) : null}
                </>
              ) : record.actual_end_date ? (
                <Button size="sm" variant="secondary" onClick={() => open("correct")}>
                  {ACTION_LABELS.correct}
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="secondary" onClick={() => open("schedule")}>
                    {ACTION_LABELS.schedule}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => open("complete")}
                    disabled={harvest && !harvestLogged}
                  >
                    {ACTION_LABELS.complete}
                  </Button>
                  {harvest && !harvestLogged ? (
                    <LinkButton size="sm" variant="secondary" href={harvestHref}>
                      Record Harvest
                    </LinkButton>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
              Actual start
            </dt>
            <dd className="mt-0.5 font-medium text-stone-800">{displayDate(record?.start_date)}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
              Est. duration
            </dt>
            <dd className="mt-0.5 font-medium text-stone-800">
              {estimated == null ? "—" : `${estimated} days`}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
              Expected end
            </dt>
            <dd className="mt-0.5 font-medium text-stone-800">
              {displayDate(record?.expected_end_date)}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
              {harvest ? "Actual harvest" : "Actual end"}
            </dt>
            <dd className="mt-0.5 font-medium text-stone-800">
              {displayDate(record?.actual_end_date)}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
              {variance != null ? "Schedule variance" : "Actual duration"}
            </dt>
            <dd className="mt-0.5 font-medium text-stone-800">
              {variance != null
                ? varianceLabel(variance)
                : actual == null
                  ? "—"
                  : `${actual} days`}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
              Stage expenses
            </dt>
            <dd className="mt-0.5 font-semibold text-brand-700">{peso(stageExpense)}</dd>
          </div>
        </dl>
      </div>

      {edit ? (
        <StageDialog cycleId={cycle.id} edit={edit} close={() => setEdit(null)} onSaved={onSaved} />
      ) : null}
    </div>
  );
}

function StageDialog({
  cycleId,
  edit,
  close,
  onSaved,
}: {
  cycleId: number;
  edit: Edit;
  close: () => void;
  onSaved: () => void;
}) {
  const { action, record, stage, suggestedStart } = edit;
  const [start, setStart] = useState(record?.start_date ?? suggestedStart);
  const [duration, setDuration] = useState(record?.estimated_duration_days.toString() ?? "");
  const [actual, setActual] = useState(record?.actual_end_date ?? today());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editsSchedule = action !== "complete";
  const editsActual = action === "complete" || action === "correct";
  const estimatedDays = Number(duration);
  const validDuration =
    Number.isInteger(estimatedDays) && estimatedDays >= 1 && estimatedDays <= 3652059;
  const expected =
    start && validDuration
      ? new Date(Date.parse(`${start}T00:00:00Z`) + (estimatedDays - 1) * 86_400_000)
      : null;
  const expectedLabel =
    expected && expected.getUTCFullYear() <= 9999
      ? calendarLabel.format(expected)
      : displayDate(editsSchedule ? null : record?.expected_end_date);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const schedule = { start_date: start, estimated_duration_days: estimatedDays };
    const change: StageChange =
      action === "complete"
        ? { action, actual_end_date: actual }
        : action === "correct"
          ? { action, ...schedule, actual_end_date: actual }
          : { action, ...schedule };
    setSaving(true);
    setError(null);
    try {
      await updateProductionStage(cycleId, stage.value, change);
      onSaved();
      close();
    } catch (reason) {
      setError(getErrorMessage(reason));
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) close();
      }}
      dismissible={!saving}
      title={`${ACTION_LABELS[action]} · ${stage.label}`}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="production-stage-form" disabled={saving}>
            {saving ? "Saving…" : action === "complete" ? "Confirm Completion" : "Save"}
          </Button>
        </>
      }
    >
      <form id="production-stage-form" onSubmit={save} className="space-y-4">
        {error ? (
          <Alert tone="error" title="Could not save stage">
            {error}
          </Alert>
        ) : null}
        {action === "complete" && stage.value === "harvest" ? (
          <p className="text-sm text-stone-600">
            Confirm the date the final harvest for this cycle was finished.
          </p>
        ) : null}
        {editsSchedule ? (
          <>
            <Field label="Start Date" required>
              <Input
                type="date"
                required
                min="1000-01-01"
                max={today()}
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            </Field>
            <Field label="Estimated Duration (days)" required>
              <Input
                type="number"
                required
                min={1}
                step={1}
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
              />
            </Field>
          </>
        ) : null}
        <div className="text-sm text-stone-600">
          Expected End Date <strong>{expectedLabel}</strong>
        </div>
        {editsActual ? (
          <Field label="Actual End Date" required>
            <Input
              type="date"
              required
              min={start}
              max={today()}
              value={actual}
              onChange={(event) => setActual(event.target.value)}
            />
          </Field>
        ) : null}
      </form>
    </Modal>
  );
}