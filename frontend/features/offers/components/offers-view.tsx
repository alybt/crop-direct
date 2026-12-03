"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { loadManagerListings, loadFullCycles } from "@/shared/api/aggregate";
import { createDeal, listOffers, updateOffer } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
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
  CheckCircle,
  Clock,
  Eye,
  Handshake,
  Leaf,
  Lock,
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
  const { user } = useAuth();
  const { toast } = useToast();

  const { data, loading, error, refetch } = useAsync<OffersData>(async () => {
    if (!user) return { listings: [], offers: [], cycles: [] };

    if (user.role === "buyer") {
      const offers = await listOffers({ buyer_id: user.id });
      return { listings: [], offers, cycles: [] };
    }

    if (user.role === "manager") {
      const [cycles, listings, offers] = await Promise.all([
        loadFullCycles(user.id),
        loadManagerListings(user.id),
        listOffers(),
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
  }, [user?.id, user?.role]);

  const [tab, setTab] = useState<OfferTab>("all");
  const [acceptTarget, setAcceptTarget] = useState<Offer | null>(null);
  const [detailTarget, setDetailTarget] = useState<{
    offer: Offer;
    rank: number;
    total: number;
  } | null>(null);
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<number | null>(null);

  const isBuyer = user?.role === "buyer";
  const isManager = user?.role === "manager";
  const offers = useMemo(() => data?.offers ?? [], [data]);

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
      toast({ title: "Could not reject offer", description: getErrorMessage(reason), variant: "error" });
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
      toast({ title: "Could not withdraw offer", description: getErrorMessage(reason), variant: "error" });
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
        eyebrow={isBuyer ? "My bids" : "Private offers"}
        title={isBuyer ? "My offers" : "Compare buyer offers"}
        description={
          isBuyer
            ? "Track every private bid you have submitted. Only the seller and admins can see it."
            : "Rank every offer by true net profit after allocated puhunan — not just the highest price per kilo."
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
            ) : (
              <LinkButton href="/harvest" size="sm">
                <Tag size={14} /> Manage listings
              </LinkButton>
            )}
          </>
        }
      />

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
                  .reduce(
                    (total, offer) =>
                      total + num(offer.offered_price_per_kg) * num(offer.listing?.quantity_kg),
                    0,
                  ),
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
              className="w-fit rounded-2xl bg-stone-100 p-1.5"
              items={[
                { value: "all", label: "All", count: offers.length },
                { value: "pending", label: "Pending", count: pendingCount },
                {
                  value: "accepted",
                  label: "Awarded",
                  count: offers.filter((offer) => offer.status === "accepted").length,
                },
                { value: "lost", label: "Lost the Bid", count: offers.filter((offer) => offer.status === "lost").length },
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
            <Card className="overflow-hidden rounded-[20px]">
              <TableWrap className="rounded-none">
                <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
                  <THead>
                    <TR className="hover:bg-transparent">
                      <TH className="px-6 py-4">Crop lot &amp; grade</TH>
                      <TH className="px-5 py-4">Lot volume</TH>
                      <TH className="px-5 py-4">Your price</TH>
                      <TH className="px-5 py-4">Total offer value</TH>
                      <TH className="px-5 py-4">Valid until</TH>
                      <TH className="px-5 py-4">Status</TH>
                      <TH className="px-6 py-4 text-right">Action</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {filteredBuyerOffers.map((offer) => {
                      const listing = offer.listing;
                      const quantity = num(listing?.quantity_kg);
                      const value = num(offer.offered_price_per_kg) * quantity;
                      const farmer = listing?.stock?.cycle?.farmer;
                      const location = [farmer?.city_municipality, farmer?.province]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <TR key={offer.id} className="bg-white">
                          <TD className="px-6 py-4">
                            <div className="min-w-[260px]">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-stone-900">
                                  {listing?.stock?.cycle?.crop?.crop_name ?? "Mango lot"}
                                </span>
                                <Badge tone={gradeTone(listing?.stock?.quality_grade)}>
                                  {gradeLabel(listing?.stock?.quality_grade)}
                                </Badge>
                              </div>
                              <p className="mt-1 text-sm text-stone-400">
                                {displayName(farmer)}
                                {location ? ` · ${location}` : ""}
                              </p>
                            </div>
                          </TD>
                          <TD className="whitespace-nowrap px-5 py-4 text-base font-medium text-stone-900">
                            {kg(quantity)}
                          </TD>
                          <TD className="whitespace-nowrap px-5 py-4">
                            <span className="font-semibold text-stone-900">
                              {peso(offer.offered_price_per_kg)}
                            </span>
                            <span className="text-stone-400">/kg</span>
                          </TD>
                          <TD className="whitespace-nowrap px-5 py-4">
                            <span className="inline-flex rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">
                              {peso(value)}
                            </span>
                          </TD>
                          <TD className="whitespace-nowrap px-5 py-4 text-stone-500">
                            {dateLabel(offer.valid_until)}
                          </TD>
                          <TD className="whitespace-nowrap px-5 py-4">
                            <Badge tone={OFFER_STATUS_TONES[offer.status ?? ""] ?? "stone"} dot>
                              {OFFER_STATUS_LABELS[offer.status ?? ""] ?? titleCase(offer.status)}
                            </Badge>
                          </TD>
                          <TD className="whitespace-nowrap px-6 py-4 text-right">
                            <div className="flex flex-col items-end gap-1">
                              <LinkButton
                                href={`/marketplace/${offer.listing_id}`}
                                variant="outline"
                                size="sm"
                                className="rounded-full border-stone-200 px-4 font-medium text-stone-800"
                              >
                                {offerWasReopened(offer) ? "Submit new offer" : "View lot"}{" "}
                                <ArrowRight size={13} />
                              </LinkButton>
                              {offer.status === "pending" ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  loading={withdrawingId === offer.id}
                                  onClick={() => handleWithdraw(offer)}
                                  className="h-7 px-2 text-xs text-stone-400 hover:text-red-600"
                                >
                                  <X size={12} /> Withdraw offer
                                </Button>
                              ) : null}
                            </div>
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </table>
              </TableWrap>
              <div className="flex flex-col gap-3 border-t border-stone-100 bg-stone-50/40 px-6 py-4 text-sm text-stone-500 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Showing <strong className="font-semibold text-stone-800">{filteredBuyerOffers.length}</strong>{" "}
                  of <strong className="font-semibold text-stone-800">{offers.length}</strong> submitted offers
                </span>
                <span className="inline-flex items-center gap-2 text-xs text-stone-400 sm:text-sm">
                  <Lock size={15} className="shrink-0 text-emerald-600" />
                  Private bids are visible only to you, the lot seller, and CropDirect admins
                </span>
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
              hint="Highest after puhunan and transport"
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
              { value: "lost", label: "Lost the Bid", count: offers.filter((offer) => offer.status === "lost").length },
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
                <LinkButton href="/harvest" size="sm">
                  <Tag size={14} /> Manage listings
                </LinkButton>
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
                            {listing?.stock?.cycle?.crop?.crop_name ?? "Mango lot"}
                          </CardTitle>
                          <Badge tone={gradeTone(listing?.stock?.quality_grade)}>
                            {gradeLabel(listing?.stock?.quality_grade)}
                          </Badge>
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
                        {group.ranked.map((entry, index) => {
                          const best = index === 0 && entry.offer.status === "pending";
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
                                    <p className="truncate text-sm font-semibold text-stone-900">
                                      {displayName(entry.offer.buyer)}
                                    </p>
                                    <p className="truncate text-[11px] text-stone-400">
                                      {entry.offer.buyer?.verification === "verified" ? (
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
                                  {entry.belowBreakEven ? (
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
                                <span>{kg(entry.quantity)} lot</span>
                                <span>Gross {peso(entry.grossPayout)}</span>
                                <span>Puhunan {peso(entry.allocatedPuhunan)}</span>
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
                                {isManager && entry.offer.status === "pending" ? (
                                  <div className="ml-auto flex items-center gap-1.5">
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
                            <TH>Offer</TH>
                            <TH>Gross</TH>
                            <TH>Allocated puhunan</TH>
                            <TH>True net profit</TH>
                            <TH>Status</TH>
                            <TH />
                          </TR>
                        </THead>
                        <TBody>
                          {group.ranked.map((entry, index) => {
                            const best = index === 0 && entry.offer.status === "pending";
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
                                  <p className="font-semibold text-stone-900">
                                    {displayName(entry.offer.buyer)}
                                  </p>
                                  <p className="text-[11px] text-stone-400">
                                    {entry.offer.buyer?.verification === "verified" ? (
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
                                    {peso(entry.offer.offered_price_per_kg)}/kg
                                  </p>
                                  {entry.belowBreakEven ? (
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
                                <TD>{peso(entry.allocatedPuhunan)}</TD>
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
                                    {isManager && entry.offer.status === "pending" ? (
                                      <>
                                        <Button
                                          size="sm"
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
                                          {rejectingId !== entry.offer.id ? <X size={14} /> : null}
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

          <Alert tone="info" title="How ranking works">
            <span className="flex flex-wrap items-center gap-1.5">
              <Leaf size={13} /> True net profit = (offer price × kilos) − allocated puhunan −
              transport. A higher bid can still lose money if its share of puhunan is too large.
            </span>
          </Alert>
        </>
      )}

      <AwardOfferModal
        offer={acceptTarget}
        onClose={() => setAcceptTarget(null)}
        onAccepted={(deal) => {
          setAcceptTarget(null);
          toast({
            title: "Offer awarded",
            description: "The deal is ready for the buyer’s downpayment.",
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
          isManager && detailTarget?.offer.status === "pending" ? (
            <>
              <Button variant="outline" onClick={() => setDetailTarget(null)}>
                Close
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

function AwardOfferModal({
  offer,
  onClose,
  onAccepted,
  onError,
}: {
  offer: Offer | null;
  onClose: () => void;
  onAccepted: (deal: Deal) => void;
  onError: (message: string) => void;
}) {
  const [deliveryDate, setDeliveryDate] = useState(addDaysInput(7));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quantity = offer ? num(offer.listing?.quantity_kg) : 0;
  const price = offer ? num(offer.offered_price_per_kg) : 0;

  async function handleAward() {
    if (!offer || saving) return;
    setSaving(true);
    setError(null);
    try {
      const deal = await createDeal({
        offer_id: offer.id,
        delivery_date: deliveryDate || null,
      });
      onAccepted(deal);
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
      onClose={() => { if (!saving) onClose(); }}
      dismissible={!saving}
      title="Award this offer?"
      description="This creates a deal awaiting the buyer's downpayment. Other eligible offers in this round will show Lost the Bid."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleAward} loading={saving}>
            <CheckCircle size={15} /> Award & create deal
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
              <span className="text-stone-500">Quantity</span>
              <span className="font-semibold text-stone-900">{kg(quantity)}</span>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-stone-200 pt-2 text-sm">
              <span className="text-stone-500">Gross deal value</span>
              <span className="font-semibold text-brand-700">{peso(price * quantity)}</span>
            </div>
          </div>
          <Field label="Target delivery date" required>
            <Input
              type="date"
              required
              value={deliveryDate}
              onChange={(event) => setDeliveryDate(event.target.value)}
            />
          </Field>
        </div>
      ) : null}
    </Modal>
  );
}
