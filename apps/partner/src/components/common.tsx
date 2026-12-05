import { useEffect, useState, type ReactNode } from "react";
import { Alert, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { router } from "expo-router";
import { ErrorBanner, GlassButton, Icon, Screen, T, useTheme, Button, Loading, type IconName } from "@petals/mobile";
import { useT, type Tx } from "../lib/i18n";
import { usePartner } from "../lib/partner";
import { EmptyState } from "./EmptyState";
import type { PhotoSource } from "../lib/device";

export const SOS_RED = "#DC2626";

/** Red SOS button, always top-trailing on working screens. */
export function SosButton({ bookingId, size = 52 }: { bookingId?: string | null; size?: number }) {
  const { t } = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("sos.a11y")}
      onPress={() => router.push(bookingId ? { pathname: "/sos", params: { bookingId } } : "/sos")}
      hitSlop={6}
      style={({ pressed }) => [
        styles.sos,
        { width: size, height: size, borderRadius: size / 2, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <T variant="bodyS" style={{ color: "#FFFFFF", fontWeight: "900", letterSpacing: 0.5, fontSize: size < 50 ? 13 : 15 }} maxFontSizeMultiplier={1.2}>SOS</T>
    </Pressable>
  );
}

/** Screen top: back (optional), title + subtitle, SOS on the right. */
export function TopBar({ title, subtitle, onBack, sos = true, bookingId, right }: { title: string; subtitle?: string | null; onBack?: () => void; sos?: boolean; bookingId?: string | null; right?: ReactNode }) {
  const { t } = useT();
  return (
    <View style={styles.topBar}>
      {onBack ? <GlassButton icon="chevron-back" label={t("common.back")} onPress={onBack} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        {subtitle ? <T variant="bodyS" muted numberOfLines={1}>{subtitle}</T> : null}
        <T variant="h3" numberOfLines={2} style={{ fontWeight: "800" }}>{title}</T>
      </View>
      {right}
      {sos ? <SosButton bookingId={bookingId} size={48} /> : null}
    </View>
  );
}

/** Loading / error / content wrapper for screens that fetch. */
export function Loader({ loading, error, onRetry, children, hasData }: { loading: boolean; error: unknown; onRetry: () => void; children: ReactNode; hasData: boolean }) {
  const { t, err } = useT();
  if (hasData) return <>{children}</>;
  if (error)
    return (
      <EmptyState icon="cloud-offline-outline" title={err(error)} action={<Button variant="ghost" label={t("common.retry")} onPress={onRetry} />} />
    );
  if (loading) return <Loading />;
  return <>{children}</>;
}

/** Stand-in for a screen that edits the cleaner's profile, until the profile has arrived. */
export function ProfileLoading({ title }: { title: string }) {
  const { error, refresh } = usePartner();
  return (
    <Screen>
      <TopBar title={title} onBack={() => router.back()} sos={false} />
      <Loader loading={!error} error={error} onRetry={() => void refresh()} hasData={false}>
        <Loading />
      </Loader>
    </Screen>
  );
}

/** Small key/value tile. */
export function Stat({ label, value, style, dark, icon }: { label: string; value: string; style?: StyleProp<ViewStyle>; dark?: boolean; icon?: IconName }) {
  const theme = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: dark ? theme.raised : theme.surface }, !dark && styles.soft, style]}>
      {icon ? <Icon name={icon} size={20} color={theme.primary} /> : null}
      <T variant="caption" style={{ color: dark ? theme.textMuted : theme.textMuted }}>{label}</T>
      <T variant="h4" style={dark ? { color: theme.text } : undefined} numberOfLines={2}>{value}</T>
    </View>
  );
}

/** − value + control. */
export function Stepper({ value, onChange, min, max, step = 1, format }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; format?: (v: number) => string }) {
  const theme = useTheme();
  const btn = (label: string, next: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === "−" ? "decrease" : "increase"}
      disabled={disabled}
      onPress={() => onChange(next)}
      style={[styles.stepBtn, { backgroundColor: theme.primarySoft, opacity: disabled ? 0.4 : 1 }]}
    >
      <Icon name={label === "−" ? "remove" : "add"} size={20} color={theme.primary} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      {btn("−", Math.max(min, value - step), value <= min)}
      <T variant="h4" style={{ minWidth: 56, textAlign: "center" }}>{format ? format(value) : String(value)}</T>
      {btn("+", Math.min(max, value + step), value >= max)}
    </View>
  );
}

