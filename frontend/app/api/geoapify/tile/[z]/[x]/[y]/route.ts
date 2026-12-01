function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

function parseTilePart(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ z: string; x: string; y: string }> },
) {
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) {
    return errorResponse("Geoapify is not configured.", 503);
  }

  const { z: rawZ, x: rawX, y: rawY } = await params;
  const z = parseTilePart(rawZ);
  const x = parseTilePart(rawX);
  const y = parseTilePart(rawY);
  if (z === null || x === null || y === null || z > 19) {
    return errorResponse("Invalid map tile coordinates.", 400);
  }

  const max = 2 ** z - 1;
  if (x > max || y > max) {
    return errorResponse("Invalid map tile coordinates.", 400);
  }

  try {
    const tileResponse = await fetch(
      `https://maps.geoapify.com/v1/tile/osm-carto/${z}/${x}/${y}.png?apiKey=${apiKey}`,
      { headers: { Accept: "image/png" } },
    );

    if (!tileResponse.ok) {
      return errorResponse("Geoapify could not load this map tile.", 502);
    }

    return new Response(await tileResponse.arrayBuffer(), {
      headers: {
        "Content-Type": tileResponse.headers.get("content-type") ?? "image/png",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return errorResponse("Could not reach Geoapify.", 502);
  }
}
