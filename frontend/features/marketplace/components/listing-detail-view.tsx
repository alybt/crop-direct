"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import {
  createOffer,
  getCycle,
  getListing,
  listOffers,
  updateOffer,
} from "@/shared/api/resources";
import { API_URL, api, getErrorMessage } from "@/shared/api/client";
import type { Cycle, Listing, Offer, RankedOffer } from "@/shared/types";
import {
  buyerCanSubmitOffer,
  isActiveOffer,
  latestBuyerOffer,
  offerClosedMessage,
} from "@/shared/lib/offers";
import { canCancelListing, listingGradeLabel } from "@/shared/lib/listings";
import {
  OFFER_STATUS_LABELS,
  OFFER_STATUS_TONES,
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import {
  listingAvailable,
  listingBreakEvenPrice,
  listingPuhunan,
  offerQuantity,
  rankOffers,
} from "@/shared/lib/finance";
import {
  addDaysInput,
  dateLabel,
  displayName,
  gradeLabel,
  kg,
  num,
  percent,
  peso,
  titleCase,
} from "@/shared/lib/format";
import { cycleCropSummary } from "@/shared/lib/cycles";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Field, Input } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Progress } from "@/shared/ui/progress";
import { OfferDetailModal } from "@/shared/ui/offer-detail-modal";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  ArrowLeft,
  Eye,
  Handshake,
  Info,
  Lock,
  MapPin,
  Package,
  Send,
  ShieldCheck,
  Truck,
  UserCircle,
  X,
} from "@/shared/ui/icons";
import { CancelListingModal } from "@/shared/ui/cancel-listing-modal";

interface ListingDetailData {
  listing: Listing;
  offers: Offer[];
  cycle: Cycle | null;
}

