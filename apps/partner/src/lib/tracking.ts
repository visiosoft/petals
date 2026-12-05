import { Alert } from "react-native";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { ensureLocationPermission } from "./device";
import type { Position, Tracking, TrackingTexts } from "./tracking.types";

export type { Position, Tracking, TrackingMode, TrackingTexts } from "./tracking.types";

const TASK = "petals-partner-location";
const EVERY_MS = 5_000;

let deliver: ((p: Position) => void) | null = null;

const toPosition = (l: Location.LocationObject): Position => ({
  lat: l.coords.latitude,
  lng: l.coords.longitude,
  accuracyM: l.coords.accuracy ?? undefined,
  speed: l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : undefined,
  heading: l.coords.heading != null && l.coords.heading >= 0 ? l.coords.heading : undefined,
});

// Tasks must be defined when the module loads, so the system can find them when it wakes the app.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  const latest = data?.locations?.at(-1);
  if (!error && latest) deliver?.(toPosition(latest));
});

let declined = false;

/** Asks for "Always" location, explaining why first (required by both app stores). */
async function allowedInBackground(texts: TrackingTexts): Promise<boolean> {
  try {
    const current = await Location.getBackgroundPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain || declined) return false;
    const agreed = await new Promise<boolean>((resolve) => {
      Alert.alert(texts.askTitle, texts.askBody, [
        { text: texts.later, style: "cancel", onPress: () => resolve(false) },
        { text: texts.allow, onPress: () => resolve(true) },
      ], { cancelable: false });
    });
    if (!agreed) {
      declined = true;
      return false;
    }
    return (await Location.requestBackgroundPermissionsAsync()).granted;
  } catch {
    // Expo Go can't do background location; a development or store build can.
    return false;
  }
}

export async function stopTracking(): Promise<void> {
  deliver = null;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
  } catch {
    // Nothing was running.
  }
}

export async function startTracking(onPosition: (p: Position) => void, texts: TrackingTexts): Promise<Tracking> {
  if (!(await ensureLocationPermission())) return { mode: "off", stop: async () => {} };
  if (await allowedInBackground(texts)) {
    try {
      deliver = onPosition;
      await Location.startLocationUpdatesAsync(TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: EVERY_MS,
        distanceInterval: 0,
        pausesUpdatesAutomatically: false,
        activityType: Location.ActivityType.AutomotiveNavigation,
        showsBackgroundLocationIndicator: true,
        foregroundService: { notificationTitle: texts.noticeTitle, notificationBody: texts.noticeBody, notificationColor: "#0F766E" },
      });
      return { mode: "background", stop: stopTracking };
    } catch {
      deliver = null;
    }
  }
  const sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: EVERY_MS, distanceInterval: 0 }, (l) => onPosition(toPosition(l)));
  return { mode: "foreground", stop: async () => sub.remove() };
}
