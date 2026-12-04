"use client";

import { useState } from "react";
import {
  assessYield,
  estimateYield,
  impliedPerPlantKg,
  yieldFromRates,
  type CropYieldBasis,
} from "@/shared/lib/yield-estimate";
import { dateLabel, kg, num, plainNumber, round } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { Info, Sprout } from "@/shared/ui/icons";

type Mode = "estimate" | "manual";

interface YieldBasisPanelProps {
  /** One row per crop in the cycle (see buildYieldBasis). */
  basis: CropYieldBasis[];
  /** Expected yield already saved on the calculator, 0 when none. */
  savedYieldKg: number;
  /** Current expected yield (kg) as typed or computed; the calculator reads this. */
  value: string;
  onChange: (value: string) => void;
}

const SOURCE_BADGE = {
  history: { tone: "emerald", label: "From your past harvests" },
  reference: { tone: "amber", label: "Starter reference" },
  none: { tone: "stone", label: "No basis yet" },
} as const;

function initialRates(basis: CropYieldBasis[]): Record<number, string> {
  const rates: Record<number, string> = {};
  for (const crop of basis) {
    rates[crop.cropId] = crop.averagePerPlantKg === null ? "" : String(crop.averagePerPlantKg);
  }
  return rates;
}

function toNumbers(rates: Record<number, string>): Record<number, number> {
  return Object.fromEntries(Object.entries(rates).map(([id, raw]) => [Number(id), num(raw)]));
}

/**
 * Replaces the bare "Expected yield (kg)" box with a guided estimate:
 * plants × yield per plant, seeded from the manager's own completed cycles
 * (or a labelled starter reference), with the total kg still overridable.
 *
 * Render with `key={cycle.id}` so the local state resets when the cycle changes.
 */
