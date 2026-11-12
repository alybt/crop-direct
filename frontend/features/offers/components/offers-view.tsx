"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { loadFarmerListings, loadFullCycles } from "@/shared/api/aggregate";
import { createDeal, listOffers, updateOffer } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Cycle, Listing, Offer } from "@/shared/types";
import { OFFER_STATUS_LABELS, OFFER_STATUS_TONES } from "@/shared/constants";
import { rankOffers } from "@/shared/lib/finance";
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
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  ArrowRight,
  CheckCircle,
  Clock,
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

type OfferTab = "all" | "pending" | "accepted" | "rejected";

export function OffersView() {
  const { user } = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  const { data, loading, error, refetch } = useAsync<OffersData>(async () => {
    if (!user) return { listings: [], offers: [], cycles: [] };

    if (user.role === "buyer") {
      const offers = await listOffers({ buyer_id: user.id });
      return { listings: [], offers, cycles: [] };
    }

    if (user.role === "manager") {
      const [cycles, listings, offers] = await Promise.all([
        loadFullCycles(user.id),
        loadFarmerListings(user.id),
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
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<number | null>(null);

  const isBuyer = user?.role === "buyer";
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
              label="Accepted"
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
              hint="Accepted offer value"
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
                  label: "Accepted",
                  count: offers.filter((offer) => offer.status === "accepted").length,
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
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredBuyerOffers.map((offer) => {
                const quantity = num(offer.listing?.quantity_kg);
                const value = num(offer.offered_price_per_kg) * quantity;
                return (
                  <Card key={offer.id} className="flex flex-col">
                    <CardContent className="flex flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <Badge tone={gradeTone(offer.listing?.stock?.quality_grade)}>
                          {gradeLabel(offer.listing?.stock?.quality_grade)}
                        </Badge>
                        <Badge tone={OFFER_STATUS_TONES[offer.status ?? ""] ?? "stone"} dot>
                          {OFFER_STATUS_LABELS[offer.status ?? ""] ?? titleCase(offer.status)}
                        </Badge>
                      </div>
                      <h3 className="mt-3 text-sm font-semibold text-stone-900">
                        {offer.listing?.stock?.cycle?.crop?.crop_name ?? "Mango lot"}
                      </h3>
                      <p className="mt-0.5 text-xs text-stone-500">{kg(quantity)} lot</p>

                      <div className="mt-4 grid grid-cols-2 gap-2">
                        <div className="rounded-xl bg-stone-50 p-3">
                          <p className="text-[10px] uppercase tracking-wide text-stone-400">
                            Your price
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-stone-900">
                            {peso(offer.offered_price_per_kg)}/kg
                          </p>
                        </div>
                        <div className="rounded-xl bg-brand-50 p-3">
                          <p className="text-[10px] uppercase tracking-wide text-brand-600">
                            Offer value
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-brand-800">
                            {peso(value)}
                          </p>
                        </div>
                      </div>

                      <p className="mt-3 text-[11px] text-stone-400">
                        Valid until {dateLabel(offer.valid_until)}
                      </p>

                      <div className="mt-auto flex gap-2 pt-4">
                        <LinkButton
                          href={`/marketplace/${offer.listing_id}`}
                          variant="outline"
                          size="sm"
                          className="flex-1"
                        >
                          View lot
                        </LinkButton>
                        {offer.status === "pending" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            loading={withdrawingId === offer.id}
                            onClick={() => handleWithdraw(offer)}
                            className="text-stone-500 hover:text-red-600"
                          >
                            <X size={14} /> Withdraw
                          </Button>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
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
                label: "Accepted",
                count: offers.filter((offer) => offer.status === "accepted").length,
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
                                className={best ? "bg-brand-50/60" : undefined}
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
                                <TD>
                                  {entry.offer.status === "pending" ? (
                                    <div className="flex items-center gap-1.5">
                                      <Button
                                        size="sm"
                                        onClick={() => setAcceptTarget(entry.offer)}
                                      >
                                        <CheckCircle size={13} /> Accept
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
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-stone-400">—</span>
                                  )}
                                </TD>
                              </TR>
                            );
                          })}
                        </TBody>
                      </TableWrap>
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

      <AcceptOfferModal
        offer={acceptTarget}
        onClose={() => setAcceptTarget(null)}
        onAccepted={() => {
          setAcceptTarget(null);
          toast({
            title: "Deal created",
            description: "The buyer can now record the downpayment.",
            variant: "success",
          });
          router.push("/deals");
        }}
        onError={(message) =>
          toast({ title: "Could not create deal", description: message, variant: "error" })
        }
      />
    </div>
  );
}

function AcceptOfferModal({
  offer,
  onClose,
  onAccepted,
  onError,
}: {
  offer: Offer | null;
  onClose: () => void;
  onAccepted: () => void;
  onError: (message: string) => void;
}) {
  const [deliveryDate, setDeliveryDate] = useState(addDaysInput(7));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quantity = offer ? num(offer.listing?.quantity_kg) : 0;
  const price = offer ? num(offer.offered_price_per_kg) : 0;

  async function handleAccept() {
    if (!offer) return;
    setSaving(true);
    setError(null);
    try {
      await createDeal({
        offer_id: offer.id,
        agreed_price_per_kg: price,
        agree_price_per_kg: price,
        delivery_date: deliveryDate || null,
        status: "pending_downpayment",
      });
      await updateOffer(offer.id, { status: "accepted" });
      const others = await listOffers({ listing_id: offer.listing_id });
      await Promise.all(
        others
          .filter((item) => item.id !== offer.id && item.status === "pending")
          .map((item) => updateOffer(item.id, { status: "rejected" })),
      );
      onAccepted();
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
      onClose={onClose}
      title="Accept this offer?"
      description="This creates a deal awaiting the buyer's downpayment. Other pending offers on the listing will be rejected."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleAccept} loading={saving}>
            <CheckCircle size={15} /> Accept & create deal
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
