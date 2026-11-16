"use client";

import { useEffect, useState } from "react";
import type { Deal } from "@/shared/types";
import {
  createAdjustment,
  createInspection,
  createPayment,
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
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { CheckCircle, Percent, Wallet } from "@/shared/ui/icons";
import { dealStatus } from "@/features/deals/lib";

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

export function PaymentModal({ deal, open, onClose, onSaved }: ActionModalProps) {
  const [type, setType] = useState<string>("Downpayment");
  const [amount, setAmount] = useState("");
  const [channel, setChannel] = useState<string>("Cash");
  const [paidAt, setPaidAt] = useState(todayInput());
  const [saving, setSaving] = useState(false);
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record a payment"
      description="Payments are logged for tracking only. CropDirect does not process or hold money."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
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

        {type === "Downpayment" ? (
          <Alert tone="info" title={`Suggested downpayment: ${peso(suggestedDownpayment(deal))}`}>
            A recorded downpayment locks the deal so the manager can prepare the harvest for transit.
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

export function InspectionModal({ deal, open, onClose, onSaved }: ActionModalProps) {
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
    setSaving(true);
    setError(null);
    const accepted = passed === "passed";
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
            <CheckCircle size={15} /> Confirm goods checked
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
          <Alert tone="warning" title="This will cancel the deal">
            Record a discount or adjustment separately if the buyer still wants to proceed.
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

function statusAfterPriceChange(deal: Deal): string | undefined {
  const current = deal.status ?? undefined;
  if (!["discount_pending", "discount_approved", "discount_rejected"].includes(current ?? "")) {
    return current;
  }
  return (deal.deal_inspections ?? []).some((inspection) => inspection.accepted)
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
