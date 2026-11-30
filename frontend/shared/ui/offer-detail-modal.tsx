"use client";

import { useEffect, useState } from "react";
import type { Cycle, Listing, Offer } from "@/shared/types";
import {
  DEAL_STATUS_LABELS,
  DEAL_STATUS_TONES,
  OFFER_STATUS_LABELS,
  OFFER_STATUS_TONES,
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import {
  breakEvenPrice,
  cyclePuhunan,
  cycleYield,
  grossPayout,
  listingBreakEvenPrice,
  listingAvailable,
  listingPuhunan,
  profitMargin,
  puhunanPerKg,
  trueNetProfit,
} from "@/shared/lib/finance";
import { listingGradeLabel } from "@/shared/lib/listings";
import {
  dateLabel,
  displayName,
  gradeTone,
  initials,
  kg,
  num,
  percent,
  peso,
  titleCase,
} from "@/shared/lib/format";
import { Modal } from "@/shared/ui/modal";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Alert } from "@/shared/ui/alert";
import {
  ArrowRight,
  Calendar,
  Handshake,
  MapPin,
  Package,
  ShieldCheck,
  Truck,
  UserCircle,
} from "@/shared/ui/icons";

const STATUS_NOTES: Record<string, string> = {
  pending:
    "Bidding is open. The seller can award an eligible offer after reviewing the bids.",
  accepted:
<<<<<<< HEAD
    "Accepted. A deal was created with these terms. Open the linked deal to follow the downpayment, delivery, and inspection steps.",
=======
    "Awarded. Open Deals to follow the downpayment, delivery, and inspection steps.",
  lost:
    "Lost the Bid. The seller awarded another offer in this round.",
>>>>>>> 47222046f6b204933f271ce9e9b024734aaef1b0
  rejected:
    "Rejected. The buyer can submit a new offer while the lot is still available.",
  withdrawn:
    "Withdrawn by the buyer. It no longer counts as an active bid on this lot.",
  expired:
    "This offer passed its valid-until date and is ineligible for an award.",
};

