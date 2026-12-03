import type { Cycle } from "@/shared/types";
import { YIELD_HISTORY_STATUSES, YIELD_PER_PLANT_REFERENCE } from "@/shared/constants";
import { cycleCropQuantities, cycleStatusKey } from "@/shared/lib/cycles";
import { totalHarvested } from "@/shared/lib/finance";
import { num, round } from "@/shared/lib/format";

/**
 * Where a yield-per-plant figure comes from, in order of trust:
 *  - history:   the manager's own completed cycles of the same crop
 *  - reference: a starter range from shared/constants (no history yet)
 *  - none:      nothing to go on, so the manager must supply the rate
 */
export type YieldSource = "history" | "reference" | "none";

/** One completed cycle that tells us how much a single plant produced. */
export interface YieldSample {
  cycleId: number;
  dateFrom: string | null;
  plants: number;
  harvestedKg: number;
  perPlantKg: number;
}

/** Everything we know about one crop's yield per plant for the cycle being priced. */
export interface CropYieldBasis {
  cropId: number;
  cropName: string;
  /** Plants/trees of this crop in the cycle being estimated (0 = not set). */
  plants: number;
  source: YieldSource;
  samples: YieldSample[];
  /** Weighted average: total kg ÷ total plants across the samples. */
  averagePerPlantKg: number | null;
  lowPerPlantKg: number | null;
  highPerPlantKg: number | null;
  /** Name of the reference entry used when source === "reference". */
  referenceLabel: string | null;
}

export interface YieldEstimate {
  totalPlants: number;
  /** Null unless every crop that has plants also has a yield-per-plant basis. */
  lowKg: number | null;
  expectedKg: number | null;
  highKg: number | null;
  complete: boolean;
  /** Weakest basis among the crops: none < reference < history. */
  source: YieldSource;
}

export type CycleYieldForecastModel =
  | "trend"
  | "historical-average"
  | "reference"
  | "mixed"
  | "incomplete";

export interface CycleYieldForecast {
  lowKg: number | null;
  expectedKg: number | null;
  highKg: number | null;
  complete: boolean;
  recordsUsed: number;
  model: CycleYieldForecastModel;
}

export type YieldCheckStatus = "no-estimate" | "within" | "below" | "above";

export interface YieldCheck {
  status: YieldCheckStatus;
  /** (entered − expected) ÷ expected × 100. Zero when there is no estimate. */
  pctVsExpected: number;
}

/**
 * Past yield-per-plant samples grouped by crop id.
 *
 * Rules, so one bad record cannot skew the average:
 *  - the cycle being priced is never its own history;
 *  - only finished cycles count (an ongoing periodic harvest is still partial);
 *  - only single-crop cycles count, because harvest stock rows are not tagged
 *    per crop and a mixed cycle's kilos cannot be split between its crops;
 *  - the cycle needs both a positive harvested weight and a positive plant count.
 */
export function collectYieldSamples(
  cycles: Cycle[],
  currentCycleId: number | null,
): Map<number, YieldSample[]> {
  const byCrop = new Map<number, YieldSample[]>();

  for (const past of cycles) {
    if (past.id === currentCycleId) continue;
    if (!YIELD_HISTORY_STATUSES.includes(cycleStatusKey(past.status))) continue;

    const harvestedKg = totalHarvested(past.stocks);
    if (harvestedKg <= 0) continue;

    const crops = cycleCropQuantities(past);
    if (crops.length !== 1) continue;

    const { cropId, quantity } = crops[0];
    const plants = num(quantity);
    if (!cropId || plants <= 0) continue;

    const samples = byCrop.get(cropId) ?? [];
    samples.push({
      cycleId: past.id,
      dateFrom: past.date_from ?? past.starting_date ?? null,
      plants,
      harvestedKg,
      perPlantKg: round(harvestedKg / plants),
    });
    byCrop.set(cropId, samples);
  }

  return byCrop;
}

