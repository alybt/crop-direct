import { Suspense } from "react";
import { CycleDetailView } from "@/features/cycles/components/cycle-detail-view";
import { PageLoading } from "@/shared/ui/spinner";

async function CyclePageContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ branch_id?: string | string[] }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const rawBranch = Array.isArray(query.branch_id) ? query.branch_id[0] : query.branch_id;
  const parsedBranch = rawBranch && /^[1-9]\d*$/.test(rawBranch) ? Number(rawBranch) : undefined;

  return <CycleDetailView cycleId={Number(id)} branchId={parsedBranch} />;
}

export default function CyclePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ branch_id?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<PageLoading label="Loading cycle details…" />}>
      <CyclePageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}