import { createElement, useState, type ReactNode } from "react";
import { Platform, Pressable, TextInput, View, type ViewStyle } from "react-native";
import { Icon, T, useTheme } from "@petals/mobile";

/** A selectable box: the whole box is the button. */
export function Box({ on, disabled, onPress, children, style, role = "button", solid }: { solid?: boolean; on?: boolean; disabled?: boolean; onPress: () => void; children: ReactNode; style?: ViewStyle; role?: "button" | "checkbox" | "radio" }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ selected: !!on, checked: role === "button" ? undefined : !!on, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        { borderWidth: 1.5, borderRadius: 12, padding: 12, gap: 3, borderColor: on ? theme.primary : theme.border, backgroundColor: on ? (solid ? theme.primary : theme.primarySoft) : disabled ? theme.raised : theme.surface, opacity: disabled ? 0.55 : 1 },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

/** Boxes in equal columns. */
export function Grid({ cols, children }: { cols: number; children: ReactNode[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 }}>
      {children.map((c, i) => (
        <View key={i} style={{ width: `${100 / cols}%`, padding: 4 }}>
          {c}
        </View>
      ))}
    </View>
  );
}

/** One week of days at a time, with arrows. `free` is the most cleaners free at any time that day. */
export function WeekStrip({ days, free, value, onChange, locale, freeLabel, fullLabel }: { days: string[]; free?: Record<string, number>; value: string | null; onChange: (d: string) => void; locale: string; freeLabel: (n: number) => string; fullLabel: string }) {
  const theme = useTheme();
  const [page, setPage] = useState(() => Math.max(0, Math.floor(days.indexOf(value ?? "") / 7)));
  const pages = Math.ceil(days.length / 7);
  const shown = days.slice(page * 7, page * 7 + 7);
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  // When nobody is free on any day (no staff set up yet) the days stay open and show no counts.
  const counts = free && Object.values(free).some((n) => n > 0) ? free : null;
  const arrow = (dir: -1 | 1) => {
    const off = page + dir < 0 || page + dir >= pages;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={dir < 0 ? "previous week" : "next week"} disabled={off} onPress={() => setPage(page + dir)} style={{ padding: 8, borderWidth: 1, borderRadius: 8, borderColor: theme.border, opacity: off ? 0.3 : 1 }}>
        <Icon name={dir < 0 ? "chevron-back" : "chevron-forward"} size={16} color={theme.text} />
      </Pressable>
    );
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T style={{ flex: 1, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 }}>{shown[0] ? fmt(shown[0], { month: "long", year: "numeric" }) : ""}</T>
        {arrow(-1)}
        {arrow(1)}
      </View>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {shown.map((d) => {
          const n = counts ? counts[d] ?? 0 : null;
          const ink = d === value ? { color: theme.onPrimary } : undefined;
          return (
            <Box key={d} solid on={d === value} disabled={n === 0} onPress={() => onChange(d)} style={{ flex: 1, alignItems: "center", paddingHorizontal: 2 }}>
              <T variant="caption" muted style={ink}>{fmt(d, { weekday: "short" })}</T>
              <T variant="h4" style={ink}>{fmt(d, { day: "numeric" })}</T>
              <T variant="caption" muted style={ink} numberOfLines={1}>{n === null ? " " : n > 0 ? freeLabel(n) : fullLabel}</T>
            </Box>
          );
        })}
      </View>
    </View>
  );
}

/** Square footage: a box to type the number, plus a slider on the web. */
export function SqftInput({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <T style={{ fontWeight: "700" }}>{label}</T>
        <TextInput
          accessibilityLabel={label}
          keyboardType="number-pad"
          placeholder="—"
          placeholderTextColor={theme.textMuted}
          value={value === null ? "" : String(value)}
          onChangeText={(v) => {
            const n = v.replace(/\D/g, "").slice(0, 5);
            onChange(n ? Number(n) : null);
          }}
          style={{ width: 90, borderWidth: 1.5, borderColor: theme.border, borderRadius: 10, padding: 10, color: theme.text, backgroundColor: theme.surface }}
        />
        <T muted>sq ft</T>
      </View>
      {Platform.OS === "web"
        ? createElement("input", {
            type: "range",
            min: 600,
            max: 8000,
            step: 100,
            value: value ?? 600,
            "aria-label": label,
            onChange: (e: { target: { value: string } }) => onChange(Number(e.target.value)),
            style: { width: "100%", accentColor: theme.primary },
          })
        : null}
    </View>
  );
}
