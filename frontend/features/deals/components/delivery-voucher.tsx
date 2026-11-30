"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  Deal,
  DeliveryDetails,
  DeliveryFeeType,
  DeliveryPoint,
  DeliveryRouteMode,
  DeliveryRouteResult,
  GeoapifyPlace,
} from "@/shared/types";
import { useDeliveryDetails } from "@/shared/hooks/use-local-storage";
import { useToast } from "@/shared/providers/toast-provider";
import {
  calculateDeliveryRoute,
  reverseGeoapifyPlace,
  searchGeoapifyPlaces,
} from "@/shared/api/geoapify";
import { createAdjustment, updateAdjustment } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import { DeliveryMap, type DeliveryMapTarget } from "./delivery-map";
import {
  dealQuantity,
  dealRemainingDeliveryKg,
  deliveryCostBreakdown,
  haversineKm,
  isTransportAdjustment,
} from "@/shared/lib/finance";
import { kg, num, peso } from "@/shared/lib/format";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import {
  CheckCircle,
  Clock,
  ExternalLink,
  MapPin,
  Search,
  Truck,
  X,
} from "@/shared/ui/icons";

const ROUTE_MODES: { value: DeliveryRouteMode; label: string }[] = [
  { value: "drive", label: "Car" },
  { value: "light_truck", label: "Light truck" },
  { value: "truck", label: "Truck" },
];

type LocationKind = "pickup" | "dropoff";

function coordinate(value: string): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && value.trim() !== "" ? parsed : null;
}

function coordinateLabel(point: DeliveryPoint): string {
  return `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`;
}

function durationLabel(minutes: number): string {
  return minutes < 1 ? "under 1 min" : `${Math.round(minutes)} min`;
}

function applyDeliveryCost(details: DeliveryDetails): DeliveryDetails {
  return { ...details, transportCost: String(deliveryCostBreakdown(details).total) };
}

function transportReason(details: DeliveryDetails): string {
  const cost = deliveryCostBreakdown(details);
  const fee =
    details.feeType === "flat"
      ? `flat ${peso(cost.deliveryFee)}`
      : `${peso(num(details.perKgFee))}/kg × ${kg(cost.deliveryKg, 2)}`;
  return `[transport] Deliver trips · ${fee} · gas ${peso(cost.gasFee)} · total ${peso(cost.total)}`;
}