/** Bar chart from values (fils or anything numeric). */
export function Bars({ items, height = 120, highlight }: { items: { label: string; value: number }[]; height?: number; highlight?: number }) {
  const theme = useTheme();
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, height: height + 22 }}>
      {items.map((i, idx) => (
        <View key={`${i.label}-${idx}`} style={{ flex: 1, alignItems: "center", gap: 4 }}>
          <View
            style={{
              width: "100%",
              height: Math.max(3, (i.value / max) * height),
              borderRadius: 10,
              backgroundColor: idx === highlight ? theme.primary : theme.dark ? "#2A5A52" : "#B5E0D4",
            }}
          />
          <T variant="caption" muted numberOfLines={1}>{i.label}</T>
        </View>
      ))}
    </View>
  );
}

/** Seconds left until `until` (updates every 250 ms). */
export function useCountdown(until: string | null | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  if (!until) return 0;
  return Math.max(0, Math.ceil((new Date(until).getTime() - now) / 1000));
}

/** Elapsed seconds since `since`. */
export function useElapsed(since: string | null | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!since) return 0;
  return Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
}

export function clock(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${String(h).padStart(2, "0")}:${mm}:${ss}` : `${m}:${ss}`;
}

/** Asks "Take photo / Choose from library". Resolves null on cancel. */
export function choosePhotoSource(tx: Tx, title?: string): Promise<PhotoSource | null> {
  return new Promise((resolve) => {
    Alert.alert(
      title ?? tx.t("photo.title"),
      undefined,
      [
        { text: tx.t("photo.camera"), onPress: () => resolve("camera") },
        { text: tx.t("photo.library"), onPress: () => resolve("library") },
        { text: tx.t("common.cancel"), style: "cancel", onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/** Yes/no confirmation. */
export function confirm(title: string, message: string, yes: string, no: string, destructive = false): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: no, style: "cancel", onPress: () => resolve(false) },
      { text: yes, style: destructive ? "destructive" : "default", onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/** Outline pill button (secondary actions). */
export function OutlineButton({ label, onPress, tone, disabled, loading, icon }: { label: string; onPress: () => void; tone?: "danger"; disabled?: boolean; loading?: boolean; icon?: IconName }) {
  const theme = useTheme();
  const color = tone === "danger" ? SOS_RED : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.outline, { borderColor: tone === "danger" ? SOS_RED : theme.primary, opacity: disabled || loading ? 0.5 : pressed ? 0.8 : 1 }]}
    >
      {icon && !loading ? <Icon name={icon} size={20} color={tone === "danger" ? SOS_RED : theme.primary} /> : null}
      <T variant="button" style={{ color: tone === "danger" ? color : theme.primary }}>{loading ? "…" : label}</T>
    </Pressable>
  );
}

export function Banner({ text, tone = "info", icon }: { text: string; tone?: "info" | "warning" | "error" | "success"; icon?: IconName }) {
  const theme = useTheme();
  const c = {
    info: [theme.primarySoft, theme.primary],
    warning: theme.dark ? ["#3A2A0B", "#FCD34D"] : ["#FEF3C7", "#92400E"],
    error: theme.dark ? ["#3B1414", "#FCA5A5"] : ["#FEE2E2", "#991B1B"],
    success: theme.dark ? ["#0F2E1C", "#86EFAC"] : ["#DCFCE7", "#166534"],
  }[tone];
  const glyph: IconName = icon ?? (tone === "error" ? "alert-circle" : tone === "warning" ? "warning" : tone === "success" ? "checkmark-circle" : "information-circle");
  return (
    <View style={{ backgroundColor: c[0], borderRadius: 18, padding: 14, flexDirection: "row", gap: 10, alignItems: "center" }}>
      <Icon name={glyph} size={22} color={c[1]} />
      <T variant="bodyS" style={{ color: c[1], fontWeight: "600", flex: 1 }}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  sos: { backgroundColor: SOS_RED, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.85)", shadowColor: SOS_RED, shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginStart: -10 },
  stat: { flex: 1, borderRadius: 20, padding: 14, gap: 4, minWidth: 90 },
  soft: { shadowColor: "#14201F", shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  outline: { minHeight: 52, borderRadius: 999, borderWidth: 1.5, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
});
