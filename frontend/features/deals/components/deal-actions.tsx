"use client";

import { useEffect, useState } from "react";
import type { Deal, DealDelivery, DealInstallment, Payment, Refund } from "@/shared/types";
import {
  createAdjustment,
  createDealDelivery,
  createDealInstallment,
  createInspection,
  createPayment,
  createPayrexCheckout,
  recordRefund,
  removePaymentProof,
  requestRefund,
  resolveDeal,
  updateDeal,
  updateDealDelivery,
  updateDealInstallment,
  uploadPaymentProof,
} from "@/shared/api/resources";
import type { RefundOption } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import {
  breakEvenPrice,
  dealAgreedPrice,
  dealGrossValue,
  dealOutstanding,
  dealPuhunan,
  dealQuantity,
  dealRemainingDeliveryKg,
  dealTotalPaid,
  dealUnscheduledBalance,
  installmentRemaining,
  dealTransport,
  suggestedDownpayment,
  trueNetProfit,
} from "@/shared/lib/finance";
import { num, peso, round, todayInput } from "@/shared/lib/format";
import { PAYMENT_CHANNELS, PAYMENT_TERMS_PRESETS, PAYMENT_TYPES } from "@/shared/constants";
import { Button } from "@/shared/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import {
  AlertTriangle,
  Calendar,
  CheckCircle,
  ExternalLink,
  FileText,
  Package,
  Percent,
  Wallet,
} from "@/shared/ui/icons";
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
  /** `reject` starts from a failed inspection, `return` from a refused lot, `cancel` from the seller. */
  mode?: "cancel" | "reject" | "return";
  showFloor?: boolean;
  arrivalDate?: string;
}

interface RefundModalProps extends ActionModalProps {
  mode: "request" | "refund";
  refund?: Refund | null;
  suggestedAmount?: number;
  defaultViaPayrex?: boolean;
}

interface DeliveryModalProps extends ActionModalProps {
  /** Omitted for the first trip; supplied when editing a planned trip. */
  delivery?: DealDelivery | null;
}

interface DeliveryInspectionModalProps extends ActionModalProps {
  delivery: DealDelivery;
  mode: "inspect" | "return";
}

interface PaymentModalProps extends ActionModalProps {
  /** When set, this payment also advances the chosen balance installment. */
  installment?: DealInstallment | null;
}

interface BalanceModalProps extends ActionModalProps {
  /** Omitted when recording new unpaid balance; supplied when editing it. */
  installment?: DealInstallment | null;
}

function paymentProofError(file: File): string | null {
  if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) {
    return "Use a JPG, PNG, WebP, or PDF receipt.";
  }
  if (file.size > 5 * 1024 * 1024) {
    return "The receipt must be 5 MB or smaller.";
  }
  return null;
}

