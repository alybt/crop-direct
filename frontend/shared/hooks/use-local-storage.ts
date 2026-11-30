"use client";

import { useCallback, useEffect, useState } from "react";
import type { DeliveryDetails, DeliveryFeeType } from "@/shared/types";
import { deliveryCostBreakdown } from "@/shared/lib/finance";
import { num } from "@/shared/lib/format";

export function useLocalStorage<T>(
  key: string,
  initialValue: T,
  normalize?: (stored: T) => T,
) {
  const [value, setValue] = useState<T>(initialValue);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored) as T;
        setValue(normalize ? normalize(parsed) : parsed);
      }
    } catch {
      // Ignore malformed local data.
    } finally {
      setReady(true);
    }
  }, [key, normalize]);

  const update = useCallback(
    (next: T | ((current: T) => T)) => {
      setValue((current) => {
        const resolved = typeof next === "function" ? (next as (current: T) => T)(current) : next;
        try {
          window.localStorage.setItem(key, JSON.stringify(resolved));
        } catch {
          // Storage may be unavailable in private mode.
        }
        return resolved;
      });
    },
    [key],
  );

  return { value, update, ready };
}

const emptyDelivery: DeliveryDetails = {
  enabled: false,
  pickupLocation: "",
  dropoffLocation: "",
  pickupLat: "",
  pickupLng: "",
  dropoffLat: "",
  dropoffLng: "",
  deliveryKg: "0",
  feeType: "per_kg",
  perKgFee: "0",
  flatFee: "0",
  gasFee: "0",
  transportCost: "0",
  notes: "",
  updatedAt: "",
  route: null,
};

export function normalizeDeliveryDetails(
  stored: DeliveryDetails | null | undefined,
  defaultDeliveryKg = 0,
): DeliveryDetails {
  const raw = stored && typeof stored === "object" ? stored : ({} as DeliveryDetails);
  const source: DeliveryDetails = { ...emptyDelivery, ...raw };
  const legacyCost = num(raw.transportCost);
  const hasBreakdown = Boolean(
    raw.feeType === "flat" ||
      raw.feeType === "per_kg" ||
      raw.deliveryKg?.trim() ||
      raw.perKgFee?.trim() ||
      raw.flatFee?.trim() ||
      raw.gasFee?.trim(),
  );
  const feeType: DeliveryFeeType =
    raw.feeType === "flat" || raw.feeType === "per_kg"
      ? raw.feeType
      : hasBreakdown
        ? "per_kg"
        : legacyCost > 0
          ? "flat"
          : "per_kg";
  const deliveryKg = raw.deliveryKg?.trim()
    ? raw.deliveryKg
    : defaultDeliveryKg > 0
      ? String(defaultDeliveryKg)
      : "0";
  const perKgFee = raw.perKgFee?.trim() ? raw.perKgFee : "0";
  const flatFee = raw.flatFee?.trim()
    ? raw.flatFee
    : !hasBreakdown && legacyCost > 0
      ? String(legacyCost)
      : "0";
  const gasFee = raw.gasFee?.trim() ? raw.gasFee : "0";

  const normalized: DeliveryDetails = {
    ...source,
    deliveryKg,
    feeType,
    perKgFee,
    flatFee,
    gasFee,
  };

  return { ...normalized, transportCost: String(deliveryCostBreakdown(normalized).total) };
}

export function useDeliveryDetails(dealId: number, defaultDeliveryKg = 0) {
  const normalize = useCallback(
    (stored: DeliveryDetails) => normalizeDeliveryDetails(stored, defaultDeliveryKg),
    [defaultDeliveryKg],
  );

  return useLocalStorage<DeliveryDetails>(
    `cropdirect_delivery_${dealId}`,
    normalizeDeliveryDetails(null, defaultDeliveryKg),
    normalize,
  );
}

export function useAllDeliveryDetails(): DeliveryDetails[] {
  const [items, setItems] = useState<DeliveryDetails[]>([]);

  useEffect(() => {
    const collected: DeliveryDetails[] = [];
    try {
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (!key?.startsWith("cropdirect_delivery_")) continue;
        const raw = window.localStorage.getItem(key);
        if (raw) collected.push(normalizeDeliveryDetails(JSON.parse(raw) as DeliveryDetails));
      }
    } catch {
      // Ignore malformed entries.
    }
    setItems(collected);
  }, []);

  return items;
}
