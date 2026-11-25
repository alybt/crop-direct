"use client";

import { ALL_CYCLES, type CycleSelection } from "@/shared/lib/cycle-scope";
import {
  cropName,
  currentCycle,
  cycleOptionLabel,
  cycleStatusLabel,
  groupCyclesByCrop,
} from "@/shared/lib/cycles";
import type { Cycle } from "@/shared/types";
import { dateLabel } from "@/shared/lib/format";
import { Badge } from "@/shared/ui/badge";
import { EmptyState } from "@/shared/ui/empty-state";
import { Field, Select } from "@/shared/ui/input";
import { Calendar } from "@/shared/ui/icons";

export function CycleSelector({
  cycles,
  selection,
  onSelect,
}: {
  cycles: Cycle[];
  selection: CycleSelection;
  onSelect: (value: CycleSelection) => void;
}) {
  const active = currentCycle(cycles);
  const selected =
    selection === null || selection === ALL_CYCLES
      ? null
      : (cycles.find((cycle) => cycle.id === selection) ?? null);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="w-full sm:max-w-md">
        <Field
          label="Cycle scope"
          hint={
            selection === null
              ? "Nothing is projected until a cycle is selected."
              : selection === ALL_CYCLES
                ? "All cycle-linked marketplace data is visible."
                : "Every figure below follows this cycle."
          }
        >
          <Select
            value={selection === null ? "" : String(selection)}
            onChange={(event) => {
              const value = event.target.value;
              onSelect(value === ALL_CYCLES ? ALL_CYCLES : value === "" ? null : Number(value));
            }}
            aria-label="Select production cycle"
          >
            <option value="">
              {active
                ? "No cycle (hide projections)"
                : cycles.length > 0
                  ? "No active cycle — select one"
                  : "No cycles available"}
            </option>
            {cycles.length > 0 ? (
              <option value={ALL_CYCLES}>All cycles ({cycles.length})</option>
            ) : null}
            {groupCyclesByCrop(cycles).map((group) => (
              <optgroup key={group.id} label={group.name}>
                {group.cycles.map((cycle) => (
                  <option key={cycle.id} value={cycle.id}>
                    #{cycle.id} · {cycleStatusLabel(cycle.status)}
                    {active?.id === cycle.id ? " (active)" : ""}
                    {` · ${dateLabel(cycle.date_from ?? cycle.starting_date)}`}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2 pb-0.5 text-xs text-stone-500">
        <Badge
          tone={selection === null ? "stone" : selection === ALL_CYCLES ? "blue" : "emerald"}
          dot
        >
          {selection === null
            ? "No projection"
            : selection === ALL_CYCLES
              ? "All cycles"
              : "Selected cycle"}
        </Badge>
        {selected ? (
          <span>
            {cropName(selected)} · {cycleStatusLabel(selected.status)} · #{selected.id}
          </span>
        ) : active ? (
          <span>Active: {cycleOptionLabel(active)}</span>
        ) : (
          <span>No ongoing cycle recorded</span>
        )}
      </div>
    </div>
  );
}

export function CycleRequired() {
  return (
    <EmptyState
      icon={<Calendar size={22} />}
      title="No active cycle to display"
      description="There is no ongoing production cycle right now. Choose a cycle above, or open All cycles to review historical data."
    />
  );
}
