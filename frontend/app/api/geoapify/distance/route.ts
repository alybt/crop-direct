import type { DeliveryPoint, DeliveryRouteMode, DeliveryRouteResult } from "@/shared/types";

const ROUTE_MODES: readonly DeliveryRouteMode[] = ["drive", "light_truck", "truck"];

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

function isCoordinate(value: unknown): value is { lat: number; lng: number } {
  if (typeof value !== "object" || value === null) return false;
  const coordinate = value as Record<string, unknown>;
  return (
    typeof coordinate.lat === "number" &&
    Number.isFinite(coordinate.lat) &&
    typeof coordinate.lng === "number" &&
    Number.isFinite(coordinate.lng) &&
    Math.abs(coordinate.lat) <= 90 &&
    Math.abs(coordinate.lng) <= 180
  );
}

function parseMode(value: unknown): DeliveryRouteMode {
  return ROUTE_MODES.find((mode) => mode === value) ?? "drive";
}

function geoapifyMessage(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim()) return record.message;
  if (typeof record.error === "string" && record.error.trim()) return record.error;
  return null;
}

function round(value: number): number {
  return Number(value.toFixed(2));
}

function routeGeometry(value: unknown): DeliveryPoint[] | undefined {
  if (!Array.isArray(value)) return undefined;

  const points: DeliveryPoint[] = [];
  for (const line of value) {
    if (!Array.isArray(line)) continue;
    for (const point of line) {
      if (typeof point !== "object" || point === null) continue;
      const record = point as Record<string, unknown>;
      const lat = Number(record.lat);
      const lng = Number(record.lon ?? record.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
      points.push({ lat, lng });
    }
  }

  if (points.length < 2) return undefined;

  const maxPoints = 120;
  const stride = Math.max(1, Math.ceil(points.length / maxPoints));
  const simplified = points.filter((_, index) => index % stride === 0);
  const last = points[points.length - 1];
  if (simplified[simplified.length - 1] !== last) simplified.push(last);
  return simplified;
}

export async function POST(request: Request) {
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) {
    return errorResponse(
      "Geoapify is not configured. Add GEOAPIFY_API_KEY to frontend/.env.local and restart the dev server.",
      503,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid request body.", 400);
  }

  if (typeof body !== "object" || body === null) {
    return errorResponse("Invalid request body.", 400);
  }

  const { from, to, mode } = body as Record<string, unknown>;
  if (!isCoordinate(from) || !isCoordinate(to)) {
    return errorResponse("Valid pickup and drop-off coordinates are required.", 400);
  }

  const routeMode = parseMode(mode);
  const params = new URLSearchParams({
    waypoints: `${from.lat},${from.lng}|${to.lat},${to.lng}`,
    mode: routeMode,
    format: "json",
    units: "metric",
    apiKey,
  });

  try {
    const geoapifyResponse = await fetch(`https://api.geoapify.com/v1/routing?${params}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const payload: unknown = await geoapifyResponse.json().catch(() => null);

    if (!geoapifyResponse.ok) {
      const status =
        geoapifyResponse.status >= 400 && geoapifyResponse.status < 600
          ? geoapifyResponse.status
          : 502;
      return errorResponse(
        geoapifyMessage(payload) ?? "Geoapify could not calculate this delivery route.",
        status,
      );
    }

    const route =
      typeof payload === "object" && payload !== null
        ? ((payload as Record<string, unknown>).results as unknown[] | undefined)?.[0]
        : undefined;
    const routeRecord =
      typeof route === "object" && route !== null ? (route as Record<string, unknown>) : null;
    const distanceMeters = Number(routeRecord?.distance);
    const durationSeconds = Number(routeRecord?.time);

    if (!Number.isFinite(distanceMeters) || !Number.isFinite(durationSeconds)) {
      return errorResponse("Geoapify did not return a usable route.", 502);
    }

    const result: DeliveryRouteResult = {
      provider: "geoapify",
      distanceMeters,
      distanceKm: round(distanceMeters / 1000),
      durationSeconds,
      durationMinutes: round(durationSeconds / 60),
      mode: routeMode,
      calculatedAt: new Date().toISOString(),
      geometry: routeGeometry(routeRecord?.geometry),
    };

    return Response.json(result);
  } catch {
    return errorResponse("Could not reach Geoapify. Please try again.", 502);
  }
}
