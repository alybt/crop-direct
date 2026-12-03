import type { Metadata } from "next";
import { CycleDetailView } from "@/features/cycles";

export const instant = false;

export const metadata: Metadata = {
  title: "Cycle details",
};

export default async function CyclePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ branch_id?: string | string[] }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const branchParam = Array.isArray(query.branch_id)
    ? query.branch_id[0]
    : query.branch_id;
  const branchId = branchParam ? Number(branchParam) : undefined;
  const validBranchId =
    branchId !== undefined && Number.isInteger(branchId) && branchId > 0
      ? branchId
      : undefined;

  return <CycleDetailView cycleId={Number(id)} branchId={validBranchId} />;
}
