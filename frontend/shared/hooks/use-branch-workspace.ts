"use client";

import { useSearchParams } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";

export function useBranchWorkspace(): number | undefined {
  const { user } = useAuth();
  const raw = useSearchParams().get("branch_id");
  if (raw && /^[1-9]\d*$/.test(raw)) {
    const id = Number(raw);
    if (Number.isSafeInteger(id)) return id;
  }
  return user?.role === "manager" && user.managed_branch_id
    ? user.managed_branch_id
    : undefined;
}