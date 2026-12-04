import type {
  Adjustment,
  Cycle,
  Deal,
  DealDelivery,
  DealInstallment,
  DeliveryDetails,
  Listing,
  Numeric,
  Offer,
  RankedOffer,
  Stock,
} from "@/shared/types";
import { num, round } from "@/shared/lib/format";

const TRANSPORT_REASON_PREFIX = "[transport]";

export function isTransportAdjustment(adjustment: Adjustment): boolean {
  return (adjustment.reason ?? "").trim().toLowerCase().startsWith(TRANSPORT_REASON_PREFIX);
}

export function totalExpenses(expenses?: { amount: Numeric }[] | null): number {
  return round((expenses ?? []).reduce((total, expense) => total + num(expense.amount), 0));
}

export function cyclePuhunan(cycle?: Cycle | null): number {
  if (!cycle) return 0;
  const fromExpenses = totalExpenses(cycle.expenses);
  return fromExpenses > 0 ? fromExpenses : num(cycle.total_puhunan);
}

export function totalHarvested(stocks?: Stock[] | null): number {
  return round((stocks ?? []).reduce((total, stock) => total + num(stock.quantity_harvested_kg), 0));
}

export function totalRemaining(stocks?: Stock[] | null): number {
  return round((stocks ?? []).reduce((total, stock) => total + num(stock.quantity_remaining_kg), 0));
}

export function cycleYield(cycle?: Cycle | null): number {
  if (!cycle) return 0;
  const harvested = totalHarvested(cycle.stocks);
  if (harvested > 0) return harvested;
  return num(cycle.calculator?.expected_yield_kg);
}

export function breakEvenPrice(puhunan: Numeric, yieldKg: Numeric): number {
  const quantity = num(yieldKg);
  if (quantity <= 0) return 0;
  return round(num(puhunan) / quantity);
}

export function targetSellingPrice(
  puhunan: Numeric,
  desiredProfit: Numeric,
  yieldKg: Numeric,
): number {
  const quantity = num(yieldKg);
  if (quantity <= 0) return 0;
  return round((num(puhunan) + num(desiredProfit)) / quantity);
}

export function grossPayout(price: Numeric, quantity: Numeric): number {
  return round(num(price) * num(quantity));
}

export function trueNetProfit(
  gross: Numeric,
  puhunan: Numeric,
  transportCost: Numeric = 0,
  discountAmount: Numeric = 0,
  otherSellingExpenses: Numeric = 0,
): number {
  return round(
    num(gross) - num(discountAmount) - num(puhunan) - num(transportCost) - num(otherSellingExpenses),
  );
}

export function roi(netProfit: Numeric, puhunan: Numeric): number {
  const investment = num(puhunan);
  if (investment <= 0) return 0;
  return round((num(netProfit) / investment) * 100);
}

export function profitMargin(netProfit: Numeric, gross: Numeric): number {
  const revenue = num(gross);
  if (revenue <= 0) return 0;
  return round((num(netProfit) / revenue) * 100);
}

export function puhunanPerKg(cycle?: Cycle | null): number {
  const yieldKg = cycleYield(cycle);
  if (yieldKg <= 0) return 0;
  return round(cyclePuhunan(cycle) / yieldKg);
}

export function allocatedPuhunan(cycle: Cycle | undefined, quantity: Numeric): number {
  const perKg = puhunanPerKg(cycle);
  return round(perKg * num(quantity));
}

export function listingPuhunan(listing: Listing, fallbackCycle?: Cycle): number {
  const components = listing.components ?? [];
  if (
    components.length > 0
    && components.every((component) => component.puhunan_per_kg !== undefined && component.puhunan_per_kg !== null)
  ) {
    return round(
      components.reduce(
        (total, component) => total + num(component.quantity_kg) * num(component.puhunan_per_kg),
        0,
      ),
    );
  }

  return allocatedPuhunan(fallbackCycle ?? listing.stock?.cycle, listing.quantity_kg ?? 0);
}

export function listingBreakEvenPrice(listing: Listing, fallbackCycle?: Cycle): number {
  const quantity = num(listing.quantity_kg);
  return quantity > 0 ? round(listingPuhunan(listing, fallbackCycle) / quantity) : 0;
}

