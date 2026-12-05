import { Platform } from "react-native";
import Constants from "expo-constants";
import { PROVIDER_GOOGLE } from "react-native-maps";

/** Google Maps on iPhone only when the build has an iOS key (Android always uses Google). */
export const mapProvider = Constants.expoConfig?.extra?.googleMapsOnIos ? PROVIDER_GOOGLE : undefined;

/** An Android build without a Google Maps key crashes when a map opens, so maps are left out of it. Expo Go has its own key. */
export const mapsAvailable = Platform.OS !== "android" || Constants.executionEnvironment === "storeClient" || !!Constants.expoConfig?.extra?.googleMapsOnAndroid;
