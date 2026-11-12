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
  dealAgreedPrice,
  dealGrossValue,
  dealOutstanding,
  dealQuantity,
  dealTotalPaid,
  suggestedDownpayment,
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
            A recorded downpayment locks the deal so the farmer can prepare the harvest for transit.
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
      title="Record delivery inspection"
      description="Confirm the mangoes arrived in the agreed grade and condition."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            <CheckCircle size={15} /> Save inspection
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
              <option value="passed">Passed · accept delivery</option>
              <option value="failed">Failed · cancel deal</option>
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

export function DiscountModal({ deal, open, onClose, onSaved }: ActionModalProps) {
  const original = dealAgreedPrice(deal);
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
  const impact = Math.max(0, (original - revisedValue) * dealQuantity(deal));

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
      await updateDeal(deal.id, { status: "discount_pending" });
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
      title="Request a seller discount"
      description="Admin approval is required before the revised price is applied to the deal."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            <Percent size={15} /> Send for approval
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="rounded-xl bg-stone-50 p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-stone-500">Current price</span>
            <span className="font-semibold text-stone-900">{peso(original)}/kg</span>
          </div>
          <div className="mt-1 flex justify-between">
            <span className="text-stone-500">Quantity</span>
            <span className="font-semibold text-stone-900">{dealQuantity(deal)} kg</span>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Revised price (₱/kg)" required>
            <Input
              inputMode="decimal"
              value={revised}
              onChange={(event) => setRevised(event.target.value)}
            />
          </Field>
          <Field label="Total reduction">
            <div className="rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-red-600 ring-1 ring-inset ring-stone-200">
              {peso(impact)}
            </div>
          </Field>
        </div>
        <Field label="Reason for discount" required>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. Minor skin marks found during sorting, agreed with buyer before delivery."
          />
        </Field>
        <Alert tone="warning" title="Admin verification required">
          The deal is marked “discount pending” until an administrator approves or rejects it.
        </Alert>
      </div>
    </Modal>
  );
}