export function offerQuantity(offer: Offer): number {
  const listingQty = num(offer.listing?.quantity_kg);
  const requested = offer.requested_quantity_kg != null ? num(offer.requested_quantity_kg) : listingQty;
  return listingQty > 0 ? Math.min(requested, listingQty) : requested;
}

export function offerCycle(offer: Offer): Cycle | undefined {
  return offer.listing?.stock?.cycle;
}

export function offerBreakEven(offer: Offer): number {
  const listing = offer.listing;
  return listing ? listingBreakEvenPrice(listing) : 0;
}

export function rankOffers(offers: Offer[], transportByListing?: Record<number, number>): RankedOffer[] {
  const ranked = offers.map((offer) => {
    const m = offer.matchmaker;
    if (m) {
      return {
        offer,
        quantity: m.requested_quantity_kg,
        grossPayout: m.gross_offer_value,
        allocatedPuhunan: m.allocated_production_cost,
        discountAmount: m.applicable_discount_amount,
        transportCost: m.seller_paid_transport,
        otherSellingExpenses: m.other_selling_expenses,
        trueNetProfit: m.estimated_true_net_profit,
        margin: m.estimated_profit_margin_pct,
        breakEvenPrice: m.break_even_price_per_kg,
        priceGap: m.price_gap_over_break_even,
        belowBreakEven: m.below_break_even,
        belowConfirmedMinimum: m.below_confirmed_minimum,
        isEligible: m.is_eligible_for_award,
        isRecommended: m.is_recommended,
        remainingToReleaseKg: m.remaining_to_release_kg,
        profitBasis: m.profit_basis,
        buyerApprovedDiscounts: m.buyer_approved_discounts ?? [],
        rank: m.rank ?? 0,
      } satisfies RankedOffer;
    }

    const listing = offer.listing;
    const cycle = offerCycle(offer);
    const listingQty = num(listing?.quantity_kg);
    const quantity = offerQuantity(offer);
    const gross = grossPayout(offer.offered_price_per_kg, quantity);
    const perKgPuhunan = listing ? listingBreakEvenPrice(listing) : puhunanPerKg(cycle);
    const allocated = round(perKgPuhunan * quantity);
    const discount = round(Math.max(0, num(offer.applicable_discount_amount)));
    const transport = round(Math.max(0, num(offer.estimated_transport_cost ?? transportByListing?.[offer.listing_id] ?? 0)));
    const otherExpenses = round(Math.max(0, num(offer.other_selling_expenses)));
    const net = trueNetProfit(gross, allocated, transport, discount, otherExpenses);
    const breakEven = offerBreakEven(offer);
    const price = num(offer.offered_price_per_kg);
    const belowMin = listing?.minimum_bid_per_kg != null && price < num(listing.minimum_bid_per_kg);
    const isEligible = offer.status === "pending" && !belowMin && (listing?.status ?? "available") === "available" && quantity > 0;

    return {
      offer,
      quantity,
      grossPayout: gross,
      allocatedPuhunan: allocated,
      discountAmount: discount,
      transportCost: transport,
      otherSellingExpenses: otherExpenses,
      trueNetProfit: net,
      margin: profitMargin(net, gross),
      breakEvenPrice: breakEven,
      priceGap: round(price - breakEven),
      belowBreakEven: breakEven > 0 && price < breakEven,
      belowConfirmedMinimum: belowMin,
      isEligible,
      isRecommended: false,
      remainingToReleaseKg: round(Math.max(0, listingQty - quantity)),
      profitBasis: "estimated_pre_award",
      buyerApprovedDiscounts: [],
      rank: 0,
    } satisfies RankedOffer;
  });

  ranked.sort(
    (a, b) =>
      Number(b.isEligible) - Number(a.isEligible)
      || Number(a.belowConfirmedMinimum) - Number(b.belowConfirmedMinimum)
      || b.trueNetProfit - a.trueNetProfit
      || a.offer.id - b.offer.id,
  );
  let recommendedAssigned = false;
  return ranked.map((entry, index) => {
    const isRecommended = entry.isEligible && !recommendedAssigned;
    if (isRecommended) recommendedAssigned = true;
    return {
      ...entry,
      rank: entry.rank > 0 && entry.offer.matchmaker ? entry.rank : index + 1,
      isRecommended: entry.offer.matchmaker ? entry.isRecommended : isRecommended,
    };
  });
}