function referenceFor(name: string) {
  const lowered = name.toLowerCase();
  return YIELD_PER_PLANT_REFERENCE.find((entry) => lowered.includes(entry.keyword)) ?? null;
}

/** One basis row per crop in the cycle, using history first and a reference second. */
export function buildYieldBasis(cycle: Cycle | null, cycles: Cycle[] = []): CropYieldBasis[] {
  if (!cycle) return [];
  const history = collectYieldSamples(cycles, cycle.id);

  return cycleCropQuantities(cycle).map((row) => {
    const plants = Math.max(0, num(row.quantity));
    const samples = history.get(row.cropId) ?? [];

    if (samples.length > 0) {
      const kgTotal = samples.reduce((sum, sample) => sum + sample.harvestedKg, 0);
      const plantTotal = samples.reduce((sum, sample) => sum + sample.plants, 0);
      const rates = samples.map((sample) => sample.perPlantKg);
      return {
        cropId: row.cropId,
        cropName: row.name,
        plants,
        source: "history",
        samples,
        averagePerPlantKg: round(kgTotal / plantTotal),
        lowPerPlantKg: Math.min(...rates),
        highPerPlantKg: Math.max(...rates),
        referenceLabel: null,
      } satisfies CropYieldBasis;
    }

    const reference = referenceFor(row.name);
    if (reference) {
      return {
        cropId: row.cropId,
        cropName: row.name,
        plants,
        source: "reference",
        samples: [],
        averagePerPlantKg: round((reference.lowKg + reference.highKg) / 2),
        lowPerPlantKg: reference.lowKg,
        highPerPlantKg: reference.highKg,
        referenceLabel: reference.label,
      } satisfies CropYieldBasis;
    }

    return {
      cropId: row.cropId,
      cropName: row.name,
      plants,
      source: "none",
      samples: [],
      averagePerPlantKg: null,
      lowPerPlantKg: null,
      highPerPlantKg: null,
      referenceLabel: null,
    } satisfies CropYieldBasis;
  });
}

/** Plants × yield-per-plant, summed over crops. Rates are keyed by crop id. */
export function yieldFromRates(
  basis: CropYieldBasis[],
  ratesByCrop: Record<number, number>,
): number {
  return round(
    basis.reduce((total, crop) => total + crop.plants * Math.max(0, ratesByCrop[crop.cropId] ?? 0), 0),
  );
}

/** Low / expected / high total kg for the cycle, or nulls when the basis is incomplete. */
export function estimateYield(basis: CropYieldBasis[]): YieldEstimate {
  const planted = basis.filter((crop) => crop.plants > 0);
  const totalPlants = planted.reduce((sum, crop) => sum + crop.plants, 0);
  const complete = planted.length > 0 && planted.every((crop) => crop.averagePerPlantKg !== null);

  const rank: Record<YieldSource, number> = { none: 0, reference: 1, history: 2 };
  const source = planted.reduce<YieldSource>(
    (weakest, crop) => (rank[crop.source] < rank[weakest] ? crop.source : weakest),
    "history",
  );

  if (!complete) {
    return { totalPlants, lowKg: null, expectedKg: null, highKg: null, complete, source: planted.length ? source : "none" };
  }

  const sum = (pick: (crop: CropYieldBasis) => number | null) =>
    round(planted.reduce((total, crop) => total + crop.plants * (pick(crop) ?? 0), 0));

  return {
    totalPlants,
    lowKg: sum((crop) => crop.lowPerPlantKg),
    expectedKg: sum((crop) => crop.averagePerPlantKg),
    highKg: sum((crop) => crop.highPerPlantKg),
    complete,
    source,
  };
}

