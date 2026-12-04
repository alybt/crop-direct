"use client";

import { listingCropLabel, listingGradeLabel } from "@/shared/lib/listings";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useBranchWorkspace } from "@/shared/hooks/use-branch-workspace";
import { useAsync } from "@/shared/hooks/use-async";
import { loadFullCycles, loadManagerListings } from "@/shared/api/aggregate";
import { listOffers, updateOffer } from "@/shared/api/resources";
import { api, getErrorMessage } from "@/shared/api/client";
import type { Cycle, Deal, Listing, Offer } from "@/shared/types";
import { OFFER_STATUS_LABELS, OFFER_STATUS_TONES } from "@/shared/constants";
import { rankOffers } from "@/shared/lib/finance";
import { offerWasReopened } from "@/shared/lib/offers";
import {
  addDaysInput,
  dateLabel,
  displayName,
  gradeLabel,
  gradeTone,
  kg,
  num,
  percent,
  peso,
  titleCase,
} from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Field, Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { OfferDetailModal } from "@/shared/ui/offer-detail-modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  ArrowRight,
  Calculator,
  CheckCircle,
  Clock,
  Eye,
  Handshake,
  Leaf,
  RefreshCw,
  ShieldCheck,
  Store,
  Tag,
  TrendingDown,
  TrendingUp,
  X,
} from "@/shared/ui/icons";

interface OffersData {
  listings: Listing[];
  offers: Offer[];
  cycles: Cycle[];
}

type OfferTab = "all" | "pending" | "accepted" | "lost" | "rejected";

