import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type TextStyle } from "react-native";
import { useFonts } from "expo-font";
// Import each weight from its own file so only these five are bundled (the package index would pull in every weight and italic).
import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans/400Regular";
import { PlusJakartaSans_500Medium } from "@expo-google-fonts/plus-jakarta-sans/500Medium";
import { PlusJakartaSans_600SemiBold } from "@expo-google-fonts/plus-jakarta-sans/600SemiBold";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans/800ExtraBold";

/**
 * The app font: Plus Jakarta Sans (the font in the Petals design system).
 * To try another Google font, install its @expo-google-fonts package and change
 * the five names in FAMILY and the imports above — nothing else needs to change.
 */
export const FAMILY = {
  400: "PlusJakartaSans_400Regular",
  500: "PlusJakartaSans_500Medium",
  600: "PlusJakartaSans_600SemiBold",
  700: "PlusJakartaSans_700Bold",
  800: "PlusJakartaSans_800ExtraBold",
} as const;

type Weight = keyof typeof FAMILY;

function weightOf(w: TextStyle["fontWeight"] | undefined): Weight {
  switch (String(w ?? "400")) {
    case "500":
      return 500;
    case "600":
      return 600;
    case "700":
    case "bold":
      return 700;
    case "800":
    case "900":
      return 800;
    default:
      return 400;
  }
}

/**
 * Turns `fontWeight: "700"` into the matching font file. React Native needs a
 * different font family per weight, so every text style goes through here.
 */
export function withFont(style: StyleProp<TextStyle>): TextStyle {
  const flat = StyleSheet.flatten(style) ?? {};
  const { fontWeight, ...rest } = flat;
  return { ...rest, fontFamily: flat.fontFamily ?? FAMILY[weightOf(fontWeight)] };
}

export function useAppFonts(): boolean {
  const [loaded, error] = useFonts({
    [FAMILY[400]]: PlusJakartaSans_400Regular,
    [FAMILY[500]]: PlusJakartaSans_500Medium,
    [FAMILY[600]]: PlusJakartaSans_600SemiBold,
    [FAMILY[700]]: PlusJakartaSans_700Bold,
    [FAMILY[800]]: PlusJakartaSans_800ExtraBold,
  });
  return loaded || !!error; // if loading fails, carry on with the system font
}

/** Shows a plain background until the font is ready, so text never flashes in the wrong font. */
export function FontGate({ children, background }: { children: ReactNode; background: string }) {
  const ready = useAppFonts();
  if (!ready) return <View style={{ flex: 1, backgroundColor: background }} />;
  return <>{children}</>;
}
