import { useEffect, type ReactNode } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { useT } from "../strings";

/** Central Los Angeles, used when nothing else is known. */
export const DEFAULT_CENTER: [number, number] = [34.05, -118.35];

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  /** CSS color for the dot. */
  color: string;
  radius?: number;
  label?: ReactNode;
  onClick?: () => void;
}

/** Rough box around Southern California. A stray GPS fix from far away (a phone abroad, a bad reading) shouldn't zoom the map out to half the planet. */
const inServiceRegion = ([lat, lng]: [number, number]) => lat >= 32.5 && lat <= 35 && lng >= -119.6 && lng <= -116.8;

function FitTo({ points, fit }: { points: [number, number][]; fit: boolean }) {
  const map = useMap();
  const nearby = points.filter(inServiceRegion);
  const key = fit ? nearby.map((p) => p.join(",")).join(";") : "";
  useEffect(() => {
    if (!fit || !nearby.length) return;
    if (nearby.length === 1) map.setView(nearby[0]!, 14);
    else map.fitBounds(nearby, { padding: [24, 24], maxZoom: 14 });
    // Only refit when the set of points changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

/**
 * OpenStreetMap with coloured dots (no image icons, so nothing to bundle).
 *   <MapView points={[{ id, lat, lng, color: "#0F766E", label: "Maria" }]} height={360} />
 */
export function MapView({ points, height = 360, center = DEFAULT_CENTER, zoom = 11, fit = true, line, children }: { points: MapPoint[]; height?: number | string; center?: [number, number]; zoom?: number; fit?: boolean; line?: [number, number][]; children?: ReactNode }) {
  return (
    <div className="map" style={{ height }}>
      <MapContainer center={center} zoom={zoom} scrollWheelZoom style={{ height: "100%", width: "100%" }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {line && line.length > 1 && <Polyline positions={line} pathOptions={{ color: "#0F766E", weight: 3, opacity: 0.7 }} />}
        {points.map((p) => (
          <CircleMarker
            key={p.id}
            center={[p.lat, p.lng]}
            radius={p.radius ?? 8}
            pathOptions={{ color: "#fff", weight: 2, fillColor: p.color, fillOpacity: 1 }}
            eventHandlers={p.onClick ? { click: p.onClick } : undefined}
          >
            {p.label && <Tooltip>{p.label}</Tooltip>}
          </CircleMarker>
        ))}
        <FitTo points={points.map((p) => [p.lat, p.lng] as [number, number])} fit={fit} />
        {children}
      </MapContainer>
    </div>
  );
}

function ClickToPlace({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(Math.round(e.latlng.lat * 1e6) / 1e6, Math.round(e.latlng.lng * 1e6) / 1e6) });
  return null;
}

/** Click the map to set a location (new address forms). */
export function PinPicker({ lat, lng, onChange, height = 260 }: { lat: number | null; lng: number | null; onChange: (lat: number, lng: number) => void; height?: number | string }) {
  const tr = useT();
  const has = lat != null && lng != null;
  return (
    <div className="stack gap8">
      <div className="map" style={{ height }}>
        <MapContainer center={has ? [lat, lng] : DEFAULT_CENTER} zoom={has ? 15 : 11} scrollWheelZoom style={{ height: "100%", width: "100%" }}>
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <ClickToPlace onPick={onChange} />
          <Recenter lat={lat} lng={lng} />
          {has && <CircleMarker center={[lat, lng]} radius={9} pathOptions={{ color: "#fff", weight: 2, fillColor: "#FF6B5B", fillOpacity: 1 }} />}
        </MapContainer>
      </div>
      <span className="hint">{tr("c.mapHint")}</span>
    </div>
  );
}

/**
 * Street and area for a point, from OpenStreetMap's Nominatim. This sends the point to openstreetmap.org
 * (the same service that draws the map). Returns null when nothing is found at that spot.
 */
export async function reverseGeocode(lat: number, lng: number, signal?: AbortSignal): Promise<{ line1: string; area: string } | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en&lat=${lat}&lon=${lng}`;
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) return null;
  const j = (await res.json()) as { name?: string; display_name?: string; address?: Record<string, string> };
  const a = j.address ?? {};
  // US order: house number then street.
  const street = [a.house_number, a.road].filter(Boolean).join(" ");
  const line1 = street || j.name || (j.display_name ?? "").split(",")[0]?.trim() || "";
  const area = a.suburb || a.neighbourhood || a.city_district || a.city || a.town || a.village || a.county || "";
  return line1 || area ? { line1, area } : null;
}

/** Moves the map to a pin that is off screen or when the map is zoomed far out (after a click or "use my location"). */
function Recenter({ lat, lng }: { lat: number | null; lng: number | null }) {
  const map = useMap();
  useEffect(() => {
    if (lat == null || lng == null) return;
    if (map.getZoom() < 14) map.setView([lat, lng], 16);
    else if (!map.getBounds().contains([lat, lng])) map.panTo([lat, lng]);
  }, [lat, lng, map]);
  return null;
}
