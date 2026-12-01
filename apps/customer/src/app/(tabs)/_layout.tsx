import { Text, type ColorValue } from "react-native";
import Tabs from "expo-router/js-tabs";
import { useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";

const GLYPH = { home: "⌂", bookings: "☰", wallet: "◫", account: "◉" } as const;

function icon(name: keyof typeof GLYPH) {
  return ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 22, lineHeight: 26 }}>{GLYPH[name]}</Text>;
}

/** Home · Bookings · Wallet · Account */
export default function TabsLayout() {
  const theme = useTheme();
  const { t } = useT();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: "#ECEFEE" },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t("tabs.home"), tabBarIcon: icon("home") }} />
      <Tabs.Screen name="bookings" options={{ title: t("tabs.bookings"), tabBarIcon: icon("bookings") }} />
      <Tabs.Screen name="wallet" options={{ title: t("tabs.wallet"), tabBarIcon: icon("wallet") }} />
      <Tabs.Screen name="account" options={{ title: t("tabs.account"), tabBarIcon: icon("account") }} />
    </Tabs>
  );
}
