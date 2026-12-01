import { color, radius, space, type as typeScale, touchTarget, type TypeStyle } from "@petals/tokens";
import type { TextStyle } from "react-native";

/**
 * Mobile palette: soft violet on a lavender-tinted white (chosen by the owner, Dec 2026).
 * The admin web keeps the Petals teal from @petals/tokens.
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
  bg: "#FAFAFF", // almost white: cards, photos and the violet accents carry the colour
  surface: "#FFFFFF",
  raised: "#F0EEFD",
  text: color.gray[900],
  textMuted: "#4F4D6A",
  border: "#E4E1F5",
  primary: "#6A5AE0", // white text on this is 5.1:1
  primaryAlt: "#8B7CF6",
  onPrimary: "#FFFFFF",
  primarySoft: "#EEEBFD",
  onPrimaryMuted: "#E6E2FF",
  errorBg: color.error.bg,
  errorText: color.error.ink,
  heroFrom: "#DAD5FB",
  heroTo: "#FAFAFF",
  accent: "#FF7A59",
  accentSoft: "#FFEDE6",
};

export const darkTheme: Theme = {
  dark: true,
  bg: "#0E0D1C",
  surface: "#17162A",
  raised: "#211F3A",
  text: "#F4F3FF",
  textMuted: "#B1AED0",
  border: "#2B2948",
  primary: "#B3A8FF", // dark text on this
  primaryAlt: "#8B7CF6",
  onPrimary: "#0E0D1C",
  primarySoft: "#26234A",
  onPrimaryMuted: "#1F1B45",
  errorBg: "#3B1414",
  errorText: "#FCA5A5",
  heroFrom: "#25214A",
  heroTo: "#0E0D1C",
  accent: "#FF9B80",
  accentSoft: "#3A2320",
};

/** Corner sizes for the softer, rounder look (mobile only; the admin keeps its own). */
export const round = { card: 22, sheet: 28, button: 999, chip: 999, input: 16, tile: 20 } as const;

export function textStyle(name: TypeStyle): TextStyle {
  const [fontSize, lineHeight, weight] = typeScale[name];
  return { fontSize, lineHeight, fontWeight: String(weight) as TextStyle["fontWeight"] };
}

export { radius, space, touchTarget };
