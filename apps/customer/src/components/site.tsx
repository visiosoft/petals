import type { ReactNode } from "react";
import { Image, ImageBackground, Pressable, ScrollView, View, useWindowDimensions, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import { router, usePathname } from "expo-router";
import { T, useAuth, useTheme } from "@petals/mobile";
import { useCatalog } from "../hooks/useCatalog";
import { useT } from "../lib/i18n";
import { logo } from "../lib/images";
import { bookHref } from "../lib/nav";

/** From this window width the website uses its desktop layout: a top menu instead of the bottom tab bar. */
export const WIDE = 900;
export const useWide = () => useWindowDimensions().width >= WIDE;

/** A light photo behind its content, washed with cream so navy text stays readable. */
export function Backdrop({ source, tint = 0.2, style, children }: { source: ImageSourcePropType; tint?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <ImageBackground source={source} resizeMode="cover" accessibilityIgnoresInvertColors style={{ overflow: "hidden" }} imageStyle={{ width: "100%", height: "100%" }}>
      <View style={[{ backgroundColor: `rgba(253,247,230,${tint})` }, style]}>{children}</View>
    </ImageBackground>
  );
}

/** Wavy edge of a navy band: "down" hangs below it, "up" sits above it. */
export function Scallops({ up }: { up?: boolean }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  return (
    <View aria-hidden style={{ flexDirection: "row", height: 12, overflow: "hidden" }}>
      {Array.from({ length: Math.ceil(width / 24) + 1 }, (_, i) => (
        <View key={i} style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: theme.primary, marginTop: up ? 0 : -12 }} />
      ))}
    </View>
  );
}

/** Scalloped navy strip listing services. */
export function ServiceBand({ names }: { names: string[] }) {
  const theme = useTheme();
  return (
    <View>
      <Scallops up />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ backgroundColor: theme.primary }} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 8, gap: 16, alignItems: "center" }}>
        {names.map((n) => (
          <View key={n} style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <T style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 17 }}>{n}</T>
            <T style={{ color: theme.cta }}>✦</T>
          </View>
        ))}
      </ScrollView>
      <Scallops />
    </View>
  );
}

/** Desktop top menu, shown to signed-in customers. */
export function SiteNav() {
  const theme = useTheme();
  const { t } = useT();
  const wide = useWide();
  const path = usePathname();
  const { status } = useAuth();
  const { catalog } = useCatalog();
  if (!wide || status !== "signedIn" || path.startsWith("/onboarding")) return null;

  const links = [
    ["/home", t("tabs.home")],
    ["/bookings", t("tabs.bookings")],
    ["/wallet", t("tabs.wallet")],
    ["/account", t("tabs.account")],
  ] as const;
  const first = catalog?.services.find((s) => s.category === "home" && s.pricingModel === "hourly");

  return (
    <View style={{ backgroundColor: theme.bg, borderBottomWidth: 1, borderBottomColor: theme.border }}>
      <View style={{ width: "100%", maxWidth: 1160, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 28, paddingHorizontal: 20, minHeight: 68 }}>
        <Pressable accessibilityRole="link" onPress={() => router.push("/home")}>
          <Image source={logo} resizeMode="contain" accessibilityLabel="Petals" style={{ width: 146, height: 50 }} />
        </Pressable>
        <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", gap: 28 }}>
          {links.map(([href, label]) => {
            const on = path.startsWith(href);
            return (
              <Pressable key={href} accessibilityRole="link" accessibilityState={{ selected: on }} onPress={() => router.push(href)} style={{ minHeight: 40, justifyContent: "center", borderBottomWidth: 3, borderBottomColor: on ? theme.cta : "transparent" }}>
                <T variant="bodyM" style={{ fontWeight: on ? "700" : "500", color: theme.primary }}>{label}</T>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(first ? bookHref({ serviceId: first.id }) : "/home")}
          style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 24, borderRadius: 999, backgroundColor: theme.cta }}
        >
          <T variant="button" style={{ color: theme.onCta, fontWeight: "700" }}>{t("home.promo.cta")}</T>
        </Pressable>
      </View>
    </View>
  );
}
