import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import type { useAuth } from "@petals/mobile";

type ApiClient = ReturnType<typeof useAuth>["api"];

export type Point = { lat: number; lng: number; accuracyM?: number };

/** Thrown when the person says no to a permission; screens show a friendly message. */
export class PermissionDenied extends Error {
  code = "permission_denied";
  constructor(public readonly what: "location" | "camera" | "photos") {
    super(`${what} permission denied`);
  }
}

export async function ensureLocationPermission(): Promise<boolean> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Location.requestForegroundPermissionsAsync()).granted;
}

/** Current position (asks for permission once). Throws PermissionDenied. */
export async function currentPoint(): Promise<Point> {
  if (!(await ensureLocationPermission())) throw new PermissionDenied("location");
  try {
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy ?? undefined };
  } catch {
    const last = await Location.getLastKnownPositionAsync();
    if (!last) throw new Error("location_unavailable");
    return { lat: last.coords.latitude, lng: last.coords.longitude, accuracyM: last.coords.accuracy ?? undefined };
  }
}

/** Position if available, never throws (for SOS and going online). */
export async function tryPoint(): Promise<Point | undefined> {
  try {
    return await currentPoint();
  } catch {
    return undefined;
  }
}

export type PhotoSource = "camera" | "library";
export interface PickedPhoto {
  uri: string;
  name: string;
  type: string;
}

/** Takes or picks one photo. Returns null if the person cancels. */
export async function pickPhoto(source: PhotoSource, opts: { front?: boolean } = {}): Promise<PickedPhoto | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: 0.6,
    allowsEditing: false,
    ...(opts.front && { cameraType: ImagePicker.CameraType.front }),
  };
  let result: ImagePicker.ImagePickerResult;
  if (source === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new PermissionDenied("camera");
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) throw new PermissionDenied("photos");
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  if (result.canceled || !result.assets?.[0]) return null;
  const a = result.assets[0];
  const type = a.mimeType ?? "image/jpeg";
  const ext = type.split("/")[1] ?? "jpg";
  return { uri: a.uri, name: a.fileName ?? `photo.${ext}`, type };
}

/** Takes/picks a photo and uploads it. Returns the file key, or null if cancelled. */
export async function captureAndUpload(
  api: ApiClient,
  purpose: "job_photo" | "document" | "issue" | "extra_charge",
  source: PhotoSource,
  opts: { front?: boolean } = {},
): Promise<{ key: string; url: string; localUri: string } | null> {
  const photo = await pickPhoto(source, opts);
  if (!photo) return null;
  const up = await api.upload(photo, purpose, photo.name);
  return { ...up, localUri: photo.uri };
}

/** Last known position without waiting for a fix (photo tagging). */
export async function lastPoint(): Promise<Point | undefined> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return undefined;
    const p = await Location.getLastKnownPositionAsync();
    return p ? { lat: p.coords.latitude, lng: p.coords.longitude } : undefined;
  } catch {
    return undefined;
  }
}
