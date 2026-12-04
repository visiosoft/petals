import type { ReactNode } from "react";
import { Image, Pressable, StyleSheet, TextInput, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { round, textStyle } from "../theme";
import { withFont } from "../fonts";
import { T, useTheme } from "./ui";

/** Line icon (Ionicons set). Browse names at https://icons.expo.fyi (pick the Ionicons tab). */
export type IconName = keyof typeof Ionicons.glyphMap;
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const theme = useTheme();
  return <Ionicons name={name} size={size} color={color ?? theme.text} />;
}

const TONES = ["#6A5AE0", "#2563EB", "#0F766E", "#DB2777", "#EA580C", "#0891B2", "#65A30D"];
function toneFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length]!;
}

/** Round avatar: the photo if there is one, otherwise initials on a colour. Swap in real photos later by passing `uri`. */
export function Avatar({ name, uri, size = 44, verified }: { name?: string | null; uri?: string | null; size?: number; verified?: boolean }) {
  const theme = useTheme();
  const label = (name ?? "?").split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: toneFor(name ?? "?"), alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <T variant="bodyM" style={{ color: "#fff", fontWeight: "800", fontSize: size * 0.38 }}>{label}</T>
        )}
      </View>
      {verified ? (
        <View style={{ position: "absolute", right: -2, bottom: -2, backgroundColor: "#fff", borderRadius: 99 }}>
          <Ionicons name="checkmark-circle" size={Math.max(14, size * 0.34)} color={theme.primary} />
        </View>
      ) : null}
    </View>
  );
}

/** Big soft-gradient header block with decorative circles, for the top of Home and detail screens. */
export function Hero({ children, height, style }: { children?: ReactNode; height?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <LinearGradient
      colors={[theme.heroFrom, theme.heroTo]}
      style={[{ borderBottomLeftRadius: round.sheet, borderBottomRightRadius: round.sheet, overflow: "hidden", minHeight: height }, style]}
    >
      <View pointerEvents="none" style={[styles.blob, { top: -50, right: -40, width: 170, height: 170, backgroundColor: theme.accentSoft }]} />
      <View pointerEvents="none" style={[styles.blob, { bottom: -40, left: -50, width: 130, height: 130, backgroundColor: theme.raised }]} />
      {children}
    </LinearGradient>
  );
}

export function SearchBar({ value, onChangeText, placeholder, onPress, right }: { value?: string; onChangeText?: (v: string) => void; placeholder: string; onPress?: () => void; right?: ReactNode }) {
  const theme = useTheme();
  const body = (
    <View style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Icon name="search-outline" size={20} color={theme.textMuted} />
      {onPress ? (
        <T muted style={{ flex: 1 }}>{placeholder}</T>
      ) : (
        <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={theme.textMuted} style={withFont([textStyle("bodyM"), { flex: 1, color: theme.text, minHeight: 44 }])} />
      )}
      {right}
    </View>
  );
  return onPress ? <Pressable accessibilityRole="search" onPress={onPress}>{body}</Pressable> : body;
}

/** Colourful promo card: headline, short text, button, and an illustration slot on the right. */
export function PromoBanner({ title, body, cta, onPress, art }: { title: string; body?: string; cta: string; onPress?: () => void; art?: ReactNode }) {
  const theme = useTheme();
  return (
    <LinearGradient colors={[theme.primary, theme.primaryAlt]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.promo}>
      <View style={{ flex: 1, gap: 6 }}>
        <T variant="h3" style={{ color: theme.onPrimary }}>{title}</T>
        {body ? <T variant="bodyS" style={{ color: theme.onPrimaryMuted }}>{body}</T> : null}
        <Pressable accessibilityRole="button" onPress={onPress} style={styles.promoBtn}>
          <T variant="button" style={{ color: theme.dark ? theme.onPrimary : theme.primary }}>{cta}</T>
        </Pressable>
      </View>
      <View style={{ width: 92, alignItems: "center", justifyContent: "center" }}>{art ?? <Ionicons name="sparkles" size={64} color={theme.onPrimaryMuted} />}</View>
    </LinearGradient>
  );
}