export function OffersView() {
  const router = useRouter();
  const { user, canSell } = useAuth();
  const branchId = useBranchWorkspace();
  const { toast } = useToast();

  const isBuyer = user?.role === "buyer";
  const isAdmin = user?.role === "admin";
  const isSellerRole =
    user?.role === "manager" ||
    user?.role === "farmer" ||
    user?.role === "business_owner";
  const canManageOffers = isSellerRole && canSell;

  const { data, loading, error, refetch } = useAsync<OffersData>(async () => {
    if (!user) return { listings: [], offers: [], cycles: [] };

    if (user.role === "buyer") {
      const offers = await listOffers({ buyer_id: user.id });
      return { listings: [], offers, cycles: [] };
    }

    if (
      user.role === "manager" ||
      user.role === "farmer" ||
      (user.role === "business_owner" && branchId)
    ) {
      const [cycles, listings, offers] = await Promise.all([
        loadFullCycles(user.id, branchId),
        loadManagerListings(user.id, branchId),
        listOffers().catch(() => [] as Offer[]),
      ]);
      const listingIds = new Set(listings.map((listing) => listing.id));
      const relevant = offers
        .filter((offer) => listingIds.has(offer.listing_id))
        .map((offer) => {
          const listing = listings.find((item) => item.id === offer.listing_id);
          const cycle = cycles.find((item) => item.id === listing?.stock?.cycle_id);
          if (!listing) return offer;
          return {
            ...offer,
            listing: {
              ...listing,
              stock: listing.stock
                ? { ...listing.stock, cycle: cycle ?? listing.stock.cycle }
                : listing.stock,
            },
          } satisfies Offer;
        });
      return { listings, offers: relevant, cycles };
    }

    const offers = await listOffers();
    return { listings: [], offers, cycles: [] };
  }, [
    user?.id,
    user?.role,
    branchId,
    user?.managed_branch_can_sell,
  ]);

  const [tab, setTab] = useState<OfferTab>("all");
  const [acceptTarget, setAcceptTarget] = useState<Offer | null>(null);
  const [expensesTarget, setExpensesTarget] = useState<Offer | null>(null);
  const [detailTarget, setDetailTarget] = useState<{
    offer: Offer;
    rank: number;
    total: number;
  } | null>(null);
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<number | null>(null);

  const offers = useMemo(() => data?.offers ?? [], [data]);
  const harvestHref = branchId ? `/harvest?branch_id=${branchId}` : "/harvest";

  const groups = useMemo(() => {
    const map = new Map<number, { listing: Listing | undefined; offers: Offer[] }>();
    for (const offer of offers) {
      const current = map.get(offer.listing_id) ?? { listing: offer.listing, offers: [] };
      current.offers.push(offer);
      map.set(offer.listing_id, current);
    }
    return [...map.entries()].map(([listingId, group]) => ({
      listingId,
      listing: group.listing,
      ranked: rankOffers(group.offers),
    }));
  }, [offers]);

  const allRanked = groups.flatMap((group) => group.ranked);
  const pendingCount = offers.filter((offer) => offer.status === "pending").length;
  const belowBreakEven = allRanked.filter((entry) => entry.belowBreakEven).length;
  const bestProfit = allRanked.reduce((best, entry) => Math.max(best, entry.trueNetProfit), 0);

  const filteredGroups = groups
    .map((group) => ({
      ...group,
      totalRanked: group.ranked.length,
      ranked:
        tab === "all"
          ? group.ranked
          : group.ranked.filter((entry) => entry.offer.status === tab),
    }))
    .filter((group) => group.ranked.length > 0);

  const filteredBuyerOffers =
    tab === "all" ? offers : offers.filter((offer) => offer.status === tab);

  async function handleReject(offer: Offer) {
    if (!window.confirm(`Reject ${displayName(offer.buyer)}'s offer?`)) return;
    setRejectingId(offer.id);
    try {
      await updateOffer(offer.id, { status: "rejected" });
      toast({ title: "Offer rejected", variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not reject offer",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setRejectingId(null);
    }
  }

  async function handleWithdraw(offer: Offer) {
    if (!window.confirm("Withdraw this private offer?")) return;
    setWithdrawingId(offer.id);
    try {
      await updateOffer(offer.id, { status: "withdrawn" });
      toast({ title: "Offer withdrawn", variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not withdraw offer",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setWithdrawingId(null);
    }
  }

  if (loading && !data) {
    return <PageLoading label="Loading offers…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isBuyer ? "My bids" : "True-Profit Matchmaker"}
        title={isBuyer ? "My offers" : "Compare buyer offers"}
        description={
          isBuyer
            ? "Track every private bid you have submitted. Only the seller and admins can see it."
            : "Rank eligible offers by true net profit after allocated puhunan, transport, discounts, and selling expenses."
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            {isBuyer ? (
              <LinkButton href="/marketplace" size="sm">
                <Store size={14} /> Browse lots
              </LinkButton>
            ) : !isAdmin ? (
              <LinkButton href={harvestHref} size="sm">
                <Tag size={14} /> Manage listings
              </LinkButton>
            ) : null}
          </>
        }
      />

      {isSellerRole && !canSell ? (
        <Alert tone="info" title="Inventory-only mode">
          Selling permission has not been enabled for your branch assignment yet. Ask your Business
          Owner to grant selling permission before evaluating or awarding buyer offers.
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="error" title="Could not load offers">
          {error}
        </Alert>
      ) : null}

      {isBuyer ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total offers"
              value={String(offers.length)}
              hint="All private bids you submitted"
              icon={<Handshake size={17} />}
            />
            <StatCard
              label="Pending"
              value={String(pendingCount)}
              hint="Awaiting seller decision"
              icon={<Clock size={17} />}
              tone="mango"
            />
            <StatCard
              label="Awarded"
              value={String(offers.filter((offer) => offer.status === "accepted").length)}
              hint="Converted to deals"
              icon={<CheckCircle size={17} />}
              tone="blue"
            />
            <StatCard
              label="Committed value"
              value={peso(
                offers
                  .filter((offer) => offer.status === "accepted")
                  .reduce((total, offer) => {
                    const qty = num(
                      offer.deals?.[0]?.awarded_quantity_kg ??
                        offer.requested_quantity_kg ??
                        offer.listing?.quantity_kg,
                    );
                    return total + num(offer.offered_price_per_kg) * qty;
                  }, 0),
              )}
              hint="Awarded offer value"
              icon={<TrendingUp size={17} />}
              tone="violet"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              value={tab}
              onChange={(value) => setTab(value as OfferTab)}
              items={[
                { value: "all", label: "All", count: offers.length },
                { value: "pending", label: "Pending", count: pendingCount },
                {
                  value: "accepted",
                  label: "Awarded",
                  count: offers.filter((offer) => offer.status === "accepted").length,
                },
                {
                  value: "lost",
                  label: "Lost the Bid",
                  count: offers.filter((offer) => offer.status === "lost").length,
                },
                {
                  value: "rejected",
                  label: "Rejected",
                  count: offers.filter((offer) => offer.status === "rejected").length,
                },
              ]}
            />
          </div>

          {filteredBuyerOffers.length === 0 ? (
            <EmptyState
              icon={<Handshake size={22} />}
              title={offers.length === 0 ? "No offers yet" : "No offers in this status"}
              description="Browse the marketplace, open a lot, and submit a private offer to the seller."
              action={
                <LinkButton href="/marketplace" size="sm">
                  Browse marketplace <ArrowRight size={14} />
                </LinkButton>
              }
            />
          ) : (
            <Card className="overflow-hidden">
              <TableWrap>
                <THead>
                  <TR>
                    <TH scope="col">Crop lot and grade</TH>
                    <TH scope="col">Quantity</TH>
                    <TH scope="col">Your price</TH>
                    <TH scope="col">Value</TH>
                    <TH scope="col">Valid until</TH>
                    <TH scope="col">Status</TH>
                    <TH scope="col">Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {filteredBuyerOffers.map((offer) => {
                    const listing = offer.listing;
                    const farmer = listing?.stock?.cycle?.farmer;
                    const location = [farmer?.city_municipality, farmer?.province].filter(Boolean).join(" ? ");
                    const requested = offer.requested_quantity_kg ?? listing?.quantity_kg;
                    const awarded = offer.status === "accepted" ? offer.deals?.[0]?.awarded_quantity_kg : null;
                    const value = num(offer.offered_price_per_kg) * num(awarded ?? requested);
                    return (
                      <TR key={offer.id}>
                        <TD>
                          <p className="font-semibold">{listingCropLabel(listing ?? undefined)}</p>
                          {listing && <p className="text-xs text-stone-600">{listingGradeLabel(listing)}</p>}
                          {farmer && <p className="text-xs text-stone-600">{displayName(farmer)}{location && ` · ${location}`}</p>}
                        </TD>
                        <TD className="whitespace-nowrap">
                          {requested == null ? "—" : `${kg(requested)} requested`}
                          {awarded != null && <p className="font-semibold">{kg(awarded)} awarded</p>}
                        </TD>
                        <TD className="whitespace-nowrap">{peso(offer.offered_price_per_kg)}/kg</TD>
                        <TD className="whitespace-nowrap">
                          <span className="font-semibold">{requested == null && awarded == null ? "—" : peso(value)}</span>
                          <p className="text-xs text-stone-600">{awarded != null ? "Awarded value" : "Offer value"}</p>
                        </TD>
                        <TD className="whitespace-nowrap">{dateLabel(offer.valid_until)}</TD>
                        <TD className="whitespace-nowrap">
                          <Badge tone={OFFER_STATUS_TONES[offer.status ?? ""] ?? "stone"} dot>
                            {OFFER_STATUS_LABELS[offer.status ?? ""] ?? titleCase(offer.status)}
                          </Badge>
                        </TD>
                        <TD className="whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <LinkButton href={`/marketplace/${offer.listing_id}`} variant="outline" size="sm">
                              {offerWasReopened(offer) ? "Submit new offer" : "View lot"} <ArrowRight size={13} />
                            </LinkButton>
                            {offer.status === "pending" && (
                              <Button variant="ghost" size="sm" loading={withdrawingId === offer.id}
                                onClick={() => handleWithdraw(offer)} className="text-stone-500 hover:text-red-600">
                                <X size={14} /> Withdraw
                              </Button>
                            )}
                          </div>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </TableWrap>
              <div className="flex flex-wrap justify-between gap-2 border-t border-stone-100 px-4 py-3 text-xs text-stone-600">
                <span>Showing {filteredBuyerOffers.length} of {offers.length} submitted offers</span>
                <span>Other buyers cannot see your offers.</span>
              </div>
            </Card>
          )}
        </>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Offers received"
              value={String(offers.length)}
              hint={`${groups.length} listing${groups.length === 1 ? "" : "s"} with bids`}
              icon={<Handshake size={17} />}
            />
            <StatCard
              label="Pending decisions"
              value={String(pendingCount)}
              hint="Still waiting for your response"
              icon={<Clock size={17} />}
              tone="mango"
            />
            <StatCard
              label="Best true net profit"
              value={peso(bestProfit)}
              hint="Highest after puhunan and selling costs"
              icon={<TrendingUp size={17} />}
              tone="blue"
            />
            <StatCard
              label="Below break-even"
              value={String(belowBreakEven)}
              hint="Offers that would lose money"
              icon={<TrendingDown size={17} />}
              tone="violet"
            />
          </div>

          <Tabs
            value={tab}
            onChange={(value) => setTab(value as OfferTab)}
            items={[
              { value: "all", label: "All", count: offers.length },
              { value: "pending", label: "Pending", count: pendingCount },
              {
                value: "accepted",
                label: "Awarded",
                count: offers.filter((offer) => offer.status === "accepted").length,
              },
              {
                value: "lost",
                label: "Lost the Bid",
                count: offers.filter((offer) => offer.status === "lost").length,
              },
              {
                value: "rejected",
                label: "Rejected",
                count: offers.filter((offer) => offer.status === "rejected").length,
              },
            ]}
          />

          {filteredGroups.length === 0 ? (
            <EmptyState
              icon={<Handshake size={22} />}
              title={offers.length === 0 ? "No offers received yet" : "No offers in this status"}
              description="Publish a harvest lot in the marketplace so buyers can submit private offers."
              action={
                !isAdmin ? (
                  <LinkButton href={harvestHref} size="sm">
                    <Tag size={14} /> Manage listings
                  </LinkButton>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-5">
              {filteredGroups.map((group) => {
                const listing = group.listing;
                return (
                  <Card key={group.listingId}>
                    <CardHeader>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle>
                            {listing?.stock?.cycle?.crop?.crop_name ?? "Crop lot"}
                          </CardTitle>
                          <Badge tone={gradeTone(listing?.stock?.quality_grade)}>
                            {gradeLabel(listing?.stock?.quality_grade)}
                          </Badge>
                          {listing?.minimum_bid_per_kg != null ? (
                            <Badge tone="amber">
                              Min {peso(listing.minimum_bid_per_kg)}/kg
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 text-sm text-stone-500">
                          {kg(listing?.quantity_kg)} listed at {peso(listing?.asking_price_per_kg)}
                          /kg
                        </p>
                      </div>
                      <LinkButton
                        href={`/marketplace/${group.listingId}`}
                        variant="outline"
                        size="sm"
                      >
                        View lot <ArrowRight size={13} />
                      </LinkButton>
                    </CardHeader>
                    <CardContent className="px-0 pb-0 pt-3">
                      <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2 sm:px-6 xl:hidden">
                        {group.ranked.map((entry) => {
                          const best = entry.isRecommended && entry.offer.status === "pending";
                          const extraCosts =
                            entry.transportCost + entry.discountAmount + entry.otherSellingExpenses;
                          const buyerVerified =
                            entry.offer.buyer?.verification === "verified" ||
                            entry.offer.buyer?.verification === "approved";

                          return (
                            <div
                              key={entry.offer.id}
                              onClick={() =>
                                setDetailTarget({
                                  offer: entry.offer,
                                  rank: entry.rank,
                                  total: group.totalRanked,
                                })
                              }
                              className={`flex cursor-pointer flex-col rounded-2xl border p-4 transition ${
                                best
                                  ? "border-brand-200 bg-brand-50/50"
                                  : "border-stone-200 bg-white hover:border-brand-300"
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <span
                                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                                      best
                                        ? "bg-brand-700 text-white"
                                        : "bg-stone-100 text-stone-500"
                                    }`}
                                  >
                                    {entry.rank}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="truncate text-sm font-semibold text-stone-900">
                                        {displayName(entry.offer.buyer)}
                                      </p>
                                      {best ? <Badge tone="emerald">Recommended</Badge> : null}
                                    </div>
                                    <p className="truncate text-[11px] text-stone-400">
                                      {buyerVerified ? (
                                        <span className="inline-flex items-center gap-1 text-emerald-600">
                                          <ShieldCheck size={11} /> Verified buyer
                                        </span>
                                      ) : (
                                        "Verification pending"
                                      )}
                                    </p>
                                  </div>
                                </div>
                                <Badge
                                  tone={OFFER_STATUS_TONES[entry.offer.status ?? ""] ?? "stone"}
                                  dot
                                  className="shrink-0"
                                >
                                  {OFFER_STATUS_LABELS[entry.offer.status ?? ""] ??
                                    titleCase(entry.offer.status)}
                                </Badge>
                              </div>

                              <div className="mt-3 grid grid-cols-2 gap-2">
                                <div className="rounded-xl bg-stone-50 p-3">
                                  <p className="text-[10px] uppercase tracking-wide text-stone-400">
                                    Offer
                                  </p>
                                  <p className="mt-0.5 break-words text-sm font-semibold text-stone-900">
                                    {peso(entry.offer.offered_price_per_kg)}/kg
                                  </p>
                                  {entry.belowConfirmedMinimum ? (
                                    <Badge tone="red" className="mt-1.5">
                                      Below minimum
                                    </Badge>
                                  ) : entry.belowBreakEven ? (
                                    <Badge tone="red" className="mt-1.5">
                                      Below break-even
                                    </Badge>
                                  ) : (
                                    <p className="mt-0.5 text-[10px] text-stone-500">
                                      {peso(entry.priceGap)}/kg over floor
                                    </p>
                                  )}
                                </div>
                                <div className="rounded-xl bg-brand-50 p-3">
                                  <p className="text-[10px] uppercase tracking-wide text-brand-600">
                                    True net profit
                                  </p>
                                  <p
                                    className={`mt-0.5 break-words text-sm font-semibold ${
                                      entry.trueNetProfit >= 0
                                        ? "text-emerald-700"
                                        : "text-red-600"
                                    }`}
                                  >
                                    {peso(entry.trueNetProfit)}
                                  </p>
                                  <p className="mt-0.5 text-[10px] text-stone-500">
                                    {percent(entry.margin)} margin
                                  </p>
                                </div>
                              </div>

                              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-stone-500">
                                <span>{kg(entry.quantity)} requested</span>
                                {entry.remainingToReleaseKg > 0 ? (
                                  <span className="text-amber-700">
                                    {kg(entry.remainingToReleaseKg)} left to relist
                                  </span>
                                ) : null}
                                <span>Gross {peso(entry.grossPayout)}</span>
                                <span>Puhunan {peso(entry.allocatedPuhunan)}</span>
                                {extraCosts > 0 ? <span>Costs {peso(extraCosts)}</span> : null}
                                <span>Valid until {dateLabel(entry.offer.valid_until)}</span>
                              </div>

                              <div
                                className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3"
                                onClick={(event) => event.stopPropagation()}
                              >
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`View details for ${displayName(entry.offer.buyer)}'s offer`}
                                  onClick={() =>
                                    setDetailTarget({
                                      offer: entry.offer,
                                      rank: entry.rank,
                                      total: group.totalRanked,
                                    })
                                  }
                                >
                                  <Eye size={14} /> Details
                                </Button>
                                {canManageOffers && entry.offer.status === "pending" ? (
                                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setExpensesTarget(entry.offer)}
                                    >
                                      <Calculator size={13} /> Costs
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      loading={rejectingId === entry.offer.id}
                                      onClick={() => handleReject(entry.offer)}
                                      className="text-stone-500 hover:text-red-600"
                                    >
                                      {rejectingId !== entry.offer.id ? <X size={14} /> : null}
                                      Reject
                                    </Button>
                                    <Button
                                      size="sm"
                                      disabled={!entry.isEligible}
                                      onClick={() => setAcceptTarget(entry.offer)}
                                    >
                                      <CheckCircle size={13} /> Award
                                    </Button>
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden xl:block">
                        <TableWrap>
                          <THead>
                            <TR>
                              <TH>#</TH>
                              <TH>Buyer</TH>
                              <TH>Offer &amp; qty</TH>
                              <TH>Gross</TH>
                              <TH>Puhunan &amp; costs</TH>
                              <TH>True net profit</TH>
                              <TH>Status</TH>
                              <TH />
                            </TR>
                          </THead>
                          <TBody>
                            {group.ranked.map((entry) => {
                              const best = entry.isRecommended && entry.offer.status === "pending";
                              const extraCosts =
                                entry.transportCost +
                                entry.discountAmount +
                                entry.otherSellingExpenses;
                              const buyerVerified =
                                entry.offer.buyer?.verification === "verified" ||
                                entry.offer.buyer?.verification === "approved";

                              return (
                                <TR
                                  key={entry.offer.id}
                                  className={`cursor-pointer ${best ? "bg-brand-50/60" : ""}`}
                                  onClick={() =>
                                    setDetailTarget({
                                      offer: entry.offer,
                                      rank: entry.rank,
                                      total: group.totalRanked,
                                    })
                                  }
                                >
                                  <TD>
                                    <span
                                      className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-bold ${
                                        best
                                          ? "bg-brand-700 text-white"
                                          : "bg-stone-100 text-stone-500"
                                      }`}
                                    >
                                      {entry.rank}
                                    </span>
                                  </TD>
                                  <TD>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="font-semibold text-stone-900">
                                        {displayName(entry.offer.buyer)}
                                      </p>
                                      {best ? <Badge tone="emerald">Recommended</Badge> : null}
                                    </div>
                                    <p className="text-[11px] text-stone-400">
                                      {buyerVerified ? (
                                        <span className="inline-flex items-center gap-1 text-emerald-600">
                                          <ShieldCheck size={11} /> Verified buyer
                                        </span>
                                      ) : (
                                        "Verification pending"
                                      )}
                                    </p>
                                  </TD>
                                  <TD>
                                    <p className="font-medium">
                                      {peso(entry.offer.offered_price_per_kg)}/kg ·{" "}
                                      {kg(entry.quantity)}
                                    </p>
                                    {entry.remainingToReleaseKg > 0 ? (
                                      <p className="text-[11px] text-amber-700">
                                        {kg(entry.remainingToReleaseKg)} remaining to relist
                                      </p>
                                    ) : null}
                                    {entry.belowConfirmedMinimum ? (
                                      <Badge tone="red" className="mt-1">
                                        Below minimum
                                      </Badge>
                                    ) : entry.belowBreakEven ? (
                                      <Badge tone="red" className="mt-1">
                                        Below break-even
                                      </Badge>
                                    ) : (
                                      <span className="text-[11px] text-stone-400">
                                        {peso(entry.priceGap)}/kg over floor
                                      </span>
                                    )}
                                  </TD>
                                  <TD>{peso(entry.grossPayout)}</TD>
                                  <TD>
                                    <p>{peso(entry.allocatedPuhunan)}</p>
                                    {extraCosts > 0 ? (
                                      <p className="text-[11px] text-stone-400">
                                        + {peso(extraCosts)} selling costs
                                      </p>
                                    ) : null}
                                  </TD>
                                  <TD>
                                    <p
                                      className={`font-semibold ${
                                        entry.trueNetProfit >= 0
                                          ? "text-emerald-700"
                                          : "text-red-600"
                                      }`}
                                    >
                                      {peso(entry.trueNetProfit)}
                                    </p>
                                    <p className="text-[11px] text-stone-400">
                                      {percent(entry.margin)} margin
                                    </p>
                                  </TD>
                                  <TD>
                                    <Badge
                                      tone={OFFER_STATUS_TONES[entry.offer.status ?? ""] ?? "stone"}
                                      dot
                                    >
                                      {OFFER_STATUS_LABELS[entry.offer.status ?? ""] ??
                                        titleCase(entry.offer.status)}
                                    </Badge>
                                  </TD>
                                  <TD onClick={(event) => event.stopPropagation()}>
                                    <div className="flex items-center gap-1.5">
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        aria-label={`View details for ${displayName(entry.offer.buyer)}'s offer`}
                                        onClick={() =>
                                          setDetailTarget({
                                            offer: entry.offer,
                                            rank: entry.rank,
                                            total: group.totalRanked,
                                          })
                                        }
                                      >
                                        <Eye size={14} />
                                      </Button>
                                      {canManageOffers && entry.offer.status === "pending" ? (
                                        <>
                                          <Button
                                            variant="outline"
                                            size="sm"
                                            title="Enter transport, discount, and selling expenses"
                                            onClick={() => setExpensesTarget(entry.offer)}
                                          >
                                            <Calculator size={13} /> Costs
                                          </Button>
                                          <Button
                                            size="sm"
                                            disabled={!entry.isEligible}
                                            onClick={() => setAcceptTarget(entry.offer)}
                                          >
                                            <CheckCircle size={13} /> Award
                                          </Button>
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            loading={rejectingId === entry.offer.id}
                                            onClick={() => handleReject(entry.offer)}
                                            className="text-stone-400 hover:text-red-600"
                                            aria-label="Reject offer"
                                          >
                                            {rejectingId !== entry.offer.id ? (
                                              <X size={14} />
                                            ) : null}
                                          </Button>
                                        </>
                                      ) : (
                                        <span className="text-[11px] text-stone-400">—</span>
                                      )}
                                    </div>
                                  </TD>
                                </TR>
                              );
                            })}
                          </TBody>
                        </TableWrap>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          <Alert tone="info" title="How True-Profit ranking works">
            <span className="flex flex-wrap items-center gap-1.5">
              <Leaf size={13} /> True net profit = (offer price × kilos) − allocated puhunan −
              transport − applicable discounts − other selling expenses. Use &ldquo;Costs&rdquo; on
              any pending offer to refine its ranking before awarding one winner.
            </span>
          </Alert>
        </>
      )}

      <MatchmakerExpensesModal
        offer={expensesTarget}
        onClose={() => setExpensesTarget(null)}
        onSaved={() => {
          setExpensesTarget(null);
          toast({
            title: "Matchmaker costs updated",
            description: "True net profit and offer rankings have been recalculated.",
            variant: "success",
          });
          refetch();
        }}
      />

      <AwardOfferModal
        offer={acceptTarget}
        onClose={() => setAcceptTarget(null)}
        onAccepted={(deal, releasedKg) => {
          setAcceptTarget(null);
          toast({
            title: "Offer awarded",
            description:
              releasedKg > 0
                ? `${kg(releasedKg)} was released back to harvest inventory for manual relisting.`
                : "The original listing is closed and the deal is ready for downpayment.",
            variant: "success",
          });
          refetch();
          router.push(`/deals/${deal.id}`);
        }}
        onError={(message) =>
          toast({ title: "Could not award offer", description: message, variant: "error" })
        }
      />

      <OfferDetailModal
        offer={detailTarget?.offer ?? null}
        onClose={() => setDetailTarget(null)}
        rank={detailTarget?.rank}
        totalOffers={detailTarget?.total}
        footer={
          canManageOffers && detailTarget?.offer.status === "pending" ? (
            <>
              <Button variant="outline" onClick={() => setDetailTarget(null)}>
                Close
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  const target = detailTarget.offer;
                  setDetailTarget(null);
                  setExpensesTarget(target);
                }}
              >
                <Calculator size={14} /> Edit costs
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  const target = detailTarget.offer;
                  setDetailTarget(null);
                  handleReject(target);
                }}
                className="text-stone-500 hover:text-red-600"
              >
                <X size={14} /> Reject
              </Button>
              <Button
                onClick={() => {
                  const target = detailTarget.offer;
                  setDetailTarget(null);
                  setAcceptTarget(target);
                }}
              >
                <CheckCircle size={15} /> Award offer
              </Button>
            </>
          ) : undefined
        }
      />
    </div>
  );
}

function MatchmakerExpensesModal({
  offer,
  onClose,
  onSaved,
}: {
  offer: Offer | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [transport, setTransport] = useState("0");
  const [discount, setDiscount] = useState("0");
  const [other, setOther] = useState("0");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!offer) return;
    setTransport(String(num(offer.estimated_transport_cost ?? 0)));
    setDiscount(String(num(offer.applicable_discount_amount ?? 0)));
    setOther(String(num(offer.other_selling_expenses ?? 0)));
    setError(null);
  }, [offer]);

  const approvedDiscounts = offer?.matchmaker?.buyer_approved_discounts ?? [];

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!offer || saving) return;
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/api/offers/${offer.id}/matchmaker`, {
        estimated_transport_cost: transport === "" ? 0 : Number(transport),
        applicable_discount_amount: discount === "" ? 0 : Number(discount),
        other_selling_expenses: other === "" ? 0 : Number(other),
      });
      onSaved();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(offer)}
      onClose={() => {
        if (!saving) onClose();
      }}
      dismissible={!saving}
      title="Evaluate offer selling costs"
      description={
        offer
          ? `Adjust seller-side expenses for ${displayName(offer.buyer)}'s offer to compare True Net Profit accurately.`
          : undefined
      }
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="matchmaker-expenses-form" loading={saving}>
            Save &amp; recalculate
          </Button>
        </>
      }
    >
      <form id="matchmaker-expenses-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        {approvedDiscounts.length > 0 ? (
          <Alert tone="info" title="Approved buyer discounts">
            Verified discounts on file: {approvedDiscounts.join(", ")}.
          </Alert>
        ) : null}
        <Field label="Estimated transport cost (₱)" hint="Seller-paid delivery or hauling.">
          <Input
            type="number"
            min="0"
            max="99999999.99"
            step="0.01"
            value={transport}
            onChange={(event) => setTransport(event.target.value)}
          />
        </Field>
        <Field label="Applicable discount amount (₱)" hint="Total peso discount granted, if any.">
          <Input
            type="number"
            min="0"
            max="99999999.99"
            step="0.01"
            value={discount}
            onChange={(event) => setDiscount(event.target.value)}
          />
        </Field>
        <Field label="Other selling expenses (₱)" hint="Crates, labor, market fees, etc.">
          <Input
            type="number"
            min="0"
            max="99999999.99"
            step="0.01"
            value={other}
            onChange={(event) => setOther(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

function AwardOfferModal({
  offer,
  onClose,
  onAccepted,
  onError,
}: {
  offer: Offer | null;
  onClose: () => void;
  onAccepted: (deal: Deal, releasedKg: number) => void;
  onError: (message: string) => void;
}) {
  const listedKg = offer ? num(offer.listing?.quantity_kg) : 0;
  const requestedKg = offer ? num(offer.requested_quantity_kg ?? listedKg) : 0;
  const maxAwardableKg = Math.min(listedKg, requestedKg);
  const price = offer ? num(offer.offered_price_per_kg) : 0;

  const [awardedQty, setAwardedQty] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(addDaysInput(7));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!offer) return;
    setAwardedQty(maxAwardableKg > 0 ? String(maxAwardableKg) : "");
    setDeliveryDate(addDaysInput(7));
    setError(null);
  }, [offer?.id, maxAwardableKg, offer]);

  const awardedValue = Number(awardedQty) || 0;
  const qtyValid = awardedValue > 0 && awardedValue <= maxAwardableKg;
  const releasedKg = qtyValid
    ? Math.max(0, Math.round((listedKg - awardedValue) * 100) / 100)
    : 0;

  async function handleAward() {
    if (!offer || saving) return;
    if (!qtyValid) {
      setError(`Enter an awarded quantity between 0.01 kg and ${maxAwardableKg} kg.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await api.post<Deal>("/api/deals", {
        offer_id: offer.id,
        awarded_quantity_kg: Number(awardedValue.toFixed(2)),
        delivery_date: deliveryDate || null,
      });
      onAccepted(response.data, releasedKg);
    } catch (reason: unknown) {
      const message = getErrorMessage(reason);
      setError(message);
      onError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(offer)}
      onClose={() => {
        if (!saving) onClose();
      }}
      dismissible={!saving}
      title="Award this offer?"
      description="This selects one winning buyer, closes the original listing, and creates a deal awaiting downpayment. Other pending offers will show Lost the Bid."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleAward} loading={saving} disabled={!qtyValid}>
            <CheckCircle size={15} /> Award &amp; create deal
          </Button>
        </>
      }
    >
      {error ? <Alert tone="error">{error}</Alert> : null}
      {offer ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-stone-50 p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-stone-500">Buyer</span>
              <span className="font-semibold text-stone-900">{displayName(offer.buyer)}</span>
            </div>
            <div className="mt-2 flex items-center justify-between text-sm">
              <span className="text-stone-500">Agreed price</span>
              <span className="font-semibold text-stone-900">{peso(price)}/kg</span>
            </div>
            <div className="mt-2 flex items-center justify-between text-sm">
              <span className="text-stone-500">Buyer requested</span>
              <span className="font-semibold text-stone-900">
                {kg(requestedKg)} of {kg(listedKg)} listed
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-stone-200 pt-2 text-sm">
              <span className="text-stone-500">Gross deal value</span>
              <span className="font-semibold text-brand-700">
                {peso(price * (qtyValid ? awardedValue : 0))}
              </span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Awarded quantity (kg)"
              hint={`Max ${kg(maxAwardableKg)}`}
              required
            >
              <Input
                type="number"
                min="0.01"
                max={maxAwardableKg}
                step="0.01"
                required
                value={awardedQty}
                onChange={(event) => setAwardedQty(event.target.value)}
              />
            </Field>
            <Field label="Target delivery date" required>
              <Input
                type="date"
                required
                value={deliveryDate}
                onChange={(event) => setDeliveryDate(event.target.value)}
              />
            </Field>
          </div>

          {qtyValid && releasedKg > 0 ? (
            <Alert tone="info" title="Remaining stock will return to inventory">
              This original listing will close and <strong>{kg(releasedKg)}</strong> will be
              released back to your harvest inventory so you can manually relist it whenever you are
              ready.
            </Alert>
          ) : qtyValid ? (
            <p className="text-xs text-stone-500">
              Full listed quantity awarded — no remaining stock to release, and the original listing
              will close.
            </p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}