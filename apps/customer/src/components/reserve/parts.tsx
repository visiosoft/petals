import type { ReactNode } from "react";
import { Image, Pressable, View } from "react-native";
import { router } from "expo-router";
import { T, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { logo } from "../../lib/images";

export const PHONE = "408-883-8003";
export const CALL = "tel:+14088838003";

/** The top bar of the booking and tracking pages: logo home, the other page, language. */
export function PageBar({ other }: { other: "book" | "track" }) {
  const theme = useTheme();
  const tr = useT();
  const label = other === "track" ? tr.pick("Track your service", "Sigue tu servicio") : tr.pick("Book a service", "Reservar");
  return (
    <View style={{ backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: theme.border }}>
      <View style={{ width: "100%", maxWidth: 1060, alignSelf: "center", paddingHorizontal: 20, minHeight: 76, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable accessibilityRole="link" accessibilityLabel="Petals" onPress={() => router.push("/")}>
          <Image source={logo} resizeMode="contain" style={{ width: 150, height: 52 }} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" onPress={tr.toggle} style={{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" }}>
          <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{tr.locale === "es" ? "EN" : "ES"}</T>
        </Pressable>
        <Button label={label} tone="outline" onPress={() => router.push(other === "track" ? "/track" : "/reserve")} />
      </View>
    </View>
  );
}

export function Button({ label, onPress, tone = "navy", disabled }: { label: string; onPress: () => void; tone?: "navy" | "outline"; disabled?: boolean }) {
  const theme = useTheme();
  const navy = tone === "navy";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 46, paddingHorizontal: 22, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: navy ? theme.primary : "#FFFFFF", borderWidth: 1, borderColor: navy ? theme.primary : theme.border, opacity: disabled ? 0.45 : 1 }}
    >
      <T variant="button" style={{ color: navy ? "#FFFFFF" : theme.primary }}>{label}</T>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  const theme = useTheme();
  return <View style={[{ backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: theme.border, borderRadius: 6, padding: 28, gap: 18 }, style]}>{children}</View>;
}

/** A small spaced-out label above a group of choices. */
export function Label({ children }: { children: string }) {
  const theme = useTheme();
  return <T variant="caption" style={{ color: theme.textMuted, fontWeight: "700", letterSpacing: 1.2, textTransform: "uppercase" }}>{children}</T>;
}
