import type { ColorValue } from "react-native";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { T, useTheme } from "@petals/mobile";
import { usePartner } from "../../lib/partner";
import { useT } from "../../lib/i18n";

/** Text glyphs as tab icons (no icon font is installed in this app). */
function Glyph({ glyph, color }: { glyph: string; color: ColorValue }) {
  return <T variant="h4" style={{ color, lineHeight: 24 }} accessibilityElementsHidden importantForAccessibility="no">{glyph}</T>;
}

export default function TabsLayout() {
  const { me } = usePartner();
  const theme = useTheme();
  const { t } = useT();
  if (!me || me.applicationStatus !== "approved") return <Redirect href="/" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.raised, minHeight: 60 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        sceneStyle: { backgroundColor: theme.bg },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t("tabs.home"), tabBarIcon: ({ color }) => <Glyph glyph="⌂" color={color} /> }} />
      <Tabs.Screen name="schedule" options={{ title: t("tabs.schedule"), tabBarIcon: ({ color }) => <Glyph glyph="▦" color={color} /> }} />
      <Tabs.Screen name="earnings" options={{ title: t("tabs.earnings"), tabBarIcon: ({ color }) => <Glyph glyph="◈" color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: t("tabs.profile"), tabBarIcon: ({ color }) => <Glyph glyph="●" color={color} /> }} />
    </Tabs>
  );
}
