"use client";

import { useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { listAdjustments, listDeals, listListings, updateDeal } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Adjustment, Deal, Listing } from "@/shared/types";
import { dealAgreedPrice, dealQuantity, discountImpact, isTransportAdjustment } from "@/shared/lib/finance";
import { dateLabel, displayName, kg, num, peso, titleCase } from "@/shared/lib/format";
import { DEAL_STATUS_LABELS, DEAL_STATUS_TONES } from "@/shared/constants";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import {
  CheckCircle,
  Clock,
  Handshake,
  Percent,
  RefreshCw,
  ShieldCheck,
  X,
} from "@/shared/ui/icons";

type DiscountTab = "pending" | "approved" | "rejected" | "all";

interface DiscountData {
  deals: Deal[];
  adjustments: Adjustment[];
  listings: Listing[];
}

export function DiscountsView() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<DiscountTab>("pending");
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, loading, error, refetch } = useAsync<DiscountData>(async () => {
    if (!user || user.role !== "admin") return { deals: [], adjustments: [], listings: [] };
    const [deals, adjustments, listings] = await Promise.all([
      listDeals(),
      listAdjustments(),
      listListings(),
    ]);
    return { deals, adjustments, listings };
  }, [user?.id, user?.role]);

  const rows = useMemo(() => {
    if (!data) return [];
    const listingMap = new Map(data.listings.map((listing) => [listing.id, listing]));
    return data.deals
      .map((deal) => {
        const adjustment = [...data.adjustments]
          .filter((item) => item.deal_id === deal.id && !isTransportAdjustment(item))
          .sort((a, b) => b.id - a.id)[0];
        if (!adjustment) return null;
        const listing = listingMap.get(deal.offer?.listing_id ?? -1) ?? deal.offer?.listing;
        return {
          deal,
          adjustment,
          listing,
          seller: listing?.stock?.cycle?.farmer,
          buyer: deal.offer?.buyer,
        };
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
      .sort((a, b) => {
        const pendingA = a.deal.status === "discount_pending" ? 0 : 1;
        const pendingB = b.deal.status === "discount_pending" ? 0 : 1;
        if (pendingA !== pendingB) return pendingA - pendingB;
        return b.adjustment.id - a.adjustment.id;
      });
  }, [data]);

  const counts = {
    pending: rows.filter((row) => row.deal.status === "discount_pending").length,
    approved: rows.filter((row) => row.deal.status === "discount_approved").length,
    rejected: rows.filter((row) => row.deal.status === "discount_rejected").length,
  };

  const filtered = rows.filter((row) => {
    if (tab === "all") return true;
    if (tab === "pending") return row.deal.status === "discount_pending";
    if (tab === "approved") return row.deal.status === "discount_approved";
    return row.deal.status === "discount_rejected";
  });

  const pendingValue = rows
    .filter((row) => row.deal.status === "discount_pending")
    .reduce(
      (total, row) =>
        total +
        discountImpact(row.adjustment.original_price, row.adjustment.revised_price, dealQuantity(row.deal))
          .totalDiscount,
      0,
    );

  async function approve(row: (typeof rows)[number]) {
    const revised = num(row.adjustment.revised_price);
    setBusyId(row.deal.id);
    try {
      await updateDeal(row.deal.id, {
        agreed_price_per_kg: revised,
        agree_price_per_kg: revised,
        status: "discount_approved",
      });
      toast({
        title: "Discount approved",
        description: `Deal #${row.deal.id} now uses ${peso(revised)}/kg.`,
        variant: "success",
      });
      refetch();
    } catch (reason: unknown) {
      toast({ title: "Could not approve discount", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setBusyId(null);
    }
  }

  async function reject(row: (typeof rows)[number]) {
    setBusyId(row.deal.id);
    try {
      await updateDeal(row.deal.id, { status: "discount_rejected" });
      toast({ title: "Discount rejected", variant: "error" });
      refetch();
    } catch (reason: unknown) {
      toast({ title: "Could not reject discount", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setBusyId(null);
    }
  }

  if (!user) return null;

  if (user.role !== "admin") {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Administration" title="Discount approvals" />
        <Alert tone="warning" title="Administrator access required">
          Only administrators can approve seller price changes.
        </Alert>
      </div>
    );
  }

  if (loading && !data) {
    return <PageLoading label="Loading discount requests…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Seller discounts"
        title="Discount approval queue"
        description="Farmers can request a lower agreed price after sorting or transit issues. Approve only when the reason is valid."
        actions={
          <Button variant="outline" size="sm" onClick={refetch}>
            <RefreshCw size={14} /> Refresh
          </Button>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load discounts">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Pending review"
          value={String(counts.pending)}
          hint="Awaiting an admin decision"
          icon={<Clock size={17} />}
          tone="mango"
        />
        <StatCard
          label="Pending reduction"
          value={peso(pendingValue)}
          hint="Total value if all are approved"
          icon={<Percent size={17} />}
          tone="violet"
        />
        <StatCard
          label="Approved"
          value={String(counts.approved)}
          hint="Applied to deal prices"
          icon={<CheckCircle size={17} />}
        />
        <StatCard
          label="Rejected"
          value={String(counts.rejected)}
          hint="Original price preserved"
          icon={<X size={17} />}
          tone="blue"
        />
      </div>

      <Tabs
        value={tab}
        onChange={(value) => setTab(value as DiscountTab)}
        items={[
          { value: "pending", label: "Pending", count: counts.pending },
          { value: "approved", label: "Approved", count: counts.approved },
          { value: "rejected", label: "Rejected", count: counts.rejected },
          { value: "all", label: "All", count: rows.length },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title={rows.length === 0 ? "No discount requests yet" : "Nothing in this queue"}
          description="When a farmer requests a price change on a locked deal, it appears here for review."
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {filtered.map((row) => {
            const impact = discountImpact(
              row.adjustment.original_price,
              row.adjustment.revised_price,
              dealQuantity(row.deal),
            );
            const status = row.deal.status ?? "discount_pending";
            return (
              <Card key={row.adjustment.id}>
                <CardHeader>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>Deal #{row.deal.id}</CardTitle>
                      <Badge tone={DEAL_STATUS_TONES[status] ?? "stone"} dot>
                        {DEAL_STATUS_LABELS[status] ?? titleCase(status)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-stone-500">
                      {displayName(row.buyer)} buying {kg(dealQuantity(row.deal))} from{" "}
                      {displayName(row.seller)}
                    </p>
                  </div>
                  <Badge tone="violet">{peso(impact.totalDiscount)} impact</Badge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-3 text-center">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-stone-400">Original</p>
                      <p className="mt-0.5 text-sm font-semibold text-stone-900">
                        {peso(row.adjustment.original_price)}/kg
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-stone-400">Revised</p>
                      <p className="mt-0.5 text-sm font-semibold text-violet-700">
                        {peso(row.adjustment.revised_price)}/kg
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-stone-400">Reduction</p>
                      <p className="mt-0.5 text-sm font-semibold text-red-600">
                        {peso(impact.discountPerKg)}/kg
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-stone-200 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Seller reason
                    </p>
                    <p className="mt-1 text-sm leading-6 text-stone-700">
                      {row.adjustment.reason ?? "No reason provided."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                    <span className="inline-flex items-center gap-1">
                      <Handshake size={12} /> {peso(dealAgreedPrice(row.deal))}/kg current
                    </span>
                    <span>{dateLabel(row.deal.delivery_date)} target delivery</span>
                  </div>

                  {status === "discount_pending" ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" loading={busyId === row.deal.id} onClick={() => approve(row)}>
                        <CheckCircle size={14} /> Approve discount
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyId === row.deal.id}
                        onClick={() => reject(row)}
                        className="text-red-600 hover:bg-red-50"
                      >
                        <X size={14} /> Reject
                      </Button>
                    </div>
                  ) : (
                    <p className="text-xs text-stone-400">
                      Reviewed · {status === "discount_approved" ? "price updated" : "original price kept"}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Alert tone="info" title="Audit trail">
        Every adjustment stays linked to its deal. Approving updates the deal’s agreed price; rejecting
        preserves the original amount.
      </Alert>
    </div>
  );
}
