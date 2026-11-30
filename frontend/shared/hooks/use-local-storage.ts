"use client";

import { useCallback, useEffect, useState } from "react";
import type { DeliveryDetails } from "@/shared/types";

export function useLocalStorage<T>(key: string, initialValue: T) {
  const [value, setValue] = useState<T>(initialValue);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored) setValue(JSON.parse(stored) as T);
    } catch {
      // Ignore malformed local data.
    } finally {
      setReady(true);
    }
  }, [key]);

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
  pickupLocation: "Mango Group Sibugay farm, La Paz, Alicia, Zamboanga Sibugay",
  dropoffLocation: "",
  pickupLat: "7.9286",
  pickupLng: "122.6894",
  dropoffLat: "",
  dropoffLng: "",
  transportCost: "0",
  notes: "",
  updatedAt: "",
  route: null,
};

export function useDeliveryDetails(dealId: number) {
  return useLocalStorage<DeliveryDetails>(`cropdirect_delivery_${dealId}`, emptyDelivery);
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
        if (raw) collected.push(JSON.parse(raw) as DeliveryDetails);
      }
    } catch {
      // Ignore malformed entries.
    }
    setItems(collected);
  }, []);

  return items;
}
