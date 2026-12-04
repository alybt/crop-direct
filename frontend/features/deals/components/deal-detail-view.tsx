"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import {
  confirmPayrexCheckout,
  deleteDealDelivery,
  deleteDealInstallment,
  updateDeal,
  updateDealDelivery,
} from "@/shared/api/resources";
import { api, getErrorMessage } from "@/shared/api/client";
import type { Deal, DealDelivery, DealInstallment, Payment } from "@/shared/types";
import { listingCropLabel } from "@/shared/lib/listings";
import {
  dealAcceptedDeliveryKg,
  dealAgreedPrice,
  dealArrivedDeliveryKg,
  dealBillableKg,
  dealDaysOverdue,
  dealDeductedKg,
  dealDeductedValue,
  dealDeliveries,
  dealDownpayment,
  dealGrossValue,
  dealHasSplitDeliveries,
  dealInterest,
  dealInstallments,
  dealIsOverdue,
  dealNetProfit,
  dealOriginalValue,
  dealOutstanding,
  dealPuhunan,
  dealQuantity,
  dealRemainingDeliveryKg,
  dealScheduledDeliveryKg,
  dealTotalPaid,
  dealTransport,
  deliveryDeductedKg,
  discountImpact,
  installmentIsOverdue,
  installmentRemaining,
  profitMargin,
  roi,
  suggestedDownpayment,
} from "@/shared/lib/finance";
import {
  dateLabel,
  dateTimeLabel,
  displayName,
  gradeLabel,
  gradeTone,
  kg,
  num,
  percent,
  peso,
  titleCase,
} from "@/shared/lib/format";
import {
  DEAL_STATUS_LABELS,
  DEAL_STATUS_TONES,
  DELIVERY_STATUS_LABELS,
  DELIVERY_STATUS_TONES,
  INSTALLMENT_STATUS_LABELS,
  INSTALLMENT_STATUS_TONES,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TONES,
  REFUND_STATUS_LABELS,
  REFUND_STATUS_TONES,
} from "@/shared/constants";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { Modal } from "@/shared/ui/modal";
import { Progress } from "@/shared/ui/progress";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle,
  ClipboardCheck,
  ExternalLink,
  FileText,
  MapPin,
  MessageCircle,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  Trash,
  Truck,
  Wallet,
} from "@/shared/ui/icons";
import {
  DEAL_STEPS,
  dealInspections,
  dealStatus,
  latestAdjustment,
  loadDealDetail,
  stepIndex,
} from "@/features/deals/lib";
import {
  BalanceModal,
  DeliveryInspectionModal,
  DeliveryModal,
  DiscountModal,
  DueDateModal,
  InspectionModal,
  PaymentModal,
  PaymentTermsModal,
  ProofModal,
  RefundModal,
  ResolutionModal,
} from "@/features/deals/components/deal-actions";

