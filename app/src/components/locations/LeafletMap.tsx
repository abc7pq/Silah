"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { MapContainer, TileLayer, Marker, Circle, ZoomControl, useMap, useMapEvents } from "react-leaflet";

export const DEFAULT_CENTER: [number, number] = [24.7136, 46.6753]; // Riyadh

const pin = L.divIcon({
  className: "",
  html: `<svg width="30" height="40" viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 4px rgba(14, 59, 67,.35))"><path d="M15 1C7.3 1 1 7.2 1 14.9 1 25.4 15 39 15 39s14-13.6 14-24.1C29 7.2 22.7 1 15 1z" fill="#0E3B43" stroke="#fff" stroke-width="2"/><circle cx="15" cy="15" r="5.5" fill="#D9A441"/></svg>`,
  iconSize: [30, 40],
  iconAnchor: [15, 39],
});

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    const c = map.getCenter();
    if (Math.abs(c.lat - lat) > 1e-6 || Math.abs(c.lng - lng) > 1e-6) map.setView([lat, lng], Math.max(map.getZoom(), 15));
  }, [lat, lng, map]);
  return null;
}

function ClickPick({ onPick }: { onPick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick?.(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6));
    },
  });
  return null;
}

export default function LeafletMap({
  lat,
  lng,
  radius,
  onPick,
  height = 260,
  zoom = 15,
}: {
  lat: number | null;
  lng: number | null;
  radius?: number;
  onPick?: (lat: number, lng: number) => void;
  height?: number;
  zoom?: number;
}) {
  const has = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
  const center: [number, number] = has ? [lat!, lng!] : DEFAULT_CENTER;
  const handlers = useMemo(
    () => ({
      dragend(e: L.LeafletEvent) {
        const p = (e.target as L.Marker).getLatLng();
        onPick?.(+p.lat.toFixed(6), +p.lng.toFixed(6));
      },
    }),
    [onPick],
  );
  return (
    <div dir="ltr" className="relative z-0 overflow-hidden rounded-xl border border-line" style={{ height }}>
      <MapContainer center={center} zoom={has ? zoom : 11} scrollWheelZoom={false} zoomControl={false} style={{ height: "100%", width: "100%" }} attributionControl>
        <ZoomControl position="topleft" zoomInTitle="تكبير" zoomOutTitle="تصغير" />
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <ClickPick onPick={onPick} />
        {has && (
          <>
            <Recenter lat={lat!} lng={lng!} />
            <Marker position={[lat!, lng!]} title="موقع الفرع" alt="موقع الفرع" icon={pin} draggable={!!onPick} eventHandlers={handlers} />
            {radius ? <Circle center={[lat!, lng!]} radius={radius} pathOptions={{ color: "#D9A441", weight: 2, fillColor: "#D9A441", fillOpacity: 0.15 }} /> : null}
          </>
        )}
      </MapContainer>
      {!has && onPick && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 z-[500] mx-auto w-fit rounded-full bg-navy/85 px-3 py-1 text-xs text-white" dir="rtl">
          اضغط على الخريطة لتحديد الموقع
        </div>
      )}
    </div>
  );
}
