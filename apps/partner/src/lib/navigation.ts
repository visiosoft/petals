import { Linking, Platform } from "react-native";
import { secureStorage } from "@petals/mobile";

export type NavApp = "google" | "waze" | "apple";
const KEY = "petals.partner.navApp";

export const NAV_APPS: NavApp[] = Platform.OS === "ios" ? ["google", "waze", "apple"] : ["google", "waze"];

export function navUrl(app: NavApp, lat: number, lng: number): string {
  switch (app) {
    case "google":
      return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
    case "waze":
      return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
    case "apple":
      return `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=d`;
  }
}

/** Opens turn-by-turn directions in the chosen app (universal links fall back to the browser). */
export async function openNavigation(app: NavApp, lat: number, lng: number) {
  await Linking.openURL(navUrl(app, lat, lng));
}

export async function rememberedNavApp(): Promise<NavApp | null> {
  const v = await secureStorage.get(KEY);
  return v === "google" || v === "waze" || v === "apple" ? v : null;
}

export async function rememberNavApp(app: NavApp | null) {
  if (app) await secureStorage.set(KEY, app);
  else await secureStorage.remove(KEY);
}
