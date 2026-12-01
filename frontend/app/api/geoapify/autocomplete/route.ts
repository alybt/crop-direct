import type { GeoapifyPlace } from "@/shared/types";

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

function geoapifyMessage(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim()) return record.message;
  if (typeof record.error === "string" && record.error.trim()) return record.error;
  return null;
}

function placesFrom(payload: unknown): GeoapifyPlace[] {
  if (typeof payload !== "object" || payload === null) return [];
  const results = (payload as Record<string, unknown>).results;
  if (!Array.isArray(results)) return [];

  return results.flatMap((result, index): GeoapifyPlace[] => {
    if (typeof result !== "object" || result === null) return [];
    const record = result as Record<string, unknown>;
    const lat = Number(record.lat);
    const lng = Number(record.lon ?? record.lng);
    const label =
      typeof record.formatted === "string" && record.formatted.trim()
        ? record.formatted
        : typeof record.address_line1 === "string" && record.address_line1.trim()
          ? record.address_line1
          : typeof record.name === "string" && record.name.trim()
            ? record.name
            : "";
    if (!label || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];

    const detail = [record.name, record.city, record.state]
      .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
      .map((part) => part.trim())
      .filter((part, position, parts) => parts.indexOf(part) === position)
      .join(", ");

    return [
      {
        id: typeof record.place_id === "string" ? record.place_id : String(index),
        label,
        detail: detail || undefined,
        lat,
        lng,
      },
    ];
  });
}

export async function GET(request: Request) {
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) {
    return errorResponse(
      "Geoapify is not configured. Add GEOAPIFY_API_KEY to frontend/.env.local and restart the dev server.",
      503,
    );
  }

  const text = new URL(request.url).searchParams.get("text")?.trim() ?? "";
  if (text.length < 2) return Response.json([]);

  const params = new URLSearchParams({
    text,
    format: "json",
    limit: "5",
    lang: "en",
    filter: "countrycode:ph",
    apiKey,
  });

  try {
    const geoapifyResponse = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${params}`, {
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
        geoapifyMessage(payload) ?? "Geoapify could not search for this location.",
        status,
      );
    }

    return Response.json(placesFrom(payload));
  } catch {
    return errorResponse("Could not reach Geoapify. Please try again.", 502);
  }
}