export function DealDetailView({ dealId }: { dealId: number }) {
  const { user, isApprovedAccount } = useAuth();
  const { toast } = useToast();
  const { data: deal, loading, error, refetch } = useAsync<Deal>(
    () => loadDealDetail(dealId),
    [dealId],
  );

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentMode, setPaymentMode] = useState<"pay" | "add">("pay");
  const [inspectionOpen, setInspectionOpen] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [resolutionMode, setResolutionMode] = useState<"cancel" | "reject" | "return" | null>(null);
  const [rejectArrivalDate, setRejectArrivalDate] = useState("");
  const [refundMode, setRefundMode] = useState<"request" | "refund" | null>(null);
  const [refundViaPayrex, setRefundViaPayrex] = useState(false);
  const [proofPayment, setProofPayment] = useState<Payment | null>(null);
  const [dueDateOpen, setDueDateOpen] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [editingDelivery, setEditingDelivery] = useState<DealDelivery | null>(null);
  const [replacingDelivery, setReplacingDelivery] = useState<DealDelivery | null>(null);
  const [tripInspection, setTripInspection] = useState<{
    delivery: DealDelivery;
    mode: "inspect" | "return";
  } | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<DealDelivery | null>(null);
  const [paymentInstallment, setPaymentInstallment] = useState<DealInstallment | null>(null);
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [editingInstallment, setEditingInstallment] = useState<DealInstallment | null>(null);
  const [termsOpen, setTermsOpen] = useState(false);
  const [updating, setUpdating] = useState(false);
  const payrexReturnHandled = useRef(false);

  // PayRex Checkout returns the buyer to this page with the local payment id.
  // Confirm it here so the ledger updates even if the webhook arrives later.
  useEffect(() => {
    if (payrexReturnHandled.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const payrexStatus = params.get("payrex");
    if (!payrexStatus) return;
    payrexReturnHandled.current = true;

    const clearParams = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete("payrex");
      url.searchParams.delete("payment_id");
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    };

    const paymentId = Number(params.get("payment_id"));
    if (payrexStatus === "success" && paymentId > 0) {
      confirmPayrexCheckout(paymentId)
        .then(() => {
          toast({
            title: "Payment confirmed",
            description: "Your PayRex payment is now in the ledger.",
            variant: "success",
          });
          refetch();
        })
        .catch((reason: unknown) => {
          toast({
            title: "Could not confirm the payment",
            description: getErrorMessage(reason),
            variant: "error",
          });
        })
        .finally(clearParams);
    } else {
      toast({
        title: "Checkout cancelled",
        description: "No payment was made. You can try again anytime.",
        variant: "info",
      });
      clearParams();
    }
  }, [refetch, toast]);

  if (loading && !deal) {
    return <PageLoading label="Loading deal…" />;
  }

  if (!deal) {
    return (
      <div className="space-y-4">
        <PageHeader
          eyebrow="Deal"
          title="Deal not found"
          actions={
            <LinkButton href="/deals" variant="outline" size="sm">
              <ArrowLeft size={14} /> Back to deals
            </LinkButton>
          }
        />
        <Alert tone="error" title="Could not load this deal">
          {error ?? "The deal may have been removed or you may not have access."}
        </Alert>
      </div>
    );
  }

  const status = dealStatus(deal);
  const buyer = deal.offer?.buyer;
  const cycle = deal.offer?.listing?.stock?.cycle;
  const seller = cycle?.farmer;
  const ownsBuyerSide = Boolean(user && user.id === buyer?.id);
  const ownsSellerSide = Boolean(user && user.id === seller?.id);
  const isAdmin = user?.role === "admin";
  const isBuyer = ownsBuyerSide && user?.role === "buyer";
  const isSeller =
    deal.can_manage_fulfillment !== undefined
      ? Boolean(deal.can_manage_fulfillment)
      : ownsSellerSide &&
        (user?.role === "manager" || user?.role === "farmer") &&
        isApprovedAccount;
  const isParticipant = ownsBuyerSide || ownsSellerSide || isSeller || isAdmin;

  const gross = dealGrossValue(deal);
  const deliveryFee = dealTransport(deal);
  const paid = dealTotalPaid(deal);
  const original = dealOriginalValue(deal);
  const deductedValue = dealDeductedValue(deal);
  const interest = dealInterest(deal);
  const paymentBasis = original + deliveryFee + interest;
  const paidProgress = paymentBasis > 0 ? Math.min(100, (paid / paymentBasis) * 100) : 0;
  const spoiledProgress =
    paymentBasis > 0
      ? Math.min(100 - paidProgress, (deductedValue / paymentBasis) * 100)
      : 0;
  const paymentProgress = paidProgress + spoiledProgress;
  const amountDue = gross + deliveryFee + interest;
  const outstanding = dealOutstanding(deal);
  const installments = dealInstallments(deal);
  const canManageBalance =
    (isSeller || isAdmin) && !["completed", "cancelled", "returned"].includes(status);
  const overdue = dealIsOverdue(deal);
  const overdueDays = dealDaysOverdue(deal);
  const net = dealNetProfit(deal);
  const margin = profitMargin(net, gross);
  const investmentReturn = roi(net, dealPuhunan(deal));
  const quantity = dealQuantity(deal);
  const releasedKg = num(deal.released_quantity_kg);
  const deliveries = dealDeliveries(deal);
  const hasSplitDeliveries = dealHasSplitDeliveries(deal);
  const scheduledDeliveryKg = dealScheduledDeliveryKg(deal);
  const remainingDeliveryKg = dealRemainingDeliveryKg(deal);
  const billableKg = dealBillableKg(deal);
  const deductedKg = dealDeductedKg(deal);
  const workflowOpen = !["completed", "cancelled", "returned"].includes(status);
  const canManageDeliveries = (isSeller || isAdmin) && workflowOpen;
  const canAddDelivery = canManageDeliveries && remainingDeliveryKg > 0.01;
  const plannedTripCount = deliveries.filter(
    (trip) => (trip.status ?? "planned").toLowerCase() === "planned",
  ).length;
  const inTransitTripCount = deliveries.filter(
    (trip) => (trip.status ?? "").toLowerCase() === "in_transit",
  ).length;
  const arrivedTripCount = deliveries.filter(
    (trip) => (trip.status ?? "").toLowerCase() === "arrived",
  ).length;
  const resolvedTripCount = deliveries.filter((trip) =>
    ["inspected", "returned"].includes((trip.status ?? "").toLowerCase()),
  ).length;
  const deliveryProcessStep =
    deliveries.length === 0 || remainingDeliveryKg > 0.01
      ? 1
      : plannedTripCount > 0
        ? 2
        : inTransitTripCount > 0
          ? 3
          : resolvedTripCount === deliveries.length
            ? 4
            : arrivedTripCount > 0
              ? 4
              : 2;
  const deliveryProcessMessage =
    deliveries.length === 0
      ? "Step 1: Add trips sized to each vehicle."
      : remainingDeliveryKg > 0.01
        ? `Step 1: Schedule the remaining ${kg(remainingDeliveryKg)} of the order.`
        : plannedTripCount > 0
          ? canManageDeliveries
            ? "Step 2: Mark each planned trip in transit."
            : "Waiting for the manager to dispatch the planned trips."
          : inTransitTripCount > 0
            ? canManageDeliveries
              ? "Step 3: Record arrival when each trip reaches the center."
              : "Waiting for the in-transit trips to arrive."
            : arrivedTripCount > 0
              ? isBuyer || isAdmin
                ? "Step 4: Inspect or return each arrived trip."
                : "Waiting for the buyer to inspect the arrived trips."
              : `All ${resolvedTripCount} trip${resolvedTripCount === 1 ? "" : "s"} are resolved.`;
  const adjustment = latestAdjustment(deal);
  const adjustmentImpact = adjustment
    ? discountImpact(adjustment.original_price, adjustment.revised_price, billableKg)
    : null;
  const currentDealPrice = adjustment ? num(adjustment.original_price) : dealAgreedPrice(deal);
  const discountPrice = adjustment ? num(adjustment.revised_price) : null;
  const adjustmentApplied = adjustment
    ? Math.abs(dealAgreedPrice(deal) - num(adjustment.revised_price)) < 0.005
    : false;
  const counterpart = ownsBuyerSide ? seller : buyer;
  const canPay = (isBuyer || isAdmin) && !["completed", "cancelled", "returned"].includes(status);
  const canAddPayment =
    (isSeller || isAdmin) && !["completed", "cancelled", "returned"].includes(status);
  const canConfirmArrival = !hasSplitDeliveries && (isBuyer || isAdmin) && status === "in_transit";
  const canStartChecking = !hasSplitDeliveries && (isBuyer || isAdmin) && status === "at_center";
  const canInspect = !hasSplitDeliveries && (isBuyer || isAdmin) && status === "checking";
  const canReturnLot = (isBuyer || isAdmin) && ["checking", "inspected"].includes(status);
  const canMarkTransit =
    !hasSplitDeliveries &&
    (isSeller || isAdmin) &&
    ["buyer_confirmed", "locked", "discount_approved", "discount_rejected"].includes(status);
  const canRequestDiscount =
    (isBuyer && ["inspected", "discount_pending", "discount_rejected"].includes(status)) ||
    (isSeller &&
      [
        "buyer_confirmed",
        "locked",
        "in_transit",
        "at_center",
        "checking",
        "inspected",
        "discount_pending",
        "discount_rejected",
      ].includes(status));
  const canCancel =
    (isSeller || isAdmin) && !["completed", "cancelled", "returned"].includes(status);
  const canSetDueDate =
    (isSeller || isAdmin) && !["completed", "cancelled", "returned"].includes(status);
  const canCompleteDeal =
    status === "inspected" && outstanding <= 0.01 && (isBuyer || isSeller || isAdmin);
  const refund = deal.refund ?? null;
  const downpayment = dealDownpayment(deal);
  const hasPayrexPayment = (deal.payments ?? []).some(
    (payment) => payment.payment_status === "succeeded" && payment.payrex_payment_id,
  );
  const hasPendingPayrexPayment = (deal.payments ?? []).some(
    (payment) => payment.payment_status === "pending",
  );
  const refundEligible = status === "cancelled" || status === "returned";
  const canRequestRefund = (isBuyer || isAdmin) && refundEligible && !refund;
  const canRecordRefund =
    (isSeller || isAdmin) && refundEligible && refund?.status !== "refunded";
  const currentDeal = deal;

  async function changeDelivery(
    trip: DealDelivery,
    payload: Partial<DealDelivery>,
    message: string,
  ) {
    setUpdating(true);
    try {
      await updateDealDelivery(trip.id, payload);
      toast({ title: message, variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not update delivery trip",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setUpdating(false);
    }
  }

  async function removeDelivery(trip: DealDelivery) {
    setUpdating(true);
    try {
      await deleteDealDelivery(trip.id);
      toast({ title: `Trip #${trip.trip_number} removed`, variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not remove delivery trip",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setUpdating(false);
    }
  }

  async function removeInstallment(installment: DealInstallment) {
    setUpdating(true);
    try {
      await deleteDealInstallment(installment.id);
      toast({ title: `${installment.label ?? "Balance"} removed`, variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not remove balance entry",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setUpdating(false);
    }
  }

  async function changeStatus(next: string, message: string) {
    setUpdating(true);
    try {
      await updateDeal(currentDeal.id, { status: next });
      toast({ title: message, variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not update deal",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setUpdating(false);
    }
  }

  async function confirmReceipt(paymentId: number) {
    setUpdating(true);
    try {
      await api.patch(`/api/payments/${paymentId}/confirm-receipt`);
      await refetch();
      toast({ title: "Payment verified", variant: "success" });
    } catch (failure) {
      toast({
        title: "Payment could not be verified",
        description: getErrorMessage(failure),
        variant: "error",
      });
    } finally {
      setUpdating(false);
    }
  }

  function openResolution(mode: "cancel" | "reject" | "return", arrivalDate = "") {
    setRejectArrivalDate(arrivalDate);
    setResolutionMode(mode);
  }

  return (
    <div className="space-y-6">
      <Link
        href="/deals"
        className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-brand-700 transition hover:text-brand-800"
      >
        <ArrowLeft size={13} /> All deals
      </Link>

      <PageHeader
        eyebrow={`Deal #${deal.id} · ${listingCropLabel(deal.offer?.listing)}`}
        title={`${kg(quantity)} at ${peso(dealAgreedPrice(deal))}/kg`}
        description={`${displayName(buyer)} and ${displayName(seller)} · delivery target ${dateLabel(
          deal.delivery_date,
        )}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 md:flex-nowrap [&>*]:shrink-0 [&>*]:whitespace-nowrap">
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            {counterpart ? (
              <LinkButton href={`/messages?with=${counterpart.id}`} size="sm">
                <MessageCircle size={14} /> Message
              </LinkButton>
            ) : null}
            {isParticipant ? (
              <>
                {canCompleteDeal ? (
                  <Button
                    size="sm"
                    loading={updating}
                    onClick={() => void changeStatus("completed", "Deal completed")}
                  >
                    <CheckCircle size={14} /> Complete transaction
                  </Button>
                ) : null}
                {canPay ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setPaymentMode("pay");
                      setPaymentInstallment(null);
                      setPaymentOpen(true);
                    }}
                  >
                    <Wallet size={14} />
                    {status === "inspected"
                      ? "Accept price & record payment"
                      : status === "pending_downpayment"
                        ? "Record downpayment"
                        : "Record payment"}
                  </Button>
                ) : null}
                {canMarkTransit ? (
                  <Button
                    size="sm"
                    loading={updating}
                    onClick={() => changeStatus("in_transit", "Deal marked in transit")}
                  >
                    <Truck size={14} /> Mark in transit
                  </Button>
                ) : null}
                {canConfirmArrival ? (
                  <Button
                    size="sm"
                    loading={updating}
                    onClick={() =>
                      changeStatus("at_center", "Goods marked as arrived at the center")
                    }
                  >
                    <MapPin size={14} /> Goods arrived at the center
                  </Button>
                ) : null}
                {canStartChecking ? (
                  <Button
                    size="sm"
                    loading={updating}
                    onClick={() => changeStatus("checking", "Buyer is checking the goods")}
                  >
                    <ClipboardCheck size={14} /> Checking the goods
                  </Button>
                ) : null}
                {canInspect ? (
                  <Button size="sm" onClick={() => setInspectionOpen(true)}>
                    <ClipboardCheck size={14} /> Checked the goods
                  </Button>
                ) : null}
                {canRequestDiscount ? (
                  <Button size="sm" onClick={() => setDiscountOpen(true)}>
                    <Percent size={14} /> {isBuyer ? "Request lower price" : "Adjust price"}
                  </Button>
                ) : null}
                {canReturnLot ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => openResolution("return")}
                    disabled={updating}
                  >
                    <AlertTriangle size={14} /> Reject &amp; return lot
                  </Button>
                ) : null}
                {canCancel ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => openResolution("cancel")}
                    disabled={updating}
                  >
                    <AlertTriangle size={14} /> Cancel deal
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not refresh deal">
          {error}
        </Alert>
      ) : null}

      {!isParticipant ? (
        <Alert tone="warning" title="Restricted deal">
          Only the buyer, authorized branch sellers, and administrators can view this deal.
        </Alert>
      ) : (
        <>
          {releasedKg > 0 && (isSeller || isAdmin) ? (
            <Alert tone="info" title="Partial quantity awarded">
              <strong>{kg(quantity)}</strong> was awarded on this deal, the original listing was
              closed, and <strong>{kg(releasedKg)}</strong> was returned to harvest inventory for
              manual relisting.
            </Alert>
          ) : null}

          <Card>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={DEAL_STATUS_TONES[status] ?? "stone"} dot>
                      {DEAL_STATUS_LABELS[status] ?? titleCase(status)}
                    </Badge>
                    <Badge tone={gradeTone(deal.offer?.listing?.stock?.quality_grade)}>
                      {gradeLabel(deal.offer?.listing?.stock?.quality_grade)}
                    </Badge>
                    {overdue ? (
                      <Badge tone="red" dot>
                        Overdue {overdueDays}d
                      </Badge>
                    ) : null}
                    {status === "discount_pending" ? (
                      <Badge tone="violet" dot>
                        Price change recorded
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-2 text-sm text-stone-600">
                    {status === "pending_downpayment"
                      ? `Buyer should record at least ${peso(suggestedDownpayment(deal))} to lock the deal.`
                      : status === "locked"
                        ? "Downpayment is recorded. The manager can now prepare the harvest for transit."
                        : status === "in_transit"
                          ? "The lot is on the way. Confirm when the goods arrive at the center."
                          : status === "at_center"
                            ? "The goods are at the center. Start checking them when you are ready."
                            : status === "checking"
                              ? "The bidder is checking the goods. Confirm when the grade and condition have been verified."
                              : status === "inspected"
                                ? outstanding <= 0.01
                                  ? "Full adjusted payment and fulfillment are settled. Click Complete transaction to close this deal."
                                  : "The bidder has checked the goods. Discuss the price, request a lower amount, or settle the remaining balance."
                                : status === "discount_pending"
                                  ? "A price change has been recorded for this deal."
                                  : status === "discount_approved"
                                    ? "The revised price applies to this deal. Proceed with payment or keep discussing."
                                    : status === "discount_rejected"
                                      ? "The last price change was withdrawn. The previous agreed price still applies."
                                      : status === "completed"
                                        ? "All payments and fulfillment are confirmed. This transaction is complete."
                                        : status === "returned"
                                          ? "The buyer refused the whole lot. The return is recorded and a downpayment refund can be requested."
                                          : status === "cancelled"
                                            ? "This deal was cancelled. Its history is kept for reference."
                                            : "Keep the payment ledger and inspection record up to date."}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-4 rounded-xl bg-stone-50 px-4 py-2.5 text-right sm:grid-cols-4 sm:gap-6">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Agreed deal total
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-stone-900">{peso(gross)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Recorded downpayment
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-emerald-700">
                      {peso(downpayment)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Delivery fee
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-stone-900">
                      {peso(deliveryFee)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Balance due
                    </p>
                    <p
                      className={`mt-0.5 text-sm font-semibold ${overdue ? "text-red-600" : "text-stone-900"}`}
                    >
                      {peso(outstanding)}
                    </p>
                  </div>
                </div>
              </div>

              {status === "cancelled" || status === "returned" ? (
                <Alert
                  tone="error"
                  title={status === "returned" ? "Lot rejected and returned" : "Deal cancelled"}
                >
                  {status === "returned"
                    ? "The buyer refused the whole delivery. The workflow is closed; the buyer can request a downpayment refund and the manager can record it below."
                    : "The deal workflow is closed. The buyer can request a downpayment refund and the manager can record it below."}
                </Alert>
              ) : (
                <DealStepper status={status} />
              )}

              {status === "returned" && deal.return_reason ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-red-700">
                    Reason for returning the lot
                  </p>
                  <p className="mt-1 text-sm leading-6 text-red-900">{deal.return_reason}</p>
                </div>
              ) : null}

              {status === "cancelled" && deal.cancellation_reason ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-red-700">
                    Reason for cancellation
                  </p>
                  <p className="mt-1 text-sm leading-6 text-red-900">
                    {deal.cancellation_reason}
                  </p>
                </div>
              ) : null}

              <Progress
                value={paymentProgress}
                tone={outstanding <= 0 ? "emerald" : overdue ? "red" : "brand"}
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
                      {peso(paid)} paid +{" "}
                      <span className="font-semibold text-red-600">
                        {peso(deductedValue)} sira
                      </span>{" "}
                      of {peso(paymentBasis)}
                    </>
                  ) : (
                    `${peso(paid)} of ${peso(amountDue)} recorded`
                  )
                }
                showValue
              />

              {overdue ? (
                <Alert
                  tone="error"
                  title={`Payment overdue by ${overdueDays} day${overdueDays === 1 ? "" : "s"}`}
                >
                  {peso(outstanding)} is still unpaid. The seller set a due date of{" "}
                  {dateLabel(deal.due_date)}.
                </Alert>
              ) : deal.due_date && outstanding > 0 ? (
                <p className="text-xs text-stone-500">
                  Balance due {dateLabel(deal.due_date)} · no overdue amount yet.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
            <div className="space-y-6">
              {isParticipant || hasSplitDeliveries ? (
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Deliver trips</CardTitle>
                      <p className="mt-1 text-sm text-stone-500">
                        Split the {kg(quantity)} order across vehicles, set each route and delivery
                        cost, then track every trip to inspection.
                      </p>
                    </div>
                    {canAddDelivery ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          setEditingDelivery(null);
                          setReplacingDelivery(null);
                          setDeliveryOpen(true);
                        }}
                      >
                        <Plus size={14} />{" "}
                        {hasSplitDeliveries ? "Schedule another delivery" : "Add trip"}
                      </Button>
                    ) : null}
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div
                      className={`grid gap-2 sm:grid-cols-2 ${
                        deductedKg > 0.01 ? "lg:grid-cols-5" : "lg:grid-cols-4"
                      }`}
                    >
                      <Stat label="Order" value={kg(quantity)} />
                      <Stat label="Scheduled" value={kg(scheduledDeliveryKg)} />
                      <Stat label="Arrived" value={kg(dealArrivedDeliveryKg(deal))} />
                      <Stat label="Accepted" value={kg(dealAcceptedDeliveryKg(deal))} />
                      {deductedKg > 0.01 ? (
                        <Stat label="Sira / kulang" value={kg(deductedKg)} />
                      ) : null}
                    </div>
                    <Progress
                      value={quantity > 0 ? (scheduledDeliveryKg / quantity) * 100 : 0}
                      tone={remainingDeliveryKg <= 0.01 ? "emerald" : "brand"}
                      label={`${kg(scheduledDeliveryKg)} of ${kg(quantity)} scheduled`}
                      showValue
                    />
                    <p className="text-xs text-stone-500">
                      Billable quantity{" "}
                      <span className="font-semibold text-stone-900">{kg(billableKg)}</span> at{" "}
                      {peso(dealAgreedPrice(deal))}/kg ·{" "}
                      <span className="font-semibold text-stone-900">{peso(gross)}</span> total
                    </p>
                    <div className="rounded-xl border border-stone-200 bg-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                          Delivery process
                        </p>
                        <Badge
                          tone={
                            resolvedTripCount === deliveries.length && deliveries.length > 0
                              ? "emerald"
                              : "blue"
                          }
                        >
                          Step {deliveryProcessStep} of 4
                        </Badge>
                      </div>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                        <ProcessStep
                          number={1}
                          label="Plan trips"
                          detail={`${kg(scheduledDeliveryKg)} of ${kg(quantity)}`}
                          active={deliveryProcessStep === 1}
                          done={deliveries.length > 0 && remainingDeliveryKg <= 0.01}
                        />
                        <ProcessStep
                          number={2}
                          label="Dispatch"
                          detail={`${plannedTripCount} planned · ${inTransitTripCount} on road`}
                          active={deliveryProcessStep === 2}
                          done={deliveries.length > 0 && plannedTripCount === 0}
                        />
                        <ProcessStep
                          number={3}
                          label="Receive"
                          detail={`${inTransitTripCount} on road · ${arrivedTripCount} arrived`}
                          active={deliveryProcessStep === 3}
                          done={
                            deliveries.length > 0 &&
                            inTransitTripCount === 0 &&
                            arrivedTripCount === 0
                          }
                        />
                        <ProcessStep
                          number={4}
                          label="Inspect"
                          detail={`${arrivedTripCount} awaiting · ${resolvedTripCount} resolved`}
                          active={deliveryProcessStep === 4}
                          done={
                            deliveries.length > 0 &&
                            arrivedTripCount === 0 &&
                            resolvedTripCount === deliveries.length
                          }
                        />
                      </div>
                      <p className="mt-3 border-t border-stone-100 pt-2.5 text-xs leading-5 text-stone-600">
                        {deliveryProcessMessage}
                      </p>
                    </div>
                    {!workflowOpen && !hasSplitDeliveries ? (
                      <p className="text-sm text-stone-500">This deal has no delivery trips.</p>
                    ) : deliveries.length === 0 ? (
                      <p className="text-sm text-stone-500">
                        No trips scheduled yet. The manager can split this order into vehicle-sized
                        deliveries.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {deliveries.map((trip) => {
                          const tripStatus = (trip.status ?? "planned").toLowerCase();
                          const canInspectTrip =
                            (isBuyer || isAdmin) && tripStatus === "arrived" && workflowOpen;
                          const canManageTrip =
                            canManageDeliveries && ["planned", "in_transit"].includes(tripStatus);
                          const tripDeducted = deliveryDeductedKg(trip);
                          const canReplaceTrip =
                            canManageDeliveries &&
                            ["inspected", "returned"].includes(tripStatus) &&
                            remainingDeliveryKg > 0.01;
                          return (
                            <div
                              key={trip.id}
                              role="button"
                              tabIndex={0}
                              aria-label={`View details for trip #${trip.trip_number}`}
                              onClick={(event) => {
                                if ((event.target as HTMLElement).closest("button")) return;
                                setSelectedTrip(trip);
                              }}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  setSelectedTrip(trip);
                                }
                              }}
                              className="cursor-pointer rounded-xl border border-stone-200 bg-stone-50 p-3.5 transition hover:border-brand-300 hover:bg-stone-100/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-sm font-semibold text-stone-900">
                                      Trip #{trip.trip_number} · {kg(trip.quantity_kg)}
                                    </p>
                                    <Badge
                                      tone={DELIVERY_STATUS_TONES[tripStatus] ?? "stone"}
                                      dot
                                    >
                                      {DELIVERY_STATUS_LABELS[tripStatus] ?? titleCase(tripStatus)}
                                    </Badge>
                                  </div>
                                  <p className="mt-1 text-xs text-stone-500">
                                    {[trip.vehicle, trip.driver].filter(Boolean).join(" · ") ||
                                      "Vehicle not specified"}
                                  </p>
                                  {tripDeducted > 0.01 ? (
                                    <p className="mt-1 text-xs font-medium text-amber-700">
                                      Sira {kg(trip.damaged_kg)} · Kulang {kg(trip.missing_kg)} ·
                                      billable {kg(num(trip.quantity_kg) - tripDeducted)}
                                    </p>
                                  ) : null}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {canManageTrip && tripStatus === "planned" ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      loading={updating}
                                      onClick={() =>
                                        changeDelivery(
                                          trip,
                                          { status: "in_transit" },
                                          `Trip #${trip.trip_number} marked in transit`,
                                        )
                                      }
                                    >
                                      <Truck size={13} /> In transit
                                    </Button>
                                  ) : null}
                                  {canManageTrip && tripStatus === "in_transit" ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      loading={updating}
                                      onClick={() =>
                                        changeDelivery(
                                          trip,
                                          { status: "arrived" },
                                          `Trip #${trip.trip_number} recorded as arrived`,
                                        )
                                      }
                                    >
                                      <MapPin size={13} /> Arrived
                                    </Button>
                                  ) : null}
                                  {canInspectTrip ? (
                                    <>
                                      <Button
                                        size="sm"
                                        onClick={() =>
                                          setTripInspection({ delivery: trip, mode: "inspect" })
                                        }
                                      >
                                        <ClipboardCheck size={13} /> Inspect
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="text-red-600 hover:bg-red-50"
                                        onClick={() =>
                                          setTripInspection({ delivery: trip, mode: "return" })
                                        }
                                      >
                                        <AlertTriangle size={13} /> Return
                                      </Button>
                                    </>
                                  ) : null}
                                  {canReplaceTrip ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        setEditingDelivery(null);
                                        setReplacingDelivery(trip);
                                        setDeliveryOpen(true);
                                      }}
                                    >
                                      <Truck size={13} /> Another delivery
                                    </Button>
                                  ) : null}
                                  {canManageTrip && tripStatus === "planned" ? (
                                    <>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="px-2"
                                        onClick={() => {
                                          setEditingDelivery(trip);
                                          setReplacingDelivery(null);
                                          setDeliveryOpen(true);
                                        }}
                                      >
                                        <Pencil size={13} />
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="px-2 text-red-600 hover:bg-red-50"
                                        loading={updating}
                                        onClick={() => removeDelivery(trip)}
                                      >
                                        <Trash size={13} />
                                      </Button>
                                    </>
                                  ) : null}
                                </div>
                              </div>
                              <div className="mt-3 grid gap-1.5 border-t border-stone-200 pt-2.5 text-[11px] text-stone-500 sm:grid-cols-2">
                                <span>Departure: {dateLabel(trip.departure_date)}</span>
                                <span>Arrival: {dateLabel(trip.arrival_date)}</span>
                                <span>
                                  Inspection:{" "}
                                  {trip.inspection_status
                                    ? titleCase(trip.inspection_status)
                                    : "Pending"}
                                </span>
                                <span>
                                  Result:{" "}
                                  {trip.accepted === true
                                    ? "Accepted"
                                    : trip.accepted === false
                                      ? "Not accepted"
                                      : "Pending"}
                                </span>
                                {tripDeducted > 0.01 ? (
                                  <span>Billable: {kg(num(trip.quantity_kg) - tripDeducted)}</span>
                                ) : null}
                                {trip.replaces_delivery_id ? (
                                  <span>Replacement for trip #{trip.replaces_delivery_id}</span>
                                ) : null}
                              </div>
                              {trip.deduction_reason ? (
                                <p className="mt-2 border-t border-stone-200 pt-2 text-xs leading-5 text-amber-700">
                                  Deduction: {trip.deduction_reason}
                                </p>
                              ) : null}
                              {trip.reason ? (
                                <p className="mt-2 border-t border-stone-200 pt-2 text-xs leading-5 text-red-700">
                                  {trip.reason}
                                </p>
                              ) : null}
                              {trip.notes ? (
                                <p className="mt-2 border-t border-stone-200 pt-2 text-xs leading-5 text-stone-600">
                                  {trip.notes}
                                </p>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {hasSplitDeliveries && remainingDeliveryKg > 0.01 ? (
                      <Alert tone="info" title="Part of the order is still unscheduled">
                        {kg(remainingDeliveryKg)} remains outside the listed trips, including any
                        sira/kulang shortfall. Schedule another delivery to cover it.
                      </Alert>
                    ) : null}
                  </CardContent>
                </Card>
              ) : null}

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Ledger</CardTitle>
                    <p className="mt-1 text-sm text-stone-500">
                      Recorded and Additional Payments, Interest
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {canAddPayment ? (
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          setPaymentMode("add");
                          setPaymentInstallment(null);
                          setPaymentOpen(true);
                        }}
                      >
                        <Plus size={14} /> Add payment
                      </Button>
                    ) : null}
                    {canSetDueDate ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full"
                        onClick={() => setDueDateOpen(true)}
                      >
                        <Calendar size={14} /> {deal.due_date ? "Edit due date" : "Set due date"}
                      </Button>
                    ) : null}
                    {canManageBalance ? (
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          setEditingInstallment(null);
                          setBalanceOpen(true);
                        }}
                      >
                        <Plus size={14} /> Add installment
                      </Button>
                    ) : null}
                    {canManageBalance ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full"
                        onClick={() => setTermsOpen(true)}
                      >
                        <Percent size={14} /> Payment terms
                      </Button>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent className="px-0 pb-5 pt-3">
                  {hasPendingPayrexPayment ? (
                    <p className="mx-5 mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-5 text-amber-800 sm:mx-6">
                      A PayRex checkout is still pending. The ledger will update automatically when
                      the payment completes.
                    </p>
                  ) : null}
                  {amountDue > 0 && paid > amountDue ? (
                    <p className="mx-5 mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-5 text-amber-800 sm:mx-6">
                      Recorded payments exceed the deal value. The payments table shares one
                      identifier between deals and local buys, so an unrelated local-buy payment can
                      appear in this ledger.
                    </p>
                  ) : null}
                  {interest > 0 ? (
                    <p className="mx-5 mb-3 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2.5 text-xs leading-5 text-violet-800 sm:mx-6">
                      {peso(interest)} of interest has been added to this deal. Interest rows
                      increase the balance; they are charges, not payments received.
                    </p>
                  ) : null}
                  <TableWrap>
                    <THead>
                      <TR>
                        <TH>Date</TH>
                        <TH>Type</TH>
                        <TH>Channel</TH>
                        <TH>Status</TH>
                        <TH>Proof</TH>
                        <TH className="text-right">Amount</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {(deal.payments ?? []).map((payment) => (
                        <TR key={payment.id}>
                          <TD>{dateTimeLabel(payment.paid_at)}</TD>
                          <TD>
                            <Badge
                              tone={
                                (payment.payment_type ?? "").toLowerCase() === "interest"
                                  ? "violet"
                                  : "blue"
                              }
                            >
                              {payment.payment_type ?? "Payment"}
                            </Badge>
                          </TD>
                          <TD>{payment.paid_in ?? "—"}</TD>
                          <TD>
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge
                                tone={
                                  PAYMENT_STATUS_TONES[payment.payment_status ?? "recorded"] ??
                                  "stone"
                                }
                                dot
                              >
                                {PAYMENT_STATUS_LABELS[payment.payment_status ?? "recorded"] ??
                                  titleCase(payment.payment_status ?? "")}
                              </Badge>
                              {payment.payment_status === "pending_confirmation" &&
                              (isSeller || isAdmin) ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={updating}
                                  onClick={() => void confirmReceipt(payment.id)}
                                >
                                  Verify receipt
                                </Button>
                              ) : null}
                            </div>
                          </TD>
                          <TD>
                            {payment.proof_url ? (
                              <a
                                href={payment.proof_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
                              >
                                <FileText size={12} /> View
                              </a>
                            ) : isBuyer || isAdmin ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="px-2 py-1 text-xs"
                                onClick={() => setProofPayment(payment)}
                              >
                                Add proof
                              </Button>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </TD>
                          <TD
                            className={`text-right font-semibold ${
                              (payment.payment_type ?? "").toLowerCase() === "interest"
                                ? "text-amber-700"
                                : ""
                            }`}
                          >
                            {(payment.payment_type ?? "").toLowerCase() === "interest"
                              ? `+${peso(payment.amount)}`
                              : peso(payment.amount)}
                          </TD>
                        </TR>
                      ))}
                      <TR className="bg-stone-50/60">
                        <TD colSpan={5} className="text-stone-600">
                          Agreed deal total
                        </TD>
                        <TD className="text-right">{peso(gross)}</TD>
                      </TR>
                      <TR className="bg-stone-50/60">
                        <TD colSpan={5} className="text-stone-600">
                          Recorded downpayment
                        </TD>
                        <TD className="text-right">− {peso(downpayment)}</TD>
                      </TR>
                      <TR className="bg-stone-50/60">
                        <TD colSpan={5} className="text-stone-600">
                          Other recorded payments
                        </TD>
                        <TD className="text-right">
                          − {peso(Math.max(0, paid - downpayment))}
                        </TD>
                      </TR>
                      <TR className="bg-stone-50/60">
                        <TD colSpan={5} className="text-stone-600">
                          Delivery fee
                        </TD>
                        <TD className="text-right">+ {peso(deliveryFee)}</TD>
                      </TR>
                      {interest > 0 ? (
                        <TR className="bg-stone-50/60">
                          <TD colSpan={5} className="text-stone-600">
                            Interest charges
                          </TD>
                          <TD className="text-right">+ {peso(interest)}</TD>
                        </TR>
                      ) : null}
                      <TR className="bg-stone-50 font-semibold">
                        <TD colSpan={5} className="font-semibold text-stone-900">
                          Balance due
                        </TD>
                        <TD className="text-right font-semibold text-brand-700">
                          {peso(outstanding)}
                        </TD>
                      </TR>
                    </TBody>
                  </TableWrap>
                  <div className="mt-5 space-y-3 border-t border-stone-200 px-5 pt-5 sm:px-6">
                    {installments.length === 0 ? (
                      <p className="text-sm text-stone-500">
                        No balance has been scheduled yet. Record the unpaid amount, or split it
                        into installments with their own due dates.
                      </p>
                    ) : (
                      <TableWrap>
                        <THead>
                          <TR>
                            <TH>Balance entry</TH>
                            <TH className="text-right">Amount</TH>
                            <TH className="text-right">Paid</TH>
                            <TH className="text-right">Remaining</TH>
                            <TH>Due</TH>
                            <TH>Status</TH>
                            <TH className="text-right">Action</TH>
                          </TR>
                        </THead>
                        <TBody>
                          {installments.map((installment) => (
                            <TR key={installment.id}>
                              <TD>
                                <span className="font-medium text-stone-800">
                                  {installment.label ??
                                    `Installment ${installment.installment_number}`}
                                </span>
                                <span className="ml-2 text-xs text-stone-400">
                                  #{installment.installment_number}
                                </span>
                              </TD>
                              <TD className="text-right font-semibold">
                                {peso(installment.amount)}
                              </TD>
                              <TD className="text-right">{peso(installment.paid_amount)}</TD>
                              <TD className="text-right font-semibold text-brand-700">
                                {peso(installmentRemaining(installment))}
                              </TD>
                              <TD>{dateLabel(installment.due_date)}</TD>
                              <TD>
                                <Badge
                                  tone={
                                    INSTALLMENT_STATUS_TONES[installment.status ?? "pending"] ??
                                    "stone"
                                  }
                                >
                                  {INSTALLMENT_STATUS_LABELS[installment.status ?? "pending"] ??
                                    titleCase(installment.status ?? "")}
                                  {installmentIsOverdue(installment) ? " · Overdue" : ""}
                                </Badge>
                              </TD>
                              <TD>
                                <div className="flex justify-end gap-1">
                                  {canPay &&
                                  (installment.status ?? "pending") === "pending" &&
                                  installmentRemaining(installment) > 0 ? (
                                    <Button
                                      size="sm"
                                      onClick={() => {
                                        setPaymentMode("pay");
                                        setPaymentInstallment(installment);
                                        setPaymentOpen(true);
                                      }}
                                    >
                                      <Wallet size={13} /> Pay
                                    </Button>
                                  ) : null}
                                  {canManageBalance ? (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="px-2 py-1 text-xs"
                                      onClick={() => {
                                        setEditingInstallment(installment);
                                        setBalanceOpen(true);
                                      }}
                                    >
                                      <Pencil size={13} />
                                    </Button>
                                  ) : null}
                                  {canManageBalance ? (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="px-2 py-1 text-xs"
                                      disabled={updating || installment.status === "paid"}
                                      onClick={() => void removeInstallment(installment)}
                                    >
                                      <Trash size={13} />
                                    </Button>
                                  ) : null}
                                </div>
                              </TD>
                            </TR>
                          ))}
                        </TBody>
                      </TableWrap>
                    )}

                    {overdue ? (
                      <Alert tone="error" title="Balance is overdue">
                        Settle the outstanding balance or agree on a new due date with the seller.
                      </Alert>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              {isSeller || isAdmin ? (
                <Card>
                  <CardHeader>
                    <CardTitle>True net profit breakdown</CardTitle>
                    <Badge tone={net >= 0 ? "emerald" : "red"}>
                      {net >= 0 ? "Profitable" : "Below break-even"}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Row
                      label="Gross deal value"
                      value={peso(gross)}
                      hint={`${kg(billableKg)} billable × ${peso(dealAgreedPrice(deal))}/kg`}
                    />
                    {deductedKg > 0.01 ? (
                      <Row
                        label="Sira / kulang deducted"
                        value={kg(deductedKg)}
                        hint={`${peso(deductedKg * dealAgreedPrice(deal))} already excluded from the bill above`}
                      />
                    ) : null}
                    <Row
                      label="Allocated puhunan"
                      value={`− ${peso(dealPuhunan(deal))}`}
                      hint="Share of cycle expenses"
                    />
                    <Row
                      label="Transport cost"
                      value={`− ${peso(dealTransport(deal))}`}
                      hint="From Deliver trips"
                    />
                    <div className="border-t border-stone-200 pt-3">
                      <Row
                        label="True net profit"
                        value={peso(net)}
                        strong
                        tone={net >= 0 ? "text-emerald-700" : "text-red-600"}
                        hint={`${percent(margin)} margin · ${percent(investmentReturn)} ROI`}
                      />
                    </div>

                    {adjustment ? (
                      <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-violet-900">Price change</p>
                          <Badge
                            tone={
                              adjustmentApplied
                                ? "emerald"
                                : status === "discount_pending"
                                  ? "violet"
                                  : "red"
                            }
                            dot
                          >
                            {adjustmentApplied
                              ? "Applied"
                              : status === "discount_pending"
                                ? "Recorded"
                                : "Not applied"}
                          </Badge>
                        </div>
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          <div className="rounded-lg bg-white/70 p-2.5 ring-1 ring-inset ring-violet-100">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                              Previous deal price
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-stone-900">
                              {peso(currentDealPrice)}/kg
                            </p>
                            <p className="text-[11px] text-stone-500">
                              {kg(billableKg)} · {peso(currentDealPrice * billableKg)} billable lot
                            </p>
                          </div>
                          <div className="rounded-lg bg-white/70 p-2.5 ring-1 ring-inset ring-violet-100">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                              New agreed price
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-violet-700">
                              {peso(discountPrice)}/kg
                            </p>
                            <p className="text-[11px] text-stone-500">
                              {kg(billableKg)} · {peso((discountPrice ?? 0) * billableKg)} billable
                              lot
                            </p>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-violet-700">
                          <span>
                            {peso(adjustmentImpact?.discountPerKg)}/kg lower
                            {adjustmentImpact ? ` (${percent(adjustmentImpact.percent)} off)` : ""}
                          </span>
                          <span className="font-semibold">
                            {peso(adjustmentImpact?.totalDiscount)} total reduction
                          </span>
                        </div>
                        <p className="mt-2 border-t border-violet-100 pt-2 text-xs leading-5 text-violet-800">
                          {adjustment.reason}
                        </p>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ) : adjustment ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Price change</CardTitle>
                    <Badge tone={adjustmentApplied ? "emerald" : "violet"} dot>
                      {adjustmentApplied ? "Applied" : "Recorded"}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <Row label="Previous deal price" value={`${peso(currentDealPrice)}/kg`} />
                    <Row label="New agreed price" value={`${peso(discountPrice)}/kg`} />
                    <p className="border-t border-stone-100 pt-2 text-xs leading-5 text-stone-600">
                      {adjustment.reason}
                    </p>
                  </CardContent>
                </Card>
              ) : null}

              {refundEligible ? (
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Downpayment refund</CardTitle>
                      <p className="mt-1 text-sm text-stone-500">
                        {status === "returned"
                          ? "The refused lot is eligible for a downpayment refund. Refunds are tracked separately from the payment ledger."
                          : "Refunds are tracked separately, so the payment ledger stays accurate."}
                      </p>
                    </div>
                    <Badge
                      tone={
                        refund ? (REFUND_STATUS_TONES[refund.status ?? ""] ?? "stone") : "stone"
                      }
                      dot
                    >
                      {refund
                        ? (REFUND_STATUS_LABELS[refund.status ?? ""] ??
                          titleCase(refund.status ?? ""))
                        : "Not requested"}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between rounded-xl bg-stone-50 p-3 text-sm">
                      <span className="text-stone-500">Recorded downpayment</span>
                      <span className="font-semibold text-stone-900">{peso(downpayment)}</span>
                    </div>

                    {refund ? (
                      <div className="space-y-2 rounded-xl border border-stone-200 p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-500">Refund amount</span>
                          <span className="font-semibold text-stone-900">
                            {peso(refund.amount)}
                          </span>
                        </div>
                        {refund.reason ? (
                          <p className="border-t border-stone-100 pt-2 text-xs leading-5 text-stone-600">
                            <span className="font-semibold text-stone-700">Buyer reason: </span>
                            {refund.reason}
                          </p>
                        ) : null}
                        {refund.requested_at ? (
                          <p className="text-xs text-stone-500">
                            Requested {dateTimeLabel(refund.requested_at)}
                          </p>
                        ) : null}
                        {refund.refunded_at ? (
                          <p className="text-xs font-medium text-emerald-700">
                            Refunded {dateTimeLabel(refund.refunded_at)}
                          </p>
                        ) : null}
                        {refund.payrex_refund_id ? (
                          <p className="text-xs text-violet-700">
                            PayRex refund · {titleCase(refund.payrex_status ?? "pending")}
                          </p>
                        ) : null}
                        {refund.refund_note ? (
                          <p className="border-t border-stone-100 pt-2 text-xs leading-5 text-stone-600">
                            {refund.refund_note}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-sm text-stone-500">No refund requested yet.</p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {canRequestRefund ? (
                        <Button size="sm" onClick={() => setRefundMode("request")}>
                          <Wallet size={14} /> Request refund
                        </Button>
                      ) : null}
                      {canRecordRefund && hasPayrexPayment ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRefundViaPayrex(true);
                            setRefundMode("refund");
                          }}
                        >
                          <ExternalLink size={14} /> Refund via PayRex
                        </Button>
                      ) : null}
                      {canRecordRefund ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRefundViaPayrex(false);
                            setRefundMode("refund");
                          }}
                        >
                          <Wallet size={14} /> Record refund
                        </Button>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Inspection record</CardTitle>
                    <p className="mt-1 text-sm text-stone-500">
                      Delivery condition and acceptance history.
                    </p>
                  </div>
                  {canInspect ? (
                    <Button size="sm" variant="outline" onClick={() => setInspectionOpen(true)}>
                      <ClipboardCheck size={14} /> Checked the goods
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent className="space-y-3">
                  {dealInspections(deal).length === 0 ? (
                    <p className="text-sm text-stone-500">No inspection recorded yet.</p>
                  ) : (
                    dealInspections(deal).map((inspection) => (
                      <div
                        key={inspection.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-stone-900">
                            Arrived {dateLabel(inspection.arrival_date)}
                          </p>
                          <p className="text-xs text-stone-500">
                            {titleCase(inspection.inspection_status)} ·{" "}
                            {inspection.accepted ? "accepted by buyer" : "not accepted"}
                          </p>
                          {num(inspection.damaged_kg) + num(inspection.missing_kg) > 0 ? (
                            <p className="mt-1 text-xs font-medium text-amber-700">
                              Sira {kg(inspection.damaged_kg)} · Kulang {kg(inspection.missing_kg)}
                            </p>
                          ) : null}
                          {inspection.deduction_reason ? (
                            <p className="mt-1 text-xs leading-5 text-amber-700">
                              Deduction: {inspection.deduction_reason}
                            </p>
                          ) : null}
                          {inspection.reason ? (
                            <p className="mt-1.5 border-t border-stone-200 pt-1.5 text-xs leading-5 text-stone-600">
                              {inspection.reason}
                            </p>
                          ) : null}
                        </div>
                        <Badge
                          tone={
                            inspection.status === "returned"
                              ? "red"
                              : inspection.accepted
                                ? "emerald"
                                : "red"
                          }
                          dot
                        >
                          {inspection.status === "returned"
                            ? "Returned"
                            : inspection.accepted
                              ? inspection.inspection_status === "partial"
                                ? "Partial"
                                : "Passed"
                              : "Failed"}
                        </Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          <DeliveryModal
            deal={deal}
            delivery={editingDelivery}
            replacesDelivery={replacingDelivery}
            open={deliveryOpen}
            onClose={() => {
              setDeliveryOpen(false);
              setEditingDelivery(null);
              setReplacingDelivery(null);
            }}
            onSaved={() => {
              toast({
                title: replacingDelivery
                  ? "Replacement delivery scheduled"
                  : editingDelivery
                    ? "Delivery trip updated"
                    : "Delivery trip added",
                variant: "success",
              });
              refetch();
            }}
          />
          {tripInspection ? (
            <DeliveryInspectionModal
              deal={deal}
              delivery={tripInspection.delivery}
              mode={tripInspection.mode}
              open={tripInspection !== null}
              onClose={() => setTripInspection(null)}
              onSaved={() => {
                toast({
                  title:
                    tripInspection.mode === "return"
                      ? "Trip returned · bill updated"
                      : "Trip inspection recorded · bill updated",
                  variant: "success",
                });
                refetch();
                setTripInspection(null);
              }}
            />
          ) : null}
          {selectedTrip ? (
            <TripDetailsModal
              trip={selectedTrip}
              open={selectedTrip !== null}
              onClose={() => setSelectedTrip(null)}
            />
          ) : null}
          <PaymentModal
            deal={deal}
            installment={paymentInstallment}
            manualOnly={paymentMode === "add"}
            open={paymentOpen}
            onClose={() => {
              setPaymentOpen(false);
              setPaymentInstallment(null);
              setPaymentMode("pay");
            }}
            onSaved={() => {
              toast({
                title: paymentInstallment
                  ? "Installment payment recorded"
                  : paymentMode === "add"
                    ? "Payment added to the ledger"
                    : "Payment recorded",
                variant: "success",
              });
              refetch();
            }}
          />
          <BalanceModal
            deal={deal}
            installment={editingInstallment}
            open={balanceOpen}
            onClose={() => {
              setBalanceOpen(false);
              setEditingInstallment(null);
            }}
            onSaved={() => {
              toast({
                title: editingInstallment ? "Balance installment updated" : "Installment added",
                variant: "success",
              });
              refetch();
            }}
          />
          <PaymentTermsModal
            deal={deal}
            open={termsOpen}
            onClose={() => setTermsOpen(false)}
            onAddInstallment={() => {
              setTermsOpen(false);
              setEditingInstallment(null);
              setBalanceOpen(true);
            }}
            onSaved={() => {
              toast({ title: "Payment terms saved", variant: "success" });
              refetch();
            }}
          />
          {proofPayment ? (
            <ProofModal
              deal={deal}
              payment={proofPayment}
              open={proofPayment !== null}
              onClose={() => setProofPayment(null)}
              onSaved={() => {
                toast({ title: "Proof of payment updated", variant: "success" });
                refetch();
              }}
            />
          ) : null}
          <DueDateModal
            deal={deal}
            open={dueDateOpen}
            onClose={() => setDueDateOpen(false)}
            onSaved={() => {
              toast({ title: "Balance due date saved", variant: "success" });
              refetch();
            }}
          />
          <InspectionModal
            deal={deal}
            open={inspectionOpen}
            onClose={() => setInspectionOpen(false)}
            onReject={(arrivalDate) => openResolution("reject", arrivalDate)}
            onSaved={() => {
              toast({ title: "Inspection recorded · bill updated", variant: "success" });
              refetch();
            }}
          />
          <DiscountModal
            deal={deal}
            open={discountOpen}
            showFloor={isSeller || isAdmin}
            onClose={() => setDiscountOpen(false)}
            onSaved={() => {
              toast({
                title: "Deal price updated",
                description: "The new price applies immediately for both sides.",
                variant: "success",
              });
              refetch();
            }}
          />
          <ResolutionModal
            deal={deal}
            open={resolutionMode !== null}
            mode={resolutionMode ?? "cancel"}
            arrivalDate={rejectArrivalDate}
            showFloor={isSeller || isAdmin}
            onClose={() => setResolutionMode(null)}
            onSaved={() => {
              toast({
                title:
                  resolutionMode === "return"
                    ? "Lot returned"
                    : resolutionMode === "reject"
                      ? "Decision recorded"
                      : "Deal updated",
                variant: "success",
              });
              refetch();
              setResolutionMode(null);
            }}
          />
          <RefundModal
            deal={deal}
            open={refundMode !== null}
            mode={refundMode ?? "request"}
            refund={refund}
            suggestedAmount={downpayment}
            defaultViaPayrex={refundViaPayrex}
            onClose={() => setRefundMode(null)}
            onSaved={() => {
              toast({
                title: refundMode === "request" ? "Refund requested" : "Refund recorded",
                variant: "success",
              });
              refetch();
              setRefundMode(null);
            }}
          />
        </>
      )}
    </div>
  );
}

function DealStepper({ status }: { status: string }) {
  const current = stepIndex(status);
  return (
    <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-7">
      {DEAL_STEPS.map((step, index) => {
        const done = current >= index;
        const active = current === index;
        return (
          <div
            key={step.value}
            className={`rounded-xl border p-3 ${
              active
                ? "border-brand-300 bg-brand-50"
                : done
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-stone-200 bg-stone-50"
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                  done ? "bg-emerald-600 text-white" : "bg-stone-200 text-stone-500"
                }`}
              >
                {done ? <CheckCircle size={12} /> : index + 1}
              </span>
              <p
                className={`text-xs font-semibold ${
                  active ? "text-brand-900" : done ? "text-emerald-900" : "text-stone-500"
                }`}
              >
                {step.label}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TripDetailsModal({
  trip,
  open,
  onClose,
}: {
  trip: DealDelivery;
  open: boolean;
  onClose: () => void;
}) {
  const status = (trip.status ?? "planned").toLowerCase();
  const tripDeducted = deliveryDeductedKg(trip);
  const inspectionLabel = trip.inspection_status
    ? titleCase(trip.inspection_status)
    : "Pending";
  const resultLabel =
    trip.accepted === true
      ? "Accepted"
      : trip.accepted === false
        ? "Not accepted"
        : "Pending";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Trip #${trip.trip_number}`}
      description={`${kg(trip.quantity_kg)} · ${DELIVERY_STATUS_LABELS[status] ?? titleCase(status)}`}
      size="md"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Badge tone={DELIVERY_STATUS_TONES[status] ?? "stone"} dot>
            {DELIVERY_STATUS_LABELS[status] ?? titleCase(status)}
          </Badge>
        </div>
        <div className="grid gap-1.5 rounded-xl bg-stone-50 p-3 text-xs text-stone-600 sm:grid-cols-2">
          <span>
            Vehicle: <span className="font-medium text-stone-900">{trip.vehicle || "—"}</span>
          </span>
          <span>
            Driver: <span className="font-medium text-stone-900">{trip.driver || "—"}</span>
          </span>
          <span>Departure: {dateLabel(trip.departure_date)}</span>
          <span>Arrival: {dateLabel(trip.arrival_date)}</span>
          <span>Created: {dateTimeLabel(trip.created_at)}</span>
          <span>Updated: {dateTimeLabel(trip.updated_at)}</span>
        </div>
        <div className="space-y-2 border-t border-stone-100 pt-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
            Inspection record
          </p>
          <Row label="Inspection" value={inspectionLabel} />
          <Row label="Result" value={resultLabel} />
          <Row label="Damaged (sira)" value={kg(trip.damaged_kg)} />
          <Row label="Missing (kulang)" value={kg(trip.missing_kg)} />
          <Row label="Billable" value={kg(num(trip.quantity_kg) - tripDeducted)} />
        </div>
        {trip.replaces_delivery_id ? (
          <p className="text-xs text-stone-500">
            Replacement for trip #{trip.replaces_delivery_id}.
          </p>
        ) : null}
        {trip.deduction_reason ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
            Deduction: {trip.deduction_reason}
          </p>
        ) : null}
        {trip.reason ? (
          <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-700">
            {trip.reason}
          </p>
        ) : null}
        {trip.notes ? (
          <p className="rounded-xl bg-stone-50 p-3 text-xs leading-5 text-stone-600">
            Notes: {trip.notes}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function Row({
  label,
  value,
  hint,
  strong,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  strong?: boolean;
  tone?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className={`text-sm ${strong ? "font-semibold text-stone-900" : "text-stone-600"}`}>
          {label}
        </p>
        {hint ? <p className="text-[11px] text-stone-400">{hint}</p> : null}
      </div>
      <p className={`shrink-0 text-sm font-semibold ${tone ?? "text-stone-900"}`}>{value}</p>
    </div>
  );
}

function ProcessStep({
  number,
  label,
  detail,
  active,
  done,
}: {
  number: number;
  label: string;
  detail: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div
      className={`rounded-lg border p-2.5 ${
        done
          ? "border-emerald-200 bg-emerald-50"
          : active
            ? "border-brand-300 bg-brand-50"
            : "border-stone-200 bg-stone-50"
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
            done
              ? "bg-emerald-600 text-white"
              : active
                ? "bg-brand-600 text-white"
                : "bg-stone-200 text-stone-500"
          }`}
        >
          {done ? <CheckCircle size={12} /> : number}
        </span>
        <div className="min-w-0">
          <p
            className={`truncate text-xs font-semibold ${
              done ? "text-emerald-900" : active ? "text-brand-900" : "text-stone-500"
            }`}
          >
            {label}
          </p>
          <p className="truncate text-[10px] text-stone-500">{detail}</p>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-stone-50 p-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">{label}</p>
      <p className="mt-0.5 text-sm font-semibold text-stone-900">{value}</p>
    </div>
  );
}