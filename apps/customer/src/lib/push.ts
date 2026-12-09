import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import type { useAuth } from "@petals/mobile";

type Api = Pick<ReturnType<typeof useAuth>["api"], "post">;

/** Push needs a real device and a development/production build (Expo Go and simulators can't). */
function pushSupported() {
  return Device.isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && Platform.OS !== "web";
}

let shown = false;
/** Show notifications that arrive while the app is open. */
export function setupForegroundNotifications() {
  if (shown) return;
  shown = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
  } catch {
    /* not available here */
  }
}

export async function notificationPermission(): Promise<"granted" | "denied" | "undetermined"> {
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? "granted" : p.canAskAgain ? "undetermined" : "denied";
  } catch {
    return "denied";
  }
}

/** Asks for permission (if needed) and registers the token. Returns true when granted. */
export async function enableNotifications(api: Api): Promise<boolean> {
  try {
    const p = await Notifications.requestPermissionsAsync();
    if (!p.granted) return false;
    await registerPushToken(api);
    return true;
  } catch {
    return false;
  }
}

/** Sends the Expo push token to the server when permission is already granted. Fails quietly. */
export async function registerPushToken(api: Api) {
  if (!pushSupported()) return;
  try {
    const p = await Notifications.getPermissionsAsync();
    if (!p.granted) return;
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Petals", importance: Notifications.AndroidImportance.HIGH });
    }
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
    // Android: the Firebase device token (the server sends through Firebase). iPhone: an Expo token.
    const token = Platform.OS === "android" ? (await Notifications.getDevicePushTokenAsync()).data : (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    if (typeof token === "string") await api.post("/v1/me/push-token", { token, platform: Platform.OS === "ios" ? "ios" : "android" });
  } catch {
    // No project id, Expo Go, simulator, offline… skip quietly.
  }
}
