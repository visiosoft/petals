import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon, T, useTheme, type IconName } from "@petals/mobile";
import { SOS_RED } from "./common";

/** Corner radii used across the partner app. */
export const R = { card: 22, tile: 20, sheet: 28 } as const;

const shadow = { shadowColor: "#0F766E", shadowOffset: { width: 0, height: 5 }, shadowRadius: 16, elevation: 2 } as const;

/** Soft rounded card (radius 22). */
export function Card({ children, style, onPress, accent }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accent?: string }) {
  const theme = useTheme();
  const body = (
    <View style={[{ backgroundColor: theme.surface, borderRadius: R.card, padding: 16, gap: 10, ...shadow, shadowOpacity: theme.dark ? 0 : 0.07, borderWidth: theme.dark ? 1 : 0, borderColor: theme.raised }, accent ? { borderLeftWidth: 4, borderLeftColor: accent } : null, style]}>
      {children}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.92 : 1, transform: [{ scale: pressed ? 0.99 : 1 }] })}>
      {body}
    </Pressable>
  );
}

export type Tone = "primary" | "success" | "warning" | "error" | "info" | "neutral" | "accent";

export function toneColors(theme: ReturnType<typeof useTheme>, tone: Tone): { bg: string; fg: string } {
  const d = theme.dark;
  switch (tone) {
    case "success": return { bg: d ? "#0F2E1C" : "#DCFCE7", fg: d ? "#86EFAC" : "#166534" };
    case "warning": return { bg: d ? "#3A2A0B" : "#FEF3C7", fg: d ? "#FCD34D" : "#92400E" };
    case "error": return { bg: d ? "#3B1414" : "#FEE2E2", fg: d ? "#FCA5A5" : "#991B1B" };
    case "info": return { bg: d ? "#12263F" : "#DBEAFE", fg: d ? "#93C5FD" : "#1E40AF" };
    case "accent": return { bg: theme.accentSoft, fg: theme.accent };
    case "neutral": return { bg: theme.raised, fg: theme.textMuted };
    default: return { bg: theme.primarySoft, fg: theme.primary };
  }
}

/** Round tinted icon (leading icon for rows and tiles). */
export function IconBadge({ name, tone = "primary", size = 40 }: { name: IconName; tone?: Tone; size?: number }) {
  const theme = useTheme();
  const c = toneColors(theme, tone);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2.4, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}>
      <Icon name={name} size={size * 0.5} color={c.fg} />
    </View>
  );
}

/** Status pill with an optional icon. */
export function StatusPill({ label, tone = "neutral", icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const theme = useTheme();
  const c = toneColors(theme, tone);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", minHeight: 28, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999, backgroundColor: c.bg }}>
      {icon ? <Icon name={icon} size={14} color={c.fg} /> : null}
      <T variant="caption" style={{ color: c.fg, fontWeight: "700", flexShrink: 1 }}>{label}</T>
    </View>
  );
}

/** Settings-style row: leading icon, title, subtitle, chevron. Put rows inside a `Card`. */
export function Row({ title, subtitle, right, onPress, icon, tone = "primary", danger }: { title: string; subtitle?: string | null; right?: ReactNode; onPress?: () => void; icon?: IconName; tone?: Tone; danger?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}>
      {icon ? <IconBadge name={icon} tone={danger ? "error" : tone} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyM" style={{ fontWeight: "700", color: danger ? SOS_RED : theme.text }}>{title}</T>
        {subtitle ? <T variant="bodyS" muted>{subtitle}</T> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-forward" size={18} color={theme.textMuted} /> : null)}
    </Pressable>
  );
}

/** Big pill button. `soft` is the quiet version, `dark` is for the offer screen. */
export function PillButton({ label, onPress, icon, tone = "primary", loading, disabled, style }: { label: string; onPress: () => void; icon?: IconName; tone?: "primary" | "soft" | "outline" | "danger" | "dangerSolid"; loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const inactive = disabled || loading;
  const look = {
    primary: { bg: theme.primary, fg: theme.onPrimary, border: "transparent" },
    soft: { bg: theme.primarySoft, fg: theme.primary, border: "transparent" },
    outline: { bg: "transparent", fg: theme.primary, border: theme.primary },
    danger: { bg: "transparent", fg: SOS_RED, border: SOS_RED },
    dangerSolid: { bg: SOS_RED, fg: "#FFFFFF", border: "transparent" },
  }[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, { backgroundColor: look.bg, borderColor: look.border, borderWidth: look.border === "transparent" ? 0 : 1.5, opacity: inactive ? 0.5 : pressed ? 0.88 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={look.fg} /> : icon ? <Icon name={icon} size={20} color={look.fg} /> : null}
      {loading ? null : <T variant="button" style={{ color: look.fg, fontSize: 16, flexShrink: 1, textAlign: "center" }}>{label}</T>}
    </Pressable>
  );
}

/** Sticky bottom action area (rounded top, soft shadow) for the main action of a screen. */
export function StickyBar({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <SafeAreaView edges={["bottom"]} style={[styles.bar, { backgroundColor: theme.surface, shadowOpacity: theme.dark ? 0.4 : 0.1 }]}>
      <View style={{ padding: 16, paddingTop: 14, gap: 10 }}>{children}</View>
    </SafeAreaView>
  );
}

/** Tab screen header: teal, with the title, optional subtitle and right-side actions. */
export function TabHeader({ title, subtitle, right, children }: { title: string; subtitle?: string | null; right?: ReactNode; children?: ReactNode }) {
  return (
    <BrandGradient>
      <SafeAreaView edges={["top"]}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 18, gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              {subtitle ? <T variant="bodyS" numberOfLines={1} style={{ color: ON_HEADER_MUTED }}>{subtitle}</T> : null}
              <T variant="h2" style={{ color: "#FFFFFF", fontWeight: "800" }} numberOfLines={2}>{title}</T>
            </View>
            {right}
          </View>
          {children}
        </View>
      </SafeAreaView>
    </BrandGradient>
  );
}

/** Small icon + big number tile (stats). */
export function StatTile({ icon, label, value, tone = "primary" }: { icon: IconName; label: string; value: string; tone?: Tone }) {
  const theme = useTheme();
  return (
    <View style={[{ flex: 1, minWidth: 96, backgroundColor: theme.surface, borderRadius: R.tile, padding: 14, gap: 8, ...shadow, shadowOpacity: theme.dark ? 0 : 0.07, borderWidth: theme.dark ? 1 : 0, borderColor: theme.raised }]}>
      <IconBadge name={icon} tone={tone} size={36} />
      <View>
        <T variant="h3" style={{ fontWeight: "800" }} numberOfLines={2}>{value}</T>
        <T variant="caption" muted numberOfLines={2}>{label}</T>
      </View>
    </View>
  );
}

/** Round check circle (checklists, review steps). */
export function CheckCircle({ state, size = 28 }: { state: "done" | "skipped" | "open"; size?: number }) {
  const theme = useTheme();
  const done = state === "done";
  const skipped = state === "skipped";
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: done ? theme.primary : skipped ? (theme.dark ? "#3A2A0B" : "#FEF3C7") : "transparent", borderWidth: done ? 0 : 2, borderColor: skipped ? "#F59E0B" : theme.border }}>
      {done ? <Icon name="checkmark" size={size * 0.62} color={theme.onPrimary} /> : skipped ? <Icon name="remove" size={size * 0.62} color="#F59E0B" /> : null}
    </View>
  );
}

