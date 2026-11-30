import * as SecureStore from "expo-secure-store";

/** Small key-value store backed by the iOS Keychain / Android Keystore. */
export const secureStorage = {
  get: (key: string) => SecureStore.getItemAsync(key).catch(() => null),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key).catch(() => undefined),
};
