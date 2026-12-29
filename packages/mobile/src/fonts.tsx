import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type TextStyle } from "react-native";
import { useFonts } from "expo-font";
// Import each weight from its own file so only these five are bundled (the package index would pull in every weight and italic).
import { RobotoSlab_400Regular } from "@expo-google-fonts/roboto-slab/400Regular";
import { RobotoSlab_500Medium } from "@expo-google-fonts/roboto-slab/500Medium";
import { RobotoSlab_600SemiBold } from "@expo-google-fonts/roboto-slab/600SemiBold";
import { RobotoSlab_700Bold } from "@expo-google-fonts/roboto-slab/700Bold";
import { RobotoSlab_800ExtraBold } from "@expo-google-fonts/roboto-slab/800ExtraBold";
import { Poppins_400Regular } from "@expo-google-fonts/poppins/400Regular";
import { Poppins_500Medium } from "@expo-google-fonts/poppins/500Medium";
import { Poppins_600SemiBold } from "@expo-google-fonts/poppins/600SemiBold";
import { Poppins_700Bold } from "@expo-google-fonts/poppins/700Bold";
import { Poppins_800ExtraBold } from "@expo-google-fonts/poppins/800ExtraBold";
import { Rubik_400Regular } from "@expo-google-fonts/rubik/400Regular";
import { Rubik_500Medium } from "@expo-google-fonts/rubik/500Medium";
import { Rubik_600SemiBold } from "@expo-google-fonts/rubik/600SemiBold";
import { Rubik_700Bold } from "@expo-google-fonts/rubik/700Bold";
import { Roboto_400Regular } from "@expo-google-fonts/roboto/400Regular";
import { Roboto_700Bold } from "@expo-google-fonts/roboto/700Bold";

/**
 * The app font: Roboto Slab (the GoWash look).
 * To try another Google font, install its @expo-google-fonts package and change
 * the five names in FAMILY and the imports above — nothing else needs to change.
 */
export const FAMILY = {
  400: "RobotoSlab_400Regular",
  500: "RobotoSlab_500Medium",
  600: "RobotoSlab_600SemiBold",
  700: "RobotoSlab_700Bold",
  800: "RobotoSlab_800ExtraBold",
} as const;

type Weight = keyof typeof FAMILY;

/** The customer website: Poppins for headings and buttons, Rubik for everything else. */
const POPPINS = { 400: "Poppins_400Regular", 500: "Poppins_500Medium", 600: "Poppins_600SemiBold", 700: "Poppins_700Bold", 800: "Poppins_800ExtraBold" } as const;
const RUBIK = { 400: "Rubik_400Regular", 500: "Rubik_500Medium", 600: "Rubik_600SemiBold", 700: "Rubik_700Bold", 800: "Rubik_700Bold" } as const;

/** The website's hero text and buttons. Ask for it with fontFamily "roboto". */
const ROBOTO = { 400: "Roboto_400Regular", 500: "Roboto_400Regular", 600: "Roboto_700Bold", 700: "Roboto_700Bold", 800: "Roboto_700Bold" } as const;

export type FontDesign = "classic" | "site";
let design: FontDesign = "classic";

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
  const w = weightOf(fontWeight);
  // A style asks for the heading font with fontFamily "heading" (see textStyle).
  const site = design === "site";
  let family: string;
  if (flat.fontFamily === "heading") family = site ? POPPINS[w] : FAMILY[w];
  else if (flat.fontFamily === "roboto") family = site ? ROBOTO[w] : FAMILY[w];
  else family = flat.fontFamily ?? (site ? RUBIK[w] : FAMILY[w]);
  return { ...rest, fontFamily: family };
}

export function useAppFonts(which: FontDesign = "classic"): boolean {
  const [loaded, error] = useFonts(
    which === "site"
      ? {
          [POPPINS[400]]: Poppins_400Regular,
          [POPPINS[500]]: Poppins_500Medium,
          [POPPINS[600]]: Poppins_600SemiBold,
          [POPPINS[700]]: Poppins_700Bold,
          [POPPINS[800]]: Poppins_800ExtraBold,
          [RUBIK[400]]: Rubik_400Regular,
          [RUBIK[500]]: Rubik_500Medium,
          [RUBIK[600]]: Rubik_600SemiBold,
          [RUBIK[700]]: Rubik_700Bold,
          [ROBOTO[400]]: Roboto_400Regular,
          [ROBOTO[700]]: Roboto_700Bold,
        }
      : {
          [FAMILY[400]]: RobotoSlab_400Regular,
          [FAMILY[500]]: RobotoSlab_500Medium,
          [FAMILY[600]]: RobotoSlab_600SemiBold,
          [FAMILY[700]]: RobotoSlab_700Bold,
          [FAMILY[800]]: RobotoSlab_800ExtraBold,
        },
  );
  return loaded || !!error; // if loading fails, carry on with the system font
}

/** Shows a plain background until the font is ready, so text never flashes in the wrong font. */
export function FontGate({ children, background, design: which = "classic" }: { children: ReactNode; background: string; design?: FontDesign }) {
  design = which; // set before any text renders
  const ready = useAppFonts(which);
  if (!ready) return <View style={{ flex: 1, backgroundColor: background }} />;
  return <>{children}</>;
}