export function YieldBasisPanel({ basis, savedYieldKg, value, onChange }: YieldBasisPanelProps) {
  const estimate = estimateYield(basis);
  const plantedCrops = basis.filter((crop) => crop.plants > 0);
  const canEstimate = plantedCrops.length > 0;

  const [mode, setMode] = useState<Mode>(() =>
    savedYieldKg > 0 || !canEstimate ? "manual" : "estimate",
  );
  const [rates, setRates] = useState<Record<number, string>>(() => initialRates(basis));

  function totalFrom(next: Record<number, string>): string {
    const total = yieldFromRates(basis, toNumbers(next));
    return total > 0 ? String(total) : "";
  }

  function updateRate(cropId: number, raw: string) {
    const next = { ...rates, [cropId]: raw };
    setRates(next);
    onChange(totalFrom(next));
  }

  function switchMode(next: Mode) {
    setMode(next);
    if (next === "estimate") onChange(totalFrom(rates));
  }

  function useEstimate() {
    const next = initialRates(basis);
    setRates(next);
    setMode("estimate");
    onChange(totalFrom(next));
  }

  const yieldKg = num(value);
  const implied = impliedPerPlantKg(yieldKg, estimate.totalPlants);
  const check = assessYield(yieldKg, estimate);
  const hasSamples = basis.some((crop) => crop.samples.length > 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-stone-700">
          Expected yield (kg)
          <span className="ml-0.5 text-red-500">*</span>
        </p>
        <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-xs font-semibold">
          {(
            [
              ["estimate", "By plant count"],
              ["manual", "Total kg"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              disabled={key === "estimate" && !canEstimate}
              onClick={() => switchMode(key)}
              className={cn(
                "rounded-md px-3 py-1.5 transition disabled:cursor-not-allowed disabled:opacity-50",
                mode === key ? "bg-white text-brand-800 shadow-sm" : "text-stone-500 hover:text-stone-700",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!canEstimate ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
          This cycle has no plant count yet, so a yield can&apos;t be estimated. Add the number of
          trees/plants to the cycle in Puhunan, or enter the total kg yourself.
        </p>
      ) : null}

      {mode === "estimate" && canEstimate ? (
        <div className="space-y-3">
          {plantedCrops.map((crop) => {
            const rate = num(rates[crop.cropId]);
            const badge =
              crop.source === "reference" && crop.referenceKind === "admin"
                ? { tone: "blue" as const, label: "Validated admin data" }
                : crop.source === "reference" && crop.referenceKind === "profile"
                  ? { tone: "blue" as const, label: "Agronomy profile" }
                  : SOURCE_BADGE[crop.source];
            const showRange =
              crop.lowPerPlantKg !== null &&
              crop.highPerPlantKg !== null &&
              crop.highPerPlantKg > crop.lowPerPlantKg;

            return (
              <div key={crop.cropId} className="rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-stone-800">
                    <Sprout size={14} /> {crop.cropName}
                    <span className="font-normal text-stone-500">
                      · {plainNumber(crop.plants, 0)} plants
                    </span>
                  </p>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                </div>

                <div className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_auto]">
                  <Field label="Yield per plant (kg)">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={rates[crop.cropId] ?? ""}
                      onChange={(event) => updateRate(crop.cropId, event.target.value)}
                      placeholder="e.g. 120"
                    />
                  </Field>
                  <p className="pb-2.5 text-sm text-stone-600">
                    {plainNumber(crop.plants, 0)} × {plainNumber(rate)} ={" "}
                    <strong className="text-stone-900">{kg(round(crop.plants * rate), 0)}</strong>
                  </p>
                </div>

                <p className="mt-2 text-xs text-stone-500">
                  {crop.source === "history" ? (
                    <>
                      Average of {crop.samples.length} completed{" "}
                      {crop.samples.length === 1 ? "cycle" : "cycles"}:{" "}
                      <strong>{plainNumber(crop.averagePerPlantKg ?? 0)} kg/plant</strong>
                      {showRange
                        ? ` (ranged ${plainNumber(crop.lowPerPlantKg ?? 0)}–${plainNumber(crop.highPerPlantKg ?? 0)})`
                        : ""}
                      .
                    </>
                  ) : crop.source === "reference" ? (
                    <>
                      No completed {crop.cropName} harvest on record yet. Using{" "}
                      {crop.referenceKind === "starter" ? "the starter reference" : "the agronomy profile"}
                      {crop.referenceLabel ? ` (${crop.referenceLabel})` : ""}:{" "}
                      <strong>
                        {plainNumber(crop.lowPerPlantKg ?? 0)}–{plainNumber(crop.highPerPlantKg ?? 0)}{" "}
                        kg/plant
                      </strong>
                      . Adjust it to your farm.
                    </>
                  ) : (
                    <>
                      No past harvest or reference for {crop.cropName}. Enter how many kg you expect
                      per plant.
                    </>
                  )}
                </p>

                {crop.lowPerPlantKg !== null && crop.highPerPlantKg !== null && crop.averagePerPlantKg !== null ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[
                      { label: "Conservative", rate: crop.lowPerPlantKg },
                      { label: "Average", rate: crop.averagePerPlantKg },
                      { label: "Optimistic", rate: crop.highPerPlantKg },
                    ]
                      .filter(
                        (preset, index, all) =>
                          all.findIndex((other) => other.rate === preset.rate) === index,
                      )
                      .map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => updateRate(crop.cropId, String(preset.rate))}
                          className={cn(
                            "rounded-lg border px-3 py-1.5 text-xs font-semibold transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800",
                            rate === preset.rate
                              ? "border-brand-300 bg-brand-50 text-brand-800"
                              : "border-stone-200 text-stone-600",
                          )}
                        >
                          {preset.label} · {plainNumber(preset.rate)}
                        </button>
                      ))}
                  </div>
                ) : null}
              </div>
            );
          })}

          <div className="flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3">
            <span className="text-sm font-medium text-brand-800">Expected yield</span>
            <span className="text-base font-semibold text-brand-900">{kg(yieldKg, 0)}</span>
          </div>
        </div>
      ) : null}

      {mode === "manual" ? (
        <div className="space-y-2">
          <Field label="Total expected yield (kg)">
            <Input
              type="number"
              min="1"
              step="0.01"
              value={value}
              onChange={(event) => onChange(event.target.value)}
              placeholder="9600"
            />
          </Field>

          {implied !== null ? (
            <p className="text-xs text-stone-500">
              That works out to about <strong>{plainNumber(implied, 1)} kg per plant</strong> across{" "}
              {plainNumber(estimate.totalPlants, 0)} plants.
            </p>
          ) : null}

          {check.status !== "no-estimate" && yieldKg > 0 ? (
            <p
              className={cn(
                "rounded-xl px-3 py-2 text-xs",
                check.status === "within" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800",
              )}
            >
              {check.status === "within"
                ? `In line with your estimate of ${kg(estimate.expectedKg ?? 0, 0)}.`
                : `${Math.abs(check.pctVsExpected)}% ${check.status === "above" ? "above" : "below"} your estimate of ${kg(estimate.expectedKg ?? 0, 0)} — double-check before saving.`}
            </p>
          ) : null}

          {estimate.complete && estimate.expectedKg !== null ? (
            <Button type="button" variant="outline" size="sm" onClick={useEstimate}>
              <Sprout size={14} /> Use estimate ({kg(estimate.expectedKg, 0)})
            </Button>
          ) : null}
        </div>
      ) : null}

      {canEstimate ? (
        <details className="rounded-xl bg-stone-50 px-4 py-3 text-xs text-stone-600">
          <summary className="flex cursor-pointer items-center gap-1.5 font-semibold text-stone-700">
            <Info size={13} /> How we estimated this
          </summary>
          <div className="mt-2 space-y-2">
            <p>
              Expected yield = number of plants × expected kg per plant. The per-plant figure is the
              total kg harvested ÷ total plants across your finished cycles of the same crop. When
              there is no history, the agronomy profile&apos;s validated yield references (or its
              stored min/max range) seed the estimate.
            </p>
            {hasSamples ? (
              <ul className="space-y-1">
                {basis.flatMap((crop) =>
                  crop.samples.map((sample) => (
                    <li key={`${crop.cropId}-${sample.cycleId}`}>
                      {crop.cropName} · Cycle #{sample.cycleId} ({dateLabel(sample.dateFrom)}):{" "}
                      {kg(sample.harvestedKg, 0)} ÷ {plainNumber(sample.plants, 0)} plants ={" "}
                      <strong>{plainNumber(sample.perPlantKg)} kg/plant</strong>
                    </li>
                  )),
                )}
              </ul>
            ) : (
              <p>No finished cycles with recorded harvest and plant count were found for these crops.</p>
            )}
            <p className="text-stone-400">
              Only ended, harvested or archived single-crop cycles are used. Estimates are a starting
              point, not a forecast. Weather, tree age and care change real harvests.
            </p>
          </div>
        </details>
      ) : null}
    </div>
  );
}