function usePlaceSuggestions(text: string, enabled: boolean) {
  const [places, setPlaces] = useState<GeoapifyPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const query = text.trim();
    if (!enabled || query.length < 2) {
      setPlaces([]);
      setLoading(false);
      setError("");
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const results = await searchGeoapifyPlaces(query, controller.signal);
        setPlaces(results);
      } catch (reason: unknown) {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setPlaces([]);
        setError(reason instanceof Error ? reason.message : "Could not search for this location.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [text, enabled]);

  return { places, loading, error };
}

function LocationSearchField({
  label,
  value,
  placeholder,
  places,
  loading,
  error,
  point,
  onChange,
  onSelect,
}: {
  label: string;
  value: string;
  placeholder: string;
  places: GeoapifyPlace[];
  loading: boolean;
  error?: string;
  point: DeliveryPoint | null;
  onChange: (value: string) => void;
  onSelect: (place: GeoapifyPlace) => void;
}) {
  const [open, setOpen] = useState(false);
  const showList = open && value.trim().length >= 2;

  return (
    <Field
      label={label}
      error={error}
      hint={point ? `Selected coordinates: ${coordinateLabel(point)}` : "Search, then select a result from Geoapify."}
    >
      <div className="relative">
        <Search
          size={14}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400"
        />
        <Input
          className="pl-9 pr-9"
          value={value}
          onChange={(event) => {
            setOpen(true);
            onChange(event.target.value);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          placeholder={placeholder}
          autoComplete="off"
          aria-label={label}
        />
        {value ? (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setOpen(false);
              onChange("");
            }}
          >
            <X size={12} />
          </button>
        ) : null}
        {showList ? (
          <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl">
            {loading ? (
              <p className="px-3.5 py-2.5 text-xs text-stone-500">Searching Geoapify…</p>
            ) : null}
            {places.map((place) => (
              <button
                key={place.id}
                type="button"
                className="block w-full border-b border-stone-100 px-3.5 py-2.5 text-left last:border-b-0 hover:bg-brand-50"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setOpen(false);
                  onSelect(place);
                }}
              >
                <span className="block text-sm font-medium text-stone-900">{place.label}</span>
                {place.detail ? (
                  <span className="mt-0.5 block text-[11px] text-stone-500">{place.detail}</span>
                ) : null}
              </button>
            ))}
            {!loading && places.length === 0 && !error ? (
              <p className="px-3.5 py-2.5 text-xs text-stone-500">
                No nearby places found. Try a barangay, city, or complete address.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Field>
  );
}

export interface DeliveryDetailsController {
  form: DeliveryDetails;
  ready: boolean;
  quantity: number;
  remainingKg: number;
  routeMode: DeliveryRouteMode;
  routeError: string;
  calculatingRoute: boolean;
  hasCoordinates: boolean;
  pickupPoint: DeliveryPoint | null;
  dropoffPoint: DeliveryPoint | null;
  route: DeliveryRouteResult | null;
  distance: number | null;
  mapsUrl: string | null;
  cost: ReturnType<typeof deliveryCostBreakdown>;
  setField: <K extends keyof DeliveryDetails>(key: K, value: DeliveryDetails[K]) => void;
  setCostField: <K extends keyof DeliveryDetails>(key: K, value: DeliveryDetails[K]) => void;
  handleLocationText: (kind: LocationKind, text: string) => void;
  handleLocationSelect: (kind: LocationKind, place: GeoapifyPlace) => void;
  handlePointPick: (target: DeliveryMapTarget, point: DeliveryPoint) => Promise<void>;
  handleRouteModeChange: (mode: DeliveryRouteMode) => void;
  calculateRoute: () => Promise<boolean>;
  saveDetails: () => Promise<DeliveryDetails>;
}

export function useDeliveryDetailsController(deal: Deal): DeliveryDetailsController {
  const quantity = dealQuantity(deal);
  const remainingKg = dealRemainingDeliveryKg(deal);
  const defaultDeliveryKg = remainingKg > 0 ? remainingKg : quantity;
  const { value, update, ready } = useDeliveryDetails(deal.id, defaultDeliveryKg);
  const { toast } = useToast();
  const [form, setForm] = useState<DeliveryDetails>({ ...value, enabled: true });
  const [routeMode, setRouteMode] = useState<DeliveryRouteMode>(value.route?.mode ?? "drive");
  const [calculatingRoute, setCalculatingRoute] = useState(false);
  const [routeError, setRouteError] = useState("");
  const transportAdjustment = (deal.adjustments ?? []).find(isTransportAdjustment);

  useEffect(() => {
    if (!ready) return;
    const next: DeliveryDetails = { ...value, enabled: true };
    setForm(next);
    setRouteMode(next.route?.mode ?? "drive");
    setRouteError("");
  }, [ready, value]);

  const pickupLat = coordinate(form.pickupLat);
  const pickupLng = coordinate(form.pickupLng);
  const dropoffLat = coordinate(form.dropoffLat);
  const dropoffLng = coordinate(form.dropoffLng);
  const hasCoordinates =
    pickupLat !== null && pickupLng !== null && dropoffLat !== null && dropoffLng !== null;

  const pickupPoint = useMemo(
    () => (pickupLat !== null && pickupLng !== null ? { lat: pickupLat, lng: pickupLng } : null),
    [pickupLat, pickupLng],
  );
  const dropoffPoint = useMemo(
    () => (dropoffLat !== null && dropoffLng !== null ? { lat: dropoffLat, lng: dropoffLng } : null),
    [dropoffLat, dropoffLng],
  );

  const distance = useMemo(
    () => (pickupPoint && dropoffPoint ? haversineKm(pickupPoint, dropoffPoint) : null),
    [pickupPoint, dropoffPoint],
  );

  const mapsUrl = hasCoordinates
    ? `https://www.google.com/maps/dir/?api=1&origin=${pickupLat},${pickupLng}&destination=${dropoffLat},${dropoffLng}&travelmode=driving`
    : null;

  const cost = deliveryCostBreakdown(form);

  const setField = useCallback(
    <K extends keyof DeliveryDetails>(key: K, next: DeliveryDetails[K]) => {
      const updated = { ...form, [key]: next };
      setForm(updated);
      update(updated);
    },
    [form, update],
  );

  const setCostField = useCallback(
    <K extends keyof DeliveryDetails>(key: K, next: DeliveryDetails[K]) => {
      const updated = applyDeliveryCost({ ...form, [key]: next });
      setForm(updated);
      update(updated);
    },
    [form, update],
  );

  const calculateRouteFor = useCallback(
    async (details: DeliveryDetails, mode: DeliveryRouteMode, quiet = false): Promise<boolean> => {
      const from = coordinate(details.pickupLat);
      const fromLng = coordinate(details.pickupLng);
      const to = coordinate(details.dropoffLat);
      const toLng = coordinate(details.dropoffLng);
      if (from === null || fromLng === null || to === null || toLng === null) {
        const message = "Set both pickup and drop-off locations first by search, GPS, or map tap.";
        setRouteError(message);
        return false;
      }

      setCalculatingRoute(true);
      setRouteError("");
      try {
        const result = await calculateDeliveryRoute({
          from: { lat: from, lng: fromLng },
          to: { lat: to, lng: toLng },
          mode,
        });
        const next = applyDeliveryCost({ ...details, route: result });
        setForm(next);
        update(next);
        if (!quiet) {
          toast({
            title: "Delivery distance calculated",
            description: `${result.distanceKm.toFixed(2)} km by road via Geoapify · about ${durationLabel(result.durationMinutes)}.`,
            variant: "success",
          });
        }
        return true;
      } catch (reason: unknown) {
        const message =
          reason instanceof Error ? reason.message : "Could not calculate the delivery distance.";
        setRouteError(message);
        if (!quiet) {
          toast({
            title: "Could not calculate delivery distance",
            description: message,
            variant: "error",
          });
        }
        return false;
      } finally {
        setCalculatingRoute(false);
      }
    },
    [toast, update],
  );

  const calculateRoute = useCallback(
    () => calculateRouteFor(form, routeMode),
    [calculateRouteFor, form, routeMode],
  );

  const handleLocationText = useCallback(
    (kind: LocationKind, text: string) => {
      const next: DeliveryDetails =
        kind === "pickup"
          ? { ...form, pickupLocation: text, pickupLat: "", pickupLng: "", route: null }
          : { ...form, dropoffLocation: text, dropoffLat: "", dropoffLng: "", route: null };
      setForm(next);
      update(next);
      setRouteError("");
    },
    [form, update],
  );

  const handleLocationSelect = useCallback(
    (kind: LocationKind, place: GeoapifyPlace) => {
      const next: DeliveryDetails =
        kind === "pickup"
          ? {
              ...form,
              pickupLocation: place.label,
              pickupLat: String(place.lat),
              pickupLng: String(place.lng),
              route: null,
            }
          : {
              ...form,
              dropoffLocation: place.label,
              dropoffLat: String(place.lat),
              dropoffLng: String(place.lng),
              route: null,
            };
      setForm(next);
      update(next);
      setRouteError("");
      if (next.pickupLat && next.pickupLng && next.dropoffLat && next.dropoffLng) {
        void calculateRouteFor(next, routeMode, true);
      }
    },
    [calculateRouteFor, form, routeMode, update],
  );

  const handlePointPick = useCallback(
    async (target: DeliveryMapTarget, point: DeliveryPoint) => {
      const placeholder = `Pinned ${target === "pickup" ? "pickup" : "drop-off"} (${point.lat.toFixed(5)}, ${point.lng.toFixed(5)})`;
      const next: DeliveryDetails =
        target === "pickup"
          ? {
              ...form,
              pickupLocation: placeholder,
              pickupLat: String(point.lat),
              pickupLng: String(point.lng),
              route: null,
            }
          : {
              ...form,
              dropoffLocation: placeholder,
              dropoffLat: String(point.lat),
              dropoffLng: String(point.lng),
              route: null,
            };
      setForm(next);
      update(next);
      setRouteError("");

      await calculateRouteFor(next, routeMode, true);

      try {
        const place = await reverseGeoapifyPlace(point);
        setForm((current) => {
          const labelled: DeliveryDetails =
            target === "pickup"
              ? { ...current, pickupLocation: place.label }
              : { ...current, dropoffLocation: place.label };
          update(labelled);
          return labelled;
        });
      } catch {
        // Keep the coordinate label when reverse geocoding is unavailable.
      }
    },
    [calculateRouteFor, form, routeMode, update],
  );

  const handleRouteModeChange = useCallback(
    (mode: DeliveryRouteMode) => {
      setRouteMode(mode);
      const next: DeliveryDetails = { ...form, route: null };
      setForm(next);
      update(next);
      setRouteError("");
      if (hasCoordinates) void calculateRouteFor(next, mode, true);
    },
    [calculateRouteFor, form, hasCoordinates, update],
  );

  const saveDetails = useCallback(async (): Promise<DeliveryDetails> => {
    const saved = applyDeliveryCost({
      ...form,
      enabled: true,
      updatedAt: new Date().toISOString(),
    });
    setForm(saved);
    update(saved);

    try {
      const recordedCost = num(saved.transportCost);
      if (recordedCost > 0) {
        const payload = {
          original_price: 0,
          revised_price: recordedCost,
          reason: transportReason(saved),
        };
        if (transportAdjustment) {
          await updateAdjustment(transportAdjustment.id, payload);
        } else {
          await createAdjustment({ deal_id: deal.id, ...payload });
        }
      } else if (transportAdjustment) {
        await updateAdjustment(transportAdjustment.id, { revised_price: 0 });
      }
    } catch (reason: unknown) {
      toast({
        title: "Route details saved locally",
        description: `The transport adjustment was not synced: ${getErrorMessage(reason)}`,
        variant: "error",
      });
    }

    return saved;
  }, [deal.id, form, toast, transportAdjustment, update]);

  return {
    form,
    ready,
    quantity,
    remainingKg,
    routeMode,
    routeError,
    calculatingRoute,
    hasCoordinates,
    pickupPoint,
    dropoffPoint,
    route: form.route ?? null,
    distance,
    mapsUrl,
    cost,
    setField,
    setCostField,
    handleLocationText,
    handleLocationSelect,
    handlePointPick,
    handleRouteModeChange,
    calculateRoute,
    saveDetails,
  };
}

export function DeliveryLocationFields({
  controller,
}: {
  controller: DeliveryDetailsController;
}) {
  const pickupSearch = usePlaceSuggestions(
    controller.form.pickupLocation,
    !controller.pickupPoint,
  );
  const dropoffSearch = usePlaceSuggestions(
    controller.form.dropoffLocation,
    !controller.dropoffPoint,
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <LocationSearchField
          label="Pickup location"
          value={controller.form.pickupLocation}
          placeholder="Search farm, barangay, or warehouse"
          places={pickupSearch.places}
          loading={pickupSearch.loading}
          error={pickupSearch.error}
          point={controller.pickupPoint}
          onChange={(text) => controller.handleLocationText("pickup", text)}
          onSelect={(place) => controller.handleLocationSelect("pickup", place)}
        />
        <LocationSearchField
          label="Drop-off location"
          value={controller.form.dropoffLocation}
          placeholder="Search buyer warehouse, market, or city"
          places={dropoffSearch.places}
          loading={dropoffSearch.loading}
          error={dropoffSearch.error}
          point={controller.dropoffPoint}
          onChange={(text) => controller.handleLocationText("dropoff", text)}
          onSelect={(place) => controller.handleLocationSelect("dropoff", place)}
        />
      </div>
      <Field label="Routing mode" hint="Geoapify road profile used in the calculate step.">
        <Select
          value={controller.routeMode}
          onChange={(event) =>
            controller.handleRouteModeChange(event.target.value as DeliveryRouteMode)
          }
        >
          {ROUTE_MODES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}

export function DeliveryMapPanel({
  controller,
}: {
  controller: DeliveryDetailsController;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
          <MapPin size={13} className="text-brand-700" /> Geoapify map
        </p>
        <Badge tone={controller.route ? "emerald" : "stone"} dot>
          {controller.route ? "Road route ready" : "Pick points on the map"}
        </Badge>
      </div>
      <DeliveryMap
        pickup={controller.pickupPoint}
        dropoff={controller.dropoffPoint}
        geometry={controller.route?.geometry}
        onPick={(target, point) => void controller.handlePointPick(target, point)}
      />
      {controller.routeError ? (
        <Alert tone="error" title="Geoapify distance unavailable">
          {controller.routeError}
        </Alert>
      ) : null}
    </div>
  );
}

export function DeliveryCostFields({
  controller,
  onDeliveryKgChange,
}: {
  controller: DeliveryDetailsController;
  onDeliveryKgChange?: (value: string) => void;
}) {
  const { deliveryKg, deliveryFee, gasFee, total: transportCost } = controller.cost;

  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
          <Truck size={13} className="text-brand-700" /> Delivery details
        </p>
        <Badge tone="stone" dot>
          {controller.remainingKg > 0
            ? `${kg(controller.remainingKg, 2)} still to deliver`
            : `${kg(controller.quantity, 2)} in this deal`}
        </Badge>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Quantity to deliver (kg)" hint="How many kilograms this trip carries.">
          <Input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={controller.form.deliveryKg}
            onChange={(event) => {
              controller.setCostField("deliveryKg", event.target.value);
              onDeliveryKgChange?.(event.target.value);
            }}
            placeholder="0"
          />
        </Field>
        <Field
          label="Delivery fee type"
          hint="Choose a per-kilogram rate or one flat trip fee."
        >
          <Select
            value={controller.form.feeType}
            onChange={(event) =>
              controller.setCostField("feeType", event.target.value as DeliveryFeeType)
            }
          >
            <option value="per_kg">Per kilogram</option>
            <option value="flat">Flat amount</option>
          </Select>
        </Field>
        <Field
          label={controller.form.feeType === "flat" ? "Flat delivery fee (₱)" : "Delivery fee (₱/kg)"}
          hint={
            controller.form.feeType === "flat"
              ? "Fixed fee for this delivery, before gas."
              : `Multiplied by ${kg(deliveryKg, 2)} for this delivery.`
          }
        >
          <Input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={controller.form.feeType === "flat" ? controller.form.flatFee : controller.form.perKgFee}
            onChange={(event) =>
              controller.setCostField(
                controller.form.feeType === "flat" ? "flatFee" : "perKgFee",
                event.target.value,
              )
            }
            placeholder="0"
          />
        </Field>
        <Field label="Gas fee (₱)" hint="Fuel or fuel allowance added on top of the delivery fee.">
          <Input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={controller.form.gasFee}
            onChange={(event) => controller.setCostField("gasFee", event.target.value)}
            placeholder="0"
          />
        </Field>
      </div>
      <div className="rounded-lg bg-white px-3 py-2 text-xs text-stone-600 ring-1 ring-stone-200">
        {controller.form.feeType === "flat" ? (
          <span>Flat fee {peso(deliveryFee)}</span>
        ) : (
          <span>
            {peso(num(controller.form.perKgFee))}/kg × {kg(deliveryKg, 2)} = {peso(deliveryFee)}
          </span>
        )}
        <span className="mx-2 text-stone-300">+</span>
        <span>Gas {peso(gasFee)}</span>
        <span className="mx-2 text-stone-300">=</span>
        <span className="font-semibold text-stone-900">{peso(transportCost)}</span>
      </div>
    </div>
  );
}

export function DeliveryRouteReview({
  controller,
}: {
  controller: DeliveryDetailsController;
}) {
  const { deliveryKg, perKg: costPerKg, gasFee, total: transportCost } = controller.cost;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-100 bg-brand-50/60 p-3.5">
        <div>
          <p className="text-xs font-semibold text-brand-900">Calculate the delivery route</p>
          <p className="mt-1 text-[11px] leading-5 text-brand-800">
            Geoapify road distance is saved with this trip. Straight-line distance is only a fallback
            preview.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void controller.calculateRoute()}
          loading={controller.calculatingRoute}
          disabled={!controller.hasCoordinates}
        >
          <Truck size={14} /> {controller.route ? "Recalculate distance" : "Calculate distance"}
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl bg-brand-50 p-3.5 ring-1 ring-brand-100">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-700">
            Delivery distance
          </p>
          <p className="mt-1 text-lg font-semibold text-brand-900">
            {controller.calculatingRoute
              ? "Calculating…"
              : controller.route
                ? `${controller.route.distanceKm.toFixed(2)} km`
                : controller.distance === null
                  ? "Select locations"
                  : `${controller.distance.toFixed(2)} km`}
          </p>
          <p className="mt-0.5 text-[11px] text-brand-700/70">
            {controller.route ? (
              <span className="inline-flex items-center gap-1">
                <Clock size={11} /> Geoapify road route · ~{durationLabel(controller.route.durationMinutes)}
              </span>
            ) : (
              "Straight-line estimate · not road distance"
            )}
          </p>
          {controller.route && controller.distance !== null ? (
            <p className="mt-1 text-[10px] text-brand-700/60">
              Straight line: {controller.distance.toFixed(2)} km
            </p>
          ) : null}
        </div>
        <div className="rounded-xl bg-stone-50 p-3.5 ring-1 ring-stone-200">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
            Delivery load
          </p>
          <p className="mt-1 text-lg font-semibold text-stone-900">{kg(deliveryKg, 2)}</p>
          <p className="mt-0.5 text-[11px] text-stone-500">
            {controller.form.feeType === "flat"
              ? "Flat trip fee"
              : `${peso(num(controller.form.perKgFee))}/kg`}
          </p>
        </div>
        <div className="rounded-xl bg-stone-50 p-3.5 ring-1 ring-stone-200">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
            Total delivery cost
          </p>
          <p className="mt-1 text-lg font-semibold text-stone-900">{peso(transportCost)}</p>
          <p className="mt-0.5 text-[11px] text-stone-500">
            {peso(costPerKg)} per kg · gas {peso(gasFee)}
          </p>
        </div>
        <div className="rounded-xl bg-stone-50 p-3.5 ring-1 ring-stone-200">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">Route</p>
          <p className="mt-1 text-sm font-medium text-stone-900">
            {controller.form.pickupLocation || "Pickup"} → {controller.form.dropoffLocation || "Drop-off"}
          </p>
          {controller.mapsUrl ? (
            <a
              href={controller.mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:text-brand-900"
            >
              Open Google Maps <ExternalLink size={11} />
            </a>
          ) : (
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-stone-400">
              <MapPin size={11} /> Select both locations for a link
            </p>
          )}
        </div>
      </div>

      {controller.route ? (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800 ring-1 ring-emerald-100">
          <CheckCircle size={14} /> Road route ready: {controller.route.distanceKm.toFixed(2)} km ·
          about {durationLabel(controller.route.durationMinutes)}
        </div>
      ) : null}
      {controller.routeError ? (
        <Alert tone="error" title="Geoapify distance unavailable">
          {controller.routeError}
        </Alert>
      ) : null}
      <Alert tone="info">
        The kg/fee/gas breakdown stays in this browser; the computed total is saved on the deal as a
        transport adjustment when you add the trip.
      </Alert>
    </div>
  );
}
