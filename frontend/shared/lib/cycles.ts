import type { Cycle } from "@/shared/types";
import { CYCLE_STATUS_LABELS, CYCLE_STATUS_TONES } from "@/shared/constants";
import { titleCase } from "@/shared/lib/format";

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
        .map((cycle) => cycle.crop?.crop_name)
        .filter((name): name is string => Boolean(name)),
    ),
  ];
  const crop = crops.length === 1 ? crops[0] : crops.length > 1 ? "Mixed crops" : "Mango";
  return `${crop} · ${year} season`;
}

/** Pick the cycle the manager is currently working on. */
export function currentCycle(cycles: Cycle[]): Cycle | null {
  if (cycles.length === 0) return null;
  const now = Date.now();
  const latestFirst = [...cycles].sort((a, b) =>
    (b.date_from ?? "").localeCompare(a.date_from ?? ""),
  );
  const ongoing = latestFirst.filter((cycle) => cycleStatusKey(cycle.status) === "ongoing");
  const notEnded = ongoing.find((cycle) => {
    const end = dateValue(cycle.date_to);
    return end === null || end >= now;
  });
  if (notEnded) return notEnded;
  if (ongoing.length > 0) return ongoing[0];
  return latestFirst.find((cycle) => cycleStatusKey(cycle.status) !== "archived") ?? latestFirst[0];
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
