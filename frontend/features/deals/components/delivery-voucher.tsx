"use client";

import { useEffect, useMemo, useState } from "react";
import type { Deal, DeliveryDetails } from "@/shared/types";
import { useDeliveryDetails } from "@/shared/hooks/use-local-storage";
import { useToast } from "@/shared/providers/toast-provider";
import { createAdjustment, updateAdjustment } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import { dealQuantity, haversineKm, isTransportAdjustment } from "@/shared/lib/finance";
import { num, peso, round } from "@/shared/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import { CheckCircle, ExternalLink, MapPin, Truck } from "@/shared/ui/icons";

function coordinate(value: string): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && value.trim() !== "" ? parsed : null;
}

export function DeliveryVoucher({ deal, onSaved }: { deal: Deal; onSaved?: () => void }) {
  const { value, update, ready } = useDeliveryDetails(deal.id);
  const { toast } = useToast();
  const [form, setForm] = useState<DeliveryDetails>(value);
  const [saving, setSaving] = useState(false);
  const quantity = dealQuantity(deal);
  const transportAdjustment = (deal.adjustments ?? []).find(isTransportAdjustment);

  useEffect(() => {
    if (ready) setForm(value);
  }, [ready, value]);

  const pickupLat = coordinate(form.pickupLat);
  const pickupLng = coordinate(form.pickupLng);
  const dropoffLat = coordinate(form.dropoffLat);
  const dropoffLng = coordinate(form.dropoffLng);

  const distance = useMemo(() => {
    if (pickupLat === null || pickupLng === null || dropoffLat === null || dropoffLng === null) {
      return null;
    }
    return haversineKm(
      { lat: pickupLat, lng: pickupLng },
      { lat: dropoffLat, lng: dropoffLng },
    );
  }, [pickupLat, pickupLng, dropoffLat, dropoffLng]);

  const mapsUrl =
    pickupLat !== null && pickupLng !== null && dropoffLat !== null && dropoffLng !== null
      ? `https://www.google.com/maps/dir/?api=1&origin=${pickupLat},${pickupLng}&destination=${dropoffLat},${dropoffLng}&travelmode=driving`
      : null;

  const transportCost = num(form.transportCost);
  const costPerKg = quantity > 0 ? round(transportCost / quantity) : 0;

  function set<K extends keyof DeliveryDetails>(key: K, next: DeliveryDetails[K]) {
    setForm((current) => ({ ...current, [key]: next }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const cost = form.enabled ? num(form.transportCost) : 0;
      if (cost > 0) {
        const payload = {
          original_price: 0,
          revised_price: cost,
          reason: "[transport] Delivery voucher transport cost",
        };
        if (transportAdjustment) {
          await updateAdjustment(transportAdjustment.id, payload);
        } else {
          await createAdjustment({ deal_id: deal.id, ...payload });
        }
      } else if (transportAdjustment) {
        await updateAdjustment(transportAdjustment.id, { revised_price: 0 });
      }

      update({ ...form, updatedAt: new Date().toISOString() });
      toast({
        title: "Delivery voucher saved",
        description: "Route details stay in this browser; transport cost is recorded on the deal.",
        variant: "success",
      });
      onSaved?.();
    } catch (reason: unknown) {
      toast({
        title: "Could not save the delivery voucher",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <Truck size={17} className="text-brand-700" /> Delivery voucher
          </CardTitle>
          <p className="mt-1 text-sm text-stone-500">
            Optional pickup and drop-off route with Haversine distance and a Google Maps link.
          </p>
        </div>
        <Badge tone={form.enabled ? "emerald" : "stone"} dot>
          {form.enabled ? "Enabled" : "Optional"}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <Checkbox
          label="Include a delivery voucher for this deal"
          description="Route details stay in this browser because the API has no delivery table."
          checked={form.enabled}
          onChange={(event) => set("enabled", event.target.checked)}
        />

        {form.enabled ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Pickup location">
                <Input
                  value={form.pickupLocation}
                  onChange={(event) => set("pickupLocation", event.target.value)}
                  placeholder="Farm or warehouse"
                />
              </Field>
              <Field label="Drop-off location">
                <Input
                  value={form.dropoffLocation}
                  onChange={(event) => set("dropoffLocation", event.target.value)}
                  placeholder="Buyer warehouse or market"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Pickup latitude">
                  <Input
                    inputMode="decimal"
                    value={form.pickupLat}
                    onChange={(event) => set("pickupLat", event.target.value)}
                    placeholder="7.9286"
                  />
                </Field>
                <Field label="Pickup longitude">
                  <Input
                    inputMode="decimal"
                    value={form.pickupLng}
                    onChange={(event) => set("pickupLng", event.target.value)}
                    placeholder="122.6894"
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Drop-off latitude">
                  <Input
                    inputMode="decimal"
                    value={form.dropoffLat}
                    onChange={(event) => set("dropoffLat", event.target.value)}
                    placeholder="6.9214"
                  />
                </Field>
                <Field label="Drop-off longitude">
                  <Input
                    inputMode="decimal"
                    value={form.dropoffLng}
                    onChange={(event) => set("dropoffLng", event.target.value)}
                    placeholder="122.0790"
                  />
                </Field>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Transport cost (₱)" hint="Recorded on the voucher, not charged by CropDirect.">
                <Input
                  inputMode="decimal"
                  value={form.transportCost}
                  onChange={(event) => set("transportCost", event.target.value)}
                  placeholder="0"
                />
              </Field>
              <Field label="Driver notes" hint="Landmarks, contact person, or handling instructions.">
                <Textarea
                  className="min-h-[42px]"
                  value={form.notes}
                  onChange={(event) => set("notes", event.target.value)}
                  placeholder="Tricycle, 2 sacks, call on arrival"
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-brand-50 p-3.5 ring-1 ring-brand-100">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-700">
                  Straight-line distance
                </p>
                <p className="mt-1 text-lg font-semibold text-brand-900">
                  {distance === null ? "Set coordinates" : `${distance.toFixed(2)} km`}
                </p>
                <p className="mt-0.5 text-[11px] text-brand-700/70">
                  Haversine formula · not road distance
                </p>
              </div>
              <div className="rounded-xl bg-stone-50 p-3.5 ring-1 ring-stone-200">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  Transport cost
                </p>
                <p className="mt-1 text-lg font-semibold text-stone-900">{peso(transportCost)}</p>
                <p className="mt-0.5 text-[11px] text-stone-500">{peso(costPerKg)} per kg</p>
              </div>
              <div className="rounded-xl bg-stone-50 p-3.5 ring-1 ring-stone-200">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  Route
                </p>
                <p className="mt-1 text-sm font-medium text-stone-900">
                  {form.pickupLocation || "Pickup"} → {form.dropoffLocation || "Drop-off"}
                </p>
                {mapsUrl ? (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:text-brand-900"
                  >
                    Open Google Maps <ExternalLink size={11} />
                  </a>
                ) : (
                  <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-stone-400">
                    <MapPin size={11} /> Add coordinates for a link
                  </p>
                )}
              </div>
            </div>

            <Alert tone="info">
              Route details stay in this browser. Transport cost is saved on the deal and deducted
              from True Net Profit.
            </Alert>

            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] text-stone-400">
                {form.updatedAt
                  ? `Last saved ${new Date(form.updatedAt).toLocaleString("en-PH")}`
                  : "Not saved yet"}
              </p>
              <Button size="sm" onClick={handleSave} loading={saving}>
                <CheckCircle size={14} /> Save voucher
              </Button>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
