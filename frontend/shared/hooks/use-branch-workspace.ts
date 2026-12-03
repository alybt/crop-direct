"use client";

import { useSearchParams } from "next/navigation";

export function useBranchWorkspace(): number | undefined {
  const raw = useSearchParams().get("branch_id");
  if (!raw || !/^[1-9]\d*$/.test(raw)) return undefined;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : undefined;
}