/** Soft lavender tile for a service category or quick action. */
export function CategoryTile({ icon, label, selected, onPress, width = 76 }: { icon: IconName; label: string; selected?: boolean; onPress?: () => void; width?: number }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width, alignItems: "center", gap: 8 }}>
      <View style={[styles.tile, { width, backgroundColor: selected ? theme.primary : theme.primarySoft }]}>
        <Icon name={icon} size={30} color={selected ? theme.onPrimary : theme.primary} />
      </View>
      <T variant="caption" numberOfLines={2} style={{ textAlign: "center", fontWeight: "700" }}>{label}</T>
    </Pressable>
  );
}

/** Service card: a photo (or, without one, a gradient with an icon), title, short text, price pill and arrow. */
export function ServiceCard({ title, subtitle, icon, image, imageFit = "cover", rating, price, onPress, width = 220 }: { title: string; subtitle?: string; icon: IconName; image?: ImageSourcePropType; /** "contain" keeps a cut-out (transparent photo) whole on the gradient; "cover" fills the area. */ imageFit?: "cover" | "contain"; rating?: number | null; price?: string; onPress?: () => void; width?: number }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.serviceCard, { width, backgroundColor: theme.surface }]}>
      <LinearGradient colors={[theme.heroFrom, theme.raised]} style={[styles.serviceArt, { height: Math.round(width * 0.68) }]}>
        {image ? <Image source={image} style={{ position: "absolute", bottom: 0, height: "100%", width: "100%" }} resizeMode={imageFit} accessibilityIgnoresInvertColors /> : <Icon name={icon} size={44} color={theme.primary} />}
        {rating ? (
          <View style={[styles.ratingPill, { backgroundColor: theme.surface }]}>
            <Ionicons name="star" size={12} color="#F59E0B" />
            <T variant="caption" style={{ fontWeight: "700" }}>{rating.toFixed(1)}</T>
          </View>
        ) : null}
      </LinearGradient>
      <View style={{ padding: 10, gap: 4 }}>
        <T variant="bodyM" style={{ fontWeight: "800" }} numberOfLines={1}>{title}</T>
        {subtitle ? <T variant="caption" muted numberOfLines={1}>{subtitle}</T> : null}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4, marginTop: 4 }}>
          {price ? (
            <View style={[styles.pricePill, { backgroundColor: theme.primarySoft }]}>
              <T variant="caption" numberOfLines={1} style={{ color: theme.primary, fontWeight: "800", fontSize: 11 }}>{price}</T>
            </View>
          ) : <View />}
          <View style={[styles.arrow, { backgroundColor: theme.primary }]}>
            <Ionicons name="arrow-forward" size={15} color={theme.onPrimary} />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

export function RoundButton({ icon, label, onPress, tint, size = 44 }: { icon: IconName; label: string; onPress?: () => void; tint?: string; size?: number }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.primarySoft, alignItems: "center", justifyContent: "center" }}
    >
      <Icon name={icon} size={size * 0.47} color={tint ?? theme.primary} />
    </Pressable>
  );
}

/** Cleaner row: avatar, name, role, rating, and chat / call buttons. */
export function ProviderRow({ name, role, rating, jobs, verified = true, onChat, onCall }: { name: string; role?: string; rating?: number | null; jobs?: number; verified?: boolean; onChat?: () => void; onCall?: () => void }) {
  return (
    <View style={styles.provider}>
      <Avatar name={name} size={52} verified={verified} />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyM" style={{ fontWeight: "700" }}>{name}</T>
        {role ? <T variant="bodyS" muted>{role}</T> : null}
        {rating || jobs ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Ionicons name="star" size={13} color="#F59E0B" />
            <T variant="caption" muted>{[rating ? rating.toFixed(1) : null, jobs ? `${jobs}` : null].filter(Boolean).join(" · ")}</T>
          </View>
        ) : null}
      </View>
      {onChat ? <RoundButton icon="chatbubble-ellipses-outline" label="Chat" onPress={onChat} /> : null}
      {onCall ? <RoundButton icon="call-outline" label="Call" onPress={onCall} /> : null}
    </View>
  );
}

