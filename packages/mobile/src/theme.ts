import { color, radius, space, type as typeScale, touchTarget, type TypeStyle } from "@petals/tokens";
import type { TextStyle } from "react-native";

/**
 * Mobile palette: deep teal on a mint-tinted white with a warm yellow accent (chosen by the owner, Dec 2026),
 * in line with the admin web's teal in @petals/tokens.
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
  bg: "#FAF9F6", // warm cream, so white cards and navy accents stand out
  surface: "#FFFFFF",
  raised: "#EEF0F8",
  text: "#0B1F5B", // deep navy
  textMuted: "#5B6788",
  border: "#E4E7EF",
  primary: "#0B1F5B", // white text on this is above 14:1
  primaryAlt: "#13296D",
  onPrimary: "#FFFFFF",
  primarySoft: "#EEF0F8",
  onPrimaryMuted: "#DDE1EB",
  errorBg: color.error.bg,
  errorText: color.error.ink,
  heroFrom: "#E3E7F4",
  heroTo: "#FAF9F6",
  accent: "#8A5F0A", // gold dark enough for icons on accentSoft
  accentSoft: "#FBEFD3",
};

export const darkTheme: Theme = {
  dark: true,
  bg: "#0B1020",
  surface: "#141B34",
  raised: "#1E2747",
  text: "#F4F5FA",
  textMuted: "#A3AAC4",
  border: "#2A3560",
  primary: "#9DB2F5", // dark text on this
  primaryAlt: "#7F98EE",
  onPrimary: "#0B1020",
  primarySoft: "#1E2747",
  onPrimaryMuted: "#141B34",
  errorBg: "#3B1414",
  errorText: "#FCA5A5",
  heroFrom: "#141B34",
  heroTo: "#0B1020",
  accent: "#FFD666",
  accentSoft: "#3A2F12",
};

/** Corner sizes for the softer, rounder look (mobile only; the admin keeps its own). */
export const round = { card: 22, sheet: 28, button: 999, chip: 999, input: 16, tile: 20 } as const;

export function textStyle(name: TypeStyle): TextStyle {
  const [fontSize, lineHeight, weight] = typeScale[name];
  return { fontSize, lineHeight, fontWeight: String(weight) as TextStyle["fontWeight"] };
}

export { radius, space, touchTarget };
