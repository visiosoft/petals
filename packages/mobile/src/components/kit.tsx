import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { STATUS_BADGE, formatAed, type JobStatus } from "@petals/shared";
import { t as shared } from "@petals/i18n";
import { useLocale } from "../locale";
import { radius, textStyle } from "../theme";
import { T, useTheme } from "./ui";

/** White rounded card (radius 16, elevation e2). */
export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const theme = useTheme();
  const body = <View style={[styles.card, { backgroundColor: theme.surface, shadowOpacity: theme.dark ? 0 : 0.06 }, style]}>{children}</View>;
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}>
      {body}
    </Pressable>
  );
}

/** Job status badge: dot + label, colors from the design. */
export function StatusBadge({ status }: { status: JobStatus }) {
  const { locale } = useLocale();
  const c = STATUS_BADGE[status];
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      <View style={[styles.dot, { backgroundColor: c.fg }]} />
      <T variant="caption" style={{ color: c.fg, fontWeight: "600" }}>{shared(locale, `status.${status}` as never)}</T>
    </View>
  );
}

/** Small colored pill for anything that isn't a job status. */
export function Pill({ label, tone = "neutral" }: { label: string; tone?: "neutral" | "success" | "warning" | "error" | "info" | "primary" }) {
  const theme = useTheme();
  const tones = {
    neutral: [theme.raised, theme.text],
    success: ["#DCFCE7", "#166534"],
    warning: ["#FEF3C7", "#92400E"],
    error: ["#FEE2E2", "#991B1B"],
    info: ["#DBEAFE", "#1E40AF"],
    primary: [theme.primarySoft, theme.primary],
  } as const;
  const [bg, fg] = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <T variant="caption" style={{ color: fg, fontWeight: "600" }}>{label}</T>
    </View>
  );
}

/** Selectable chip (time slots, options). Selected = primary border + tint. */
export function Chip({ label, hint, selected, disabled, onPress }: { label: string; hint?: string | null; selected?: boolean; disabled?: boolean; onPress?: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: selected ? theme.primary : theme.border, backgroundColor: selected ? theme.primarySoft : theme.surface, opacity: disabled ? 0.45 : 1 },
      ]}
    >
      <T variant="bodyM" style={{ fontWeight: "600", color: selected ? theme.primary : theme.text }}>{label}</T>
      {hint ? <T variant="caption" style={{ color: selected ? theme.primary : theme.textMuted }}>{hint}</T> : null}
    </Pressable>
  );
}

/** List row: title, optional subtitle, optional right side. */
export function Row({ title, subtitle, right, onPress, icon }: { title: string; subtitle?: string | null; right?: ReactNode; onPress?: () => void; icon?: ReactNode }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1, borderBottomColor: theme.raised }]}>
      {icon}
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyM" style={{ fontWeight: "600" }}>{title}</T>
        {subtitle ? <T variant="bodyS" muted>{subtitle}</T> : null}
      </View>
      {right ?? (onPress ? <T muted>›</T> : null)}
    </Pressable>
  );
}

/** Top bar with a back button and title. */
export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} hitSlop={12} style={styles.back}>
          <T variant="h3" style={{ color: theme.text }}>‹</T>
        </Pressable>
      ) : null}
      <T variant="h4" style={{ flex: 1 }} numberOfLines={1}>{title}</T>
      {right}
    </View>
  );
}

export function Segmented<V extends string>({ options, value, onChange }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: theme.raised }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} style={[styles.segmentItem, on && { backgroundColor: theme.surface }]}>
            <T variant="bodyS" style={{ fontWeight: "700", color: on ? theme.text : theme.textMuted }}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyDot, { backgroundColor: theme.primarySoft }]} />
      <T variant="h4" style={{ textAlign: "center" }}>{title}</T>
      {body ? <T muted style={{ textAlign: "center" }}>{body}</T> : null}
      {action}
    </View>
  );
}

export function Loading() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 40 }}>
      <ActivityIndicator color={theme.primary} />
    </View>
  );
}

/** "AED 174.30" in the current language. */
export function Money({ fils, variant = "bodyM", bold, style }: { fils: number; variant?: Parameters<typeof T>[0]["variant"]; bold?: boolean; style?: Parameters<typeof T>[0]["style"] }) {
  const { locale } = useLocale();
  return <T variant={variant} style={[bold ? { fontWeight: "700" } : null, style]}>{formatAed(fils, locale)}</T>;
}

/** One line of a price breakdown. */
export function PriceLine({ label, fils, strong, tone }: { label: string; fils: number; strong?: boolean; tone?: "discount" }) {
  return (
    <View style={styles.priceLine}>
      <T variant={strong ? "h4" : "bodyM"} muted={!strong} style={{ flex: 1 }}>{label}</T>
      <Money fils={fils} variant={strong ? "h4" : "bodyM"} bold={strong} style={tone === "discount" ? { color: "#15803D" } : undefined} />
    </View>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: 1, backgroundColor: theme.raised, marginVertical: 4 }} />;
}

export function SectionTitle({ children }: { children: string }) {
  return <T variant="bodyS" muted style={{ ...textStyle("caption"), textTransform: "uppercase", letterSpacing: 0.6, marginTop: 8 }}>{children}</T>;
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: 16, gap: 8, shadowColor: "#14201F", shadowOffset: { width: 0, height: 4 }, shadowRadius: 16, elevation: 2 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", height: 26, paddingHorizontal: 10, borderRadius: 999 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  chip: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 10, borderBottomWidth: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginStart: -12 },
  segment: { flexDirection: "row", borderRadius: 999, padding: 4 },
  segmentItem: { flex: 1, minHeight: 36, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", gap: 10, padding: 32 },
  emptyDot: { width: 72, height: 72, borderRadius: 36 },
  priceLine: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 28 },
});
