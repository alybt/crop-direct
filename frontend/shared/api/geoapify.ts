import type { DeliveryRouteMode, DeliveryRouteResult, GeoapifyPlace } from "@/shared/types";

export interface CalculateDeliveryRouteInput {
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  mode?: DeliveryRouteMode;
}

function responseError(payload: unknown, fallback: string): string {
  if (typeof payload === "object" && payload !== null) {
    const error = (payload as Record<string, unknown>).error;
    if (typeof error === "string" && error.trim()) return error;
  }
  return fallback;
}

async function parseJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

export async function searchGeoapifyPlaces(
  text: string,
  signal?: AbortSignal,
): Promise<GeoapifyPlace[]> {
  let response: Response;
  try {
    response = await fetch(`/api/geoapify/autocomplete?text=${encodeURIComponent(text)}`, {
      signal,
      cache: "no-store",
    });
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === "AbortError") throw reason;
    throw new Error("Could not reach the location service.");
  }

  const payload = await parseJson(response);
  if (!response.ok) throw new Error(responseError(payload, "Could not search for this location."));
  return Array.isArray(payload) ? (payload as GeoapifyPlace[]) : [];
}

export async function calculateDeliveryRoute(
  input: CalculateDeliveryRouteInput,
): Promise<DeliveryRouteResult> {
  let response: Response;
  try {
    response = await fetch("/api/geoapify/distance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    throw new Error("Could not reach the distance service.");
  }

  const payload = await parseJson(response);
  if (!response.ok) {
    throw new Error(responseError(payload, "Could not calculate the delivery distance."));
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof (payload as Record<string, unknown>).distanceKm !== "number"
  ) {
    throw new Error("Geoapify returned an unexpected response.");
  }

  return payload as DeliveryRouteResult;
}

export async function reverseGeoapifyPlace(point: {
  lat: number;
  lng: number;
}): Promise<GeoapifyPlace> {
  let response: Response;
  try {
    response = await fetch("/api/geoapify/reverse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ point }),
    });
  } catch {
    throw new Error("Could not reach the location service.");
  }

  const payload = await parseJson(response);
  if (!response.ok) {
    throw new Error(responseError(payload, "Could not resolve this map point."));
  }

  if (typeof payload !== "object" || payload === null) {
    throw new Error("Geoapify returned an unexpected place.");
  }

  return payload as GeoapifyPlace;
}
