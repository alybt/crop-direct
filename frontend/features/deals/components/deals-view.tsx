"use client";

import { useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useAsync } from "@/shared/hooks/use-async";
import type { Deal } from "@/shared/types";
import {
  dealAgreedPrice,
  dealDeductedKg,
  dealDeductedValue,
  dealGrossValue,
  dealInterest,
  dealIsOverdue,
  dealNetProfit,
  dealOriginalValue,
  dealOutstanding,
  dealPuhunan,
  dealQuantity,
  dealTransport,
  dealTotalPaid,
} from "@/shared/lib/finance";
import {
  dateLabel,
  displayName,
  gradeLabel,
  gradeTone,
  kg,
  percent,
  peso,
  titleCase,
} from "@/shared/lib/format";
import { DEAL_STATUS_LABELS, DEAL_STATUS_TONES } from "@/shared/constants";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Progress } from "@/shared/ui/progress";
import { Tabs } from "@/shared/ui/tabs";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle,
  ClipboardCheck,
  Clock,
  Handshake,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Store,
  Truck,
  Wallet,
} from "@/shared/ui/icons";
import { DEAL_STEPS, dealStatus, loadDealsForUser, stepIndex } from "@/features/deals/lib";
import { listingCropLabel } from "@/shared/lib/listings";

type DealTab = "all" | "action" | "locked" | "transit" | "closed";

const ACTION_STATUSES = new Set(["pending_downpayment", "buyer_confirmed", "discount_pending"]);
const LOCKED_STATUSES = new Set(["locked", "discount_approved", "discount_rejected"]);
const TRANSIT_STATUSES = new Set(["in_transit", "at_center", "checking", "inspected"]);
const CLOSED_STATUSES = new Set(["completed", "cancelled", "returned"]);

export function DealsView() {
  const { user } = useAuth();
  const [tab, setTab] = useState<DealTab>("all");

  const { data: deals, loading, error, refetch } = useAsync<Deal[]>(
    () => (user ? loadDealsForUser() : Promise.resolve([])),
    [user?.id, user?.role],
  );

  const allDeals = useMemo(() => deals ?? [], [deals]);
  const sorted = useMemo(
    () =>
      [...allDeals].sort((a, b) => {
        const aDone = CLOSED_STATUSES.has(dealStatus(a)) ? 1 : 0;
        const bDone = CLOSED_STATUSES.has(dealStatus(b)) ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return b.id - a.id;
      }),
    [allDeals],
  );

  const counts = {
    action: allDeals.filter((deal) => ACTION_STATUSES.has(dealStatus(deal))).length,
    locked: allDeals.filter((deal) => LOCKED_STATUSES.has(dealStatus(deal))).length,
    transit: allDeals.filter((deal) => TRANSIT_STATUSES.has(dealStatus(deal))).length,
    closed: allDeals.filter((deal) => CLOSED_STATUSES.has(dealStatus(deal))).length,
  };

  const filtered = sorted.filter((deal) => {
    const status = dealStatus(deal);
    if (tab === "action") return ACTION_STATUSES.has(status);
    if (tab === "locked") return LOCKED_STATUSES.has(status);
    if (tab === "transit") return TRANSIT_STATUSES.has(status);
    if (tab === "closed") return CLOSED_STATUSES.has(status);
    return true;
  });

  const activeDeals = allDeals.filter((deal) => !CLOSED_STATUSES.has(dealStatus(deal)));
  const securedValue = allDeals
    .filter((deal) => !["cancelled", "returned"].includes(dealStatus(deal)))
    .reduce((total, deal) => total + dealGrossValue(deal), 0);
  const outstanding = activeDeals.reduce((total, deal) => total + dealOutstanding(deal), 0);
  const overdueCount = activeDeals.filter((deal) => dealIsOverdue(deal)).length;
  const projectedProfit = activeDeals.reduce((total, deal) => total + dealNetProfit(deal), 0);

  if (loading && !deals) {
    return <PageLoading label="Loading your deals…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Deal lock-in"
        title="Deals in progress"
        description="Track downpayments, price changes, inspections, and final payments. CropDirect records payments for transparency but never moves money."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            {user?.role === "buyer" ? (
              <LinkButton href="/marketplace" size="sm">
                <Store size={14} /> Browse lots
              </LinkButton>
            ) : user?.role === "manager" ? (
              <LinkButton href="/offers" size="sm">
                <Handshake size={14} /> Compare offers
              </LinkButton>
            ) : (
              <LinkButton href="/admin/users" size="sm">
                <ShieldCheck size={14} /> Manage users
              </LinkButton>
            )}
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load deals">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active deals"
          value={String(activeDeals.length)}
          hint={`${counts.action} need attention`}
          icon={<Handshake size={17} />}
        />
        <StatCard
          label="Deal value"
          value={peso(securedValue)}
          hint="Excludes cancelled and returned lots"
          icon={<Wallet size={17} />}
          tone="mango"
        />
        <StatCard
          label="Outstanding"
          value={peso(outstanding)}
          hint={overdueCount ? `${overdueCount} past due · still to be recorded` : "Still to be recorded by buyers"}
          icon={<Clock size={17} />}
          tone={overdueCount ? "amber" : "blue"}
        />
        <StatCard
          label="Projected net profit"
          value={peso(projectedProfit)}
          hint="After puhunan and transport"
          icon={<CheckCircle size={17} />}
          tone="violet"
        />
      </div>

      <Tabs
        value={tab}
        onChange={(value) => setTab(value as DealTab)}
        items={[
          { value: "all", label: "All", count: allDeals.length },
          { value: "action", label: "Needs action", count: counts.action },
          { value: "locked", label: "Locked", count: counts.locked },
          { value: "transit", label: "Delivery", count: counts.transit },
          { value: "closed", label: "Closed", count: counts.closed },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Handshake size={22} />}
          title={allDeals.length === 0 ? "No deals yet" : "No deals in this stage"}
          description={
            user?.role === "buyer"
              ? "When a manager accepts your private offer, the deal appears here so you can record the downpayment."
              : "Accept a buyer offer to create a deal and start the lock-in workflow."
          }
          action={
            user?.role === "buyer" ? (
              <LinkButton href="/marketplace" size="sm">
                Browse marketplace <ArrowRight size={14} />
              </LinkButton>
            ) : (
              <LinkButton href="/offers" size="sm">
                Review offers <ArrowRight size={14} />
              </LinkButton>
            )
          }
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {filtered.map((deal) => (
            <DealCard key={deal.id} deal={deal} role={user?.role} />
          ))}
        </div>
      )}
    </div>
  );
}

