import * as Location from "expo-location";
import { ensureLocationPermission } from "./device";
import type { Position, Tracking, TrackingTexts } from "./tracking.types";

export type { Position, Tracking, TrackingMode, TrackingTexts } from "./tracking.types";

export async function stopTracking(): Promise<void> {}

/** Browsers can only share location while the page is open. */
export async function startTracking(onPosition: (p: Position) => void, _texts: TrackingTexts): Promise<Tracking> {
  if (!(await ensureLocationPermission())) return { mode: "off", stop: async () => {} };
  const sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 5_000, distanceInterval: 0 }, (l) =>
    onPosition({
      lat: l.coords.latitude,
      lng: l.coords.longitude,
      accuracyM: l.coords.accuracy ?? undefined,
      speed: l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : undefined,
      heading: l.coords.heading != null && l.coords.heading >= 0 ? l.coords.heading : undefined,
    }),
  );
  return { mode: "foreground", stop: async () => sub.remove() };
}