export function dealQuantity(deal: Deal): number {
  return num(deal.awarded_quantity_kg ?? deal.offer?.requested_quantity_kg ?? deal.offer?.listing?.quantity_kg);
}

export function dealDeliveries(deal: Deal): DealDelivery[] {
  return deal.deliveries ?? [];
}

export function dealHasSplitDeliveries(deal: Deal): boolean {
  return dealDeliveries(deal).length > 0;
}

/** Sira (damaged) + kulang (missing) kilograms for one trip. */
export function deliveryDeductedKg(delivery: DealDelivery): number {
  return round(num(delivery.damaged_kg) + num(delivery.missing_kg));
}

/** Quantity from one trip that can be billed after inspection deductions. */
export function deliveryBillableKg(delivery: DealDelivery): number {
  return round(Math.max(0, num(delivery.quantity_kg) - deliveryDeductedKg(delivery)));
}

/** Returned and rejected trips free up capacity for a replacement delivery. */
function deliveryContributionKg(delivery: DealDelivery): number {
  const status = (delivery.status ?? "").toLowerCase();
  if (status === "returned" || (status === "inspected" && delivery.accepted === false)) {
    return 0;
  }
  return deliveryBillableKg(delivery);
}

export function dealScheduledDeliveryKg(deal: Deal): number {
  return round(dealDeliveries(deal).reduce((total, trip) => total + deliveryContributionKg(trip), 0));
}

export function dealArrivedDeliveryKg(deal: Deal): number {
  return round(
    dealDeliveries(deal)
      .filter((trip) => ["arrived", "inspected", "returned"].includes((trip.status ?? "").toLowerCase()))
      .reduce((total, trip) => total + num(trip.quantity_kg), 0),
  );
}

export function dealAcceptedDeliveryKg(deal: Deal): number {
  return round(
    dealDeliveries(deal)
      .filter((trip) => trip.accepted === true)
      .reduce((total, trip) => total + deliveryBillableKg(trip), 0),
  );
}

/** Latest accepted whole-lot inspection, used when a deal has no trips. */
function latestAcceptedInspection(deal: Deal) {
  const inspections = deal.dealInspections ?? deal.deal_inspections ?? [];
  const accepted = inspections.filter((inspection) => inspection.accepted === true);
  return accepted.length > 0 ? accepted[accepted.length - 1] : null;
}

/** Total sira + kulang deducted from the deal's billable quantity. */
export function dealDeductedKg(deal: Deal): number {
  const deliveries = dealDeliveries(deal);
  if (deliveries.length > 0) {
    return round(deliveries.reduce((total, trip) => total + deliveryDeductedKg(trip), 0));
  }
  const inspection = latestAcceptedInspection(deal);
  return inspection ? round(num(inspection.damaged_kg) + num(inspection.missing_kg)) : 0;
}

/** Value of the ordered lot before any sira/kulang deduction. */
export function dealOriginalValue(deal: Deal): number {
  return grossPayout(dealAgreedPrice(deal), dealQuantity(deal));
}

/** Pesos removed from the bill because of sira/kulang. */
export function dealDeductedValue(deal: Deal): number {
  return round(dealDeductedKg(deal) * dealAgreedPrice(deal));
}

/**
 * Billable kilograms: split trips contribute what actually arrived minus
 * sira/kulang; a whole lot uses its latest accepted inspection. Returned or
 * rejected trips contribute nothing so a replacement can cover the shortfall.
 */
export function dealBillableKg(deal: Deal): number {
  const quantity = dealQuantity(deal);
  if (quantity <= 0) return 0;
  if (!dealHasSplitDeliveries(deal)) {
    const inspection = latestAcceptedInspection(deal);
    if (!inspection) return quantity;
    const deduction = round(num(inspection.damaged_kg) + num(inspection.missing_kg));
    return round(Math.max(0, quantity - deduction));
  }
  return round(Math.min(quantity, dealScheduledDeliveryKg(deal)));
}

