"use client";

import { useEffect, useState } from "react";
import { currentCycle } from "@/shared/lib/cycles";
import type { CycleSelection } from "@/shared/lib/cycle-scope";
import type { Cycle } from "@/shared/types";

/**
 * Dashboard cycle state. The active cycle is selected automatically; if there
 * is none, the value stays `null` so no figures are projected.
 */
export function useCycleSelection(cycles: Cycle[]) {
  const [selection, setSelection] = useState<CycleSelection>(null);
  const signature = cycles
    .map((cycle) => `${cycle.id}:${cycle.status ?? ""}:${cycle.date_from ?? ""}`)
    .sort()
    .join("|");

  useEffect(() => {
    const active = currentCycle(cycles);
    setSelection(active ? active.id : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return { selection, setSelection };
}
