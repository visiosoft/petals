import { color, radius, space, type as typeScale, touchTarget, type TypeStyle } from "@petals/tokens";
import type { TextStyle } from "react-native";

/** Colors used by the shared screens. The Partner app also has a dark theme (handoff §1). */
export interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  raised: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  onPrimary: string;
  primarySoft: string;
  errorBg: string;
  errorText: string;
}

export const lightTheme: Theme = {
  dark: false,
  bg: color.bg,
  surface: color.surface,
  raised: color.gray[100],
  text: color.gray[900],
  textMuted: color.gray[700],
  border: color.gray[300],
  primary: color.primary[700],
  onPrimary: "#FFFFFF",
  primarySoft: color.primary[50],
  errorBg: color.error.bg,
  errorText: color.error.ink,
};

export const darkTheme: Theme = {
  dark: true,
  bg: color.dark.bg,
  surface: color.dark.surface,
  raised: color.dark.raised,
  text: color.dark.text,
  textMuted: color.dark.muted,
  border: color.dark.raised,
  primary: color.dark.primary,
  onPrimary: color.dark.bg,
  primarySoft: color.dark.raised,
  errorBg: "#3B1414",
  errorText: "#FCA5A5",
};

export function textStyle(name: TypeStyle): TextStyle {
  const [fontSize, lineHeight, weight] = typeScale[name];
  return { fontSize, lineHeight, fontWeight: String(weight) as TextStyle["fontWeight"] };
}

export { radius, space, touchTarget };
