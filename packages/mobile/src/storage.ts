import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

/**
 * Small key-value store.
 * - Phones: iOS Keychain / Android Keystore (expo-secure-store).
 * - Web (for quick browser testing only): the browser's localStorage, because
 *   SecureStore doesn't exist there. Not as private — don't treat web as production.
 */
const web = Platform.OS === "web";
const ls = () => (typeof localStorage === "undefined" ? null : localStorage);

export const secureStorage = {
  get: async (key: string): Promise<string | null> => {
    if (web) return ls()?.getItem(key) ?? null;
    return SecureStore.getItemAsync(key).catch(() => null);
  },
  set: async (key: string, value: string): Promise<void> => {
    if (web) return void ls()?.setItem(key, value);
    await SecureStore.setItemAsync(key, value);
  },
  remove: async (key: string): Promise<void> => {
    if (web) return void ls()?.removeItem(key);
    await SecureStore.deleteItemAsync(key).catch(() => undefined);
  },
};
