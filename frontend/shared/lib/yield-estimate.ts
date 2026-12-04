import type {
  CropAgronomyProfile,
  Cycle,
  HarvestYieldReference,
  Numeric,
  YieldReferenceSummary,
} from "@/shared/types";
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
  varietyId: number | null;
  varietyName: string | null;
  /** Plants/trees of this crop in the cycle being estimated (0 = not set). */
  plants: number;
  source: YieldSource;
  referenceKind: "admin" | "profile" | "starter" | null;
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

interface YieldReferenceRange {
  kind: "admin" | "profile";
  label: string;
  lowKg: number;
  highKg: number;
  averageKg: number;
}

function rangeFromValues(
  values: { min?: Numeric; max?: Numeric; avg?: Numeric },
  kind: "admin" | "profile",
  label: string,
): YieldReferenceRange | null {
  const present = [values.min, values.max, values.avg]
    .map((value) => num(value))
    .filter((value) => value > 0);
  if (present.length === 0) return null;

  const low = Math.min(...present);
  const high = Math.max(...present);
  const rawAverage = num(values.avg) || (low + high) / 2;

  return {
    kind,
    label,
    lowKg: low,
    highKg: high,
    averageKg: round(Math.min(high, Math.max(low, rawAverage))),
  };
}

/**
 * The agronomy profile is the source of truth for yield references. Prefer a
 * validated reference that was synced into `yield_reference_summary`; fall back
 * to the profile's own min/max columns so prediction still works before any
 * reference has been validated. Per-hectare ranges are converted to a per-plant
 * rate using the profile's plant density.
 */
function profileReferenceFor(profile: CropAgronomyProfile | null): YieldReferenceRange | null {
  const summary = profile?.yield_reference_summary ?? null;
  const plantsPerHectare = num(profile?.plants_per_hectare);

  const fromSummary = (bucket: keyof YieldReferenceSummary): YieldReferenceRange | null => {
    const values = summary?.[bucket];
    if (!values || values.reference_count <= 0) return null;

    const unit = values.unit ? ` ${values.unit}` : "";
    const label = `agronomy profile · ${values.reference_count} validated${unit} reference${
      values.reference_count === 1 ? "" : "s"
    }`;

    return rangeFromValues(
      { min: values.min_yield, max: values.max_yield, avg: values.avg_yield },
      "admin",
      label,
    );
  };

  const perHectareToPlant = (range: YieldReferenceRange | null): YieldReferenceRange | null => {
    if (range === null || plantsPerHectare <= 0) return null;
    return {
      ...range,
      label: `${range.label} (converted at ${plantsPerHectare.toLocaleString()} plants/ha)`,
      lowKg: round(range.lowKg / plantsPerHectare),
      highKg: round(range.highKg / plantsPerHectare),
      averageKg: round(range.averageKg / plantsPerHectare),
    };
  };

  const profilePerPlantSeason = rangeFromValues(
    {
      min: profile?.min_yield_kg_per_plant_year,
      max: profile?.max_yield_kg_per_plant_year,
    },
    "profile",
    "agronomy profile · kg/plant/year range",
  );
  const profilePerHectare = rangeFromValues(
    { min: profile?.min_yield_kg_per_ha, max: profile?.max_yield_kg_per_ha },
    "profile",
    "agronomy profile · kg/ha range",
  );

  return (
    fromSummary("per_plant_cycle") ??
    fromSummary("per_plant") ??
    fromSummary("per_plant_year") ??
    profilePerPlantSeason ??
    perHectareToPlant(fromSummary("per_hectare")) ??
    perHectareToPlant(profilePerHectare)
  );
}

