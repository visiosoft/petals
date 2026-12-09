import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import type { useAuth } from "@petals/mobile";

type ApiClient = ReturnType<typeof useAuth>["api"];

/**
 * Registers an Expo push token with the API when the person allows notifications.
 * Skips quietly on simulators, the web, Expo Go on Android (no remote push there since SDK 53),
 * and builds without an EAS project id. Returns a cleanup for the tap listener.
 */
export async function registerPush(api: ApiClient, onOpenBooking: (bookingId: string) => void): Promise<() => void> {
  const noop = () => {};
  try {
    if (Platform.OS === "web" || !Device.isDevice) return noop;
    if (Platform.OS === "android" && Constants.executionEnvironment === "storeClient") return noop;
    const Notifications = await import("expo-notifications");
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Petals", importance: Notifications.AndroidImportance.HIGH });
    }
    let granted = (await Notifications.getPermissionsAsync()).granted;
    if (!granted) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return noop;
    const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
    const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const bookingId = (r.notification.request.content.data as { bookingId?: unknown } | undefined)?.bookingId;
      if (typeof bookingId === "string") onOpenBooking(bookingId);
    });
    try {
      // Android: the Firebase device token (the server sends through Firebase). iPhone: an Expo token.
      const token = Platform.OS === "android" ? (await Notifications.getDevicePushTokenAsync()).data : (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
      if (typeof token === "string") await api.post("/v1/me/push-token", { token, platform: Platform.OS === "ios" ? "ios" : "android" });
    } catch {
      // No Firebase file in this build (or Expo Go): push isn't available.
    }
    return () => sub.remove();
  } catch {
    return noop;
  }
}
