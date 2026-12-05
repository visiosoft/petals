import type { AppContext } from "../context";
import { distanceKm, etaMinutes, type Point } from "./geo";

export interface Drive {
  etaMin: number;
  distanceKm: number;
}

const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; drive: Drive }>();

/**
 * Driving time and distance. With GOOGLE_MAPS_SERVER_KEY set this asks the Google Routes API
 * (traffic-aware, at most once a minute per trip); otherwise, or if Google can't answer,
 * it's a straight-line estimate.
 */
export async function drivingEstimate(ctx: AppContext, tripKey: string, from: Point, to: Point): Promise<Drive> {
  const km = distanceKm(from, to);
  const estimate = { etaMin: etaMinutes(km), distanceKm: Math.round(km * 10) / 10 };
  const key = ctx.config.googleMapsServerKey;
  if (!key) return estimate;
  const now = ctx.now().getTime();
  const hit = cache.get(tripKey);
  if (hit && now - hit.at < CACHE_MS) return hit.drive;
  let drive = estimate;
  try {
    const at = (p: Point) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
    const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.duration,routes.distanceMeters" },
      body: JSON.stringify({ origin: at(from), destination: at(to), travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE" }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`Routes API answered ${res.status}`);
    const route = ((await res.json()) as { routes?: { duration?: string; distanceMeters?: number }[] }).routes?.[0];
    const seconds = Number.parseInt(route?.duration ?? "", 10);
    if (route && Number.isFinite(seconds)) drive = { etaMin: Math.max(1, Math.round(seconds / 60)), distanceKm: Math.round((route.distanceMeters ?? 0) / 100) / 10 };
  } catch (err) {
    ctx.logger.warn({ err }, "Google Routes request failed; using the straight-line estimate");
  }
  if (cache.size > 500) cache.clear();
  cache.set(tripKey, { at: now, drive });
  return drive;
}
