import type { Cycle } from "@/shared/types";
import { CYCLE_STATUS_LABELS, CYCLE_STATUS_TONES } from "@/shared/constants";
import { dateLabel, titleCase } from "@/shared/lib/format";

export type CycleStatusTone = "emerald" | "amber" | "stone" | "red" | "blue" | "violet";

const DAY_MS = 24 * 60 * 60 * 1000;

function dateValue(value?: string | null): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * The database historically mixed "active" / "completed" with newer labels.
 * Normalise those values so every screen shows the same cycle vocabulary.
 */
export function cycleStatusKey(status?: string | null): string {
  const value = (status ?? "").trim().toLowerCase();
  if (!value) return "ongoing";
  if (value === "active" || value === "in progress" || value === "in_progress") return "ongoing";
  if (value === "complete" || value === "completed" || value === "finished") return "ended";
  return value;
}

export function cycleStatusLabel(status?: string | null): string {
  const key = cycleStatusKey(status);
  return CYCLE_STATUS_LABELS[key] ?? titleCase(status);
}

export function cycleStatusTone(status?: string | null): CycleStatusTone {
  return CYCLE_STATUS_TONES[cycleStatusKey(status)] ?? "stone";
}

export function cycleSeasonYear(cycle: Cycle): number | null {
  const value = dateValue(cycle.date_from) ?? dateValue(cycle.date_to);
  return value === null ? null : new Date(value).getFullYear();
}

export function cycleSeasonLabel(year: number | null, cycles: Cycle[] = []): string {
  if (year === null) return "No season yet";
  const crops = [
    ...new Set(
      cycles
        .filter((cycle) => cycleSeasonYear(cycle) === year)
        .map(cropName)
        .filter((name) => name !== "Unassigned crop"),
    ),
  ];
  const crop = crops.length === 1 ? crops[0] : crops.length > 1 ? "Mixed crops" : "Crop";
  return `${crop} · ${year} season`;
}

/** Crop name used consistently across cycle dropdowns and portfolio cards. */
export function cropName(cycle: Cycle): string {
  return cycle.crop?.crop_name ?? "Unassigned crop";
}

export interface CropCycleGroup {
  id: number;
  name: string;
  cycles: Cycle[];
}

/** Group cycles by crop so separate crop types can be tracked side by side. */
export function groupCyclesByCrop(cycles: Cycle[]): CropCycleGroup[] {
  const groups = new Map<number, CropCycleGroup>();
  for (const cycle of cycles) {
    const id = cycle.crop_id;
    const group = groups.get(id) ?? { id, name: cropName(cycle), cycles: [] };
    group.cycles.push(cycle);
    groups.set(id, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      cycles: [...group.cycles].sort((a, b) =>
        (b.date_from ?? b.starting_date ?? "").localeCompare(a.date_from ?? a.starting_date ?? ""),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Pick the cycle that is actually active right now. A completed or archived
 * cycle is never projected by default — dashboards stay empty until the user
 * explicitly chooses one (or chooses "All cycles").
 */
export function currentCycle(cycles: Cycle[]): Cycle | null {
  if (cycles.length === 0) return null;
  const now = Date.now();
  const ongoing = [...cycles]
    .sort((a, b) => (b.date_from ?? "").localeCompare(a.date_from ?? ""))
    .filter((cycle) => cycleStatusKey(cycle.status) === "ongoing");

  return (
    ongoing.find((cycle) => {
      const end = dateValue(cycle.date_to);
      return end === null || end >= now;
    }) ?? null
  );
}

/** Consistent label for cycle dropdown options. */
export function cycleOptionLabel(cycle: Cycle): string {
  const crop = cropName(cycle);
  const dates = dateLabel(cycle.date_from ?? cycle.starting_date);
  const suffix = dates && dates !== "—" ? ` · ${dates}` : "";
  return `${crop} #${cycle.id}${suffix}`;
}

/** Percentage of the cycle's date range that has elapsed. */
export function cycleProgress(cycle: Cycle): number {
  const start = dateValue(cycle.date_from);
  const end = dateValue(cycle.date_to);
  if (start === null || end === null || end <= start) return 0;
  const value = ((Date.now() - start) / (end - start)) * 100;
  return Math.max(0, Math.min(100, value));
}

export function cycleDaysRemaining(cycle: Cycle): number | null {
  const end = dateValue(cycle.date_to);
  if (end === null) return null;
  return Math.ceil((end - Date.now()) / DAY_MS);
}
