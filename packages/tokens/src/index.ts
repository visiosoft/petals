/**
 * Design tokens from the Engineering handoff §1.
 * Same names in the React Native theme and the admin web CSS variables.
 */
export const color = {
  primary: { 50: "#F0FDFA", 100: "#CCFBF1", 700: "#0F766E", 800: "#115E59" },
  sand: "#F5E9D3",
  coral: "#FF6B5B", // decoration only
  coralInk: "#B42318", // coral text on light
  bg: "#FAFAF7",
  surface: "#FFFFFF",
  gray: { 900: "#14201F", 800: "#2B3836", 700: "#4B5856", 600: "#6B7775", 400: "#9AA4A2", 300: "#D5DBDA", 200: "#ECEFEE", 100: "#F4F6F5" },
  success: { fg: "#15803D", bg: "#DCFCE7", ink: "#166534" },
  warning: { fg: "#B45309", bg: "#FEF3C7", ink: "#92400E" },
  error: { fg: "#B91C1C", bg: "#FEE2E2", ink: "#991B1B" },
  info: { fg: "#1D4ED8", bg: "#DBEAFE", ink: "#1E40AF" },
  sos: "#DC2626",
  dark: { bg: "#0B1413", surface: "#16211F", raised: "#1E2B29", text: "#F4F6F5", muted: "#A3B1AE", primary: "#5EEAD4" },
} as const;

export const font = {
  sans: "Plus Jakarta Sans",
} as const;

/** [size, lineHeight, weight] */
export const type = {
  display: [40, 48, 800],
  h1: [32, 40, 700],
  h2: [24, 32, 700],
  h3: [20, 28, 700],
  h4: [17, 24, 700],
  bodyL: [17, 26, 400],
  bodyM: [15, 22, 400],
  bodyS: [13, 18, 400],
  caption: [12, 16, 500],
  button: [15, 20, 600],
} as const;

export type TypeStyle = keyof typeof type;

export const space = [4, 8, 12, 16, 20, 24, 32, 48, 64] as const;
export const radius = { input: 12, card: 16, sheet: 24, phone: 36, pill: 999 } as const;
export const shadow = {
  e1: "0 1px 2px rgba(20,32,31,.06)",
  e2: "0 1px 2px rgba(20,32,31,.06), 0 4px 16px rgba(20,32,31,.06)",
  e3: "0 8px 32px rgba(20,32,31,.14)",
} as const;
export const touchTarget = 44;

/** CSS custom properties for the admin web, e.g. var(--color-primary-700). */
export function cssVariables(): string {
  const vars: string[] = [];
  const walk = (prefix: string, value: unknown) => {
    if (typeof value === "string") vars.push(`--${prefix}: ${value};`);
    else if (value && typeof value === "object")
      for (const [k, v] of Object.entries(value)) walk(`${prefix}-${k}`, v);
  };
  walk("color", color);
  for (const [k, v] of Object.entries(radius)) vars.push(`--radius-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(shadow)) vars.push(`--shadow-${k}: ${v};`);
  space.forEach((v, i) => vars.push(`--space-${i}: ${v}px;`));
  vars.push(`--font-sans: "${font.sans}", system-ui, sans-serif;`);
  return `:root{${vars.join("")}}`;
}
