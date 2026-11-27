"use client";

import { useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { updateDeal } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Deal } from "@/shared/types";
import {
  dealAgreedPrice,
  dealGrossValue,
  dealNetProfit,
  dealOutstanding,
  dealPuhunan,
  dealQuantity,
  dealTotalPaid,
  dealTransport,
  discountImpact,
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
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LinkButton } from "@/shared/ui/link-button";
import { Avatar } from "@/shared/ui/avatar";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { Progress } from "@/shared/ui/progress";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle,
  ClipboardCheck,
  Handshake,
  Lock,
  MapPin,
  MessageCircle,
  Percent,
  RefreshCw,
  ShieldCheck,
  Truck,
  Wallet,
} from "@/shared/ui/icons";
import { DEAL_STEPS, dealStatus, latestAdjustment, loadDealDetail, stepIndex } from "@/features/deals/lib";
import {
  DiscountModal,
  InspectionModal,
  PaymentModal,
} from "@/features/deals/components/deal-actions";
import { DeliveryVoucher } from "@/features/deals/components/delivery-voucher";

export function DealDetailView({ dealId }: { dealId: number }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: deal, loading, error, refetch } = useAsync<Deal>(
    () => loadDealDetail(dealId),
    [dealId],
  );

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [inspectionOpen, setInspectionOpen] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [updating, setUpdating] = useState(false);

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
  const isBuyer = ownsBuyerSide && user?.role === "buyer";
  const isSeller = ownsSellerSide && user?.role === "manager" && user.seller_status === "approved";
  const isAdmin = user?.role === "admin";
  const isParticipant = ownsBuyerSide || ownsSellerSide || isAdmin;

  const gross = dealGrossValue(deal);
  const paid = dealTotalPaid(deal);
  const outstanding = dealOutstanding(deal);
  const net = dealNetProfit(deal);
  const margin = profitMargin(net, gross);
  const investmentReturn = roi(net, dealPuhunan(deal));
  const quantity = dealQuantity(deal);
  const adjustment = latestAdjustment(deal);
  const adjustmentImpact = adjustment
    ? discountImpact(adjustment.original_price, adjustment.revised_price, quantity)
    : null;
  const currentDealPrice = adjustment ? num(adjustment.original_price) : dealAgreedPrice(deal);
  const discountPrice = adjustment ? num(adjustment.revised_price) : null;
  const adjustmentApplied = adjustment
    ? Math.abs(dealAgreedPrice(deal) - num(adjustment.revised_price)) < 0.005
    : false;
  const counterpart = ownsBuyerSide ? seller : buyer;
  const canPay = (isBuyer || isAdmin) && !["completed", "cancelled"].includes(status);
  const canConfirmArrival = (isBuyer || isAdmin) && status === "in_transit";
  const canStartChecking = (isBuyer || isAdmin) && status === "at_center";
  const canInspect = (isBuyer || isAdmin) && status === "checking";
  const canMarkTransit =
    (isSeller || isAdmin) &&
    ["buyer_confirmed", "locked", "discount_approved", "discount_rejected"].includes(status);
  const canDiscuss =
    (isBuyer || isSeller) &&
    Boolean(counterpart) &&
    ["at_center", "checking", "inspected", "discount_pending", "discount_approved", "discount_rejected"].includes(
      status,
    );
  const canRequestDiscount =
    (isBuyer &&
      ["inspected", "discount_pending", "discount_rejected"].includes(status)) ||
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
  const canCancel = (isSeller || isAdmin) && !["completed", "cancelled"].includes(status);
  const currentDeal = deal;

  async function changeStatus(next: string, message: string) {
    setUpdating(true);
    try {
      await updateDeal(currentDeal.id, { status: next });
      toast({ title: message, variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({ title: "Could not update deal", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setUpdating(false);
    }
  }

  function cancelDeal() {
    if (!window.confirm("Cancel this deal? This cannot be undone from the app.")) return;
    void changeStatus("cancelled", "Deal cancelled");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Deal #${deal.id} · ${titleCase(cycle?.crop?.crop_name ?? "Mango")}`}
        title={`${kg(quantity)} at ${peso(dealAgreedPrice(deal))}/kg`}
        description={`${displayName(buyer)} and ${displayName(seller)} · delivery target ${dateLabel(
          deal.delivery_date,
        )}`}
        actions={
          <>
            <LinkButton href="/deals" variant="outline" size="sm">
              <ArrowLeft size={14} /> All deals
            </LinkButton>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            {counterpart ? (
              <LinkButton href={`/messages?with=${counterpart.id}`} size="sm">
                <MessageCircle size={14} /> Message
              </LinkButton>
            ) : null}
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not refresh deal">
          {error}
        </Alert>
      ) : null}

      {!isParticipant ? (
        <Alert tone="warning" title="Restricted deal">
          Only the buyer, the manager who owns the listing, and administrators can view this deal.
        </Alert>
      ) : (
        <>
          <Card>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={DEAL_STATUS_TONES[status] ?? "stone"} dot>
                      {DEAL_STATUS_LABELS[status] ?? titleCase(status)}
                    </Badge>
                    <Badge tone={gradeTone(deal.offer?.listing?.stock?.quality_grade)}>
                      {gradeLabel(deal.offer?.listing?.stock?.quality_grade)}
                    </Badge>
                    {status === "discount_pending" ? (
                      <Badge tone="violet" dot>
                        Price change recorded
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-2 text-sm text-stone-500">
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
                              ? "The bidder has checked the goods. Discuss the price, request a lower amount, or proceed to payment."
                              : status === "discount_pending"
                                ? "A price change has been recorded for this deal."
                                : status === "discount_approved"
                                  ? "The revised price applies to this deal. Proceed with payment or keep discussing."
                                  : status === "discount_rejected"
                                    ? "The last price change was withdrawn. The previous agreed price still applies."
                                    : status === "completed"
                                  ? "All payments are recorded. This deal is complete."
                                  : status === "cancelled"
                                    ? "This deal was cancelled. Its history is kept for reference."
                                    : "Keep the payment ledger and inspection record up to date."}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-wider text-stone-400">Outstanding</p>
                  <p className="text-xl font-semibold text-stone-900">{peso(outstanding)}</p>
                  <p className="text-[11px] text-stone-400">
                    {percent(Math.min(100, (paid / Math.max(gross, 1)) * 100), 0)} paid
                  </p>
                </div>
              </div>

              {status === "cancelled" ? (
                <Alert tone="error" title="Deal cancelled">
                  No further workflow actions are available. Contact the counterparty to start a new
                  offer if needed.
                </Alert>
              ) : (
                <DealStepper status={status} />
              )}

              <Progress
                value={gross > 0 ? (paid / gross) * 100 : 0}
                tone={outstanding <= 0 ? "emerald" : "brand"}
                label={`${peso(paid)} of ${peso(gross)} recorded`}
                showValue
              />
            </CardContent>
          </Card>

          <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>True net profit breakdown</CardTitle>
                  <Badge tone={net >= 0 ? "emerald" : "red"}>
                    {net >= 0 ? "Profitable" : "Below break-even"}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Row label="Gross deal value" value={peso(gross)} hint={`${kg(quantity)} × ${peso(dealAgreedPrice(deal))}/kg`} />
                  <Row label="Allocated puhunan" value={`− ${peso(dealPuhunan(deal))}`} hint="Share of cycle expenses" />
                  <Row label="Transport cost" value={`− ${peso(dealTransport(deal))}`} hint="From the delivery voucher" />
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
                          tone={adjustmentApplied ? "emerald" : status === "discount_pending" ? "violet" : "red"}
                          dot
                        >
                          {adjustmentApplied ? "Applied" : status === "discount_pending" ? "Recorded" : "Not applied"}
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
                            {kg(quantity)} · {peso(currentDealPrice * quantity)} lot total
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
                            {kg(quantity)} · {peso((discountPrice ?? 0) * quantity)} lot total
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

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Payment ledger</CardTitle>
                    <p className="mt-1 text-sm text-stone-500">
                      Recorded against deal #{deal.id}. No money moves through CropDirect.
                    </p>
                  </div>
                  {canPay ? (
                    <Button size="sm" onClick={() => setPaymentOpen(true)}>
                      <Wallet size={14} /> Record payment
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent className="px-0 pb-0 pt-3">
                  {gross > 0 && paid > gross ? (
                    <p className="mx-5 mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-5 text-amber-800 sm:mx-6">
                      Recorded payments exceed the deal value. The payments table shares one
                      identifier between deals and local buys, so an unrelated local-buy payment can
                      appear in this ledger.
                    </p>
                  ) : null}
                  {(deal.payments ?? []).length === 0 ? (
                    <p className="px-5 pb-5 text-sm text-stone-500 sm:px-6">
                      No payments recorded yet.{" "}
                      {status === "pending_downpayment"
                        ? `A ${peso(suggestedDownpayment(deal))} downpayment is suggested.`
                        : ""}
                    </p>
                  ) : (
                    <TableWrap>
                      <THead>
                        <TR>
                          <TH>Date</TH>
                          <TH>Type</TH>
                          <TH>Channel</TH>
                          <TH className="text-right">Amount</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {(deal.payments ?? []).map((payment) => (
                          <TR key={payment.id}>
                            <TD>{dateTimeLabel(payment.paid_at)}</TD>
                            <TD>
                              <Badge tone="blue">{payment.payment_type ?? "Payment"}</Badge>
                            </TD>
                            <TD>{payment.paid_in ?? "—"}</TD>
                            <TD className="text-right font-semibold">{peso(payment.amount)}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </TableWrap>
                  )}
                </CardContent>
              </Card>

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
                  {(deal.deal_inspections ?? []).length === 0 ? (
                    <p className="text-sm text-stone-500">No inspection recorded yet.</p>
                  ) : (
                    (deal.deal_inspections ?? []).map((inspection) => (
                      <div
                        key={inspection.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 p-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-stone-900">
                            Arrived {dateLabel(inspection.arrival_date)}
                          </p>
                          <p className="text-xs text-stone-500">
                            {titleCase(inspection.inspection_status)} ·{" "}
                            {inspection.accepted ? "accepted by buyer" : "not accepted"}
                          </p>
                        </div>
                        <Badge tone={inspection.accepted ? "emerald" : "red"} dot>
                          {inspection.accepted ? "Passed" : "Failed"}
                        </Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Next actions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {adjustment ? (
                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        Latest price change
                      </p>
                      <div className="mt-2 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-500">Previous deal price</span>
                          <span className="font-semibold text-stone-900">
                            {peso(currentDealPrice)}/kg
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-500">
                            {adjustmentApplied ? "New agreed price" : "Proposed price"}
                          </span>
                          <span className="font-semibold text-violet-700">
                            {peso(discountPrice)}/kg
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-stone-200 pt-1.5">
                          <span className="text-stone-500">Reduction</span>
                          <span className="font-semibold text-red-600">
                            {peso(adjustmentImpact?.discountPerKg)}/kg ·{" "}
                            {peso(adjustmentImpact?.totalDiscount)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-stone-500">New lot value</span>
                          <span className="font-semibold text-stone-900">
                            {peso((discountPrice ?? 0) * quantity)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : canRequestDiscount ? (
                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-stone-500">Current deal price</span>
                        <span className="font-semibold text-stone-900">
                          {peso(dealAgreedPrice(deal))}/kg · {peso(gross)}
                        </span>
                      </div>
                    </div>
                  ) : null}
                  {canPay ? (
                    <Button className="w-full" onClick={() => setPaymentOpen(true)}>
                      <Wallet size={15} />
                      {status === "inspected"
                        ? "Accept price & record payment"
                        : status === "pending_downpayment"
                          ? "Record downpayment"
                          : "Record payment"}
                    </Button>
                  ) : null}
                  {canMarkTransit ? (
                    <Button
                      className="w-full"
                      variant="outline"
                      loading={updating}
                      onClick={() => changeStatus("in_transit", "Deal marked in transit")}
                    >
                      <Truck size={15} /> Mark in transit
                    </Button>
                  ) : null}
                  {canConfirmArrival ? (
                    <Button
                      className="w-full"
                      variant="outline"
                      loading={updating}
                      onClick={() =>
                        changeStatus("at_center", "Goods marked as arrived at the center")
                      }
                    >
                      <MapPin size={15} /> Goods arrived at the center
                    </Button>
                  ) : null}
                  {canStartChecking ? (
                    <Button
                      className="w-full"
                      variant="outline"
                      loading={updating}
                      onClick={() => changeStatus("checking", "Buyer is checking the goods")}
                    >
                      <ClipboardCheck size={15} /> Checking the goods
                    </Button>
                  ) : null}
                  {canInspect ? (
                    <Button
                      className="w-full"
                      variant="outline"
                      onClick={() => setInspectionOpen(true)}
                    >
                      <ClipboardCheck size={15} /> Checked the goods
                    </Button>
                  ) : null}
                  {canDiscuss && counterpart ? (
                    <LinkButton
                      href={`/messages?with=${counterpart.id}`}
                      variant="outline"
                      className="w-full"
                    >
                      <MessageCircle size={15} /> Discuss price with{" "}
                      {isBuyer ? "manager" : "buyer"}
                    </LinkButton>
                  ) : null}
                  {canRequestDiscount ? (
                    <Button
                      className="w-full"
                      variant="outline"
                      onClick={() => setDiscountOpen(true)}
                    >
                      <Percent size={15} /> {isBuyer ? "Request lower price" : "Adjust price"}
                    </Button>
                  ) : null}
                  {!canPay && !canConfirmArrival && !canStartChecking && !canMarkTransit && !canInspect && !canDiscuss && !canRequestDiscount ? (
                    <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-500">
                      No workflow action is required from you right now.
                    </p>
                  ) : null}
                  {canCancel ? (
                    <Button
                      className="w-full text-red-600 hover:bg-red-50"
                      variant="ghost"
                      onClick={cancelDeal}
                      disabled={updating}
                    >
                      <AlertTriangle size={15} /> Cancel deal
                    </Button>
                  ) : null}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Parties</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Party
                    role="Buyer"
                    user={buyer}
                    active={isBuyer}
                  />
                  <Party
                    role="Manager / Seller"
                    user={seller}
                    active={isSeller}
                  />
                  {counterpart ? (
                    <LinkButton
                      href={`/messages?with=${counterpart.id}`}
                      variant="outline"
                      size="sm"
                      className="w-full"
                    >
                      <MessageCircle size={14} /> Message {displayName(counterpart)}
                    </LinkButton>
                  ) : null}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Deal details</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm">
                  <DetailRow icon={<Handshake size={14} />} label="Offer" value={`#${deal.offer_id}`} />
                  <DetailRow
                    icon={<Calendar size={14} />}
                    label="Delivery target"
                    value={dateLabel(deal.delivery_date)}
                  />
                  <DetailRow
                    icon={<Lock size={14} />}
                    label="Downpayment"
                    value={peso(
                      (deal.payments ?? [])
                        .filter((payment) =>
                          (payment.payment_type ?? "").toLowerCase().includes("down"),
                        )
                        .reduce((total, payment) => total + num(payment.amount), 0),
                    )}
                  />
                  <DetailRow
                    icon={<ShieldCheck size={14} />}
                    label="Buyer verification"
                    value={
                      buyer ? (
                        <Badge tone={VERIFICATION_TONES[buyer.verification ?? "unverified"] ?? "stone"}>
                          {VERIFICATION_LABELS[buyer.verification ?? "unverified"] ?? "Not submitted"}
                        </Badge>
                      ) : (
                        "—"
                      )
                    }
                  />
                </CardContent>
              </Card>

              <DeliveryVoucher deal={deal} onSaved={refetch} />
            </div>
          </div>

          <PaymentModal
            deal={deal}
            open={paymentOpen}
            onClose={() => setPaymentOpen(false)}
            onSaved={() => {
              toast({ title: "Payment recorded", variant: "success" });
              refetch();
            }}
          />
          <InspectionModal
            deal={deal}
            open={inspectionOpen}
            onClose={() => setInspectionOpen(false)}
            onSaved={() => {
              toast({ title: "Inspection recorded", variant: "success" });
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

function Party({
  role,
  user,
  active,
}: {
  role: string;
  user?: { id: number; first_name: string; middle_name?: string | null; last_name: string; verification?: string | null } | null;
  active?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-stone-50 p-3">
      <Avatar first={user?.first_name} last={user?.last_name} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-stone-900">
          {displayName(user)} {active ? <span className="text-[10px] text-brand-700">(you)</span> : null}
        </p>
        <p className="text-[11px] text-stone-500">{role}</p>
      </div>
      <Badge tone={VERIFICATION_TONES[user?.verification ?? "unverified"] ?? "stone"} dot>
        {VERIFICATION_LABELS[user?.verification ?? "unverified"] ?? "Not submitted"}
      </Badge>
    </div>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="inline-flex items-center gap-2 text-stone-500">
        {icon}
        {label}
      </span>
      <span className="text-right font-medium text-stone-900">{value}</span>
    </div>
  );
}