function forecastPerPlantKg(crop: CropYieldBasis): number | null {
  const average = crop.averagePerPlantKg;
  if (average === null || crop.samples.length < 3) return average;

  const samples = [...crop.samples].sort((a, b) => {
    const aDate = a.dateFrom ? Date.parse(a.dateFrom) : Number.NaN;
    const bDate = b.dateFrom ? Date.parse(b.dateFrom) : Number.NaN;
    if (Number.isFinite(aDate) && Number.isFinite(bDate) && aDate !== bDate) {
      return aDate - bDate;
    }
    return a.cycleId - b.cycleId;
  });

  const count = samples.length;
  const meanX = (count - 1) / 2;
  const meanY = samples.reduce((sum, sample) => sum + sample.perPlantKg, 0) / count;
  const denominator = samples.reduce((sum, _, index) => sum + (index - meanX) ** 2, 0);
  if (denominator === 0) return average;

  const slope =
    samples.reduce(
      (sum, sample, index) => sum + (index - meanX) * (sample.perPlantKg - meanY),
      0,
    ) / denominator;
  const projected = meanY + slope * (count - meanX);
  const low = crop.lowPerPlantKg ?? average;
  const high = crop.highPerPlantKg ?? average;

  return round(Math.min(high, Math.max(low, projected)));
}

/**
 * Forecasts the next cycle from completed same-crop harvests. A linear trend
 * is used after three samples and kept within the observed yield range;
 * otherwise the historical average or starter reference is used.
 */
export function forecastCycleYield(basis: CropYieldBasis[]): CycleYieldForecast {
  const planted = basis.filter((crop) => crop.plants > 0);
  const complete =
    planted.length > 0 &&
    planted.every(
      (crop) =>
        crop.averagePerPlantKg !== null &&
        crop.lowPerPlantKg !== null &&
        crop.highPerPlantKg !== null,
    );
  const recordsUsed = planted.reduce((sum, crop) => sum + crop.samples.length, 0);

  if (!complete) {
    return {
      lowKg: null,
      expectedKg: null,
      highKg: null,
      complete: false,
      recordsUsed,
      model: "incomplete",
    };
  }

  const hasHistory = planted.some((crop) => crop.samples.length > 0);
  const hasReference = planted.some((crop) => crop.source === "reference");
  const hasTrend = planted.some((crop) => crop.samples.length >= 3);
  const model: CycleYieldForecastModel = hasHistory && hasReference
    ? "mixed"
    : hasTrend
      ? "trend"
      : hasHistory
        ? "historical-average"
        : "reference";

  return {
    lowKg: round(
      planted.reduce((sum, crop) => sum + crop.plants * (crop.lowPerPlantKg ?? 0), 0),
    ),
    expectedKg: round(
      planted.reduce((sum, crop) => sum + crop.plants * (forecastPerPlantKg(crop) ?? 0), 0),
    ),
    highKg: round(
      planted.reduce((sum, crop) => sum + crop.plants * (crop.highPerPlantKg ?? 0), 0),
    ),
    complete: true,
    recordsUsed,
    model,
  };
}

/** Total kg ÷ total plants, for showing what a manually typed yield implies per plant. */
export function impliedPerPlantKg(totalKg: number, totalPlants: number): number | null {
  if (totalKg <= 0 || totalPlants <= 0) return null;
  return round(totalKg / totalPlants);
}

/**
 * Sanity-check a typed yield against the estimate. With a real range (two or more
 * different past cycles) a figure is "within" if it sits inside that range plus a
 * 10% margin; with a single point it is "within" if it is inside ±30% of it.
 */
export function assessYield(enteredKg: number, estimate: YieldEstimate): YieldCheck {
  const { expectedKg, lowKg, highKg } = estimate;
  if (!estimate.complete || expectedKg === null || lowKg === null || highKg === null || expectedKg <= 0) {
    return { status: "no-estimate", pctVsExpected: 0 };
  }

  const pctVsExpected = round(((enteredKg - expectedKg) / expectedKg) * 100, 1);
  const hasRange = highKg > lowKg;
  const floor = hasRange ? lowKg * 0.9 : expectedKg * 0.7;
  const ceiling = hasRange ? highKg * 1.1 : expectedKg * 1.3;

  if (enteredKg < floor) return { status: "below", pctVsExpected };
  if (enteredKg > ceiling) return { status: "above", pctVsExpected };
  return { status: "within", pctVsExpected };
}
