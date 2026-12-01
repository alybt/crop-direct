"use client";

import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getCycle } from "@/shared/api/resources";
import type { Cycle } from "@/shared/types";
import {
  cycleCropNamesLabel,
  cycleCropQuantities,
  cycleCropSummary,
  cycleStatusLabel,
  cycleStatusTone,
} from "@/shared/lib/cycles";
import { cyclePuhunan, cycleYield } from "@/shared/lib/finance";
import { dateLabel, displayName, kg, peso } from "@/shared/lib/format";
import { stageLabel } from "@/shared/constants";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  ArrowLeft,
  Calendar,
  Leaf,
  Package,
  RefreshCw,
  Wallet,
} from "@/shared/ui/icons";

export function CycleDetailView({
  cycleId,
  branchId,
}: {
  cycleId: number;
  branchId?: number;
}) {
  const { user } = useAuth();
  const {
    data: cycle,
    loading,
    error,
    refetch,
  } = useAsync<Cycle | null>(async () => {
    if (!user) return null;
    if (!Number.isInteger(cycleId) || cycleId < 1) {
      throw new Error("Invalid cycle ID.");
    }

    return getCycle(cycleId);
  }, [cycleId, user?.id, user?.role, user?.active_role]);

  if (!user) return null;
  if (loading && cycle?.id !== cycleId) {
    return <PageLoading label="Loading cycle details…" />;
  }
  if (!cycle || cycle.id !== cycleId) {
    return (
      <div className="space-y-4">
        <BackLink branchId={branchId} />
        <Alert tone="error" title="Could not load cycle">
          {error ?? "The cycle could not be found or you may not have access."}
        </Alert>
      </div>
    );
  }

  const crops = cycleCropQuantities(cycle);
  const expenses = [...(cycle.expenses ?? [])].sort((a, b) =>
    (b.date ?? b.expense_date ?? "").localeCompare(
      a.date ?? a.expense_date ?? "",
    ),
  );
  const manager = cycle.farmer;

  return (
    <div className="space-y-6">
      <BackLink branchId={branchId} />

      <PageHeader
        eyebrow={`Cycle #${cycle.id}`}
        title={`${cycleCropNamesLabel(cycle)} production cycle`}
        description={`${cycleCropSummary(cycle)} · ${dateLabel(cycle.starting_date ?? cycle.date_from)} – ${dateLabel(cycle.end_date ?? cycle.date_to)}`}
        actions={
          <Button variant="outline" size="sm" onClick={refetch}>
            <RefreshCw size={14} /> Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Crops"
          value={String(crops.length)}
          hint={cycleCropSummary(cycle)}
          icon={<Leaf size={17} />}
          tone="emerald"
        />
        <StatCard
          label="Total puhunan"
          value={peso(cyclePuhunan(cycle))}
          icon={<Wallet size={17} />}
        />
        <StatCard
          label="Harvest yield"
          value={kg(cycleYield(cycle))}
          icon={<Package size={17} />}
          tone="mango"
        />
        <StatCard
          label="Cycle status"
          value={cycleStatusLabel(cycle.status)}
          icon={<Calendar size={17} />}
          tone="stone"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cycle information</CardTitle>
            <Badge tone={cycleStatusTone(cycle.status)} dot>
              {cycleStatusLabel(cycle.status)}
            </Badge>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
            <DetailValue
              label="Manager"
              value={
                manager ? displayName(manager) : `User #${cycle.farmer_id}`
              }
            />
            <DetailValue
              label="Production stage"
              value={stageLabel(cycle.stage)}
            />
            <DetailValue
              label="Planned start"
              value={dateLabel(cycle.starting_date ?? cycle.date_from)}
            />
            <DetailValue
              label="Planned end"
              value={dateLabel(cycle.end_date ?? cycle.date_to)}
            />
            <DetailValue
              label="Duration"
              value={cycle.length_days ? `${cycle.length_days} days` : "—"}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Crops in this cycle</CardTitle>
              <p className="mt-1 text-sm text-stone-500">
                Each crop keeps its own tree or plant count.
              </p>
            </div>
            <Badge tone="stone">{crops.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-2">
            {crops.map((crop) => (
              <div
                key={crop.cropId}
                className="flex items-center justify-between gap-3 rounded-xl bg-stone-50 px-3 py-2.5"
              >
                <span className="text-sm font-semibold text-stone-800">
                  {crop.name}
                </span>
                <span className="text-sm text-stone-500">
                  {crop.quantity == null
                    ? "Quantity not set"
                    : `${crop.quantity} plants/trees`}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Expense records</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Costs recorded for this cycle.
            </p>
          </div>
          <Badge tone="stone">{expenses.length}</Badge>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {expenses.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-stone-500 sm:px-6">
              No expenses have been recorded for this cycle yet.
            </p>
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Date</TH>
                  <TH>Category</TH>
                  <TH>Stage</TH>
                  <TH className="text-right">Amount</TH>
                </TR>
              </THead>
              <TBody>
                {expenses.map((expense) => (
                  <TR key={expense.id}>
                    <TD>{dateLabel(expense.date ?? expense.expense_date)}</TD>
                    <TD>{expense.category ?? "Uncategorized"}</TD>
                    <TD>{stageLabel(expense.stage)}</TD>
                    <TD className="text-right font-semibold text-stone-900">
                      {peso(expense.amount)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function BackLink({ branchId }: { branchId?: number }) {
  const href =
    branchId && branchId > 0 ? `/branches/${branchId}#cycle-list` : "/branches";
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
    >
      <ArrowLeft size={15} /> Back to branch
    </Link>
  );
}

function DetailValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-stone-50 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
        {label}
      </p>
      <p className="mt-1 font-medium text-stone-800">{value}</p>
    </div>
  );
}
