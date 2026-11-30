import type { DeliveryRouteMode, DeliveryRouteResult } from "@/shared/types";

export interface CalculateDeliveryRouteInput {
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  mode?: DeliveryRouteMode;
}

function responseError(payload: unknown): string {
  if (typeof payload === "object" && payload !== null) {
    const error = (payload as Record<string, unknown>).error;
    if (typeof error === "string" && error.trim()) return error;
  }
  return "Could not calculate the delivery distance.";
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

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(responseError(payload));

  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof (payload as Record<string, unknown>).distanceKm !== "number"
  ) {
    throw new Error("Geoapify returned an unexpected response.");
  }

  return payload as DeliveryRouteResult;
}