function DealCard({ deal, role }: { deal: Deal; role?: string }) {
  const status = dealStatus(deal);
  const quantity = dealQuantity(deal);
  const gross = dealGrossValue(deal);
  const paid = dealTotalPaid(deal);
  const outstanding = dealOutstanding(deal);
  const net = dealNetProfit(deal);
  const cycle = deal.offer?.listing?.stock?.cycle;
  const overdue = dealIsOverdue(deal);
  const step = stepIndex(status);
  const buyer = deal.offer?.buyer;
  const seller = cycle?.farmer;
  const counterpart = role === "buyer" ? seller : buyer;
  const original = dealOriginalValue(deal);
  const deductedValue = dealDeductedValue(deal);
  const amountDue = gross + dealTransport(deal) + dealInterest(deal);
  const paymentBasis = original + dealTransport(deal) + dealInterest(deal);
  const paidProgress = paymentBasis > 0 ? Math.min(100, (paid / paymentBasis) * 100) : 0;
  const spoiledProgress = paymentBasis > 0
    ? Math.min(100 - paidProgress, (deductedValue / paymentBasis) * 100)
    : 0;
  // Spoiled kg are excluded from the bill, but still fill the bar in red so a
  // fully settled deal with sira reads 100% of the original lot.
  const paymentProgress = paidProgress + spoiledProgress;
  const tripCount = deal.deliveries?.length ?? 0;

  return (
    <Card className="flex flex-col">
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={gradeTone(deal.offer?.listing?.stock?.quality_grade)}>
                {gradeLabel(deal.offer?.listing?.stock?.quality_grade)}
              </Badge>
              <span className="text-xs text-stone-400">Deal #{deal.id}</span>
              {tripCount > 0 ? (
                <span className="text-xs text-stone-400">
                  · {tripCount} trip{tripCount === 1 ? "" : "s"}
                </span>
              ) : null}
            </div>
            <h3 className="mt-2 text-base font-semibold text-stone-900">
              {listingCropLabel(deal.offer?.listing)} · {kg(quantity)}
            </h3>
            <p className="mt-0.5 text-xs text-stone-500">
              {peso(dealAgreedPrice(deal))}/kg · {counterpart ? displayName(counterpart) : "Counterparty"}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {overdue ? (
              <Badge tone="red" dot>
                <AlertTriangle size={11} /> Overdue
              </Badge>
            ) : null}
            {deductedValue > 0 ? (
              <Badge tone="red" dot>
                <AlertTriangle size={11} /> Sira {kg(dealDeductedKg(deal))}
              </Badge>
            ) : null}
            <Badge tone={DEAL_STATUS_TONES[status] ?? "stone"} dot>
              {DEAL_STATUS_LABELS[status] ?? titleCase(status)}
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Metric
            label="Deal value"
            value={peso(gross)}
            hint={deductedValue > 0 ? `− ${peso(deductedValue)} sira` : undefined}
            hintTone="text-red-600"
          />
          <Metric label="Puhunan share" value={peso(dealPuhunan(deal))} />
          <Metric
            label="Net profit"
            value={peso(net)}
            tone={net >= 0 ? "text-emerald-700" : "text-red-600"}
          />
          <Metric label="Outstanding" value={peso(outstanding)} />
        </div>

        <div className="space-y-2">
          <Progress
            value={paymentProgress}
            tone={outstanding <= 0 ? "emerald" : "brand"}
            segments={
              deductedValue > 0
                ? [
                    { value: paidProgress, tone: outstanding <= 0 ? "emerald" : "brand" },
                    { value: spoiledProgress, tone: "red" },
                  ]
                : undefined
            }
            label={
              deductedValue > 0 ? (
                <>
                  {peso(paid)} paid + <span className="font-semibold text-red-600">{peso(deductedValue)} sira</span> of{" "}
                  {peso(paymentBasis)}
                </>
              ) : (
                `${peso(paid)} of ${peso(amountDue)} recorded`
              )
            }
            showValue
          />
          <div className="flex items-center justify-between text-[11px] text-stone-400">
            <span>{DEAL_STEPS[Math.max(0, step)]?.label ?? "Workflow"}</span>
            <span className="inline-flex flex-col items-end gap-0.5">
              <span className="inline-flex items-center gap-1">
                <Calendar size={11} /> {dateLabel(deal.delivery_date)}
              </span>
              {deal.due_date ? (
                <span className={overdue ? "text-red-600" : ""}>
                  Balance due {dateLabel(deal.due_date)}
                </span>
              ) : null}
            </span>
          </div>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          <LinkButton href={`/deals/${deal.id}`} size="sm" className="flex-1 sm:flex-none">
            {role === "manager" ? "Manage deal" : "Open deal"} <ArrowRight size={14} />
          </LinkButton>
          {status === "pending_downpayment" ? (
            <Badge tone="amber" dot>
              <Clock size={11} /> Buyer to record downpayment
            </Badge>
          ) : null}
          {status === "locked" ? (
            <Badge tone="emerald" dot>
              <Truck size={11} /> {role === "manager" ? "Ready for dispatch" : "Waiting for dispatch"}
            </Badge>
          ) : null}
          {status === "in_transit" ? (
            <Badge tone="blue" dot>
              <Truck size={11} /> Buyer to confirm arrival
            </Badge>
          ) : null}
          {status === "at_center" ? (
            <Badge tone="amber" dot>
              <MapPin size={11} /> Goods arrived at the center
            </Badge>
          ) : null}
          {status === "checking" ? (
            <Badge tone="blue" dot>
              <ClipboardCheck size={11} /> Buyer checking the goods
            </Badge>
          ) : null}
          {status === "inspected" ? (
            <Badge tone="violet" dot>
              <CheckCircle size={11} /> Checked by bidder · discuss or pay
            </Badge>
          ) : null}
          {status === "discount_pending" ? (
            <Badge tone="violet" dot>
              Price change recorded
            </Badge>
          ) : null}
          {status === "discount_approved" ? (
            <Badge tone="emerald" dot>
              Price updated
            </Badge>
          ) : null}
          {status === "completed" ? (
            <Badge tone="emerald" dot>
              <CheckCircle size={11} /> Settled
            </Badge>
          ) : null}
          {status === "returned" || status === "cancelled" ? (
            <Badge tone="red" dot>
              Refund available
            </Badge>
          ) : null}
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-stone-400">
            {percent(paidProgress, 0)} paid
            {spoiledProgress > 0 ? (
              <span className="font-semibold text-red-600">· {percent(spoiledProgress, 0)} sira</span>
            ) : null}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function Metric({
  label,
  value,
  tone,
  hint,
  hintTone,
}: {
  label: string;
  value: string;
  tone?: string;
  hint?: string;
  hintTone?: string;
}) {
  return (
    <div className="rounded-xl bg-stone-50 p-2.5">
      <p className="text-[10px] uppercase tracking-wide text-stone-400">{label}</p>
      <p className={`mt-0.5 truncate text-sm font-semibold ${tone ?? "text-stone-900"}`}>{value}</p>
      {hint ? (
        <p className={`mt-0.5 truncate text-[10px] font-medium ${hintTone ?? "text-stone-400"}`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