export function OfferDetailModal({
  offer,
  onClose,
  listing: listingFallback,
  cycle: cycleFallback,
  rank,
  totalOffers,
  breakEven: breakEvenOverride,
  transportCost = 0,
  footer,
}: {
  offer: Offer | null;
  onClose: () => void;
  listing?: Listing | null;
  cycle?: Cycle | null;
  rank?: number;
  totalOffers?: number;
  breakEven?: number;
  transportCost?: number;
  footer?: React.ReactNode;
}) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(offer?.valid_until ? Date.now() : null);
  }, [offer?.id, offer?.valid_until]);

  const listing = offer?.listing ?? listingFallback ?? null;
  const cycle = cycleFallback ?? listing?.stock?.cycle ?? null;

  const quantity = num(listing?.quantity_kg);
  const available = listing ? listingAvailable(listing) : quantity;
  const price = num(offer?.offered_price_per_kg);
  const askingPrice = num(listing?.asking_price_per_kg);
  const gross = grossPayout(price, quantity);
  const allocated = listing ? listingPuhunan(listing, cycle ?? undefined) : 0;
  const net = trueNetProfit(gross, allocated, transportCost);
  const margin = profitMargin(net, gross);
  const breakEven =
    breakEvenOverride
    ?? (listing
      ? listingBreakEvenPrice(listing, cycle ?? undefined)
      : breakEvenPrice(cyclePuhunan(cycle), cycleYield(cycle)));

  const priceGap = price - askingPrice;
  const breakEvenGap = price - breakEven;
  const belowBreakEven = breakEven > 0 && price < breakEven;
  const validityDate = offer?.valid_until ? new Date(offer.valid_until) : null;
  const validityPassed = Boolean(
    now !== null &&
    validityDate &&
    validityDate.getTime() < now &&
    offer?.status === "pending",
  );

  const verification =
    offer?.buyer?.verification ?? offer?.verification ?? "unverified";
  const buyerName = displayName(offer?.buyer);
  const deal = offer?.deals?.[0];
  const dealHref = deal
    ? `/deals/${deal.id}`
    : offer?.status === "accepted"
      ? "/deals"
      : "/offers";
  const dealActionLabel = deal
    ? "Open deal"
    : offer?.status === "accepted"
      ? "Open deals"
      : "Manage offers";

  return (
    <Modal
      open={Boolean(offer)}
      onClose={onClose}
      title={offer ? `Offer from ${buyerName}` : "Offer details"}
      description={
        offer
          ? `Offer #${offer.id} · ${listing?.stock?.cycle?.crop?.crop_name ?? "Mango lot"} · ${listing ? listingGradeLabel(listing) : "Standard"}`
          : undefined
      }
      size="lg"
      footer={
        footer ?? (
          <>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            {listing ? (
              <LinkButton href={`/marketplace/${listing.id}`} variant="outline">
                View lot <ArrowRight size={14} />
              </LinkButton>
            ) : null}
            <LinkButton href={dealHref}>
              <Handshake size={14} />
              {dealActionLabel}
            </LinkButton>
          </>
        )
      }
    >
      {offer ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-brand-50 p-3.5">
              <p className="text-[10px] uppercase tracking-wide text-brand-600">
                Offer price
              </p>
              <p className="mt-1 break-words text-base font-bold leading-tight tracking-tight text-brand-800 sm:text-lg">
                {peso(price)}
                <span className="text-xs font-medium">/kg</span>
              </p>
              <p
                className={`mt-0.5 text-[11px] font-medium ${
                  priceGap >= 0 ? "text-emerald-700" : "text-amber-700"
                }`}
              >
                {priceGap >= 0 ? "+" : ""}
                {peso(priceGap)}/kg vs asking
              </p>
            </div>
            <div className="rounded-xl bg-stone-50 p-3.5">
              <p className="text-[10px] uppercase tracking-wide text-stone-400">
                Gross value
              </p>
              <p className="mt-1 break-words text-base font-bold leading-tight tracking-tight text-stone-900 sm:text-lg">
                {peso(gross)}
              </p>
              <p className="mt-0.5 text-[11px] text-stone-500">
                {kg(quantity)} lot
              </p>
            </div>
            <div className="rounded-xl bg-stone-50 p-3.5">
              <p className="text-[10px] uppercase tracking-wide text-stone-400">
                True net profit
              </p>
              <p
                className={`mt-1 break-words text-base font-bold leading-tight tracking-tight sm:text-lg ${
                  net >= 0 ? "text-emerald-700" : "text-red-600"
                }`}
              >
                {peso(net)}
              </p>
              <p className="mt-0.5 text-[11px] text-stone-500">
                {percent(margin)} margin
              </p>
            </div>
            {typeof rank === "number" ? (
              <div className="rounded-xl bg-stone-50 p-3.5">
                <p className="text-[10px] uppercase tracking-wide text-stone-400">
                  Rank
                </p>
                <p className="mt-1 text-base font-bold leading-tight tracking-tight text-stone-900 sm:text-lg">
                  #{rank}
                  {totalOffers ? (
                    <span className="text-xs font-medium text-stone-500">
                      {" "}
                      of {totalOffers}
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  By true net profit
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-stone-50 p-3.5">
                <p className="text-[10px] uppercase tracking-wide text-stone-400">
                  Break-even
                </p>
                <p className="mt-1 break-words text-base font-bold leading-tight tracking-tight text-stone-900 sm:text-lg">
                  {peso(breakEven)}
                  <span className="text-xs font-medium">/kg</span>
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  Seller&apos;s floor price
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-stone-800">
                {OFFER_STATUS_LABELS[offer.status ?? ""] ??
                  titleCase(offer.status)}{" "}
                offer
              </p>
              <p className="mt-0.5 text-[11px] leading-5 text-stone-500">
                {STATUS_NOTES[offer.status ?? ""] ??
                  "Review the terms before acting on this bid."}
              </p>
            </div>
            <Badge tone={OFFER_STATUS_TONES[offer.status ?? ""] ?? "stone"} dot>
              {OFFER_STATUS_LABELS[offer.status ?? ""] ??
                titleCase(offer.status)}
            </Badge>
          </div>

          {belowBreakEven ? (
            <Alert
              tone="warning"
              title="This offer is below the break-even price"
            >
              At {peso(price)}/kg the seller would lose{" "}
              {peso(breakEven - price)}/kg before transport. The true net profit
              shown is negative ({peso(net)}).
            </Alert>
          ) : null}

          {validityPassed ? (
            <Alert tone="warning" title="Offer validity has passed">
              This bid expired on {dateLabel(offer.valid_until)}. Ask the buyer
              to submit a new offer before creating a deal.
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <section className="rounded-xl border border-stone-200 p-4">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                <UserCircle size={13} /> Buyer
              </p>
              <div className="mt-3 flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800">
                  {initials(offer.buyer?.first_name, offer.buyer?.last_name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-stone-900">
                    {buyerName}
                  </p>
                  <p className="truncate text-xs text-stone-500">
                    {offer.buyer?.email ?? "—"}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge tone={VERIFICATION_TONES[verification] ?? "stone"} dot>
                  {VERIFICATION_LABELS[verification] ?? "Not submitted"}
                </Badge>
                <Badge tone="stone">Buyer #{offer.buyer_id}</Badge>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-100 pt-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-stone-500">
                  <Calendar size={12} /> Valid until
                </span>
                <span
                  className={`font-semibold ${validityPassed ? "text-red-600" : "text-stone-800"}`}
                >
                  {dateLabel(offer.valid_until)}
                </span>
              </div>
            </section>

            <section className="rounded-xl border border-stone-200 p-4">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                <Package size={13} /> Lot &amp; contract basis
              </p>
              <div className="mt-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-stone-900">
                    {listing?.stock?.cycle?.crop?.crop_name ?? "Mango lot"}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {listing ? `Listing #${listing.id}` : "Listing unavailable"}{" "}
                    · {listing ? listingGradeLabel(listing) : "Standard"}
                  </p>
                </div>
                <Badge tone={gradeTone(listing?.stock?.quality_grade)}>
                  {listing ? listingGradeLabel(listing) : "Standard"}
                </Badge>
              </div>
              <dl className="mt-3 space-y-1.5 border-t border-stone-100 pt-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-stone-500">Listed quantity</dt>
                  <dd className="font-medium text-stone-800">{kg(quantity)}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-stone-500">Still available</dt>
                  <dd className="font-medium text-stone-800">
                    {kg(available)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-stone-500">Asking price</dt>
                  <dd className="font-medium text-stone-800">
                    {peso(askingPrice)}/kg
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="inline-flex items-center gap-1.5 text-stone-500">
                    <Truck size={12} /> Transport
                  </dt>
                  <dd className="text-right font-medium text-stone-800">
                    {listing?.is_transportation_avail
                      ? "Seller can arrange"
                      : "Buyer arranges pickup"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="inline-flex items-center gap-1.5 text-stone-500">
                    <MapPin size={12} /> Listing status
                  </dt>
                  <dd className="font-medium text-stone-800">
                    {titleCase(listing?.status ?? "available")}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          <section className="rounded-xl border border-stone-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                Profit breakdown
              </p>
              <Badge tone={net >= 0 ? "emerald" : "red"}>
                {net >= 0 ? "Profitable" : "Loss-making"} · {percent(margin)}{" "}
                margin
              </Badge>
            </div>
            <dl className="mt-3 divide-y divide-stone-100 text-sm">
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-stone-500">
                  Gross payout
                  <span className="ml-1 text-[11px] text-stone-400">
                    ({peso(price)} × {kg(quantity)})
                  </span>
                </dt>
                <dd className="font-semibold text-stone-900">{peso(gross)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-stone-500">
                  Allocated puhunan
                  {cycle ? (
                    <span className="ml-1 text-[11px] text-stone-400">
                      ({peso(puhunanPerKg(cycle))}/kg)
                    </span>
                  ) : null}
                </dt>
                <dd className="font-semibold text-red-600">
                  −{peso(allocated)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-stone-500">
                  Transport cost
                  <span className="ml-1 text-[11px] text-stone-400">
                    {transportCost > 0 ? "(recorded)" : "(not recorded yet)"}
                  </span>
                </dt>
                <dd className="font-semibold text-red-600">
                  −{peso(transportCost)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="font-semibold text-stone-800">
                  True net profit
                </dt>
                <dd
                  className={`text-base font-bold ${
                    net >= 0 ? "text-emerald-700" : "text-red-600"
                  }`}
                >
                  {peso(net)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-stone-500">Break-even price</dt>
                <dd className="font-medium text-stone-800">
                  {breakEven > 0 ? `${peso(breakEven)}/kg` : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-stone-500">Gap over break-even</dt>
                <dd
                  className={`font-semibold ${
                    breakEven <= 0 || breakEvenGap >= 0
                      ? "text-emerald-700"
                      : "text-red-600"
                  }`}
                >
                  {breakEven > 0
                    ? `${breakEvenGap >= 0 ? "+" : ""}${peso(breakEvenGap)}/kg`
                    : "—"}
                </dd>
              </div>
            </dl>
            <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-stone-50 p-2.5 text-[11px] leading-5 text-stone-500">
              <ShieldCheck
                size={13}
                className="mt-0.5 shrink-0 text-brand-700"
              />
              Puhunan is allocated per kilo using the cycle&apos;s total
              expenses and harvested yield, so a higher bid is not always the
              most profitable offer.
            </p>
          </section>

          {cycle ? (
            <section className="rounded-xl bg-stone-50 p-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                Cycle context
              </p>
              <div className="mt-2 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500">Cycle</span>
                  <span className="font-medium text-stone-800">
                    #{cycle.id}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500">Harvested yield</span>
                  <span className="font-medium text-stone-800">
                    {kg(cycleYield(cycle))}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500">Total puhunan</span>
                  <span className="font-medium text-stone-800">
                    {peso(cyclePuhunan(cycle))}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500">Puhunan per kilo</span>
                  <span className="font-medium text-stone-800">
                    {peso(puhunanPerKg(cycle))}/kg
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 sm:col-span-2">
                  <span className="text-stone-500">Production dates</span>
                  <span className="font-medium text-stone-800">
                    {dateLabel(cycle.date_from)} – {dateLabel(cycle.date_to)}
                  </span>
                </div>
              </div>
            </section>
          ) : null}

          {deal ? (
            <section className="rounded-xl border border-brand-200 bg-brand-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-brand-700">
                  Linked deal · #{deal.id}
                </p>
                <Badge
                  tone={DEAL_STATUS_TONES[deal.status ?? ""] ?? "stone"}
                  dot
                >
                  {DEAL_STATUS_LABELS[deal.status ?? ""] ??
                    titleCase(deal.status)}
                </Badge>
              </div>
              <dl className="mt-3 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-stone-500">Agreed price</dt>
                  <dd className="font-semibold text-stone-900">
                    {`${peso(deal.agreed_price_per_kg ?? deal.agree_price_per_kg)}/kg`}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-stone-500">Target delivery</dt>
                  <dd className="font-semibold text-stone-900">
                    {dateLabel(deal.delivery_date)}
                  </dd>
                </div>
              </dl>
              <div className="mt-3">
                <LinkButton href={`/deals/${deal.id}`} size="sm">
                  Open deal <ArrowRight size={13} />
                </LinkButton>
              </div>
            </section>
          ) : offer.status === "accepted" ? (
            <Alert tone="success" title="A deal was created from this offer">
              Open the linked deal to view the contract, downpayment, delivery
              voucher, and inspection records.
            </Alert>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
