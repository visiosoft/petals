export interface Point {
  lat: number;
  lng: number;
}

const R = 6371; // km

/** Great-circle distance in km. */
export function distanceKm(a: Point, b: Point): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Rough city driving time: 25 km/h average incl. traffic, plus 3 minutes to park. */
export function etaMinutes(km: number): number {
  return Math.round((km / 25) * 60 + 3);
}

export function nearestZone<Z extends Point & { radiusKm: number; active: boolean }>(p: Point, zones: Z[]): Z | null {
  let best: Z | null = null;
  let bestD = Infinity;
  for (const z of zones) {
    if (!z.active) continue;
    const d = distanceKm(p, z);
    if (d <= z.radiusKm * 1.5 && d < bestD) {
      best = z;
      bestD = d;
    }
  }
  return best;
}