export function ListingDetailView({ listingId }: { listingId: number }) {
  const router = useRouter();
  const { user, isApprovedAccount } = useAuth();
  const { toast } = useToast();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [harvestActionBusy, setHarvestActionBusy] = useState(false);
  const [harvestActionError, setHarvestActionError] = useState("");
  const [interestSent, setInterestSent] = useState(false);

  async function harvestAction(action: () => Promise<void>) {
    setHarvestActionBusy(true);
    setHarvestActionError("");
    try {
      await action();
    } catch (failure) {
      setHarvestActionError(getErrorMessage(failure));
    } finally {
      setHarvestActionBusy(false);
    }
  }

  const { data, loading, error, refetch } = useAsync<ListingDetailData>(async () => {
    const listing = await getListing(listingId);
    const canManage = Boolean(listing.can_manage_listing);
    const cycleId =
      user?.role === "admin" || canManage ? listing.stock?.cycle_id : undefined;
    const [offers, cycle] = await Promise.all([
      user && !listing.forecast_cycle_id
        ? listOffers({ listing_id: listingId }).catch(() => [] as Offer[])
        : Promise.resolve([]),
      cycleId ? getCycle(cycleId).catch(() => null) : Promise.resolve(null),
    ]);
    return { listing, offers, cycle };
  }, [
    listingId,
    user?.id,
    user?.role,
    user?.seller_status,
    user?.managed_branch_id,
    user?.managed_branch_can_sell,
  ]);

  if (loading && !data) {
    return <PageLoading label="Loading listing details…" />;
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link
          href="/marketplace"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 hover:text-brand-700"
        >
          <ArrowLeft size={15} /> Back to marketplace
        </Link>
        <Alert tone="error" title="Could not load this listing">
          {error ?? "The listing may have been removed."}
        </Alert>
      </div>
    );
  }

  const { listing, offers, cycle } = data;
  const isAdmin = user?.role === "admin";
  const isBuyer = user?.role === "buyer";
  const isOwner = Boolean(listing.can_manage_listing) && !isAdmin;
  const listingBranchId =
    listing.stock?.cycle?.branch_id ??
    listing.stock?.cycle?.farm_planting?.branch_id ??
    listing.forecast_cycle?.branch_id ??
    undefined;
  const ownsListing =
    listing.stock?.cycle?.farmer_id === user?.id ||
    listing.forecast_cycle?.farmer_id === user?.id ||
    (Boolean(user?.managed_branch_id) && listingBranchId === user?.managed_branch_id);

  const available = listingAvailable(listing);
  const askingPrice = num(listing.asking_price_per_kg);
  const lotValue = available * askingPrice;
  const manager = listing.stock?.cycle?.farmer ?? listing.forecast_cycle?.farmer;
  const breakEven = listingBreakEvenPrice(listing, cycle ?? undefined);
  const myOffers = offers.filter((offer) => offer.buyer_id === user?.id);
  const activeOffer = myOffers.find(isActiveOffer);
  const myOffer = activeOffer ?? latestBuyerOffer(offers, user?.id);
  const canSubmitNewOffer = buyerCanSubmitOffer(offers, user?.id);
  const visibleOffers = isOwner || isAdmin ? offers : myOffer ? [myOffer] : [];
  const verification = manager?.verification ?? "unverified";
  const pickupLocation =
    [manager?.city_municipality, manager?.province, manager?.region]
      .filter(Boolean)
      .join(", ") || "Farm location confirmed upon deal lock-in";
  const offersHref = listingBranchId ? `/offers?branch_id=${listingBranchId}` : "/offers";
  const harvestHref = listingBranchId ? `/harvest?branch_id=${listingBranchId}` : "/harvest";

  if (listing.forecast_cycle_id) {
    return (
      <div className="space-y-4">
        <Link
          href="/marketplace"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
        >
          <ArrowLeft size={15} /> Back to marketplace
        </Link>
        <PageHeader
          eyebrow="Upcoming harvest"
          title={listing.forecast_cycle?.crop?.crop_name ?? "Crop forecast"}
          description={`${kg(listing.quantity_kg)} estimated · Expected ${dateLabel(listing.expected_harvest_on)}`}
        />
        {harvestActionError ? <Alert tone="error">{harvestActionError}</Alert> : null}
        {listing.status !== "available" ? (
          <Alert tone="info">This forecast is closed.</Alert>
        ) : isBuyer && !ownsListing ? (
          isApprovedAccount ? (
            <Button
              disabled={interestSent || harvestActionBusy}
              onClick={() =>
                void harvestAction(async () => {
                  await api.post(`/api/listings/${listingId}/interest`);
                  setInterestSent(true);
                  toast({ title: "Interest recorded", variant: "success" });
                })
              }
            >
              {interestSent ? "Interest recorded" : "Express interest"}
            </Button>
          ) : (
            <Alert tone="warning" title="Buyer verification required">
              Verify your buyer account in your profile to express interest in upcoming harvests.
            </Alert>
          )
        ) : null}
        {listing.status === "available" && (isOwner || isAdmin) ? (
          <Button
            variant="outline"
            disabled={harvestActionBusy}
            onClick={() =>
              void harvestAction(async () => {
                await api.delete(`/api/harvest-forecasts/${listingId}`);
                toast({ title: "Harvest forecast closed", variant: "info" });
                await refetch();
              })
            }
          >
            Close forecast
          </Button>
        ) : null}
        <p className="text-sm text-stone-600">
          Buyers can express interest only on upcoming harvest listings. Private bidding opens once
          actual harvest is recorded and published.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href="/marketplace"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
      >
        <ArrowLeft size={15} /> Back to marketplace
      </Link>

      <PageHeader
        eyebrow={`Listing #${listing.id}`}
        title={`${listing.stock?.cycle?.crop?.crop_name ?? "Crop lot"} · ${listingGradeLabel(listing)}`}
        description={`${kg(available)} available at ${peso(askingPrice)} per kilo. ${
          listing.is_transportation_avail
            ? "Seller can arrange transport."
            : "Buyer arranges pickup and transport."
        }`}
        actions={
          isOwner ? (
            <>
              <LinkButton href={offersHref} variant="outline" size="sm">
                <Handshake size={14} /> Manage offers
              </LinkButton>
              {canCancelListing(listing) && listing.stock ? (
                <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
                  <X size={14} /> Cancel listing
                </Button>
              ) : null}
            </>
          ) : isBuyer ? (
            <LinkButton href="/offers" variant="outline" size="sm">
              My offers
            </LinkButton>
          ) : null
        }
      />

      {listing.has_crop_photo ? (
        <Image
          unoptimized
          src={`${API_URL}/api/listings/${listingId}/photo`}
          alt="Actual harvested crop"
          width={640}
          height={480}
          className="max-h-80 w-auto rounded-xl object-contain"
        />
      ) : null}
      {harvestActionError ? <Alert tone="error">{harvestActionError}</Alert> : null}
      {isOwner ? (
        <Field label="Actual crop photo">
          <Input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={harvestActionBusy}
            onChange={(event) => {
              const photo = event.target.files?.[0];
              if (!photo) return;
              void harvestAction(async () => {
                const body = new FormData();
                body.append("photo", photo);
                await api.post(`/api/listings/${listingId}/photo`, body, {
                  headers: { "Content-Type": undefined },
                });
                toast({ title: "Crop photo uploaded", variant: "success" });
                await refetch();
              });
            }}
          />
        </Field>
      ) : null}

      {listing.status && listing.status !== "available" ? (
        <Alert tone="warning" title={`This listing is ${titleCase(listing.status)}`}>
          It is visible for reference but no longer accepts new offers.
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Lot details</CardTitle>
              <Badge tone={listing.status === "available" ? "emerald" : "stone"} dot>
                {titleCase(listing.status ?? "available")}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-stone-50 p-3.5">
                  <p className="text-[10px] uppercase tracking-wide text-stone-400">Grade</p>
                  <p className="mt-1 text-sm font-semibold text-stone-900">
                    {listingGradeLabel(listing)}
                  </p>
                </div>
                <div className="rounded-xl bg-stone-50 p-3.5">
                  <p className="text-[10px] uppercase tracking-wide text-stone-400">Available</p>
                  <p className="mt-1 text-sm font-semibold text-stone-900">{kg(available)}</p>
                </div>
                <div className="rounded-xl bg-stone-50 p-3.5">
                  <p className="text-[10px] uppercase tracking-wide text-stone-400">Asking</p>
                  <p className="mt-1 text-sm font-semibold text-stone-900">
                    {peso(askingPrice)}/kg
                  </p>
                </div>
                <div className="rounded-xl bg-brand-50 p-3.5">
                  <p className="text-[10px] uppercase tracking-wide text-brand-600">Lot value</p>
                  <p className="mt-1 text-sm font-semibold text-brand-800">{peso(lotValue)}</p>
                </div>
              </div>

              {listing.minimum_bid_per_kg != null ? (
                <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs">
                  <span className="font-medium text-amber-900">Confirmed minimum bid</span>
                  <span className="font-semibold text-amber-950">
                    {peso(listing.minimum_bid_per_kg)}/kg
                  </span>
                </div>
              ) : null}

              {listing.components && listing.components.length > 0 ? (
                <div className="rounded-xl border border-stone-200 p-4">
                  <p className="mb-3 text-xs font-semibold text-stone-800">Lot composition</p>
                  <div className="space-y-2">
                    {listing.components.map((component) => (
                      <div
                        key={component.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-stone-600">
                          Lot #{component.stock_id} · {gradeLabel(component.stock?.quality_grade)} ·
                          Cycle #{component.stock?.cycle_id}
                        </span>
                        <span className="font-medium text-stone-800">
                          {kg(component.quantity_kg)}
                          {(isOwner || isAdmin) && component.puhunan_per_kg !== undefined
                            ? ` · ${peso(component.puhunan_per_kg)}/kg puhunan`
                            : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                  {isOwner || isAdmin ? (
                    <p className="mt-3 border-t border-stone-100 pt-3 text-xs font-semibold text-stone-800">
                      Total allocated puhunan: {peso(listingPuhunan(listing, cycle ?? undefined))}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div>
                <Progress
                  value={
                    listing.components?.length
                      ? (available /
                          Math.max(
                            0.01,
                            listing.components.reduce(
                              (total, component) =>
                                total + num(component.stock?.quantity_harvested_kg),
                              0,
                            ),
                          )) *
                        100
                      : num(listing.stock?.quantity_harvested_kg) > 0
                        ? (available / num(listing.stock?.quantity_harvested_kg)) * 100
                        : 0
                  }
                  tone="brand"
                  label="Share of harvested stock still available"
                  showValue
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-start gap-2.5 rounded-xl border border-stone-200 p-3.5">
                  <Truck size={16} className="mt-0.5 shrink-0 text-brand-700" />
                  <div>
                    <p className="text-xs font-semibold text-stone-800">Transportation</p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {listing.is_transportation_avail
                        ? "Seller can arrange delivery. Deliver trips can record GPS distance and delivery cost."
                        : "Buyer arranges pickup from the farm."}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-stone-200 p-3.5">
                  <MapPin size={16} className="mt-0.5 shrink-0 text-brand-700" />
                  <div>
                    <p className="text-xs font-semibold text-stone-800">Pickup area</p>
                    <p className="mt-0.5 text-[11px] text-stone-500">{pickupLocation}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {isBuyer && ownsListing ? (
            <Alert tone="info" title="Your listing">
              You cannot bid on a listing from your own farm or assigned branch.
            </Alert>
          ) : isBuyer ? (
            <BuyerOfferCard
              listing={listing}
              available={available}
              askingPrice={askingPrice}
              myOffer={myOffer}
              canSubmitNewOffer={canSubmitNewOffer}
              verification={user?.verification ?? "unverified"}
              onSaved={(message) => {
                toast({ title: message, variant: "success" });
                refetch();
              }}
            />
          ) : (
            <OwnerOffersCard
              listing={listing}
              offers={visibleOffers}
              cycle={cycle}
              breakEven={breakEven}
              isAdmin={isAdmin}
              offersHref={offersHref}
            />
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Seller</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-800">
                  {manager
                    ? `${manager.first_name?.[0] ?? ""}${manager.last_name?.[0] ?? ""}`
                    : "CD"}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-stone-900">
                    {manager ? displayName(manager) : "Manager"}
                  </p>
                  <p className="truncate text-xs text-stone-500">{manager?.email ?? "—"}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge tone={VERIFICATION_TONES[verification] ?? "stone"} dot>
                  {VERIFICATION_LABELS[verification] ?? "Not submitted"}
                </Badge>
                {cycle ? <Badge tone="stone">{cycleCropSummary(cycle)}</Badge> : null}
              </div>
              <div className="mt-4 space-y-2 border-t border-stone-100 pt-3 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Cycle</span>
                  <span className="font-medium text-stone-800">
                    {cycle ? `${dateLabel(cycle.date_from)} – ${dateLabel(cycle.date_to)}` : "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Listed quantity</span>
                  <span className="font-medium text-stone-800">{kg(listing.quantity_kg)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Listing status</span>
                  <span className="font-medium text-stone-800">
                    {titleCase(listing.status ?? "available")}
                  </span>
                </div>
              </div>
              {!isOwner && manager?.id ? (
                <LinkButton
                  href={`/messages?with=${manager.id}`}
                  variant="outline"
                  size="sm"
                  className="mt-4 w-full"
                >
                  <UserCircle size={14} /> Message seller
                </LinkButton>
              ) : null}
            </CardContent>
          </Card>

          {isOwner || isAdmin ? (
            <Card>
              <CardHeader>
                <CardTitle>Price insight</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-stone-500">Break-even price</span>
                  <span className="font-semibold text-stone-900">{peso(breakEven)}/kg</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-stone-500">Allocated puhunan</span>
                  <span className="font-semibold text-stone-900">
                    {peso(listingPuhunan(listing, cycle ?? undefined))}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-stone-500">Asking price</span>
                  <span className="font-semibold text-brand-700">{peso(askingPrice)}/kg</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-stone-500">Gap over break-even</span>
                  <Badge tone={askingPrice >= breakEven ? "emerald" : "red"}>
                    {peso(askingPrice - breakEven)}/kg
                  </Badge>
                </div>
                <div className="rounded-xl bg-stone-50 p-3 text-[11px] leading-5 text-stone-500">
                  <span className="flex items-center gap-1.5 font-semibold text-stone-700">
                    <Info size={13} /> Private offer ranking
                  </span>
                  Offers below are ranked by true net profit after allocated puhunan. The highest
                  bid is not always the best offer.
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>How private offers work</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs leading-5 text-stone-600">
                <p className="flex gap-2">
                  <Lock size={14} className="mt-0.5 shrink-0 text-brand-700" />
                  Your offer is visible only to you, the seller, and admins. Other buyers cannot see
                  your bid.
                </p>
                <p className="flex gap-2">
                  <Handshake size={14} className="mt-0.5 shrink-0 text-brand-700" />
                  The seller compares offers using true net profit, not just the highest price.
                </p>
                <p className="flex gap-2">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand-700" />
                  Verified buyers are trusted for bidding. Pending buyers can browse while documents
                  are reviewed.
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Delivery</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-stone-600">
              <p className="flex items-center gap-2">
                <Truck size={14} className="text-brand-700" />
                Deliver trips with route details after deal lock-in
              </p>
              <p className="flex items-center gap-2">
                <MapPin size={14} className="text-brand-700" />
                GPS + Haversine distance and transport cost
              </p>
              <p className="flex items-center gap-2">
                <Package size={14} className="text-brand-700" />
                Recorded, not charged in-app
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {isOwner ? (
        <CancelListingModal
          listing={cancelOpen ? listing : null}
          stock={cancelOpen ? (listing.stock ?? null) : null}
          onClose={() => setCancelOpen(false)}
          onCancelled={(restored) => {
            setCancelOpen(false);
            toast({
              title: "Listing cancelled",
              description: `${kg(restored)} returned to harvest stock.`,
              variant: "success",
            });
            router.push(harvestHref);
          }}
        />
      ) : null}
    </div>
  );
}

function BuyerOfferCard({
  listing,
  available,
  askingPrice,
  myOffer,
  canSubmitNewOffer,
  verification,
  onSaved,
}: {
  listing: Listing;
  available: number;
  askingPrice: number;
  myOffer: Offer | undefined;
  canSubmitNewOffer: boolean;
  verification: string;
  onSaved: (message: string) => void;
}) {
  const pending = myOffer?.status === "pending";
  const verified = verification === "verified" || verification === "approved";
  const biddingOpen = (listing.status ?? "available") === "available" && !listing.bidding_closed;
  const canEdit = biddingOpen && pending;
  const canCreateNew = biddingOpen && canSubmitNewOffer && !pending;
  const showForm = verified && (canEdit || canCreateNew);
  const [price, setPrice] = useState(
    String(num(myOffer?.offered_price_per_kg ?? listing.asking_price_per_kg)),
  );
  const [requestedQty, setRequestedQty] = useState(
    String(num(myOffer?.requested_quantity_kg ?? available)),
  );
  const [validUntil, setValidUntil] = useState(
    myOffer?.valid_until ? myOffer.valid_until.slice(0, 10) : addDaysInput(7),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPrice(String(num(myOffer?.offered_price_per_kg ?? listing.asking_price_per_kg)));
    setRequestedQty(String(num(myOffer?.requested_quantity_kg ?? available)));
    setValidUntil(myOffer?.valid_until ? myOffer.valid_until.slice(0, 10) : addDaysInput(7));
    setError(null);
  }, [
    available,
    listing.asking_price_per_kg,
    myOffer?.offered_price_per_kg,
    myOffer?.requested_quantity_kg,
    myOffer?.valid_until,
  ]);

  const priceValue = Number(price) || 0;
  const qtyValue = Number(requestedQty) || 0;
  const total = priceValue * qtyValue;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!showForm) return;
    if (!Number.isFinite(qtyValue) || qtyValue <= 0 || qtyValue > available) {
      setError(`Requested quantity must be between 0.01 kg and ${available} kg.`);
      return;
    }
    if (
      listing.minimum_bid_per_kg != null &&
      priceValue < num(listing.minimum_bid_per_kg)
    ) {
      setError(
        `Offer price must be at least ${peso(listing.minimum_bid_per_kg)}/kg.`,
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (pending && myOffer) {
        await updateOffer(myOffer.id, {
          offered_price_per_kg: priceValue,
          requested_quantity_kg: qtyValue,
          valid_until: validUntil || null,
          status: "pending",
        });
        onSaved("Private offer updated");
      } else {
        await createOffer({
          listing_id: listing.id,
          offered_price_per_kg: priceValue,
          requested_quantity_kg: qtyValue,
          valid_until: validUntil || null,
        });
        onSaved("Private offer submitted");
      }
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>
            {pending
              ? "Your private offer"
              : canCreateNew
                ? "Submit a new private offer"
                : "Previous private offer"}
          </CardTitle>
          <p className="mt-1 text-sm text-stone-500">
            {kg(available)} lot · asking {peso(askingPrice)}/kg
          </p>
        </div>
        {myOffer ? (
          <Badge tone={OFFER_STATUS_TONES[myOffer.status ?? ""] ?? "stone"} dot>
            {OFFER_STATUS_LABELS[myOffer.status ?? ""] ?? titleCase(myOffer.status)}
          </Badge>
        ) : null}
      </CardHeader>
      <CardContent>
        {!verified ? (
          <Alert
            tone={verification === "rejected" ? "error" : "warning"}
            title={`Buyer verification: ${VERIFICATION_LABELS[verification] ?? "Not submitted"}`}
            action={
              <LinkButton href="/profile" size="sm" variant="outline">
                Manage
              </LinkButton>
            }
          >
            {verification === "rejected"
              ? "Your documents were rejected. Update them in your profile before submitting offers."
              : "An admin must verify your documents before you can submit offers. You can still browse the marketplace."}
          </Alert>
        ) : null}

        {myOffer && !pending ? (
          canCreateNew ? (
            <Alert tone="info" title="You can bid again">
              {offerClosedMessage(myOffer)}
            </Alert>
          ) : (
            <Alert tone="info" title={OFFER_STATUS_LABELS[myOffer.status ?? ""] ?? "Offer closed"}>
              {myOffer.status === "accepted"
                ? "The seller awarded your offer. Open Deals for the next steps."
                : myOffer.status === "lost"
                  ? "The seller selected another offer."
                  : "This offer is closed."}
              {myOffer.status === "accepted" ? (
                <div className="mt-2">
                  <LinkButton href="/deals" size="sm">
                    Open deals
                  </LinkButton>
                </div>
              ) : null}
            </Alert>
          )
        ) : null}

        {showForm ? (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {error ? <Alert tone="error">{error}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Requested qty (kg)" hint={`Max ${kg(available)}`} required>
                <Input
                  type="number"
                  min="0.01"
                  max={available}
                  step="0.01"
                  required
                  value={requestedQty}
                  onChange={(event) => setRequestedQty(event.target.value)}
                />
              </Field>
              <Field
                label="Your price (₱/kg)"
                hint={
                  listing.minimum_bid_per_kg != null
                    ? `Min ${peso(listing.minimum_bid_per_kg)}/kg`
                    : undefined
                }
                required
              >
                <Input
                  type="number"
                  min={
                    listing.minimum_bid_per_kg != null
                      ? String(num(listing.minimum_bid_per_kg))
                      : "0"
                  }
                  step="0.01"
                  required
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                />
              </Field>
              <Field label="Valid until" required>
                <Input
                  type="date"
                  required
                  value={validUntil}
                  onChange={(event) => setValidUntil(event.target.value)}
                />
              </Field>
            </div>

            <div className="rounded-xl bg-stone-50 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-stone-500">
                  Total offer value ({kg(qtyValue)} × {peso(priceValue)}/kg)
                </span>
                <span className="font-semibold text-stone-900">{peso(total)}</span>
              </div>
              {myOffer && myOffer.requested_quantity_kg != null && !pending ? (
                <div className="mt-1.5 flex items-center justify-between text-xs text-stone-500">
                  <span>Previously requested</span>
                  <span className="font-medium text-stone-700">{kg(offerQuantity(myOffer))}</span>
                </div>
              ) : null}
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span className="text-stone-500">Compared with asking</span>
                <span
                  className={
                    priceValue >= askingPrice
                      ? "font-semibold text-emerald-700"
                      : "font-semibold text-amber-700"
                  }
                >
                  {priceValue >= askingPrice ? "+" : ""}
                  {peso(priceValue - askingPrice)}/kg
                </span>
              </div>
            </div>

            <Button type="submit" loading={saving} className="w-full">
              <Send size={15} />{" "}
              {pending
                ? "Update private offer"
                : myOffer
                  ? "Submit new private offer"
                  : "Submit private offer"}
            </Button>
            <p className="flex items-center justify-center gap-1.5 text-[11px] text-stone-400">
              <Lock size={12} /> Only the seller and admins can see this offer.
            </p>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

function OwnerOffersCard({
  listing,
  offers,
  cycle,
  breakEven,
  isAdmin,
  offersHref,
}: {
  listing: Listing;
  offers: Offer[];
  cycle: Cycle | null;
  breakEven: number;
  isAdmin: boolean;
  offersHref: string;
}) {
  const [selected, setSelected] = useState<{
    offer: Offer;
    rank: number;
    total: number;
  } | null>(null);

  const ranked = rankOffers(
    offers.map((offer) => (offer.listing ? offer : { ...offer, listing })),
  );

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{isAdmin ? "Offers on this listing" : "Received offers"}</CardTitle>
          <p className="mt-1 text-sm text-stone-500">
            Ranked by true net profit after allocated puhunan. Select an offer for the full
            breakdown.
          </p>
        </div>
        <Badge tone="stone">
          {offers.length} offer{offers.length === 1 ? "" : "s"}
        </Badge>
      </CardHeader>
      <CardContent className="px-0 pb-0 pt-3">
        {ranked.length === 0 ? (
          <div className="px-5 pb-5 sm:px-6">
            <EmptyState
              icon={<Handshake size={22} />}
              title="No offers yet"
              description="Buyers will submit private offers here. You can compare them by true net profit."
            />
          </div>
        ) : (
          <>
            <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2 sm:px-6 lg:hidden">
              {ranked.map((entry: RankedOffer, index: number) => (
                <div
                  key={entry.offer.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`View details for ${displayName(entry.offer.buyer)}'s offer`}
                  onClick={() =>
                    setSelected({ offer: entry.offer, rank: index + 1, total: ranked.length })
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelected({
                        offer: entry.offer,
                        rank: index + 1,
                        total: ranked.length,
                      });
                    }
                  }}
                  className="flex w-full cursor-pointer flex-col rounded-2xl border border-stone-200 bg-white p-4 text-left transition hover:border-brand-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-[11px] font-bold text-white">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-stone-900">
                          {displayName(entry.offer.buyer)}
                        </p>
                        <p className="truncate text-[11px] text-stone-400">
                          {kg(entry.quantity)} requested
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
                        Offer price
                      </p>
                      <p className="mt-0.5 break-words text-sm font-semibold text-stone-900">
                        {peso(entry.offer.offered_price_per_kg)}/kg
                      </p>
                      {entry.belowBreakEven ? (
                        <Badge tone="red" className="mt-1.5">
                          Below break-even
                        </Badge>
                      ) : null}
                    </div>
                    <div className="rounded-xl bg-brand-50 p-3">
                      <p className="text-[10px] uppercase tracking-wide text-brand-600">
                        Est. true net
                      </p>
                      <p
                        className={`mt-0.5 break-words text-sm font-semibold ${
                          entry.trueNetProfit >= 0 ? "text-emerald-700" : "text-red-600"
                        }`}
                      >
                        {peso(entry.trueNetProfit)}
                      </p>
                      <p className="mt-0.5 text-[10px] text-stone-500">
                        {percent(entry.margin)} margin
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-100 pt-3">
                    <span className="min-w-0 truncate text-[11px] text-stone-400">
                      Valid until {dateLabel(entry.offer.valid_until)}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-700">
                      Details <Eye size={13} />
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden lg:block">
              <TableWrap>
                <THead>
                  <TR>
                    <TH>#</TH>
                    <TH>Buyer</TH>
                    <TH>Price</TH>
                    <TH>True net</TH>
                    <TH>Status</TH>
                    <TH className="text-right">Details</TH>
                  </TR>
                </THead>
                <TBody>
                  {ranked.map((entry: RankedOffer, index: number) => (
                    <TR
                      key={entry.offer.id}
                      className="cursor-pointer"
                      onClick={() =>
                        setSelected({ offer: entry.offer, rank: index + 1, total: ranked.length })
                      }
                    >
                      <TD>
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-brand-700 text-[11px] font-bold text-white">
                          {index + 1}
                        </span>
                      </TD>
                      <TD>
                        <p className="font-semibold text-stone-900">
                          {displayName(entry.offer.buyer)}
                          {entry.isRecommended ? (
                            <Badge tone="emerald" className="ml-2">
                              Recommended
                            </Badge>
                          ) : null}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {kg(entry.quantity)} requested · {percent(entry.margin)} margin
                        </p>
                      </TD>
                      <TD>
                        <p className="font-medium">{peso(entry.offer.offered_price_per_kg)}/kg</p>
                        {entry.belowBreakEven ? (
                          <Badge tone="red" className="mt-1">
                            Below break-even
                          </Badge>
                        ) : null}
                      </TD>
                      <TD className="font-semibold text-stone-900">{peso(entry.trueNetProfit)}</TD>
                      <TD>
                        <Badge
                          tone={OFFER_STATUS_TONES[entry.offer.status ?? ""] ?? "stone"}
                          dot
                        >
                          {OFFER_STATUS_LABELS[entry.offer.status ?? ""] ??
                            titleCase(entry.offer.status)}
                        </Badge>
                      </TD>
                      <TD className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`View details for ${displayName(entry.offer.buyer)}'s offer`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelected({
                              offer: entry.offer,
                              rank: index + 1,
                              total: ranked.length,
                            });
                          }}
                        >
                          <Eye size={14} /> Details
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            </div>
          </>
        )}
        {offers.length > 0 && !isAdmin ? (
          <div className="border-t border-stone-100 px-5 py-3 sm:px-6">
            <LinkButton href={offersHref} size="sm" variant="outline">
              <Handshake size={14} /> Compare, evaluate &amp; award offers
            </LinkButton>
          </div>
        ) : null}
      </CardContent>
      <OfferDetailModal
        offer={selected?.offer ?? null}
        onClose={() => setSelected(null)}
        listing={listing}
        cycle={cycle}
        rank={selected?.rank}
        totalOffers={selected?.total}
        breakEven={breakEven}
      />
    </Card>
  );
}