function referenceFor(
  name: string,
  cropId: number,
  varietyId: number | null,
  varietyName: string | null,
  references: HarvestYieldReference[],
  agronomyProfile: CropAgronomyProfile | null,
): {
  kind: "admin" | "profile" | "starter";
  label: string;
  lowKg: number;
  highKg: number;
  averageKg: number;
} | null {
  const profileReference = profileReferenceFor(agronomyProfile);
  if (profileReference) {
    return profileReference;
  }

  const normalize = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();
  const perPlantUnits = new Set([
    "kg/plant",
    "kg/tree",
    "kg/plant/cycle",
    "kg/tree/cycle",
  ]);
  const matchingReferences = references.filter((reference) => {
    if (!reference.is_validated || !perPlantUnits.has(normalize(reference.yield_unit))) {
      return false;
    }
    if (reference.region?.trim() || reference.season?.trim()) return false;

    const cropMatches = reference.crop_id
      ? reference.crop_id === cropId
      : normalize(reference.crop_name) === normalize(name);
    if (!cropMatches) return false;
    if (reference.crop_variety_id && reference.crop_variety_id !== varietyId) return false;
    if (reference.variety_name && normalize(reference.variety_name) !== normalize(varietyName)) {
      return false;
    }

    return (
      reference.min_yield != null ||
      reference.max_yield != null ||
      reference.avg_yield != null
    );
  });
  const adminReference =
    matchingReferences.find((reference) => reference.crop_variety_id || reference.variety_name) ??
    matchingReferences[0];

  if (adminReference) {
    const values = [
      adminReference.min_yield,
      adminReference.max_yield,
      adminReference.avg_yield,
    ]
      .filter((value): value is NonNullable<typeof value> => value != null)
      .map((value) => num(value));
    const lowKg = Math.min(...values);
    const highKg = Math.max(...values);
    const average = adminReference.avg_yield == null
      ? (lowKg + highKg) / 2
      : num(adminReference.avg_yield);

    return {
      kind: "admin" as const,
      label: adminReference.source?.trim() || `Validated admin data (${adminReference.yield_unit})`,
      lowKg,
      highKg,
      averageKg: round(Math.min(highKg, Math.max(lowKg, average))),
    };
  }

  const lowered = name.toLowerCase();
  const starterReference = YIELD_PER_PLANT_REFERENCE.find((entry) =>
    lowered.includes(entry.keyword),
  );
  return starterReference
    ? {
        kind: "starter",
        label: starterReference.label,
        lowKg: starterReference.lowKg,
        highKg: starterReference.highKg,
        averageKg: round((starterReference.lowKg + starterReference.highKg) / 2),
      }
    : null;
}

/** One basis row per crop in the cycle, using history first and a reference second. */
export function buildYieldBasis(
  cycle: Cycle | null,
  cycles: Cycle[] = [],
  references: HarvestYieldReference[] = [],
): CropYieldBasis[] {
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
        varietyId: row.varietyId,
        varietyName: row.varietyName,
        plants,
        source: "history",
        referenceKind: null,
        samples,
        averagePerPlantKg: round(kgTotal / plantTotal),
        lowPerPlantKg: Math.min(...rates),
        highPerPlantKg: Math.max(...rates),
        referenceLabel: null,
      } satisfies CropYieldBasis;
    }

    const reference = referenceFor(
      row.name,
      row.cropId,
      row.varietyId,
      row.varietyName,
      references,
      row.agronomyProfile,
    );
    if (reference) {
      return {
        cropId: row.cropId,
        cropName: row.name,
        varietyId: row.varietyId,
        varietyName: row.varietyName,
        plants,
        source: "reference",
        referenceKind: reference.kind,
        samples: [],
        averagePerPlantKg: reference.averageKg,
        lowPerPlantKg: reference.lowKg,
        highPerPlantKg: reference.highKg,
        referenceLabel: reference.label,
      } satisfies CropYieldBasis;
    }

    return {
      cropId: row.cropId,
      cropName: row.name,
      varietyId: row.varietyId,
      varietyName: row.varietyName,
      plants,
      source: "none",
      referenceKind: null,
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

function forecastPerPlantKg(
  crop: CropYieldBasis,
  minimumTrendRecords: number,
): number | null {
  const average = crop.averagePerPlantKg;
  if (average === null || crop.samples.length < minimumTrendRecords) return average;

  const samples = [...crop.samples].sort((a, b) => {
    const aDate = a.dateFrom ? Date.parse(a.dateFrom) : Number.NaN;
    const bDate = b.dateFrom ? Date.parse(b.dateFrom) : Number.NaN;
    const aHasDate = Number.isFinite(aDate);
    const bHasDate = Number.isFinite(bDate);
    if (aHasDate !== bHasDate) return aHasDate ? -1 : 1;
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
 * is used after the configured minimum number of samples and kept within the observed yield range;
 * otherwise the historical average or starter reference is used.
 */
export function forecastCycleYield(
  basis: CropYieldBasis[],
  minimumTrendRecords = 3,
): CycleYieldForecast {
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
  const hasTrend = planted.some((crop) => crop.samples.length >= minimumTrendRecords);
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
      planted.reduce(
        (sum, crop) =>
          sum + crop.plants * (forecastPerPlantKg(crop, minimumTrendRecords) ?? 0),
        0,
      ),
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
