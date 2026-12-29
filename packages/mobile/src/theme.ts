import { color, radius, space, type as typeScale, touchTarget, type TypeStyle } from "@petals/tokens";
import type { TextStyle } from "react-native";

/**
 * Mobile palette: the GoWash look (blue to aqua gradient, slate text, white cards), chosen by the owner Dec 2026.
 * Change the look of both apps here — screens should use these theme values, not hex codes.
 */
export interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  raised: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  /** Second stop of the primary gradient (banners). */
  primaryAlt: string;
  onPrimary: string;
  /** The main call-to-action buttons. */
  cta: string;
  onCta: string;
  primarySoft: string;
  /** Text/icons on top of a primary-coloured banner, softer than pure white. */
  onPrimaryMuted: string;
  errorBg: string;
  errorText: string;
  /** Soft gradient behind heroes and banners. */
  heroFrom: string;
  heroTo: string;
  /** Warm accent for highlights (offers, notification dots). */
  accent: string;
  accentSoft: string;
}

export const lightTheme: Theme = {
  dark: false,
  bg: "#FFFFFF",
  surface: "#FFFFFF",
  raised: "#F4F7F9", // GoWash light grey panels
  text: "#232A34", // GoWash slate
  textMuted: "#5D6670",
  border: "#E3E8EC",
  primary: "#0088C4", // GoWash blue, a little deeper so white text stays readable
  primaryAlt: "#12B5D5", // gradient end (GoWash blue to aqua)
  onPrimary: "#FFFFFF",
  cta: "#0088C4",
  onCta: "#FFFFFF",
  primarySoft: "#E6F4FB",
  onPrimaryMuted: "#E3F6FB",
  errorBg: color.error.bg,
  errorText: color.error.ink,
  heroFrom: "#D9F1FA",
  heroTo: "#FFFFFF",
  accent: "#0E9EA0", // GoWash aqua, darkened for text on accentSoft
  accentSoft: "#DDF7F7",
};

export const darkTheme: Theme = {
  dark: true,
  bg: "#151B24",
  surface: "#1D2530",
  raised: "#26303D",
  text: "#F2F5F7",
  textMuted: "#A5B0BB",
  border: "#33404F",
  primary: "#4FC3EE", // dark text on this
  primaryAlt: "#2DD4D6",
  onPrimary: "#151B24",
  cta: "#4FC3EE",
  onCta: "#151B24",
  primarySoft: "#26303D",
  onPrimaryMuted: "#1D2530",
  errorBg: "#3B1414",
  errorText: "#FCA5A5",
  heroFrom: "#1D2530",
  heroTo: "#151B24",
  accent: "#FFD666",
  accentSoft: "#3A2F12",
};

/** The customer website: the navy and gold of petalsre.com on cream. The partner app keeps the themes above. */
export const customerTheme: Theme = {
  ...lightTheme,
  bg: "#FDF7E6",
  raised: "#F4EEDC",
  text: "#1C2333",
  textMuted: "#5B6274",
  border: "#E9E2CC",
  primary: "#0B1F5B",
  primaryAlt: "#1B3577",
  primarySoft: "#E8ECF6",
  onPrimaryMuted: "#D5DCF0",
  cta: "#C88A1A",
  onCta: "#0B1F5B",
  heroFrom: "#EEEEEE",
  heroTo: "#FDF7E6",
  accent: "#0B1F5B",
  accentSoft: "#F8EBD0",
};

/** Corner sizes for the softer, rounder look (mobile only; the admin keeps its own). */
export const round = { card: 22, sheet: 28, button: 999, chip: 999, input: 16, tile: 20 } as const;

export function textStyle(name: TypeStyle): TextStyle {
  const [fontSize, lineHeight, weight] = typeScale[name];
  const heading = name === "display" || name === "button" || name.startsWith("h");
  return { fontSize, lineHeight, fontWeight: String(weight) as TextStyle["fontWeight"], ...(heading ? { fontFamily: "heading" } : {}) };
}

export { radius, space, touchTarget };
