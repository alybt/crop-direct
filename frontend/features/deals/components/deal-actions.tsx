"use client";

import { useEffect, useState } from "react";
import type { Deal, Refund } from "@/shared/types";
import {
  createAdjustment,
  createInspection,
  createPayment,
  createPayrexCheckout,
  recordRefund,
  requestRefund,
  resolveDeal,
  updateDeal,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import {
  breakEvenPrice,
  dealAgreedPrice,
  dealGrossValue,
  dealOutstanding,
  dealPuhunan,
  dealQuantity,
  dealTotalPaid,
  dealTransport,
  suggestedDownpayment,
  trueNetProfit,
} from "@/shared/lib/finance";
import { num, peso, todayInput } from "@/shared/lib/format";
import { PAYMENT_CHANNELS, PAYMENT_TYPES } from "@/shared/constants";
import { Button } from "@/shared/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { AlertTriangle, CheckCircle, ExternalLink, Percent, Wallet } from "@/shared/ui/icons";
import { dealInspections, dealStatus } from "@/features/deals/lib";

interface ActionModalProps {
  deal: Deal;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

interface DiscountModalProps extends ActionModalProps {
  /** Break-even and profit details are manager-only information. */
  showFloor?: boolean;
}

interface InspectionModalProps extends ActionModalProps {
  /** Failed inspections are handled by the resolution modal instead. */
  onReject?: (arrivalDate: string) => void;
}

interface ResolutionModalProps extends ActionModalProps {
  /** `reject` starts from the buyer's failed inspection, `cancel` from the seller. */
  mode?: "cancel" | "reject";
  showFloor?: boolean;
  arrivalDate?: string;
}

interface RefundModalProps extends ActionModalProps {
  mode: "request" | "refund";
  refund?: Refund | null;
  suggestedAmount?: number;
  defaultViaPayrex?: boolean;
}

export function PaymentModal({ deal, open, onClose, onSaved }: ActionModalProps) {
  const [type, setType] = useState<string>("Downpayment");
  const [amount, setAmount] = useState("");
  const [channel, setChannel] = useState<string>("Cash");
  const [paidAt, setPaidAt] = useState(todayInput());
  const [saving, setSaving] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const defaultType =
      dealStatus(deal) === "pending_downpayment" ? "Downpayment" : "Partial Payment";
    const defaultAmount =
      defaultType === "Downpayment" ? suggestedDownpayment(deal) : dealOutstanding(deal);
    setType(defaultType);
    setAmount(String(defaultAmount || ""));
    setChannel("Cash");
    setPaidAt(todayInput());
    setError(null);
  }, [open, deal]);

  async function handleSave() {
    const value = num(amount);
    if (value <= 0) {
      setError("Enter a payment amount greater than zero.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createPayment({
        deal_id_local_id: deal.id,
        payment_type: type,
        amount: value,
        paid_in: channel,
        paid_at: paidAt ? new Date(`${paidAt}T12:00:00`).toISOString() : null,
      });

      const total = dealTotalPaid(deal) + value;
      const gross = dealGrossValue(deal);
      const current = dealStatus(deal);
      const fullyPaid = total >= gross && type !== "Downpayment";
      const nextStatus = fullyPaid
        ? "completed"
        : type === "Downpayment" || current === "pending_downpayment"
          ? "locked"
          : current;

      if (nextStatus !== current) {
        await updateDeal(deal.id, { status: nextStatus });
      }

      onSaved();
      onClose();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  async function handlePayrexCheckout() {
    const value = num(amount);
    if (value <= 0) {
      setError("Enter a payment amount greater than zero.");
      return;
    }

    setCheckingOut(true);
    setError(null);
    try {
      const session = await createPayrexCheckout(deal.id, {
        amount: value,
        payment_type: type,
      });
      window.location.assign(session.url);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
      setCheckingOut(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pay or record a payment"
      description="Pay securely with PayRex, or record an offline payment for tracking only."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving || checkingOut}>
            Cancel
          </Button>
          <Button variant="outline" onClick={handlePayrexCheckout} loading={checkingOut} disabled={saving}>
            <ExternalLink size={15} /> Pay with PayRex
          </Button>
          <Button onClick={handleSave} loading={saving} disabled={checkingOut}>
            <Wallet size={15} /> Record payment
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-3 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Deal value</p>
            <p className="mt-0.5 text-sm font-semibold text-stone-900">{peso(dealGrossValue(deal))}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Recorded</p>
            <p className="mt-0.5 text-sm font-semibold text-stone-900">{peso(dealTotalPaid(deal))}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Outstanding</p>
            <p className="mt-0.5 text-sm font-semibold text-brand-700">{peso(dealOutstanding(deal))}</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Payment type" required>
            <Select value={type} onChange={(event) => setType(event.target.value)}>
              {PAYMENT_TYPES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Amount (₱)" required>
            <Input
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Channel">
            <Select value={channel} onChange={(event) => setChannel(event.target.value)}>
              {PAYMENT_CHANNELS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Paid on">
            <Input type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} />
          </Field>
        </div>

        <Alert tone="info" title="Two ways to pay">
          <strong>Pay with PayRex</strong> opens a secure hosted checkout and updates the ledger
          automatically once paid. <strong>Record payment</strong> only logs a payment made outside
          CropDirect.
        </Alert>

        {type === "Downpayment" ? (
          <Alert tone="info" title={`Suggested downpayment: ${peso(suggestedDownpayment(deal))}`}>
            A downpayment locks the deal so the manager can prepare the harvest for transit.
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

export function InspectionModal({
  deal,
  open,
  onClose,
  onSaved,
  onReject,
}: InspectionModalProps) {
  const [arrivalDate, setArrivalDate] = useState(todayInput());
  const [passed, setPassed] = useState("passed");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setArrivalDate(todayInput());
    setPassed("passed");
    setError(null);
  }, [open]);

  async function handleSave() {
    const accepted = passed === "passed";
    if (!accepted) {
      onReject?.(arrivalDate || todayInput());
      onClose();

      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createInspection({
        deal_id: deal.id,
        arrival_date: arrivalDate || null,
        inspection_status: passed,
        accepted,
        status: accepted ? "approved" : "rejected",
      });
      await updateDeal(deal.id, { status: accepted ? "inspected" : "cancelled" });
      onSaved();
      onClose();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Confirm goods have been checked"
      description="Confirm the mangoes arrived at the center in the agreed grade and condition."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {passed === "passed" ? (
              <>
                <CheckCircle size={15} /> Confirm goods checked
              </>
            ) : (
              <>
                <AlertTriangle size={15} /> Continue to resolution
              </>
            )}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="rounded-xl bg-stone-50 p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-stone-500">Lot</span>
            <span className="font-semibold text-stone-900">{peso(dealAgreedPrice(deal))}/kg</span>
          </div>
          <div className="mt-1 flex justify-between">
            <span className="text-stone-500">Quantity</span>
            <span className="font-semibold text-stone-900">{dealQuantity(deal)} kg</span>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Arrival date">
            <Input
              type="date"
              value={arrivalDate}
              onChange={(event) => setArrivalDate(event.target.value)}
            />
          </Field>
          <Field label="Inspection result">
            <Select value={passed} onChange={(event) => setPassed(event.target.value)}>
              <option value="passed">Passed · accept goods</option>
              <option value="failed">Failed · reject goods</option>
            </Select>
          </Field>
        </div>
        {passed === "failed" ? (
          <Alert tone="warning" title="Goods not accepted at this price">
            Continue to record why the buyer rejected them. You can cancel the deal or lower the
            price so the deal can proceed.
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * Shared resolution form for two moments in the workflow: a seller cancelling
 * a deal, and a buyer refusing the goods after arrival. Both require a written
 * reason and both offer a lower price as an alternative to cancellation.
 */
export function ResolutionModal({
  deal,
  open,
  onClose,
  onSaved,
  mode = "cancel",
  showFloor = false,
  arrivalDate,
}: ResolutionModalProps) {
  const original = dealAgreedPrice(deal);
  const quantity = dealQuantity(deal);
  const [action, setAction] = useState<"cancel" | "lower_price">(
    mode === "reject" ? "lower_price" : "cancel",
  );
  const [reason, setReason] = useState("");
  const [revised, setRevised] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAction(mode === "reject" ? "lower_price" : "cancel");
    setReason("");
    setRevised(String(Math.max(0, original - 0.5)));
    setError(null);
  }, [open, mode, original]);

  const revisedValue = num(revised);
  const listedPrice = num(deal.offer?.listing?.asking_price_per_kg);
  const impact = Math.max(0, (original - revisedValue) * quantity);
  const allocatedCost = dealPuhunan(deal);
  const transportCost = dealTransport(deal);
  const breakEven = breakEvenPrice(allocatedCost + transportCost, quantity);
  const netAtRevised =
    revisedValue > 0
      ? trueNetProfit(revisedValue * quantity, allocatedCost, transportCost)
      : 0;
  const belowBreakEven = breakEven > 0 && revisedValue > 0 && revisedValue < breakEven;
  const isReject = mode === "reject";

  async function handleSave() {
    if (!reason.trim()) {
      setError(
        isReject
          ? "Explain why the goods were not accepted."
          : "Explain why this deal is being cancelled.",
      );

      return;
    }

    if (action === "lower_price") {
      if (revisedValue <= 0) {
        setError("Enter a revised price greater than zero.");
        return;
      }
      if (revisedValue >= original) {
        setError("The revised price must be lower than the current agreed price.");
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      await resolveDeal(deal.id, {
        action,
        reason: reason.trim(),
        ...(action === "lower_price" ? { revised_price_per_kg: revisedValue } : {}),
        ...(isReject
          ? {
              record_inspection: true,
              arrival_date: arrivalDate || null,
              inspection_status: "failed",
              accepted: false,
            }
          : {}),
      });
      onSaved();
      onClose();
    } catch (reasonValue: unknown) {
      setError(getErrorMessage(reasonValue));
    } finally {
      setSaving(false);
    }
  }

  const reasonLabel = isReject
    ? action === "lower_price"
      ? "Why were the goods not accepted?"
      : "Why is the deal being cancelled?"
    : action === "lower_price"
      ? "Reason for lowering the price"
      : "Reason for cancellation";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isReject ? "Goods were not accepted" : "Cancel this deal"}
      description={
        isReject
          ? "Record the buyer's decision. Lowering the price keeps the deal active and saves the reason in the inspection and adjustment history."
          : "Record why the deal is ending. You can lower the price instead so both parties can keep the deal moving."
      }
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Keep deal as is
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {action === "lower_price" ? (
              <>
                <Percent size={15} /> Apply lower price
              </>
            ) : (
              <>
                <AlertTriangle size={15} /> Cancel deal
              </>
            )}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="grid grid-cols-3 gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Listed price</p>
            <p className="mt-0.5 text-sm font-semibold text-stone-900">
              {listedPrice > 0 ? `${peso(listedPrice)}/kg` : "—"}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Current deal price</p>
            <p className="mt-0.5 text-sm font-semibold text-stone-900">{peso(original)}/kg</p>
            <p className="text-[11px] text-stone-500">{quantity} kg lot</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">New lot value</p>
            <p className="mt-0.5 text-sm font-semibold text-violet-700">
              {action === "lower_price" && revisedValue > 0
                ? peso(revisedValue * quantity)
                : peso(original * quantity)}
            </p>
            <p className="text-[11px] text-stone-500">
              {action === "lower_price" && revisedValue > 0
                ? `${peso(revisedValue)}/kg`
                : "If kept as is"}
            </p>
          </div>
        </div>

        <Field
          label={isReject ? "Decision" : "What should happen?"}
          hint="Both the reason and your decision are saved to the deal history."
          required
        >
          <Select
            value={action}
            onChange={(event) => {
              setAction(event.target.value as "cancel" | "lower_price");
              setError(null);
            }}
          >
            {isReject ? (
              <>
                <option value="lower_price">Lower the price and continue the deal</option>
                <option value="cancel">Cancel the deal</option>
              </>
            ) : (
              <>
                <option value="cancel">Cancel the deal</option>
                <option value="lower_price">Lower the price instead of cancelling</option>
              </>
            )}
          </Select>
        </Field>

        <Field label={reasonLabel} required>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={
              isReject
                ? "e.g. Moisture above the agreed grade; buyer agreed to continue at a lower grade price."
                : "e.g. Buyer withdrew after the delivery terms could not be agreed."
            }
          />
        </Field>

        {action === "lower_price" ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Revised price (₱/kg)" required>
                <Input
                  inputMode="decimal"
                  value={revised}
                  onChange={(event) => setRevised(event.target.value)}
                />
              </Field>
              <Field label="Reduction per kg">
                <div className="rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-red-600 ring-1 ring-inset ring-stone-200">
                  {peso(Math.max(0, original - revisedValue))}/kg
                </div>
              </Field>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-sm ring-1 ring-inset ring-stone-200">
              <span className="text-stone-500">Total reduction for this lot</span>
              <span className="font-semibold text-red-600">{peso(impact)}</span>
            </div>
            {showFloor ? (
              <div className="rounded-xl border border-stone-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-stone-500">Break-even (bottom) price</span>
                  <span className="font-semibold text-stone-900">
                    {breakEven > 0 ? `${peso(breakEven)}/kg` : "—"}
                  </span>
                </div>
                {revisedValue > 0 && breakEven > 0 ? (
                  <div
                    className={`mt-2 flex items-center justify-between gap-2 border-t border-stone-100 pt-2 text-sm ${
                      belowBreakEven ? "text-red-600" : "text-emerald-700"
                    }`}
                  >
                    <span className="font-medium">
                      {belowBreakEven ? "Below break-even by" : "Estimated profit at revised price"}
                    </span>
                    <span className="font-semibold">
                      {belowBreakEven
                        ? `${peso(breakEven - revisedValue)}/kg · ${peso(Math.abs(netAtRevised))} loss`
                        : peso(netAtRevised)}
                    </span>
                  </div>
                ) : (
                  <p className="mt-2 border-t border-stone-100 pt-2 text-[11px] text-stone-400">
                    Add cycle expenses and harvested yield to compute the bottom price.
                  </p>
                )}
                {belowBreakEven ? (
                  <Alert tone="error" className="mt-2" title="Below the bottom price">
                    This lower price would lose money against puhunan and transport. Raise the
                    revised price or confirm the manager can absorb the loss.
                  </Alert>
                ) : null}
              </div>
            ) : null}
            <Alert tone="info" title="This keeps the deal active">
              The revised price applies immediately. The original price, revised price, and reason
              are stored in the adjustment history.
            </Alert>
          </>
        ) : (
          <Alert tone="error" title="This ends the workflow">
            The deal will be marked cancelled. Its payments, inspection, and adjustment history stay
            available for reference.
          </Alert>
        )}
      </div>
    </Modal>
  );
}

/** Buyer request and manager recording share one small refund form. */
export function RefundModal({
  deal,
  open,
  onClose,
  onSaved,
  mode,
  refund,
  suggestedAmount = 0,
  defaultViaPayrex = false,
}: RefundModalProps) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [refundedAt, setRefundedAt] = useState(todayInput());
  const [viaPayrex, setViaPayrex] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isRequest = mode === "request";
  const canRefundViaPayrex = (deal.payments ?? []).some(
    (payment) => payment.payment_status === "succeeded" && payment.payrex_payment_id,
  );

  useEffect(() => {
    if (!open) return;
    const initialAmount = num(refund?.amount) || suggestedAmount;
    setAmount(initialAmount > 0 ? String(initialAmount) : "");
    setNote(isRequest ? (refund?.reason ?? "") : (refund?.refund_note ?? ""));
    setRefundedAt(todayInput());
    setViaPayrex(!isRequest && defaultViaPayrex);
    setError(null);
  }, [open, isRequest, refund, suggestedAmount, defaultViaPayrex]);

  async function handleSave() {
    const value = num(amount);

    if (value < 0) {
      setError("Enter a valid refund amount.");
      return;
    }
    if (!isRequest && value <= 0) {
      setError("Enter the amount that was refunded to the buyer.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (isRequest) {
        await requestRefund(deal.id, {
          ...(value > 0 ? { amount: value } : {}),
          ...(note.trim() ? { reason: note.trim() } : {}),
        });
      } else {
        await recordRefund(deal.id, {
          amount: value,
          refunded_at: refundedAt || null,
          refund_note: note.trim() || null,
          via_payrex: viaPayrex,
        });
      }
      onSaved();
      onClose();
    } catch (reasonValue: unknown) {
      setError(getErrorMessage(reasonValue));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isRequest ? "Request downpayment refund" : "Record downpayment refund"}
      description={
        isRequest
          ? "Ask the manager to return the downpayment recorded for this cancelled deal."
          : "Mark the buyer's downpayment as refunded. CropDirect only records the refund."
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Close
          </Button>
          <Button onClick={handleSave} loading={saving}>
            <Wallet size={15} /> {isRequest ? "Send request" : "Record refund"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={isRequest ? "Amount to refund (₱)" : "Amount refunded (₱)"}
            required={!isRequest}
            hint={isRequest ? "Leave blank to let the manager confirm the amount." : undefined}
          >
            <Input
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
            />
          </Field>
          {isRequest ? (
            <Field label="Reason" hint="Optional. Explain why you are requesting the refund.">
              <Input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Deal was cancelled before delivery."
              />
            </Field>
          ) : (
            <Field label="Date refunded">
              <Input
                type="date"
                value={refundedAt}
                onChange={(event) => setRefundedAt(event.target.value)}
              />
            </Field>
          )}
        </div>

        {!isRequest ? (
          <Field label="Refund note" hint="Optional. e.g. bank reference or channel used.">
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Refunded through GCash."
            />
          </Field>
        ) : null}

        {!isRequest && canRefundViaPayrex ? (
          <Checkbox
            label="Also refund through PayRex"
            description="Sends the refund back to the buyer's original payment method. Uncheck if it was already returned offline."
            checked={viaPayrex}
            onChange={(event) => setViaPayrex(event.target.checked)}
          />
        ) : null}

        <Alert tone="info">
          The refund is tracked separately from the payment ledger, so recorded deal payments stay
          accurate.
        </Alert>
      </div>
    </Modal>
  );
}

function statusAfterPriceChange(deal: Deal): string | undefined {
  const current = deal.status ?? undefined;
  if (!["discount_pending", "discount_approved", "discount_rejected"].includes(current ?? "")) {
    return current;
  }
  return dealInspections(deal).some((inspection) => inspection.accepted)
    ? "inspected"
    : "locked";
}

export function DiscountModal({ deal, open, onClose, onSaved, showFloor = false }: DiscountModalProps) {
  const original = dealAgreedPrice(deal);
  const quantity = dealQuantity(deal);
  const [revised, setRevised] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRevised(String(Math.max(0, original - 0.5)));
    setReason("");
    setError(null);
  }, [open, original]);

  const revisedValue = num(revised);
  const impact = Math.max(0, (original - revisedValue) * quantity);
  const listedPrice = num(deal.offer?.listing?.asking_price_per_kg);
  const allocatedCost = dealPuhunan(deal);
  const transportCost = dealTransport(deal);
  const breakEven = breakEvenPrice(allocatedCost + transportCost, quantity);
  const netAtRevised =
    revisedValue > 0 ? trueNetProfit(revisedValue * quantity, allocatedCost, transportCost) : 0;
  const belowBreakEven = breakEven > 0 && revisedValue > 0 && revisedValue < breakEven;

  async function handleSave() {
    if (revisedValue <= 0) {
      setError("Enter a revised price greater than zero.");
      return;
    }
    if (revisedValue >= original) {
      setError("The revised price must be lower than the agreed price.");
      return;
    }
    if (!reason.trim()) {
      setError("Explain why the price needs to change.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createAdjustment({
        deal_id: deal.id,
        original_price: original,
        revised_price: revisedValue,
        reason: reason.trim(),
      });
      await updateDeal(deal.id, {
        agreed_price_per_kg: revisedValue,
        agree_price_per_kg: revisedValue,
        status: statusAfterPriceChange(deal),
      });
      onSaved();
      onClose();
    } catch (reasonValue: unknown) {
      setError(getErrorMessage(reasonValue));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change the deal price"
      description="Buyers and managers can agree a new price after checking the goods. The new price applies immediately and is saved in the deal history."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            <Percent size={15} /> Apply new price
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Listed price</p>
            <p className="mt-0.5 text-sm font-semibold text-stone-900">
              {listedPrice > 0 ? `${peso(listedPrice)}/kg` : "—"}
            </p>
            <p className="text-[11px] text-stone-500">
              {listedPrice > 0 ? `${peso(listedPrice * quantity)} lot` : "Not set"}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Current deal price</p>
            <p className="mt-0.5 text-sm font-semibold text-stone-900">{peso(original)}/kg</p>
            <p className="text-[11px] text-stone-500">
              {quantity} kg · {peso(original * quantity)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Discount price</p>
            <p className="mt-0.5 text-sm font-semibold text-violet-700">
              {revisedValue > 0 ? `${peso(revisedValue)}/kg` : "—"}
            </p>
            <p className="text-[11px] text-stone-500">
              {quantity} kg · {peso(revisedValue * quantity)}
            </p>
          </div>
        </div>
        {showFloor ? (
          <>
            <div className="rounded-xl border border-stone-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-stone-500">Break-even (bottom) price</span>
                <span className="font-semibold text-stone-900">
                  {breakEven > 0 ? `${peso(breakEven)}/kg` : "—"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-stone-400">
                Allocated puhunan + transport ÷ {quantity} kg
              </p>
              {revisedValue > 0 && breakEven > 0 ? (
                <div
                  className={`mt-2 flex items-center justify-between gap-2 border-t border-stone-100 pt-2 text-sm ${
                    belowBreakEven ? "text-red-600" : "text-emerald-700"
                  }`}
                >
                  <span className="font-medium">
                    {belowBreakEven
                      ? "Below break-even by"
                      : "Estimated profit at discount price"}
                  </span>
                  <span className="font-semibold">
                    {belowBreakEven
                      ? `${peso(breakEven - revisedValue)}/kg · ${peso(Math.abs(netAtRevised))} loss`
                      : peso(netAtRevised)}
                  </span>
                </div>
              ) : breakEven <= 0 ? (
                <p className="mt-2 border-t border-stone-100 pt-2 text-[11px] text-stone-400">
                  Add cycle expenses and harvested yield to compute the bottom price.
                </p>
              ) : null}
            </div>
            {belowBreakEven ? (
              <Alert tone="error" title="This discount is below the bottom price">
                At {peso(revisedValue)}/kg this lot would lose about {peso(Math.abs(netAtRevised))}{" "}
                against puhunan and transport. Raise the revised price or confirm the manager can
                absorb the loss.
              </Alert>
            ) : null}
          </>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Revised price (₱/kg)" required>
            <Input
              inputMode="decimal"
              value={revised}
              onChange={(event) => setRevised(event.target.value)}
            />
          </Field>
          <Field label="Reduction per kg">
            <div className="rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-red-600 ring-1 ring-inset ring-stone-200">
              {peso(Math.max(0, original - revisedValue))}/kg
            </div>
          </Field>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-sm ring-1 ring-inset ring-stone-200">
          <span className="text-stone-500">Total reduction for this lot</span>
          <span className="font-semibold text-red-600">{peso(impact)}</span>
        </div>
        <Field label="Reason for price change" required>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. Minor skin marks found while checking the goods, agreed with the other party."
          />
        </Field>
        <Alert tone="info" title="Applies immediately">
          No admin approval is required. The new price is applied to this deal and shown to both
          sides.
        </Alert>
      </div>
    </Modal>
  );
}