/** The teal header every main screen starts with (deep teal in both modes, so white text always works). */
export function BrandGradient({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <LinearGradient colors={theme.dark ? ["#143029", "#10201D"] : ["#0F766E", "#115E59"]} style={[{ borderBottomLeftRadius: R.sheet, borderBottomRightRadius: R.sheet, overflow: "hidden" }, style]}>
      {children}
    </LinearGradient>
  );
}

/** Text colour for secondary lines on the teal header. */
export const ON_HEADER_MUTED = "#C5E8DE";

/** Round translucent button on the teal header. */
export function HeaderButton({ icon, label, onPress, badge }: { icon: IconName; label: string; onPress: () => void; badge?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={({ pressed }) => [styles.headerButton, { opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={21} color="#FFFFFF" />
      {badge ? <View style={styles.headerDot} /> : null}
    </Pressable>
  );
}

/** How far a `SummaryCard` rides up over the header; give the header this much extra bottom padding. */
export const OVERLAP = 38;

/** The white card that overlaps the bottom of a teal header with the screen's key numbers. */
export function SummaryCard({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.summary, { backgroundColor: theme.surface, borderColor: theme.raised, borderWidth: theme.dark ? 1 : 0 }]}>{children}</View>;
}

/** A row of small icon + value + label columns inside a `SummaryCard`. */
export function SummaryStats({ items, divided }: { items: { icon: IconName; label: string; value: string; tint?: string; onPress?: () => void }[]; divided?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[{ flexDirection: "row", gap: 8 }, divided && { borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 12 }]}>
      {items.map((i) => (
        <Pressable key={i.label} accessible accessibilityRole={i.onPress ? "button" : undefined} accessibilityLabel={`${i.label}: ${i.value}`} disabled={!i.onPress} onPress={i.onPress} style={styles.summaryStat}>
          <Icon name={i.icon} size={20} color={i.tint ?? theme.primary} />
          <View style={{ flexShrink: 1 }}>
            <T variant="bodyM" numberOfLines={1} style={{ fontWeight: "800" }}>{i.value}</T>
            <T variant="caption" muted numberOfLines={1}>{i.label}</T>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** Rounded progress bar (value 0..1). */
export function ProgressBar({ value, height = 8, color }: { value: number; height?: number; color?: string }) {
  const theme = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: theme.raised, overflow: "hidden" }}>
      <View style={{ height, width: `${pct * 100}%`, borderRadius: height, backgroundColor: color ?? theme.primary }} />
    </View>
  );
}

/** Section title: bold, with room above. */
export function Heading({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
      <T variant="h4" style={{ flex: 1, fontWeight: "800" }}>{children}</T>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  headerButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.16)" },
  headerDot: { position: "absolute", top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: "#FACC15" },
  summary: { marginTop: -OVERLAP, marginHorizontal: 16, borderRadius: 24, padding: 16, gap: 12, shadowColor: "#0F766E", shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  summaryStat: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 6 },
  pill: { minHeight: 54, borderRadius: 999, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, paddingVertical: 8 },
  bar: { shadowColor: "#14201F", shadowOffset: { width: 0, height: -6 }, shadowRadius: 20, elevation: 12, borderTopLeftRadius: R.sheet, borderTopRightRadius: R.sheet },
});
