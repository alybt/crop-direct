import type { GeoapifyPlace } from "@/shared/types";

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

function isCoordinate(value: unknown): value is { lat: number; lng: number } {
  if (typeof value !== "object" || value === null) return false;
  const point = value as Record<string, unknown>;
  return (
    typeof point.lat === "number" &&
    Number.isFinite(point.lat) &&
    Math.abs(point.lat) <= 90 &&
    typeof point.lng === "number" &&
    Number.isFinite(point.lng) &&
    Math.abs(point.lng) <= 180
  );
}

function firstPlace(payload: unknown, point: { lat: number; lng: number }): GeoapifyPlace {
  const fallback = {
    id: `${point.lat},${point.lng}`,
    label: `Pinned location (${point.lat.toFixed(5)}, ${point.lng.toFixed(5)})`,
    lat: point.lat,
    lng: point.lng,
  };
  if (typeof payload !== "object" || payload === null) return fallback;

  const results = (payload as Record<string, unknown>).results;
  if (!Array.isArray(results) || typeof results[0] !== "object" || results[0] === null) {
    return fallback;
  }

  const record = results[0] as Record<string, unknown>;
  const label =
    typeof record.formatted === "string" && record.formatted.trim() ? record.formatted : fallback.label;
  const detail = [record.name, record.city, record.state]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .map((part) => part.trim())
    .filter((part, index, parts) => parts.indexOf(part) === index)
    .join(", ");

  return {
    id: typeof record.place_id === "string" ? record.place_id : fallback.id,
    label,
    detail: detail || undefined,
    lat: point.lat,
    lng: point.lng,
  };
}

export async function POST(request: Request) {
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) {
    return errorResponse("Geoapify is not configured.", 503);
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

  const { point } = body as Record<string, unknown>;
  if (!isCoordinate(point)) {
    return errorResponse("Valid coordinates are required.", 400);
  }

  const params = new URLSearchParams({
    lat: String(point.lat),
    lon: String(point.lng),
    format: "json",
    limit: "1",
    lang: "en",
    apiKey,
  });

  try {
    const response = await fetch(`https://api.geoapify.com/v1/geocode/reverse?${params}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      return Response.json(firstPlace(null, point));
    }
    const payload: unknown = await response.json().catch(() => null);
    return Response.json(firstPlace(payload, point));
  } catch {
    return Response.json(firstPlace(null, point));
  }
}
