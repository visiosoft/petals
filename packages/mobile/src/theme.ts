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
  bg: "#F3FBF8", // pale mint, so the white cards and teal accents stand out
  surface: "#FFFFFF",
  raised: "#E4F4EE",
  text: "#0F2A26", // deep green-black
  textMuted: "#4F6B65",
  border: "#D8EDE6",
  primary: "#0F766E", // white text on this is above 5:1
  primaryAlt: "#107A70",
  onPrimary: "#FFFFFF",
  primarySoft: "#DDF3EC",
  onPrimaryMuted: "#EFFCF8",
  errorBg: color.error.bg,
  errorText: color.error.ink,
  heroFrom: "#CBEEE2",
  heroTo: "#F3FBF8",
  accent: "#9A6200", // amber dark enough for icons on accentSoft
  accentSoft: "#FFF1C9",
};

export const darkTheme: Theme = {
  dark: true,
  bg: "#0B1413",
  surface: "#16211F",
  raised: "#1E2B29",
  text: "#F4F6F5",
  textMuted: "#A3B1AE",
  border: "#2A3936",
  primary: "#5EEAD4", // dark text on this
  primaryAlt: "#2DD4BF",
  onPrimary: "#0B1413",
  primarySoft: "#173530",
  onPrimaryMuted: "#0F2E29",
  errorBg: "#3B1414",
  errorText: "#FCA5A5",
  heroFrom: "#143029",
  heroTo: "#0B1413",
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
