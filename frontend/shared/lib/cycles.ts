import type { CropAgronomyProfile, Cycle, YieldReferenceSummary } from "@/shared/types";
import { CYCLE_STATUS_LABELS, CYCLE_STATUS_TONES } from "@/shared/constants";
import { dateLabel, num, plainNumber, titleCase } from "@/shared/lib/format";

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

export interface CycleCropQuantity {
  cropId: number;
  name: string;
  quantity: number | null;
  varietyId: number | null;
  varietyName: string | null;
  yieldReferenceSummary: YieldReferenceSummary | null;
  agronomyProfile: CropAgronomyProfile | null;
}

/**
 * Prefer the pivot rows so a cycle with several crops shows each quantity.
 * Cycles created before the pivot exists still fall back to the legacy
 * `crop_id`/`tree_count` pair.
 */
export function cycleCropQuantities(cycle: Cycle): CycleCropQuantity[] {
  const rows = cycle.crops ?? [];
  if (rows.length === 0) {
    if (!cycle.crop_id && !cycle.crop) return [];
    const profile = cycle.crop?.agronomy_profile ?? cycle.crop?.agronomyProfile ?? null;
    return [
      {
        cropId: cycle.crop_id || cycle.crop?.id || 0,
        name: cropName(cycle),
        quantity: cycle.tree_count == null ? null : num(cycle.tree_count),
        varietyId: cycle.crop?.crop_variety_id ?? cycle.crop?.variety?.id ?? null,
        varietyName: cycle.crop?.variety?.name ?? null,
        yieldReferenceSummary: profile?.yield_reference_summary ?? null,
        agronomyProfile: profile,
      },
    ];
  }

  return rows.map((row) => {
    const profile = row.agronomy_profile ?? row.agronomyProfile ?? null;
    return {
      cropId: row.pivot?.crop_id ?? row.id,
      name: row.crop_name ?? cropName(cycle),
      quantity: row.pivot?.quantity == null ? null : num(row.pivot.quantity),
      varietyId: row.crop_variety_id ?? row.variety?.id ?? null,
      varietyName: row.variety?.name ?? null,
      yieldReferenceSummary: profile?.yield_reference_summary ?? null,
      agronomyProfile: profile,
    };
  });
}

/** Every crop that should see this cycle in crop-scoped dropdowns. */
export function cycleCropIds(cycle: Cycle): number[] {
  return [...new Set(cycleCropQuantities(cycle).map((row) => row.cropId))].filter(Boolean);
}

/** Total tree/plant count across every crop in the cycle. */
export function cycleTotalQuantity(cycle: Cycle): number | null {
  const quantities = cycleCropQuantities(cycle)
    .map((row) => row.quantity)
    .filter((quantity): quantity is number => quantity !== null);
  if (quantities.length === 0) return null;
  return quantities.reduce((total, quantity) => total + quantity, 0);
}

/** Short labels suitable for badges: "Mango Tree · 80 plants". */
export function cycleCropQuantityLabels(cycle: Cycle): string[] {
  return cycleCropQuantities(cycle).flatMap((row) =>
    row.quantity === null ? [] : [`${row.name} · ${plainNumber(row.quantity, 0)} plants`],
  );
}

/** Badge label for a cycle: the single crop name, or "Mixed crops". */
export function cycleCropNamesLabel(cycle: Cycle): string {
  return cycleCropIds(cycle).length > 1 ? "Mixed crops" : cropName(cycle);
}

export function cycleCropSummary(cycle: Cycle): string {
  const labels = cycleCropQuantityLabels(cycle);
  return labels.length > 0 ? labels.join(" · ") : "Plant count not set";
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
    const quantities = cycleCropQuantities(cycle);
    for (const id of cycleCropIds(cycle)) {
      const name = quantities.find((row) => row.cropId === id)?.name ?? cropName(cycle);
      const group = groups.get(id) ?? { id, name, cycles: [] };
      if (!group.cycles.includes(cycle)) {
        group.cycles.push(cycle);
      }
      groups.set(id, group);
    }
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