export function dealRemainingDeliveryKg(deal: Deal): number {
  return round(Math.max(0, dealQuantity(deal) - dealScheduledDeliveryKg(deal)));
}

export function dealAgreedPrice(deal: Deal): number {
  return num(deal.agreed_price_per_kg ?? deal.agree_price_per_kg ?? deal.offer?.offered_price_per_kg);
}

/** The bill always follows the received quantity, not just the ordered one. */
export function dealGrossValue(deal: Deal): number {
  return grossPayout(dealAgreedPrice(deal), dealBillableKg(deal));
}

export function dealCycle(deal: Deal): Cycle | undefined {
  return deal.offer?.listing?.stock?.cycle;
}

export function dealPuhunan(deal: Deal): number {
  const listing = deal.offer?.listing;
  const qty = dealQuantity(deal);
  if (!listing) {
    return allocatedPuhunan(dealCycle(deal), qty);
  }
  const components = listing.components ?? [];
  const compQty = components.reduce((sum, c) => sum + num(c.quantity_kg), 0);
  const base = listingPuhunan(listing);
  if (compQty > 0 && qty > 0 && Math.abs(compQty - qty) > 0.01) {
    return round(base * (qty / compQty));
  }
  return base;
}

export function dealTransport(deal: Deal): number {
  return round(
    (deal.adjustments ?? [])
      .filter(isTransportAdjustment)
      .reduce((total, adjustment) => total + num(adjustment.revised_price), 0),
  );
}

export function dealNetProfit(deal: Deal): number {
  return trueNetProfit(dealGrossValue(deal), dealPuhunan(deal), dealTransport(deal));
}

/** Pending, expired and failed PayRex checkouts must not count as money received. */
function countedPayments(deal: Deal) {
  return (deal.payments ?? []).filter(
    (payment) => !payment.payment_status || ["recorded", "succeeded"].includes(payment.payment_status.toLowerCase()),
  );
}

export function dealDownpayment(deal: Deal): number {
  return round(
    countedPayments(deal)
      .filter((payment) => (payment.payment_type ?? "").toLowerCase().includes("down"))
      .reduce((total, payment) => total + num(payment.amount), 0),
  );
}

/** Interest rows are charges, not money received, so they never count as paid. */
function countedReceipts(deal: Deal) {
  return countedPayments(deal).filter(
    (payment) => (payment.payment_type ?? "").toLowerCase() !== "interest",
  );
}

/** Monthly interest entries added to the buyer's payable balance. */
export function dealInterest(deal: Deal): number {
  return round(
    (deal.payments ?? [])
      .filter((payment) => (payment.payment_type ?? "").toLowerCase() === "interest")
      .reduce((total, payment) => total + num(payment.amount), 0),
  );
}

export function dealTotalPaid(deal: Deal): number {
  return round(countedReceipts(deal).reduce((total, payment) => total + num(payment.amount), 0));
}

export function dealOutstanding(deal: Deal): number {
  return round(
    Math.max(
      0,
      dealGrossValue(deal) + dealInterest(deal) + dealTransport(deal) - dealTotalPaid(deal),
    ),
  );
}

export function dealInstallments(deal: Deal): DealInstallment[] {
  return deal.installments ?? [];
}

/** Total balance already split into scheduled installments. */
export function dealScheduledBalance(deal: Deal): number {
  return round(
    dealInstallments(deal)
      .filter((installment) => (installment.status ?? "pending") !== "cancelled")
      .reduce((total, installment) => total + num(installment.amount), 0),
  );
}

export function dealPaidInstallmentAmount(deal: Deal): number {
  return round(
    dealInstallments(deal).reduce((total, installment) => total + num(installment.paid_amount), 0),
  );
}

/** Balance that has not been given a due date or installment yet. */
export function dealUnscheduledBalance(deal: Deal): number {
  return round(Math.max(0, dealOutstanding(deal) - dealScheduledBalance(deal)));
}

export function dealPendingInstallmentBalance(deal: Deal): number {
  return round(
    dealInstallments(deal)
      .filter((installment) => (installment.status ?? "pending") === "pending")
      .reduce((total, installment) => total + Math.max(0, num(installment.amount) - num(installment.paid_amount)), 0),
  );
}

