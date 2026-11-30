"use client";

import { cycleCropIds } from "@/shared/lib/cycles";
import { Field, Select } from "@/shared/ui/input";
import type { Crop, Cycle } from "@/shared/types";

export const ALL_CROPS = "all";
export type CropSelection = number | typeof ALL_CROPS;

export function cyclesForCrop(cycles: Cycle[], cropId: CropSelection): Cycle[] {
  return cropId === ALL_CROPS
    ? cycles
    : cycles.filter((cycle) => cycleCropIds(cycle).includes(cropId));
}

export function CropScopeSelect({
  crops,
  cycles,
  value,
  onChange,
}: {
  crops: Crop[];
  cycles: Cycle[];
  value: CropSelection;
  onChange: (value: CropSelection) => void;
}) {
  const counts = new Map<number, number>();
  for (const cycle of cycles) {
    for (const id of cycleCropIds(cycle)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  return (
    <Field label="Crop workspace" hint="Each crop keeps its own cycles, costs, and harvest.">
      <Select
        value={String(value)}
        onChange={(event) => {
          const raw = event.target.value;
          onChange(raw === ALL_CROPS ? ALL_CROPS : Number(raw));
        }}
        aria-label="Select crop workspace"
      >
        <option value={ALL_CROPS}>All crops ({crops.length})</option>
        {crops.map((crop) => (
          <option key={crop.id} value={crop.id}>
            {crop.crop_name} · {counts.get(crop.id) ?? 0} cycle
            {(counts.get(crop.id) ?? 0) === 1 ? "" : "s"}
          </option>
        ))}
      </Select>
    </Field>
  );
}
