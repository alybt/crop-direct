"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LeafletMouseEvent, Map as LeafletMap, Marker, Polyline } from "leaflet";
import type { DeliveryPoint } from "@/shared/types";
import { Button } from "@/shared/ui/button";
import { MapPin } from "@/shared/ui/icons";

export type DeliveryMapTarget = "pickup" | "dropoff";

function pinIcon(
  leaflet: typeof import("leaflet"),
  label: string,
  background: string,
  active: boolean,
) {
  return leaflet.divIcon({
    className: "",
    html: `<span style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;border:3px solid white;background:${background};color:white;font:700 11px/1 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,0.28);opacity:${active ? 1 : 0.8}">${label}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
  });
}

export function DeliveryMap({
  pickup,
  dropoff,
  geometry,
  onPick,
}: {
  pickup: DeliveryPoint | null;
  dropoff: DeliveryPoint | null;
  geometry?: DeliveryPoint[];
  onPick: (target: DeliveryMapTarget, point: DeliveryPoint) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const pickupMarkerRef = useRef<Marker | null>(null);
  const dropoffMarkerRef = useRef<Marker | null>(null);
  const lineRef = useRef<Polyline | null>(null);
  const onPickRef = useRef(onPick);
  const pickupRef = useRef(pickup);
  const dropoffRef = useRef(dropoff);
  const geometryRef = useRef(geometry);
  const activeRef = useRef<DeliveryMapTarget>("pickup");
  const [active, setActive] = useState<DeliveryMapTarget>("pickup");
  const [gpsLoading, setGpsLoading] = useState<DeliveryMapTarget | null>(null);
  const [gpsError, setGpsError] = useState("");

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  const renderLayers = useCallback(() => {
    const leaflet = leafletRef.current;
    const map = mapRef.current;
    if (!leaflet || !map) return;

    pickupMarkerRef.current?.remove();
    dropoffMarkerRef.current?.remove();
    lineRef.current?.remove();
    pickupMarkerRef.current = null;
    dropoffMarkerRef.current = null;
    lineRef.current = null;

    const currentPickup = pickupRef.current;
    const currentDropoff = dropoffRef.current;

    if (currentPickup) {
      pickupMarkerRef.current = leaflet
        .marker([currentPickup.lat, currentPickup.lng], {
          icon: pinIcon(leaflet, "P", "#dc2626", activeRef.current === "pickup"),
        })
        .bindTooltip("Pickup", { permanent: true, direction: "top", offset: [0, -14] })
        .addTo(map);
    }
    if (currentDropoff) {
      dropoffMarkerRef.current = leaflet
        .marker([currentDropoff.lat, currentDropoff.lng], {
          icon: pinIcon(leaflet, "D", "#059669", activeRef.current === "dropoff"),
        })
        .bindTooltip("Drop-off", { permanent: true, direction: "top", offset: [0, -14] })
        .addTo(map);
    }

    const roadPoints = geometryRef.current?.length && geometryRef.current.length >= 2
      ? geometryRef.current
      : currentPickup && currentDropoff
        ? [currentPickup, currentDropoff]
        : [];
    if (roadPoints.length >= 2) {
      lineRef.current = leaflet
        .polyline(
          roadPoints.map((point) => [point.lat, point.lng] as [number, number]),
          {
            color: "#2563eb",
            weight: 4,
            opacity: 0.85,
            dashArray: geometryRef.current?.length && geometryRef.current.length >= 2 ? undefined : "6 6",
          },
        )
        .addTo(map);
      map.fitBounds(lineRef.current.getBounds(), { padding: [36, 36], maxZoom: 15 });
    } else if (currentPickup) {
      map.setView([currentPickup.lat, currentPickup.lng], 13);
    } else if (currentDropoff) {
      map.setView([currentDropoff.lat, currentDropoff.lng], 13);
    }
  }, []);

  useEffect(() => {
    let disposed = false;

    void (async () => {
      const leaflet = (await import("leaflet")).default;
      if (disposed || !containerRef.current || mapRef.current) return;

      const map = leaflet
        .map(containerRef.current, {
          center: [12.8797, 121.774],
          zoom: 5,
          scrollWheelZoom: true,
        })
        .setView([12.8797, 121.774], 5);

      leaflet
        .tileLayer("/api/geoapify/tile/{z}/{x}/{y}", {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://www.geoapify.com">Geoapify</a>',
        })
        .addTo(map);

      map.on("click", (event: LeafletMouseEvent) => {
        onPickRef.current(activeRef.current, {
          lat: event.latlng.lat,
          lng: event.latlng.lng,
        });
      });

      mapRef.current = map;
      leafletRef.current = leaflet;
      renderLayers();
      window.setTimeout(() => map.invalidateSize(), 0);
    })();

    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
      leafletRef.current = null;
      pickupMarkerRef.current = null;
      dropoffMarkerRef.current = null;
      lineRef.current = null;
    };
  }, [renderLayers]);

  useEffect(() => {
    pickupRef.current = pickup;
    renderLayers();
  }, [pickup, renderLayers]);

  useEffect(() => {
    dropoffRef.current = dropoff;
    renderLayers();
  }, [dropoff, renderLayers]);

  useEffect(() => {
    geometryRef.current = geometry;
    renderLayers();
  }, [geometry, renderLayers]);

  useEffect(() => {
    activeRef.current = active;
    renderLayers();
  }, [active, renderLayers]);

  function handleGps(target: DeliveryMapTarget) {
    setGpsError("");
    if (!navigator.geolocation) {
      setGpsError("GPS is not available in this browser.");
      return;
    }
    setGpsLoading(target);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsLoading(null);
        onPickRef.current(target, {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      (error) => {
        setGpsLoading(null);
        setGpsError(
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. You can still pick a point on the map."
            : "Could not get your GPS location. You can still pick a point on the map.",
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-3.5 py-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
          <MapPin size={13} className="text-brand-700" /> Pick locations on the map
        </p>
        <div className="flex rounded-lg bg-stone-100 p-0.5">
          {(["pickup", "dropoff"] as const).map((target) => (
            <button
              key={target}
              type="button"
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                active === target
                  ? "bg-white text-brand-700 shadow-sm"
                  : "text-stone-500 hover:text-stone-800"
              }`}
              onClick={() => setActive(target)}
            >
              {target === "pickup" ? "Set pickup" : "Set drop-off"}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-100 px-3.5 py-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={gpsLoading === "pickup"}
          onClick={() => handleGps("pickup")}
        >
          <MapPin size={13} /> GPS pickup
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={gpsLoading === "dropoff"}
          onClick={() => handleGps("dropoff")}
        >
          <MapPin size={13} /> GPS drop-off
        </Button>
        {gpsError ? <span className="text-[11px] text-amber-700">{gpsError}</span> : null}
      </div>
      <div
        ref={containerRef}
        className="h-[360px] w-full bg-stone-100"
        role="application"
        aria-label="Delivery location map"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 px-3.5 py-2 text-[11px] text-stone-600">
        <span>Tap the map to set {active === "pickup" ? "pickup" : "drop-off"}.</span>
        <span className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-red-600" /> Pickup
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-600" /> Drop-off
          </span>
        </span>
      </div>
    </div>
  );
}