export function installmentRemaining(installment: DealInstallment): number {
  return round(Math.max(0, num(installment.amount) - num(installment.paid_amount)));
}

export function installmentIsOverdue(installment: DealInstallment, now: Date = new Date()): boolean {
  if ((installment.status ?? "pending") !== "pending" || !installment.due_date) return false;
  const due = dueDateStart(installment.due_date);
  if (!due) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return due < today;
}

/** Parse a Laravel `Y-m-d` date as a local calendar day, not a UTC instant. */
function dueDateStart(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function dealDaysOverdue(deal: Deal, now: Date = new Date()): number {
  const due = deal.due_date ? dueDateStart(deal.due_date) : null;
  if (!due) return 0;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today.getTime() - due.getTime()) / 86400000));
}

/** A deal-wide or installment deadline only flags deals that still owe money. */
export function dealIsOverdue(deal: Deal, now?: Date): boolean {
  if (dealOutstanding(deal) <= 0) return false;
  if (["completed", "cancelled", "returned"].includes((deal.status ?? "").toLowerCase())) {
    return false;
  }

  const reference = now ?? new Date();
  const today = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  const dealDue = deal.due_date ? dueDateStart(deal.due_date) : null;
  if (dealDue && dealDue < today) return true;

  return dealInstallments(deal).some((installment) => {
    if ((installment.status ?? "pending") !== "pending") return false;
    const due = installment.due_date ? dueDateStart(installment.due_date) : null;
    return due !== null && due < today;
  });
}

export function suggestedDownpayment(deal: Deal, rate = 0.2): number {
  return round(dealGrossValue(deal) * rate);
}

export function listingAvailable(listing: Listing): number {
  if (listing.components?.length) return num(listing.quantity_kg);
  const remaining = num(listing.stock?.quantity_remaining_kg);
  if (remaining > 0) return Math.min(num(listing.quantity_kg), remaining);
  return num(listing.quantity_kg);
}

export function discountImpact(
  originalPrice: Numeric,
  revisedPrice: Numeric,
  quantity: Numeric,
): { discountPerKg: number; totalDiscount: number; percent: number } {
  const original = num(originalPrice);
  const revised = num(revisedPrice);
  const discountPerKg = round(original - revised);
  return {
    discountPerKg,
    totalDiscount: round(discountPerKg * num(quantity)),
    percent: original > 0 ? round((discountPerKg / original) * 100) : 0,
  };
}

export interface Coordinate {
  lat: number;
  lng: number;
}

export function haversineKm(from: Coordinate, to: Coordinate): number {
  const earthRadiusKm = 6371;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(deltaLng / 2) ** 2;
  return round(earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)), 2);
}

export interface DeliveryCostBreakdown {
  deliveryKg: number;
  deliveryFee: number;
  gasFee: number;
  total: number;
  /** Effective cost per delivered kg, including gas. */
  perKg: number;
}

export function deliveryCostBreakdown(
  details: Pick<DeliveryDetails, "deliveryKg" | "feeType" | "perKgFee" | "flatFee" | "gasFee">,
): DeliveryCostBreakdown {
  const deliveryKg = round(Math.max(0, num(details.deliveryKg)));
  const gasFee = round(Math.max(0, num(details.gasFee)));
  const deliveryFee =
    details.feeType === "flat"
      ? round(Math.max(0, num(details.flatFee)))
      : round(Math.max(0, num(details.perKgFee)) * deliveryKg);
  const total = round(deliveryFee + gasFee);

  return {
    deliveryKg,
    deliveryFee,
    gasFee,
    total,
    perKg: deliveryKg > 0 ? round(total / deliveryKg) : 0,
  };
}

export function sumBy<T>(items: T[], selector: (item: T) => number): number {
  return round(items.reduce((total, item) => total + selector(item), 0));
}

export function groupSum<T>(
  items: T[],
  key: (item: T) => string,
  value: (item: T) => number,
): { label: string; value: number }[] {
  const groups = new Map<string, number>();
  for (const item of items) {
    const label = key(item) || "Uncategorized";
    groups.set(label, (groups.get(label) ?? 0) + value(item));
  }
  return [...groups.entries()]
    .map(([label, total]) => ({ label, value: round(total) }))
    .sort((a, b) => b.value - a.value);
}