/** Sticky bottom bar: a total on the left, the main button on the right. */
export function StickyCTA({ label, onPress, total, totalLabel, loading, disabled, secondary }: { label: string; onPress: () => void; total?: string; totalLabel?: string; loading?: boolean; disabled?: boolean; secondary?: ReactNode }) {
  const theme = useTheme();
  const inactive = disabled || loading;
  return (
    <SafeAreaView edges={["bottom"]} style={[styles.cta, { backgroundColor: theme.surface }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, paddingTop: 12 }}>
        {total ? (
          <View>
            {totalLabel ? <T variant="caption" muted>{totalLabel}</T> : null}
            <T variant="h3" style={{ color: theme.primary }}>{total}</T>
          </View>
        ) : null}
        <View style={{ flex: 1, gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !!inactive, busy: !!loading }}
            disabled={inactive}
            onPress={onPress}
            style={({ pressed }) => [styles.ctaBtn, { backgroundColor: theme.primary, opacity: inactive ? 0.5 : pressed ? 0.88 : 1 }]}
          >
            <T variant="button" style={{ color: theme.onPrimary, fontSize: 16 }}>{loading ? "…" : label}</T>
          </Pressable>
          {secondary}
        </View>
      </View>
    </SafeAreaView>
  );
}

/** Section heading with an optional "See all" link. */
export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <T variant="h3" style={{ fontWeight: "800" }}>{title}</T>
      {action ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={10}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{action}</T>
            <Ionicons name="arrow-forward" size={15} color={theme.primary} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Round icon button on a white surface (back / bell on heroes). */
export function GlassButton({ icon, label, onPress, badge }: { icon: IconName; label: string; onPress?: () => void; badge?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={[styles.glass, { backgroundColor: theme.surface }]}>
      <Icon name={icon} size={22} />
      {badge ? <View style={{ position: "absolute", top: 10, right: 11, width: 9, height: 9, borderRadius: 5, backgroundColor: theme.accent, borderWidth: 1.5, borderColor: theme.surface }} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  blob: { position: "absolute", borderRadius: 999, opacity: 0.8 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, borderRadius: round.input, borderWidth: 1, paddingHorizontal: 14 },
  promo: { flexDirection: "row", borderRadius: round.card, padding: 18, gap: 8, overflow: "hidden" },
  promoBtn: { alignSelf: "flex-start", backgroundColor: "#fff", minHeight: 40, borderRadius: 999, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", marginTop: 6 },
  tile: { height: 68, borderRadius: round.tile, alignItems: "center", justifyContent: "center", shadowColor: "#5B27DD", shadowOpacity: 0.1, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  serviceCard: { borderRadius: round.card, overflow: "hidden", shadowColor: "#5B27DD", shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  pricePill: { flexShrink: 1, borderRadius: 99, paddingHorizontal: 7, height: 28, justifyContent: "center" },
  arrow: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  serviceArt: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  ratingPill: { position: "absolute", top: 10, right: 10, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, height: 24, borderRadius: 99 },
  provider: { flexDirection: "row", alignItems: "center", gap: 12 },
  cta: { shadowColor: "#14201F", shadowOpacity: 0.1, shadowRadius: 20, shadowOffset: { width: 0, height: -6 }, elevation: 12, borderTopLeftRadius: round.sheet, borderTopRightRadius: round.sheet },
  ctaBtn: { minHeight: 54, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  glass: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", shadowColor: "#14201F", shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
});
