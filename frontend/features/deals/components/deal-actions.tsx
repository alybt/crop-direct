"use client";

import { useEffect, useRef, useState } from "react";
import type {
  Deal,
  DealDelivery,
  DealInstallment,
  Payment,
  Refund,
  Worker,
} from "@/shared/types";
import {
  createAdjustment,
  createDealDelivery,
  createDealInstallment,
  createExpense,
  createInspection,
  createPayment,
  createPayrexCheckout,
  listWorkers,
  recordRefund,
  removePaymentProof,
  requestRefund,
  resolveDeal,
  syncDealInterest,
  updateDeal,
  updateDealDelivery,
  updateDealInstallment,
  uploadPaymentProof,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import {
  breakEvenPrice,
  dealAgreedPrice,
  dealBillableKg,
  dealGrossValue,
  dealInterest,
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
import { kg, num, peso, round, todayInput } from "@/shared/lib/format";
import { PAYMENT_CHANNELS, PAYMENT_TERM_SCENARIOS, PAYMENT_TYPES } from "@/shared/constants";
import { Button } from "@/shared/ui/button";
import { Badge } from "@/shared/ui/badge";
import { Checkbox, Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle,
  ExternalLink,
  FileText,
  MapPin,
  Package,
  Percent,
  Plus,
  Truck,
  Wallet,
  X,
} from "@/shared/ui/icons";
import { dealInspections, dealStatus } from "@/features/deals/lib";
import {
  DeliveryCostFields,
  DeliveryLocationFields,
  DeliveryMapPanel,
  DeliveryRouteReview,
  useDeliveryDetailsController,
} from "@/features/deals/components/delivery-voucher";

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
  /** Set when this trip covers the sira/kulang shortfall of another trip. */
  replacesDelivery?: DealDelivery | null;
}

interface DeliveryInspectionModalProps extends ActionModalProps {
  delivery: DealDelivery;
  mode: "inspect" | "return";
}

interface PaymentModalProps extends ActionModalProps {
  /** When set, this payment also advances the chosen balance installment. */
  installment?: DealInstallment | null;
  /** Hide checkout so the modal is only used to record an offline payment. */
  manualOnly?: boolean;
}

interface BalanceModalProps extends ActionModalProps {
  /** Omitted when adding a new installment; supplied when editing one. */
  installment?: DealInstallment | null;
}

interface PaymentTermsModalProps extends ActionModalProps {
  onAddInstallment: () => void;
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

export function PaymentModal({
  deal,
  installment,
  manualOnly = false,
  open,
  onClose,
  onSaved,
}: PaymentModalProps) {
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

      if (installment && payment.payment_status !== "pending_confirmation") {
        const paid = Math.round((num(installment.paid_amount) + value) * 100) / 100;
        const settled = paid >= num(installment.amount) - 0.01;
        await updateDealInstallment(installment.id, {
          paid_amount: paid,
          status: settled ? "paid" : "pending",
          payment_id: payment.id,
          paid_at: paidAtValue,
        });
      }

      const total = dealTotalPaid(deal) + (payment.payment_status === "pending_confirmation" ? 0 : value);
      const gross = dealGrossValue(deal);
      const amountDue = gross + dealTransport(deal) + dealInterest(deal);
      const current = dealStatus(deal);
      const isInterest = type === "Interest";
      const fullyPaid = current === "inspected" && total >= amountDue && type !== "Downpayment" && !isInterest;
      const nextStatus = isInterest || payment.payment_status === "pending_confirmation"
        ? current
        : fullyPaid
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
      title={
        manualOnly
          ? "Add payment"
          : installment
            ? `Pay installment · ${installment.label ?? "Balance"}`
            : "Pay or record a payment"
      }
      description={
        manualOnly
          ? "Record money received outside CropDirect in the deal ledger."
          : installment
            ? `Settling ${peso(installmentRemaining(installment))} of the recorded balance.`
            : "Pay securely with PayRex, or record an offline payment for tracking only."
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving || checkingOut}>
            Cancel
          </Button>
          {!manualOnly ? (
            <Button
              variant="outline"
              onClick={handlePayrexCheckout}
              loading={checkingOut}
              disabled={saving || Boolean(installment) || type === "Interest"}
            >
              <ExternalLink size={15} /> Pay with PayRex
            </Button>
          ) : null}
          <Button onClick={handleSave} loading={saving} disabled={checkingOut}>
            <Wallet size={15} /> {manualOnly ? "Add payment" : "Record payment"}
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

        {manualOnly ? (
          <Alert tone="info" title="Manual payment">
            This records an offline payment and updates the ledger and balance immediately. Attach a
            receipt above if you have one.
          </Alert>
        ) : (
          <Alert tone="info" title="Two ways to pay">
            <strong>Pay with PayRex</strong> opens a secure hosted checkout and updates the ledger
            automatically once paid. <strong>Record payment</strong> only logs a payment made outside
            CropDirect.
          </Alert>
        )}

        {type === "Downpayment" ? (
          <Alert tone="info" title={`Suggested downpayment: ${peso(suggestedDownpayment(deal))}`}>
            A downpayment locks the deal so the manager can prepare the harvest for transit.
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

/** Schedule part of the computed balance as a dated installment. */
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
    setLabel(installment?.label ?? "Installment");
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
        label: label.trim() || "Installment",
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
      title={installment ? "Edit balance installment" : "Add balance installment"}
      description={`${peso(dealOutstanding(deal))} of this deal is still outstanding.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            <Calendar size={15} /> {installment ? "Save balance" : "Add installment"}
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

const CUSTOM_TERM_VALUE = "__custom__";
const INSTALLMENT_TERM_VALUES = new Set([
  "down_plus_installments",
  "installments_only",
  "monthly_installments",
]);
const INSTALLMENT_TERM_LABELS: string[] = PAYMENT_TERM_SCENARIOS.filter((scenario) =>
  INSTALLMENT_TERM_VALUES.has(scenario.value),
).map((scenario) => scenario.label);

function parsePaymentTerms(value?: string | null): string[] {
  return (value ?? "")
    .split(/\r?\n/)
    .map((term) => term.trim())
    .filter(Boolean);
}

const PAYMENT_TERM_GROUPS = Array.from(
  new Set(PAYMENT_TERM_SCENARIOS.map((scenario) => scenario.group)),
);

/** Seller-set payment terms; a deal can agree to several scenarios at once. */
export function PaymentTermsModal({
  deal,
  open,
  onClose,
  onSaved,
  onAddInstallment,
}: PaymentTermsModalProps) {
  const [terms, setTerms] = useState<string[]>([]);
  const [scenario, setScenario] = useState("");
  const [customTerm, setCustomTerm] = useState("");
  const [months, setMonths] = useState(String(num(deal.installment_months) || 6));
  const [interest, setInterest] = useState(String(num(deal.interest_rate) || 0));
  const [installmentStart, setInstallmentStart] = useState(todayInput());
  const [dueDate, setDueDate] = useState("");
  const [collectOnDelivery, setCollectOnDelivery] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTerms(parsePaymentTerms(deal.payment_terms));
    setScenario("");
    setCustomTerm("");
    setMonths(String(num(deal.installment_months) || 6));
    setInterest(String(num(deal.interest_rate) || 0));
    setInstallmentStart(String(deal.installment_start_date ?? deal.due_date ?? todayInput()).slice(0, 10));
    setDueDate(String(deal.due_date ?? "").slice(0, 10));
    setCollectOnDelivery(Boolean(deal.collect_on_delivery));
    setError(null);
  }, [
    open,
    deal.payment_terms,
    deal.due_date,
    deal.installment_start_date,
    deal.installment_months,
    deal.interest_rate,
    deal.collect_on_delivery,
  ]);

  const selectedScenario = PAYMENT_TERM_SCENARIOS.find((item) => item.value === scenario);
  const termToAdd =
    scenario === CUSTOM_TERM_VALUE ? customTerm.trim() : (selectedScenario?.label ?? "");
  const canAddTerm =
    termToAdd.length > 0 &&
    !terms.some((term) => term.toLowerCase() === termToAdd.toLowerCase());
  const agreedTerms = parsePaymentTerms(deal.payment_terms);
  const showInstallmentDetails =
    INSTALLMENT_TERM_VALUES.has(scenario) ||
    terms.some((term) => INSTALLMENT_TERM_LABELS.includes(term)) ||
    (scenario === CUSTOM_TERM_VALUE && /installment/i.test(customTerm));

  const installmentBalance = dealOutstanding(deal);
  const installmentMonths = Math.max(1, Math.floor(num(months) || 0));
  const installmentInterestRate = Math.max(0, num(interest) || 0);
  const installmentInterest = round((installmentBalance * installmentInterestRate) / 100);
  const interestPerMonth = round(installmentInterest / installmentMonths);
  const installmentTotal = round(installmentBalance + installmentInterest);
  const installmentMonthly = round(installmentTotal / installmentMonths);

  function addTerm() {
    if (!canAddTerm) return;
    setTerms([...terms, termToAdd]);
    setScenario("");
    setCustomTerm("");
  }

  function removeTerm(index: number) {
    setTerms(terms.filter((_, current) => current !== index));
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      await updateDeal(deal.id, {
        payment_terms: terms.length ? terms.join("\n") : null,
        installment_start_date: showInstallmentDetails ? installmentStart || null : null,
        installment_months: showInstallmentDetails ? installmentMonths : null,
        interest_rate: showInstallmentDetails ? installmentInterestRate : null,
        due_date: dueDate || null,
        collect_on_delivery: collectOnDelivery,
      });
      await syncDealInterest(deal.id);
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
      description="Choose one or more scenarios for how the buyer will settle the balance."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="outline" onClick={onAddInstallment} disabled={saving}>
            <Plus size={15} /> Add installment
          </Button>
          <Button onClick={handleSave} loading={saving}>
            Save terms
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        {agreedTerms.length || deal.collect_on_delivery ? (
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Agreed terms{agreedTerms.length ? ` (${agreedTerms.length})` : ""}
              </p>
              {deal.collect_on_delivery ? (
                <Badge tone="violet">Collect on delivery</Badge>
              ) : null}
            </div>
            {agreedTerms.length ? (
              <ol className="mt-2 space-y-1.5">
                {agreedTerms.map((term, index) => (
                  <li key={`${term}-${index}`} className="flex gap-2 text-sm leading-6 text-stone-700">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[10px] font-semibold text-brand-700">
                      {index + 1}
                    </span>
                    <span>{term}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-1 text-sm leading-6 text-stone-700">
                The balance is collected when delivery is accepted.
              </p>
            )}
          </div>
        ) : null}
        <Field label="Add a payment term" hint="Pick a scenario, or choose Custom term to write your own.">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              value={scenario}
              onChange={(event) => {
                setScenario(event.target.value);
                setCustomTerm("");
              }}
            >
              <option value="">Choose a scenario…</option>
              {PAYMENT_TERM_GROUPS.map((group) => (
                <optgroup key={group} label={group}>
                  {PAYMENT_TERM_SCENARIOS.filter((item) => item.group === group).map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value={CUSTOM_TERM_VALUE}>Custom term…</option>
            </Select>
            <Button type="button" variant="outline" onClick={addTerm} disabled={!canAddTerm}>
              <Plus size={15} /> Add term
            </Button>
          </div>
          {selectedScenario ? (
            <p className="mt-1 text-xs text-stone-500">{selectedScenario.description}</p>
          ) : null}
        </Field>
        {scenario === CUSTOM_TERM_VALUE ? (
          <Field label="Custom term" hint="e.g. 40% down · 30% on delivery · 30% in 45 days">
            <Input
              value={customTerm}
              placeholder="Type the agreed arrangement"
              onChange={(event) => setCustomTerm(event.target.value)}
            />
          </Field>
        ) : null}
        {showInstallmentDetails ? (
          <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-stone-800">Installment details</p>
              <Badge tone="violet">Preview</Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="How many months">
                <Input
                  type="number"
                  min={1}
                  max={120}
                  value={months}
                  onChange={(event) => setMonths(event.target.value)}
                />
              </Field>
              <Field label="Interest (%)" hint="Simple add-on on the current balance.">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={interest}
                  onChange={(event) => setInterest(event.target.value)}
                />
              </Field>
              <Field
                label="Installment starting date"
                hint="First Interest is next month on this day + 1, then every month."
              >
                <Input
                  type="date"
                  value={installmentStart}
                  onChange={(event) => setInstallmentStart(event.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-2 rounded-lg bg-white p-3 text-sm ring-1 ring-brand-100 sm:grid-cols-2">
              <div>
                <p className="text-xs text-stone-500">Financing balance</p>
                <p className="font-semibold text-stone-800">{peso(installmentBalance)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Total interest</p>
                <p className="font-semibold text-stone-800">{peso(installmentInterest)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Interest per month</p>
                <p className="font-semibold text-amber-700">{peso(interestPerMonth)}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500">Monthly payment with interest</p>
                <p className="font-semibold text-brand-700">{peso(installmentMonthly)}</p>
              </div>
            </div>
            <p className="text-xs leading-5 text-stone-500">
              A scheduled task adds each <strong>Interest</strong> row only when its date arrives,
              starting in the month after the installment starting date on day + 1. No future-dated
              Interest is added. Interest increases the balance. Use <strong>Add installment</strong>{" "}
              to record each dated principal payment.
            </p>
          </div>
        ) : null}
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
            Selected terms ({terms.length})
          </p>
          {terms.length ? (
            <ul className="flex flex-wrap gap-2">
              {terms.map((term, index) => (
                <li
                  key={`${term}-${index}`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 ring-1 ring-inset ring-brand-200"
                >
                  <span>{term}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${term}`}
                    onClick={() => removeTerm(index)}
                    className="rounded-full p-0.5 text-brand-600 transition hover:bg-brand-100 hover:text-brand-800"
                  >
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-stone-500">No terms added yet. Add at least one scenario above.</p>
          )}
        </div>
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

const DELIVERY_STEPS = [
  { key: "location", label: "Add location", icon: MapPin },
  { key: "details", label: "Details", icon: Truck },
  { key: "route", label: "Calculate", icon: CheckCircle },
] as const;

function deliveryStepIndex(key: (typeof DELIVERY_STEPS)[number]["key"]) {
  return DELIVERY_STEPS.findIndex((step) => step.key === key);
}

/** Plan or edit one vehicle trip carrying part of the ordered quantity. */
export function DeliveryModal({
  deal,
  delivery,
  replacesDelivery,
  open,
  onClose,
  onSaved,
}: DeliveryModalProps) {
  const controller = useDeliveryDetailsController(deal);
  const { form: details, ready: detailsReady, setCostField, saveDetails } = controller;
  const [stepIndex, setStepIndex] = useState(0);
  const [quantity, setQuantity] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [driverSource, setDriverSource] = useState<"in_house" | "outsource">("in_house");
  const [workerId, setWorkerId] = useState("");
  const [driver, setDriver] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [notes, setNotes] = useState("");
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initializedRef = useRef("");

  const available = dealRemainingDeliveryKg(deal) + num(delivery?.quantity_kg ?? 0);
  const selectedWorker = workers.find((worker) => String(worker.id) === workerId);
  const cycleId = deal.offer?.listing?.stock?.cycle?.id ?? deal.offer?.listing?.stock?.cycle_id;
  const currentStep = DELIVERY_STEPS[stepIndex];

  useEffect(() => {
    if (!open) {
      initializedRef.current = "";
      return;
    }

    const key = `${deal.id}:${delivery?.id ?? "new"}:${replacesDelivery?.id ?? "none"}:${detailsReady}`;
    if (initializedRef.current === key) return;
    initializedRef.current = key;

    const storedKg = detailsReady ? num(details.deliveryKg) : 0;
    const startingKg = delivery
      ? num(delivery.quantity_kg)
      : storedKg > 0
        ? Math.min(storedKg, available)
        : dealRemainingDeliveryKg(deal);
    const startingQuantity = String(startingKg || "");
    setQuantity(startingQuantity);
    if (detailsReady && startingKg > 0) setCostField("deliveryKg", startingQuantity);
    setVehicle(delivery?.vehicle ?? "");
    setDriver(delivery?.driver ?? "");
    setDriverSource("in_house");
    setWorkerId("");
    setDepartureDate(String(delivery?.departure_date ?? "").slice(0, 10));
    setNotes(delivery?.notes ?? "");
    setStepIndex(0);
    setError(null);

    void listWorkers()
      .then(setWorkers)
      .catch(() => setWorkers([]));
  }, [open, deal, delivery, replacesDelivery, detailsReady, details.deliveryKg, available, setCostField]);

  function tripIssue(): string | null {
    const value = num(quantity);
    const driverName =
      driverSource === "in_house" ? (selectedWorker?.name ?? driver.trim()) : driver.trim();
    if (value <= 0) return "Enter a quantity greater than zero.";
    if (value > available + 0.01) return `Only ${available} kg can still be scheduled for this deal.`;
    if (driverSource === "in_house" && !workerId && !driverName) {
      return "Select a worker or enter the driver's name.";
    }
    return null;
  }

  function goToStep(index: number) {
    if (index > stepIndex) return;
    setError(null);
    setStepIndex(index);
  }

  function goNext() {
    if (currentStep.key === "location" && !controller.hasCoordinates) {
      setError("Set both pickup and drop-off locations by search, GPS, or map tap.");
      return;
    }
    if (currentStep.key === "details") {
      if (num(details.deliveryKg) <= 0) {
        setError("Enter a delivery quantity greater than zero.");
        return;
      }
      const issue = tripIssue();
      if (issue) {
        setError(issue);
        return;
      }
    }
    setError(null);
    setStepIndex((index) => Math.min(index + 1, DELIVERY_STEPS.length - 1));
  }

  async function handleSave() {
    if (!controller.hasCoordinates) {
      setStepIndex(deliveryStepIndex("location"));
      setError("Set both pickup and drop-off locations by search, GPS, or map tap.");
      return;
    }
    if (num(details.deliveryKg) <= 0) {
      setStepIndex(deliveryStepIndex("details"));
      setError("Enter a delivery quantity greater than zero.");
      return;
    }
    const issue = tripIssue();
    if (issue) {
      setStepIndex(deliveryStepIndex("details"));
      setError(issue);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const savedDetails = await saveDetails();
      const value = num(quantity);
      const driverName =
        driverSource === "in_house" ? (selectedWorker?.name ?? driver.trim()) : driver.trim();
      const deliveryCostValue =
        savedDetails.feeType === "flat"
          ? num(savedDetails.flatFee)
          : round(num(savedDetails.perKgFee) * value);
      const gasCostValue = num(savedDetails.gasFee);
      const payload = {
        quantity_kg: value,
        vehicle: vehicle.trim() || null,
        driver: driverName || null,
        departure_date: departureDate || null,
        notes: notes.trim() || null,
        replaces_delivery_id: replacesDelivery?.id ?? delivery?.replaces_delivery_id ?? null,
      };

      if (delivery) {
        await updateDealDelivery(delivery.id, payload);
      } else {
        await createDealDelivery({ deal_id: deal.id, ...payload });

        if (cycleId && (deliveryCostValue > 0 || gasCostValue > 0)) {
          const items = [];
          if (deliveryCostValue > 0) {
            items.push({
              category: "Drivers",
              description: driverName
                ? `Delivery cost - ${driverName}${vehicle.trim() ? ` (${vehicle.trim()})` : ""}`
                : "Delivery cost",
              qty: 1,
              unit_price: deliveryCostValue,
              total_amount: Number(deliveryCostValue.toFixed(2)),
              worker_id: driverSource === "in_house" && workerId ? Number(workerId) : null,
              expense_date: departureDate || todayInput(),
            });
          }
          if (gasCostValue > 0) {
            items.push({
              category: "Fuel & Transport",
              description: driverName
                ? `Gas money - ${driverName}${vehicle.trim() ? ` (${vehicle.trim()})` : ""}`
                : "Gas money for delivery",
              qty: 1,
              unit_price: gasCostValue,
              total_amount: Number(gasCostValue.toFixed(2)),
              worker_id: driverSource === "in_house" && workerId ? Number(workerId) : null,
              expense_date: departureDate || todayInput(),
            });
          }

          try {
            await createExpense({
              cycle_id: cycleId,
              stage: "harvest",
              supplier_name: driverSource === "outsource" ? driverName || "Outsourced delivery" : null,
              date: departureDate || todayInput(),
              notes: `Auto-created from deal #${deal.id} delivery`,
              expense_date: departureDate || todayInput(),
              category: items[0]?.category,
              amount: Number(items.reduce((sum, item) => sum + item.total_amount, 0).toFixed(2)),
              worker_id: driverSource === "in_house" && workerId ? Number(workerId) : null,
              items,
            });
          } catch {
            // Delivery was saved; expense auto-creation is best-effort.
          }
        }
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
      size="xl"
      title={delivery ? "Edit delivery trip" : replacesDelivery ? "Schedule another delivery" : "Add delivery trip"}
      description={
        replacesDelivery
          ? `Cover the shortfall from trip #${replacesDelivery.trip_number} with a new vehicle-sized trip.`
          : `Add location → Details → Calculate the route for ${dealQuantity(deal)} kg.`
      }
      footer={
        <>
          {stepIndex > 0 ? (
            <Button
              variant="outline"
              onClick={() => setStepIndex((index) => Math.max(index - 1, 0))}
              disabled={saving}
            >
              <ArrowLeft size={15} /> Back
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          {currentStep.key === "route" ? (
            <Button onClick={() => void handleSave()} loading={saving}>
              <Package size={15} /> {delivery ? "Save trip" : "Add trip"}
            </Button>
          ) : (
            <Button onClick={goNext}>
              Next <ArrowRight size={15} />
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-stone-50/70 p-2">
          {DELIVERY_STEPS.map((item, index) => {
            const Icon = item.icon;
            const active = index === stepIndex;
            const done = index < stepIndex;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => goToStep(index)}
                className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-brand-700 text-white shadow-sm"
                    : done
                      ? "bg-brand-50 text-brand-700"
                      : "text-stone-500 hover:bg-white hover:text-stone-800"
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${
                    active ? "bg-white/20" : done ? "bg-brand-700 text-white" : "bg-stone-200"
                  }`}
                >
                  {done ? "✓" : <Icon size={12} />}
                </span>
                {index + 1}. {item.label}
              </button>
            );
          })}
        </div>

        {error ? <Alert tone="error">{error}</Alert> : null}

        {currentStep.key === "location" ? (
          <div className="space-y-4">
            <DeliveryLocationFields controller={controller} />
            <DeliveryMapPanel controller={controller} />
          </div>
        ) : null}

        {currentStep.key === "details" ? (
          <div className="space-y-4">
            <DeliveryCostFields
              controller={controller}
              onDeliveryKgChange={(value) => {
                setQuantity(value);
                setError(null);
              }}
            />
            <div className="space-y-4 rounded-xl border border-stone-200 bg-white p-3.5">
              <p className="text-xs font-semibold text-stone-700">Trip details</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Vehicle / plate">
                  <Input
                    value={vehicle}
                    placeholder="Truck A · ABC 123"
                    onChange={(event) => setVehicle(event.target.value)}
                  />
                </Field>
                <Field label="Driver source">
                  <Select
                    value={driverSource}
                    onChange={(event) => setDriverSource(event.target.value as "in_house" | "outsource")}
                  >
                    <option value="in_house">In-house worker</option>
                    <option value="outsource">Outsourced</option>
                  </Select>
                </Field>
              </div>

              {driverSource === "in_house" ? (
                workers.length > 0 ? (
                  <Field label="Driver (worker)" hint="Select the worker assigned to this delivery.">
                    <Select value={workerId} onChange={(event) => setWorkerId(event.target.value)}>
                      <option value="">Select worker</option>
                      {workers.map((worker) => (
                        <option key={worker.id} value={worker.id}>
                          {worker.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : (
                  <Field label="Driver name" hint="No workers found. Enter the driver's name.">
                    <Input
                      value={driver}
                      placeholder="Driver name"
                      onChange={(event) => setDriver(event.target.value)}
                    />
                  </Field>
                )
              ) : (
                <Field label="Driver name">
                  <Input
                    value={driver}
                    placeholder="Outsourced driver name"
                    onChange={(event) => setDriver(event.target.value)}
                  />
                </Field>
              )}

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
                Trips can be scheduled separately. Deducted and returned kilograms free up room for a
                replacement trip; total billable quantity cannot exceed the deal quantity.
              </Alert>
            </div>
          </div>
        ) : null}

        {currentStep.key === "route" ? <DeliveryRouteReview controller={controller} /> : null}
      </div>
    </Modal>
  );
}

/** Record arrival, any sira/kulang shortfall, and the buyer's trip result. */
export function DeliveryInspectionModal({
  deal,
  delivery,
  mode,
  open,
  onClose,
  onSaved,
}: DeliveryInspectionModalProps) {
  const returning = mode === "return";
  const [arrivalDate, setArrivalDate] = useState(todayInput());
  const [result, setResult] = useState("passed");
  const [damaged, setDamaged] = useState("");
  const [missing, setMissing] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const damagedKg = num(delivery.damaged_kg);
    const missingKg = num(delivery.missing_kg);
    setArrivalDate(String(delivery.arrival_date ?? todayInput()).slice(0, 10));
    setResult(returning ? "failed" : damagedKg + missingKg > 0 ? "partial" : "passed");
    setDamaged(damagedKg > 0 ? String(damagedKg) : "");
    setMissing(missingKg > 0 ? String(missingKg) : "");
    setReason(delivery.reason ?? delivery.deduction_reason ?? "");
    setError(null);
  }, [open, delivery, returning]);

  const tripQuantity = num(delivery.quantity_kg);
  const damagedValue = num(damaged);
  const missingValue = num(missing);
  const deduction = round(damagedValue + missingValue);
  const partial = !returning && result === "partial";
  const failed = returning || result === "failed";

  // Preview the bill as if this inspection had already been saved.
  const projectedDeal: Deal = {
    ...deal,
    deliveries: (deal.deliveries ?? []).map((trip) =>
      trip.id === delivery.id
        ? {
            ...trip,
            status: returning ? "returned" : "inspected",
            accepted: !failed,
            damaged_kg: partial ? damagedValue : 0,
            missing_kg: partial ? missingValue : 0,
          }
        : trip,
    ),
  };
  const projectedBillable = dealBillableKg(projectedDeal);
  const billReduction = round((dealBillableKg(deal) - projectedBillable) * dealAgreedPrice(deal));
  const shortfall = round(Math.max(0, dealQuantity(deal) - projectedBillable));

  function changeDeduction(kind: "damaged" | "missing", value: string) {
    if (kind === "damaged") {
      setDamaged(value);
    } else {
      setMissing(value);
    }
    if (num(value) > 0 && result === "passed") {
      setResult("partial");
    }
  }

  async function handleSave() {
    if (damagedValue < 0 || missingValue < 0) {
      setError("Deductions cannot be negative.");
      return;
    }
    if (deduction > tripQuantity + 0.01) {
      setError(`Sira and kulang cannot exceed this trip's ${kg(tripQuantity)}.`);
      return;
    }
    if (partial && deduction <= 0) {
      setError("Enter the sira or kulang kilograms found in this trip.");
      return;
    }
    if ((partial || failed) && !reason.trim()) {
      setError(
        returning
          ? "Explain why this trip was returned."
          : partial
            ? "Explain the sira/kulang deduction."
            : "Explain why this trip failed inspection.",
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updateDealDelivery(delivery.id, {
        status: returning ? "returned" : "inspected",
        inspection_status: failed ? "failed" : partial ? "partial" : "passed",
        accepted: !failed,
        arrival_date: arrivalDate || null,
        reason: partial ? null : reason.trim() || null,
        damaged_kg: partial ? damagedValue : 0,
        missing_kg: partial ? missingValue : 0,
        deduction_reason: partial ? reason.trim() || null : null,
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
      title={returning ? "Return this trip" : "Inspect this trip"}
      description={`Trip #${delivery.trip_number} · ${kg(tripQuantity)}${delivery.vehicle ? ` · ${delivery.vehicle}` : ""}`}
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
            ) : partial ? (
              <>
                <CheckCircle size={15} /> Accept with deduction
              </>
            ) : result === "failed" ? (
              <>
                <AlertTriangle size={15} /> Reject trip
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
          <>
            <Field label="Inspection result">
              <Select value={result} onChange={(event) => setResult(event.target.value)}>
                <option value="passed">Passed · accept this trip</option>
                <option value="partial">Accept with sira / kulang deduction</option>
                <option value="failed">Failed · reject this trip</option>
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sira · damaged (kg)" hint="Spoiled or bruised produce.">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={damaged}
                  placeholder="0.00"
                  onChange={(event) => changeDeduction("damaged", event.target.value)}
                />
              </Field>
              <Field label="Kulang · missing (kg)" hint="Quantity that did not arrive.">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={missing}
                  placeholder="0.00"
                  onChange={(event) => changeDeduction("missing", event.target.value)}
                />
              </Field>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-stone-500">Trip quantity</span>
                <span className="font-semibold text-stone-900">{kg(tripQuantity)}</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-stone-500">Sira + kulang</span>
                <span className="font-semibold text-red-700">− {kg(deduction)}</span>
              </div>
              <div className="mt-1 flex justify-between border-t border-stone-200 pt-1.5">
                <span className="text-stone-600">Deal bill after this trip</span>
                <span className="font-semibold text-violet-700">
                  {peso(dealAgreedPrice(deal) * projectedBillable)}
                </span>
              </div>
              {billReduction > 0 ? (
                <p className="mt-1.5 text-violet-700">{peso(billReduction)} less than the current bill.</p>
              ) : null}
              {shortfall > 0.01 && partial ? (
                <p className="mt-1.5 text-amber-700">
                  {kg(shortfall)} of the order is still unaccounted for. Schedule another delivery to
                  restore the original bill.
                </p>
              ) : null}
            </div>
          </>
        )}
        {returning || partial || result === "failed" ? (
          <Field
            label={partial ? "Reason for deduction" : "Reason"}
            required
            hint={partial ? "Describe the sira/kulang found at inspection." : undefined}
          >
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
  const [damaged, setDamaged] = useState("");
  const [missing, setMissing] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setArrivalDate(todayInput());
    setPassed("passed");
    setDamaged("");
    setMissing("");
    setReason("");
    setError(null);
  }, [open]);

  const quantity = dealQuantity(deal);
  const damagedValue = num(damaged);
  const missingValue = num(missing);
  const deduction = round(damagedValue + missingValue);
  const partial = passed === "partial";

  const projectedDeal: Deal = {
    ...deal,
    dealInspections: [
      ...(deal.dealInspections ?? deal.deal_inspections ?? []),
      {
        id: -1,
        deal_id: deal.id,
        accepted: true,
        inspection_status: partial ? "partial" : "passed",
        damaged_kg: partial ? damagedValue : 0,
        missing_kg: partial ? missingValue : 0,
      },
    ],
  };
  const projectedBillable = dealBillableKg(projectedDeal);

  function changeDeduction(kind: "damaged" | "missing", value: string) {
    if (kind === "damaged") {
      setDamaged(value);
    } else {
      setMissing(value);
    }
    if (num(value) > 0 && passed === "passed") {
      setPassed("partial");
    }
  }

  async function handleSave() {
    const accepted = passed !== "failed";
    if (!accepted) {
      onReject?.(arrivalDate || todayInput());
      onClose();

      return;
    }

    if (damagedValue < 0 || missingValue < 0 || deduction > quantity + 0.01) {
      setError(`Sira and kulang cannot exceed this lot's ${kg(quantity)}.`);
      return;
    }
    if (partial && deduction <= 0) {
      setError("Enter the sira or kulang kilograms found in this lot.");
      return;
    }
    if (partial && !reason.trim()) {
      setError("Explain the sira/kulang deduction.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createInspection({
        deal_id: deal.id,
        arrival_date: arrivalDate || null,
        inspection_status: partial ? "partial" : "passed",
        accepted,
        status: "approved",
        damaged_kg: partial ? damagedValue : 0,
        missing_kg: partial ? missingValue : 0,
        deduction_reason: partial ? reason.trim() : null,
        reason: null,
      });
      await updateDeal(deal.id, { status: "inspected" });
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
      title="Confirm goods have been checked"
      description="Confirm the lot arrived at the center in the agreed grade and condition."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {partial ? (
              <>
                <CheckCircle size={15} /> Accept with deduction
              </>
            ) : passed === "passed" ? (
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
            <span className="text-stone-500">Ordered quantity</span>
            <span className="font-semibold text-stone-900">{kg(quantity)}</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-stone-200 pt-1.5">
            <span className="text-stone-600">Bill after inspection</span>
            <span className="font-semibold text-violet-700">
              {peso(dealAgreedPrice(deal) * projectedBillable)}
            </span>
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
              <option value="partial">Accept with sira / kulang deduction</option>
              <option value="failed">Failed · reject goods</option>
            </Select>
          </Field>
        </div>
        {passed !== "failed" ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sira · damaged (kg)">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={damaged}
                  placeholder="0.00"
                  onChange={(event) => changeDeduction("damaged", event.target.value)}
                />
              </Field>
              <Field label="Kulang · missing (kg)">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={missing}
                  placeholder="0.00"
                  onChange={(event) => changeDeduction("missing", event.target.value)}
                />
              </Field>
            </div>
            {partial ? (
              <Field label="Reason for deduction" required>
                <Textarea
                  rows={3}
                  value={reason}
                  placeholder="Describe the damaged or missing harvest"
                  onChange={(event) => setReason(event.target.value)}
                />
              </Field>
            ) : null}
          </>
        ) : null}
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
  const billable = dealBillableKg(deal);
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
  const impact = Math.max(0, (original - revisedValue) * billable);
  const allocatedCost = dealPuhunan(deal);
  const transportCost = dealTransport(deal);
  const breakEven = breakEvenPrice(allocatedCost + transportCost, quantity);
  const netAtRevised =
    revisedValue > 0
      ? trueNetProfit(revisedValue * billable, allocatedCost, transportCost)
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
            <p className="text-[11px] text-stone-500">{billable} kg billable lot</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">New lot value</p>
            <p className="mt-0.5 text-sm font-semibold text-violet-700">
              {action === "lower_price" && revisedValue > 0
                ? peso(revisedValue * billable)
                : peso(original * billable)}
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
          ? "Ask the manager to return the downpayment recorded for this cancelled or returned deal."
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
  const billable = dealBillableKg(deal);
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
  const impact = Math.max(0, (original - revisedValue) * billable);
  const listedPrice = num(deal.offer?.listing?.asking_price_per_kg);
  const allocatedCost = dealPuhunan(deal);
  const transportCost = dealTransport(deal);
  const breakEven = breakEvenPrice(allocatedCost + transportCost, quantity);
  const netAtRevised =
    revisedValue > 0 ? trueNetProfit(revisedValue * billable, allocatedCost, transportCost) : 0;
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
              {listedPrice > 0 ? `${peso(listedPrice * billable)} lot` : "Not set"}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Current deal price</p>
            <p className="mt-0.5 text-sm font-semibold text-stone-900">{peso(original)}/kg</p>
            <p className="text-[11px] text-stone-500">
              {billable} kg billable · {peso(original * billable)}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-stone-400">Discount price</p>
            <p className="mt-0.5 text-sm font-semibold text-violet-700">
              {revisedValue > 0 ? `${peso(revisedValue)}/kg` : "—"}
            </p>
            <p className="text-[11px] text-stone-500">
              {billable} kg billable · {peso(revisedValue * billable)}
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
