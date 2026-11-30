"use client";

import { useState } from "react";
import { getErrorMessage } from "@/shared/api/client";
import { updateProductionStage, type StageChange } from "@/shared/api/resources";
import { CYCLE_STAGES } from "@/shared/constants";
import { peso } from "@/shared/lib/format";
import type { Cycle, ProductionStage } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { LinkButton } from "@/shared/ui/link-button";
import { Modal } from "@/shared/ui/modal";

type Stage = (typeof CYCLE_STAGES)[number];
type Edit = { stage: Stage; action: StageChange["action"]; record?: ProductionStage; suggestedStart: string };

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
  timeZone: "UTC", month: "short", day: "numeric", year: "numeric",
});

const manilaDate = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
});

function displayDate(value?: string | null): string {
  return value ? calendarLabel.format(new Date(`${value}T00:00:00Z`)) : "—";
}

function today() {
  const parts = manilaDate.formatToParts(new Date());
  return ["year", "month", "day"].map((part) => parts.find(({ type }) => type === part)?.value).join("-");
}

function varianceLabel(days: number) {
  if (days === 0) return "On schedule";
  const count = Math.abs(days);
  return `${count} ${count === 1 ? "day" : "days"} ${days < 0 ? "ahead of" : "behind"} schedule`;
}

export function ProductionTimeline({
  cycle, totals, canEdit, onSaved,
}: {
  cycle: Cycle;
  totals: { label: string; value: number }[];
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [edit, setEdit] = useState<Edit | null>(null);
  const businessToday = today();
  const legacyPosition = CYCLE_STAGES.findIndex((stage) => stage.value === cycle.stage);
  const cycleStart = (cycle.starting_date ?? cycle.date_from)?.slice(0, 10);
  const harvestLogged = Boolean(cycle.stocks?.length);
  const records = new Map(cycle.production_stages?.map((record) => [record.stage, record]));

  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {CYCLE_STAGES.map((stage, index) => {
          const record = records.get(stage.value);
          const preceding = CYCLE_STAGES[index - 1];
          const previous = preceding ? records.get(preceding.value) : undefined;
          const harvest = stage.value === "harvest";
          const mayOverlap = stage.value === "maintenance";
          const unfinished = CYCLE_STAGES.slice(0, index).find((earlier) => {
            const prior = records.get(earlier.value);
            return prior && !prior.actual_end_date && !(mayOverlap && earlier.value === "bagging");
          });
          const missingPredecessor = preceding && !previous && index > legacyPosition;
          const startBlocked = unfinished ? `Complete ${unfinished.label} first.`
            : missingPredecessor ? `${mayOverlap ? "Start" : "Complete"} ${preceding.label} first.` : null;
          const suggestedStart = previous?.actual_end_date ?? (mayOverlap ? previous?.start_date : undefined)
            ?? (index === 0 && cycleStart && cycleStart <= businessToday ? cycleStart : businessToday);
          const status = STATUS_BADGES[record?.status ?? "not_started"];
          const open = (action: Edit["action"]) => setEdit({ stage, action, record, suggestedStart });
          const estimated = record?.estimated_duration_days;
          const actual = record?.actual_duration_days;
          const variance = record?.schedule_variance_days;

          return (
            <section key={stage.value} className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-stone-800">{stage.label}</h3>
                <Badge tone={status.tone}>{status.label}</Badge>
              </div>
              <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs text-stone-600">
                <dt>Actual Start Date</dt><dd>{displayDate(record?.start_date)}</dd>
                <dt>Estimated Duration</dt><dd>{estimated == null ? "—" : `${estimated} days`}</dd>
                <dt>Expected End Date</dt><dd>{displayDate(record?.expected_end_date)}</dd>
                <dt>{harvest ? "Actual Harvest Completion" : "Actual End Date"}</dt><dd>{displayDate(record?.actual_end_date)}</dd>
                <dt>Actual Duration</dt><dd>{actual == null ? "—" : `${actual} days`}</dd>
                {variance != null ? <><dt>Schedule Variance</dt><dd>{varianceLabel(variance)}</dd></> : null}
                <dt>Expenses</dt><dd className="font-semibold text-brand-700">{peso(totals.find((item) => item.label === stage.value)?.value ?? 0)}</dd>
              </dl>
              {canEdit ? (
                <div className="flex flex-wrap gap-2">
                  {!record ? (
                    <Button size="sm" variant="secondary" disabled={Boolean(startBlocked)} onClick={() => open("start")}>
                      {ACTION_LABELS.start}
                    </Button>
                  ) : record.actual_end_date ? (
                    <Button size="sm" variant="secondary" onClick={() => open("correct")}>{ACTION_LABELS.correct}</Button>
                  ) : (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => open("schedule")}>{ACTION_LABELS.schedule}</Button>
                      <Button size="sm" onClick={() => open("complete")} disabled={harvest && !harvestLogged}>
                        {ACTION_LABELS.complete}
                      </Button>
                      {harvest && !harvestLogged ? <LinkButton size="sm" variant="secondary" href="/harvest">Record Harvest</LinkButton> : null}
                    </>
                  )}
                  {!record && startBlocked ? (
                    <p className="self-center text-xs text-stone-500">{startBlocked}</p>
                  ) : null}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
      {edit ? (
        <StageDialog cycleId={cycle.id} edit={edit} close={() => setEdit(null)} onSaved={onSaved} />
      ) : null}
    </>
  );
}

function StageDialog({ cycleId, edit, close, onSaved }: {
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
  const validDuration = Number.isInteger(estimatedDays) && estimatedDays >= 1 && estimatedDays <= 3652059;
  const expected = start && validDuration
    ? new Date(Date.parse(`${start}T00:00:00Z`) + (estimatedDays - 1) * 86_400_000)
    : null;
  const expectedLabel = expected && expected.getUTCFullYear() <= 9999
    ? calendarLabel.format(expected)
    : displayDate(editsSchedule ? null : record?.expected_end_date);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const schedule = { start_date: start, estimated_duration_days: estimatedDays };
    const change: StageChange = action === "complete" ? { action, actual_end_date: actual }
      : action === "correct" ? { action, ...schedule, actual_end_date: actual }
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
    <Modal open onClose={() => { if (!saving) close(); }} dismissible={!saving}
      title={`${ACTION_LABELS[action]} · ${stage.label}`}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving}>Cancel</Button>
          <Button type="submit" form="production-stage-form" disabled={saving}>
            {saving ? "Saving…" : action === "complete" ? "Confirm Completion" : "Save"}
          </Button>
        </>
      }
    >
      <form id="production-stage-form" onSubmit={save} className="space-y-4">
        {error ? <Alert tone="error" title="Could not save stage">{error}</Alert> : null}
        {action === "complete" && stage.value === "harvest" ? (
          <p className="text-sm text-stone-600">Confirm the date the final harvest for this cycle was finished.</p>
        ) : null}
        {editsSchedule ? (
          <>
            <Field label="Start Date" required>
              <Input type="date" required min="1000-01-01" max={today()} value={start} onChange={(event) => setStart(event.target.value)} />
            </Field>
            <Field label="Estimated Duration (days)" required>
              <Input type="number" required min={1} step={1} value={duration} onChange={(event) => setDuration(event.target.value)} />
            </Field>
          </>
        ) : null}
        <div className="text-sm text-stone-600">Expected End Date <strong>{expectedLabel}</strong></div>
        {editsActual ? (
          <Field label="Actual End Date" required>
            <Input type="date" required min={start} max={today()} value={actual} onChange={(event) => setActual(event.target.value)} />
          </Field>
        ) : null}
      </form>
    </Modal>
  );
}