export function PaymentModal({ deal, installment, open, onClose, onSaved }: PaymentModalProps) {
  const [type, setType] = useState<string>("Downpayment");
  const [amount, setAmount] = useState("");
  const [channel, setChannel] = useState<string>("Cash");
  const [paidAt, setPaidAt] = useState(todayInput());
  const [saving, setSaving] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proof, setProof] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const defaultType = installment
      ? "Partial Payment"
      : dealStatus(deal) === "pending_downpayment"
        ? "Downpayment"
        : "Partial Payment";
    const defaultAmount = installment
      ? installmentRemaining(installment)
      : defaultType === "Downpayment"
        ? suggestedDownpayment(deal)
        : dealOutstanding(deal);
    setType(defaultType);
    setAmount(String(defaultAmount || ""));
    setChannel("Cash");
    setPaidAt(todayInput());
    setProof(null);
    setProofPreview(null);
    setError(null);
  }, [open, deal, installment]);

  useEffect(
    () => () => {
      if (proofPreview) URL.revokeObjectURL(proofPreview);
    },
    [proofPreview],
  );

  function handleProofChange(file: File | null) {
    setProof(file);
    setProofPreview(file?.type.startsWith("image/") ? URL.createObjectURL(file) : null);
  }

  async function handleSave() {
    const value = num(amount);
    if (value <= 0) {
      setError("Enter a payment amount greater than zero.");
      return;
    }
    if (installment && value > installmentRemaining(installment) + 0.01) {
      setError(`Only ${installmentRemaining(installment)} remains on this installment.`);
      return;
    }
    if (proof) {
      const invalid = paymentProofError(proof);
      if (invalid) {
        setError(invalid);
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      const paidAtValue = paidAt ? new Date(`${paidAt}T12:00:00`).toISOString() : null;
      const payment = await createPayment({
        deal_id_local_id: deal.id,
        payment_type: type,
        amount: value,
        paid_in: channel,
        paid_at: paidAtValue,
        proof,
      });

      if (installment) {
        const paid = Math.round((num(installment.paid_amount) + value) * 100) / 100;
        const settled = paid >= num(installment.amount) - 0.01;
        await updateDealInstallment(installment.id, {
          paid_amount: paid,
          status: settled ? "paid" : "pending",
          payment_id: payment.id,
          paid_at: paidAtValue,
        });
      }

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
    if (installment) {
      setError("PayRex payments are recorded on the ledger; use Record payment to settle an installment.");
      return;
    }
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
      title={installment ? `Pay installment · ${installment.label ?? "Balance"}` : "Pay or record a payment"}
      description={
        installment
          ? `Settling ${peso(installmentRemaining(installment))} of the recorded balance.`
          : "Pay securely with PayRex, or record an offline payment for tracking only."
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving || checkingOut}>
            Cancel
          </Button>
          <Button
            variant="outline"
            onClick={handlePayrexCheckout}
            loading={checkingOut}
            disabled={saving || Boolean(installment)}
          >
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

        <Field
          label="Proof of payment (optional)"
          hint="JPG, PNG, WebP, or PDF receipt up to 5 MB. Stored with this payment for reference."
        >
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-stone-300 bg-stone-50/60 px-3.5 py-3">
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(event) => handleProofChange(event.target.files?.[0] ?? null)}
              className="max-w-full py-1.5 text-xs"
            />
            {proofPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={proofPreview}
                alt="Selected receipt preview"
                className="h-12 w-12 rounded-lg object-cover ring-1 ring-stone-200"
              />
            ) : null}
          </div>
          {proof ? (
            <p className="mt-1 inline-flex items-center gap-1 text-xs text-stone-600">
              <FileText size={12} /> {proof.name}
            </p>
          ) : null}
        </Field>

        {installment ? (
          <Alert tone="warning" title="Applied to this balance">
            The payment will be linked to this installment. Partial payments keep the balance open
            until the full amount is recorded.
          </Alert>
        ) : null}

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

/** Record unpaid balance ("utang") as a balance entry or a dated installment. */
export function BalanceModal({ deal, installment, open, onClose, onSaved }: BalanceModalProps) {
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [collectOnDelivery, setCollectOnDelivery] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLabel(installment?.label ?? (deal.installments?.length ? "Installment" : "Balance"));
    setAmount(String(num(installment?.amount ?? dealUnscheduledBalance(deal)) || ""));
    setDueDate(String(installment?.due_date ?? "").slice(0, 10));
    setNotes(installment?.notes ?? "");
    setCollectOnDelivery(Boolean(deal.collect_on_delivery));
    setError(null);
  }, [open, deal, installment]);

  const available = dealUnscheduledBalance(deal) + num(installment?.amount ?? 0);

  async function handleSave() {
    const value = num(amount);
    if (value <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (value > available + 0.01) {
      setError(`Only ${available} of the outstanding balance can still be scheduled.`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (collectOnDelivery !== Boolean(deal.collect_on_delivery)) {
        await updateDeal(deal.id, { collect_on_delivery: collectOnDelivery });
      }

      const payload = {
        label: label.trim() || "Balance",
        amount: value,
        due_date: dueDate || null,
        notes: notes.trim() || null,
      };
      if (installment) {
        await updateDealInstallment(installment.id, payload);
      } else {
        await createDealInstallment({ deal_id: deal.id, ...payload });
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
      title={installment ? "Edit balance installment" : "Record unpaid balance"}
      description={`${peso(dealOutstanding(deal))} of this deal is still outstanding.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            <Calendar size={15} /> {installment ? "Save balance" : "Record balance"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Label">
            <Input
              value={label}
              placeholder="Balance / 1st installment"
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <Field label="Amount (₱)" required hint={`${peso(available)} can still be scheduled.`}>
            <Input
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
            />
          </Field>
        </div>
        <Field label="Due date" hint="Leave blank if the deadline depends on delivery or will be set later.">
          <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </Field>
        <Field label="Notes">
          <Textarea
            rows={2}
            value={notes}
            placeholder="Terms agreed with the buyer, collection arrangement, etc."
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
        <Checkbox
          label="Collect this balance on delivery"
          description="When delivery is accepted, any pending balance without a due date becomes due immediately."
          checked={collectOnDelivery}
          onChange={(event) => setCollectOnDelivery(event.target.checked)}
        />
      </div>
    </Modal>
  );
}

/** Seller-set payment terms, including whether the balance waits for delivery. */
export function PaymentTermsModal({ deal, open, onClose, onSaved }: ActionModalProps) {
  const [terms, setTerms] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [collectOnDelivery, setCollectOnDelivery] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTerms(deal.payment_terms ?? "");
    setDueDate(String(deal.due_date ?? "").slice(0, 10));
    setCollectOnDelivery(Boolean(deal.collect_on_delivery));
    setError(null);
  }, [open, deal.payment_terms, deal.due_date, deal.collect_on_delivery]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await updateDeal(deal.id, {
        payment_terms: terms.trim() || null,
        due_date: dueDate || null,
        collect_on_delivery: collectOnDelivery,
      });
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
      title="Payment terms"
      description="Describe when the buyer settles the outstanding balance."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            Save terms
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Terms" hint="Choose a common arrangement or type your own.">
          <Input
            list="payment-terms-presets"
            value={terms}
            placeholder="e.g. 50% downpayment · 50% on delivery"
            onChange={(event) => setTerms(event.target.value)}
          />
          <datalist id="payment-terms-presets">
            {PAYMENT_TERMS_PRESETS.map((preset) => (
              <option key={preset} value={preset} />
            ))}
          </datalist>
        </Field>
        <Field label="Overall balance due date">
          <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </Field>
        <Checkbox
          label="Collect the balance on delivery"
          description="Pending installments without a due date are dated when delivery is fully accepted."
          checked={collectOnDelivery}
          onChange={(event) => setCollectOnDelivery(event.target.checked)}
        />
        <Alert tone="info" title="Outstanding money only">
          A fully paid, cancelled, returned, or completed deal is never flagged as overdue.
        </Alert>
      </div>
    </Modal>
  );
}

interface ProofModalProps extends ActionModalProps {
  payment: Payment;
}

/** Attach or replace a receipt on a payment that was already recorded. */
export function ProofModal({ payment, open, onClose, onSaved }: ProofModalProps) {
  const [proof, setProof] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProof(null);
    setError(null);
  }, [open, payment.id]);

  async function handleUpload() {
    if (!proof) {
      setError("Choose a receipt to upload.");
      return;
    }
    const invalid = paymentProofError(proof);
    if (invalid) {
      setError(invalid);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await uploadPaymentProof(payment.id, proof);
      onSaved();
      onClose();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    setSaving(true);
    setError(null);
    try {
      await removePaymentProof(payment.id);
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
      title="Proof of payment"
      description={`Attach a receipt or photo to payment #${payment.id}.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Close
          </Button>
          {payment.proof_url ? (
            <Button variant="ghost" onClick={handleRemove} loading={saving} disabled={!payment.proof_url}>
              Remove
            </Button>
          ) : null}
          <Button onClick={handleUpload} loading={saving} disabled={!proof}>
            <FileText size={15} /> Upload receipt
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        {payment.proof_url ? (
          <Alert tone="success" title="A receipt is already attached">
            <a
              href={payment.proof_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium underline"
            >
              <ExternalLink size={13} /> {payment.proof_name ?? "Open receipt"}
            </a>
            . Uploading another file replaces it.
          </Alert>
        ) : null}
        <Field
          label="Receipt file"
          hint="JPG, PNG, WebP, or PDF up to 5 MB."
        >
          <Input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(event) => setProof(event.target.files?.[0] ?? null)}
            className="text-xs"
          />
        </Field>
      </div>
    </Modal>
  );
}

/** Seller/admin deadline for the remaining balance of a deal. */
export function DueDateModal({ deal, open, onClose, onSaved }: ActionModalProps) {
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDueDate(String(deal.due_date ?? "").slice(0, 10));
    setError(null);
  }, [open, deal.due_date]);

  async function save(value: string | null) {
    setSaving(true);
    setError(null);
    try {
      await updateDeal(deal.id, { due_date: value });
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
      title="Set balance due date"
      description="The buyer's outstanding balance is flagged as overdue only when this date has passed."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          {deal.due_date ? (
            <Button variant="ghost" onClick={() => save(null)} loading={saving} disabled={saving}>
              Clear
            </Button>
          ) : null}
          <Button onClick={() => save(dueDate || null)} loading={saving} disabled={!dueDate}>
            Save due date
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Due date" required>
          <Input
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </Field>
        <Alert tone="info" title="Only an open balance is flagged">
          A fully paid, cancelled, returned, or completed deal is never marked overdue.
        </Alert>
      </div>
    </Modal>
  );
}

/** Plan or edit one vehicle trip carrying part of the ordered quantity. */
export function DeliveryModal({
  deal,
  delivery,
  open,
  onClose,
  onSaved,
}: DeliveryModalProps) {
  const [quantity, setQuantity] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [driver, setDriver] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuantity(String(num(delivery?.quantity_kg ?? dealRemainingDeliveryKg(deal)) || ""));
    setVehicle(delivery?.vehicle ?? "");
    setDriver(delivery?.driver ?? "");
    setDepartureDate(String(delivery?.departure_date ?? "").slice(0, 10));
    setNotes(delivery?.notes ?? "");
    setError(null);
  }, [open, delivery, deal]);

  async function handleSave() {
    const value = num(quantity);
    const available = dealRemainingDeliveryKg(deal) + num(delivery?.quantity_kg ?? 0);

    if (value <= 0) {
      setError("Enter a quantity greater than zero.");
      return;
    }
    if (value > available + 0.01) {
      setError(`Only ${available} kg can still be scheduled for this deal.`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        quantity_kg: value,
        vehicle: vehicle.trim() || null,
        driver: driver.trim() || null,
        departure_date: departureDate || null,
        notes: notes.trim() || null,
      };
      if (delivery) {
        await updateDealDelivery(delivery.id, payload);
      } else {
        await createDealDelivery({ deal_id: deal.id, ...payload });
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
      title={delivery ? "Edit delivery trip" : "Add delivery trip"}
      description={`Split the ${dealQuantity(deal)} kg order into vehicle-sized trips.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            <Package size={15} /> {delivery ? "Save trip" : "Add trip"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field
          label="Quantity (kg)"
          required
          hint={`${dealRemainingDeliveryKg(deal)} kg of the order is still unscheduled.`}
        >
          <Input
            type="number"
            min="0.01"
            step="0.01"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vehicle / plate">
            <Input
              value={vehicle}
              placeholder="Truck A · ABC 123"
              onChange={(event) => setVehicle(event.target.value)}
            />
          </Field>
          <Field label="Driver">
            <Input
              value={driver}
              placeholder="Driver name"
              onChange={(event) => setDriver(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Departure date">
          <Input
            type="date"
            value={departureDate}
            onChange={(event) => setDepartureDate(event.target.value)}
          />
        </Field>
        <Field label="Trip notes">
          <Textarea
            rows={3}
            value={notes}
            placeholder="Loading order, vehicle limits, or handoff notes"
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
        <Alert tone="info" title="Partial delivery is supported">
          Trips can be scheduled separately. Total trip quantity cannot exceed the deal quantity.
        </Alert>
      </div>
    </Modal>
  );
}

/** Record arrival and the buyer's inspection result for a single trip. */
export function DeliveryInspectionModal({
  delivery,
  mode,
  open,
  onClose,
  onSaved,
}: DeliveryInspectionModalProps) {
  const returning = mode === "return";
  const [arrivalDate, setArrivalDate] = useState(todayInput());
  const [result, setResult] = useState("passed");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setArrivalDate(String(delivery.arrival_date ?? todayInput()).slice(0, 10));
    setResult(returning ? "failed" : "passed");
    setReason(delivery.reason ?? "");
    setError(null);
  }, [open, delivery, returning]);

  async function handleSave() {
    const passed = !returning && result === "passed";
    if (!passed && !reason.trim()) {
      setError(returning ? "Explain why this trip was returned." : "Explain why this trip failed inspection.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updateDealDelivery(delivery.id, {
        status: returning ? "returned" : "inspected",
        inspection_status: passed ? "passed" : "failed",
        accepted: passed,
        arrival_date: arrivalDate || null,
        reason: reason.trim() || null,
      });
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
      title={returning ? "Return this trip" : "Inspect this trip"}
      description={`Trip #${delivery.trip_number} · ${num(delivery.quantity_kg)} kg${delivery.vehicle ? ` · ${delivery.vehicle}` : ""}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {returning ? (
              <>
                <AlertTriangle size={15} /> Return trip
              </>
            ) : (
              <>
                <CheckCircle size={15} /> Save inspection
              </>
            )}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Arrival date">
          <Input
            type="date"
            value={arrivalDate}
            onChange={(event) => setArrivalDate(event.target.value)}
          />
        </Field>
        {returning ? (
          <Alert tone="warning" title="Only this trip is returned">
            The rest of the deal stays open. Use the whole-lot action if the buyer refuses every trip.
          </Alert>
        ) : (
          <Field label="Inspection result">
            <Select value={result} onChange={(event) => setResult(event.target.value)}>
              <option value="passed">Passed · accept this trip</option>
              <option value="failed">Failed · reject this trip</option>
            </Select>
          </Field>
        )}
        {returning || result === "failed" ? (
          <Field label="Reason" required>
            <Textarea
              rows={3}
              value={reason}
              placeholder="Describe the condition of this partial delivery"
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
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
      description="Confirm the lot arrived at the center in the agreed grade and condition."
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
            Continue to record the buyer&apos;s decision: lower the price, cancel the deal, or reject
            the whole lot and return it for a refund.
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * Shared resolution form for a seller cancelling a deal, a buyer refusing
 * goods after arrival, or a buyer rejecting the entire lot. Every outcome
 * requires a written reason; a lower price keeps the deal alive.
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
  const [action, setAction] = useState<"cancel" | "lower_price" | "return_lot">(
    mode === "return" ? "return_lot" : mode === "reject" ? "lower_price" : "cancel",
  );
  const [reason, setReason] = useState("");
  const [revised, setRevised] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAction(mode === "return" ? "return_lot" : mode === "reject" ? "lower_price" : "cancel");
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
  const isReject = mode === "reject" || mode === "return";
  const isReturn = mode === "return" || action === "return_lot";

  async function handleSave() {
    if (!reason.trim()) {
      setError(
        isReturn
          ? "Explain why the whole lot was rejected."
          : isReject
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
        ...(isReject || isReturn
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

  const reasonLabel = action === "return_lot"
    ? "Why was the whole lot rejected?"
    : isReject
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
      title={mode === "return" ? "Reject and return the lot" : isReject ? "Goods were not accepted" : "Cancel this deal"}
      description={
        mode === "return"
          ? "The buyer refuses the whole delivery. The reason is saved on the deal and inspection record, and a downpayment refund can be requested."
          : isReject
            ? "Record the buyer's decision. Lowering the price keeps the deal active; cancelling or returning the lot closes it and saves the reason in the inspection history."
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
            ) : action === "return_lot" ? (
              <>
                <AlertTriangle size={15} /> Return whole lot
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
              setAction(event.target.value as "cancel" | "lower_price" | "return_lot");
              setError(null);
            }}
          >
            {isReject ? (
              <>
                <option value="lower_price">Lower the price and continue the deal</option>
                <option value="cancel">Cancel the deal</option>
                <option value="return_lot">Reject and return the whole lot</option>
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
              action === "return_lot"
                ? "e.g. Severe spoilage across the lot; buyer refused the entire delivery."
                : isReject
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
          <Alert
            tone="error"
            title={action === "return_lot" ? "The lot will be returned" : "This ends the workflow"}
          >
            {action === "return_lot"
              ? "The deal is marked as a rejected / returned lot, a failed inspection is recorded, and the buyer can request a downpayment refund."
              : "The deal will be marked cancelled. Its payments, inspection, and adjustment history stay available for reference."}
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
  const [refundOption, setRefundOption] = useState<RefundOption>("custom");
  const [percentage, setPercentage] = useState("50");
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

  const paidAmount = num(suggestedAmount);
  const computedAmount =
    refundOption === "full"
      ? round(paidAmount)
      : refundOption === "percentage"
        ? round((paidAmount * num(percentage)) / 100)
        : num(amount);

  useEffect(() => {
    if (!open) return;
    const storedType = refund?.refund_type;
    setRefundOption(
      storedType === "full" || storedType === "percentage" || storedType === "custom"
        ? storedType
        : "custom",
    );
    setPercentage(
      refund?.refund_percentage != null ? String(num(refund.refund_percentage)) : "50",
    );
    const initialAmount = num(refund?.amount) || suggestedAmount;
    setAmount(initialAmount > 0 ? String(initialAmount) : "");
    setNote(isRequest ? (refund?.reason ?? "") : (refund?.refund_note ?? ""));
    setRefundedAt(todayInput());
    setViaPayrex(!isRequest && defaultViaPayrex);
    setError(null);
  }, [open, isRequest, refund, suggestedAmount, defaultViaPayrex]);

  async function handleSave() {
    if (num(percentage) <= 0 || num(percentage) > 100) {
      setError("Enter a percentage between 0 and 100.");
      return;
    }
    if (computedAmount < 0) {
      setError("Enter a valid refund amount.");
      return;
    }
    if (!isRequest && computedAmount <= 0) {
      setError("Enter the amount that was refunded to the buyer.");
      return;
    }

    const optionPayload = {
      refund_type: refundOption,
      ...(refundOption === "percentage" ? { refund_percentage: num(percentage) } : {}),
    };

    setSaving(true);
    setError(null);
    try {
      if (isRequest) {
        await requestRefund(deal.id, {
          ...optionPayload,
          ...(computedAmount > 0 ? { amount: computedAmount } : {}),
          ...(note.trim() ? { reason: note.trim() } : {}),
        });
      } else {
        await recordRefund(deal.id, {
          ...optionPayload,
          amount: computedAmount,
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
      title={isRequest ? "Request refund" : "Record refund"}
      description={
        isRequest
          ? "Choose how much of the amount paid should be returned for this cancelled or returned deal."
          : "Record the amount returned to the buyer. CropDirect only records the refund."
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

        <Field
          label="Refund option"
          hint={`Amount paid on this deal: ${peso(paidAmount)}.`}
        >
          <Select
            value={refundOption}
            onChange={(event) => setRefundOption(event.target.value as RefundOption)}
          >
            <option value="custom">Specific amount</option>
            <option value="full">Full refund</option>
            <option value="percentage">Percentage of amount paid</option>
          </Select>
        </Field>

        {refundOption === "percentage" ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {[50, 70].map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  size="sm"
                  variant={num(percentage) === preset ? "primary" : "outline"}
                  onClick={() => setPercentage(String(preset))}
                >
                  <Percent size={13} /> {preset}%
                </Button>
              ))}
            </div>
            <Field label="Percentage" hint="Enter any value from 0.01 to 100.">
              <Input
                inputMode="decimal"
                value={percentage}
                onChange={(event) => setPercentage(event.target.value)}
                placeholder="e.g. 35"
              />
            </Field>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {refundOption === "custom" ? (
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
          ) : (
            <div className="rounded-xl bg-stone-50 p-3">
              <p className="text-xs text-stone-500">Refund amount</p>
              <p className="text-lg font-semibold text-stone-900">{peso(computedAmount)}</p>
              <p className="mt-1 text-[11px] text-stone-400">
                {refundOption === "full"
                  ? "Everything paid on this deal."
                  : `${percentage}% of ${peso(paidAmount)}.`}
              </p>
            </div>
          )}
          {isRequest ? (
            <Field label="Reason" hint="Optional. Explain why you are requesting the refund.">
              <Input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Deal was cancelled or the whole lot was returned."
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
