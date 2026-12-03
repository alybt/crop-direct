"use client";

import { useEffect, useState } from "react";
import { createCycle, updateCycle } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import { cycleCropQuantities } from "@/shared/lib/cycles";
import type { Crop, Cycle } from "@/shared/types";
import { Field, Input, Select } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Pencil, Plus, Trash } from "@/shared/ui/icons";

const CYCLE_DATE_ORDER_ERROR =
  "Planned cycle end date must be on or after the planned cycle start date.";

function localDateInput(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function calendarDay(value: string): number | null {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== value
  ) {
    return null;
  }
  return timestamp / 86_400_000;
}

export function CycleFormModal({
  open,
  onClose,
  crops,
  initialCropId,
  managerId,
  branchId,
  cycle = null,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  crops: Crop[];
  initialCropId: number | null;
  managerId: number;
  branchId?: number;
  cycle?: Cycle | null;
  onSaved: (cycle: Cycle) => void;
}) {
  const [cropRows, setCropRows] = useState<
    Array<{ cropId: string; quantity: string }>
  >([]);
  const [totalPuhunan, setTotalPuhunan] = useState("");
  const [startingDate, setStartingDate] = useState(localDateInput);
  const [endDate, setEndDate] = useState("");
  const [endDateCleared, setEndDateCleared] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const cycleRows = cycle ? cycleCropQuantities(cycle) : [];
    setCropRows(
      cycleRows.length
        ? cycleRows.map((row) => ({
            cropId: String(row.cropId),
            quantity: row.quantity === null ? "" : String(row.quantity),
          }))
        : [
            {
              cropId: initialCropId
                ? String(initialCropId)
                : crops[0]
                  ? String(crops[0].id)
                  : "",
              quantity: "",
            },
          ],
    );
    setTotalPuhunan(
      cycle?.total_puhunan == null ? "" : String(cycle.total_puhunan),
    );
    setStartingDate(
      (cycle?.starting_date ?? cycle?.date_from)?.slice(0, 10) ??
        localDateInput(),
    );
    setEndDate((cycle?.end_date ?? cycle?.date_to)?.slice(0, 10) ?? "");
    setEndDateCleared(false);
    setError(null);
    // Reset when the form opens; crop list updates should not discard edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCropId, cycle?.id]);

  const startDay = calendarDay(startingDate);
  const crop = crops.find((item) => String(item.id) === cropRows[0]?.cropId);
  const maturityDays = crop?.agronomy_profile?.days_to_maturity ?? crop?.agronomyProfile?.days_to_maturity;
  const estimatedEnd = branchId && !cycle && startDay !== null && maturityDays && maturityDays > 0
    ? new Date((startDay + maturityDays - 1) * 86_400_000).toISOString().slice(0, 10)
    : "";
  const plannedEnd = endDate || (!endDateCleared ? estimatedEnd : "");
  const endDay = calendarDay(plannedEnd);
  const datesReversed =
    startDay !== null && endDay !== null && endDay < startDay;
  const lengthDays =
    startDay !== null && endDay !== null && !datesReversed
      ? endDay - startDay + 1
      : null;
  const cropIds = cropRows.map((row) => row.cropId);
  const cropsValid =
    cropIds.length > 0 &&
    (!branchId || cropIds.length === 1) &&
    new Set(cropIds).size === cropIds.length &&
    cropIds.every((id) => crops.some((crop) => String(crop.id) === id));
  const quantitiesValid = cropRows.every(({ quantity }) => {
    const value = Number(quantity);
    return Number.isSafeInteger(value) && value >= 0;
  });
  const puhunanValid =
    Number.isFinite(Number(totalPuhunan)) && Number(totalPuhunan) >= 0;
  const canSubmit =
    lengthDays !== null && cropsValid && quantitiesValid && puhunanValid;
  const endDateError =
    datesReversed || endDateCleared
      ? CYCLE_DATE_ORDER_ERROR
      : endDate && endDay === null
        ? "Enter a valid planned cycle end date."
        : undefined;

  function changeStartDate(value: string) {
    const day = calendarDay(value);
    setStartingDate(value);
    if (day !== null && endDay !== null && endDay < day) {
      setEndDate("");
      setEndDateCleared(true);
    }
  }

  function updateCropRow(
    index: number,
    patch: { cropId?: string; quantity?: string },
  ) {
    setCropRows((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !canSubmit || !event.currentTarget.reportValidity()) return;
    setSaving(true);
    setError(null);

    const cropRowsPayload = cropRows.map((row) => ({
      crop_id: Number(row.cropId),
      quantity: row.quantity ? Number(row.quantity) : null,
    }));
    const totalQuantity = cropRowsPayload.reduce(
      (total, row) => total + (row.quantity ?? 0),
      0,
    );

    try {
      const payload = {
        crop_id: cropRowsPayload[0].crop_id,
        tree_count: totalQuantity > 0 ? totalQuantity : null,
        crops: cropRowsPayload,
        total_puhunan: totalPuhunan === "" ? null : Number(totalPuhunan),
        starting_date: startingDate,
        end_date: plannedEnd,
      };
      const savedCycle = cycle
        ? await updateCycle(cycle.id, payload)
        : await createCycle({
            ...payload,
            farmer_id: managerId,
            branch_id: branchId,
            status: "planning",
          });
      onSaved(savedCycle);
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
      title={cycle ? "Edit production cycle" : "New production cycle"}
      description={
        cycle
          ? "Update the crops, plant counts, puhunan, or planned dates for this cycle."
          : "Group one or more crops under a single cycle; each keeps its own tree/plant count."
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="cycle-form"
            loading={saving}
            disabled={!canSubmit}
          >
            {cycle ? (
              <>
                <Pencil size={14} /> Save changes
              </>
            ) : (
              "Create cycle"
            )}
          </Button>
        </>
      }
    >
      <form id="cycle-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field
          label="Crops in this cycle"
          required
          hint="Pick one or more crops, then set each tree/plant count."
        >
          <div className="space-y-2">
            {cropRows.map((row, index) => (
              <div
                key={index}
                className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_120px_auto] sm:items-end"
              >
                <Select
                  required
                  value={row.cropId}
                  onChange={(event) =>
                    updateCropRow(index, { cropId: event.target.value })
                  }
                  aria-label={`Crop ${index + 1}`}
                >
                  <option value="">Select a crop</option>
                  {crops.map((crop) => (
                    <option
                      key={crop.id}
                      value={crop.id}
                      disabled={cropRows.some(
                        (other, otherIndex) =>
                          otherIndex !== index &&
                          other.cropId === String(crop.id),
                      )}
                    >
                      {crop.crop_name}
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  min="0"
                  value={row.quantity}
                  onChange={(event) =>
                    updateCropRow(index, { quantity: event.target.value })
                  }
                  placeholder="Quantity"
                  aria-label={`Quantity for crop ${index + 1}`}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setCropRows((rows) =>
                      rows.filter((_, rowIndex) => rowIndex !== index),
                    )
                  }
                  disabled={cropRows.length === 1}
                  aria-label={`Remove crop ${index + 1}`}
                >
                  <Trash size={14} />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setCropRows((rows) => [...rows, { cropId: "", quantity: "" }])
              }
              disabled={cropRows.length >= crops.length}
            >
              <Plus size={14} /> Add another crop
            </Button>
          </div>
        </Field>
        <Field
          label="Starting puhunan (₱)"
          hint="Optional — expenses will override."
        >
          <Input
            type="number"
            min="0"
            step="0.01"
            value={totalPuhunan}
            onChange={(event) => setTotalPuhunan(event.target.value)}
            placeholder="30500.00"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Planned cycle start"
            required
            error={
              startingDate && startDay === null
                ? "Enter a valid planned cycle start date."
                : undefined
            }
          >
            <Input
              type="date"
              required
              min="1000-01-01"
              max="9999-12-31"
              aria-label="Planned cycle start"
              value={startingDate}
              onChange={(event) => changeStartDate(event.target.value)}
            />
          </Field>
          <Field label="Planned cycle end" required>
            <Input
              type="date"
              required
              min={startDay === null ? "1000-01-01" : startingDate}
              max="9999-12-31"
              aria-label="Planned cycle end"
              aria-invalid={Boolean(endDateError)}
              aria-describedby={
                endDateError ? "cycle-end-date-error" : undefined
              }
              value={plannedEnd}
              onChange={(event) => {
                setEndDate(event.target.value);
                setEndDateCleared(false);
              }}
            />
            {endDateError ? (
              <p
                id="cycle-end-date-error"
                role="alert"
                className="text-xs font-medium text-red-600"
              >
                {endDateError}
              </p>
            ) : null}
          </Field>
        </div>
        {lengthDays != null ? (
          <p className="text-sm text-stone-500">
            Planned cycle length {lengthDays} days
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
