import { StyleSheet, View, type ColorValue } from "react-native";
import Tabs from "expo-router/js-tabs";
import { FAMILY, Icon, round, useTheme, type IconName } from "@petals/mobile";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useT } from "../../lib/i18n";

const ICONS: Record<string, [IconName, IconName]> = {
  home: ["home", "home-outline"],
  bookings: ["calendar", "calendar-outline"],
  wallet: ["wallet", "wallet-outline"],
  account: ["person", "person-outline"],
};

/** Home · Bookings · Wallet · Account: line icons, filled when active, soft pill behind the active one. */
export default function TabsLayout() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const icon = (name: keyof typeof ICONS) =>
    function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
      return (
        <View style={[styles.pill, focused && { backgroundColor: theme.primarySoft }]}>
          <Icon name={ICONS[name]![focused ? 0 : 1]} size={22} color={String(color)} />
        </View>
      );
    };
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopWidth: 0,
          borderTopLeftRadius: round.sheet,
          borderTopRightRadius: round.sheet,
          height: 68 + insets.bottom,
          paddingTop: 8,
          paddingBottom: Math.max(8, insets.bottom),
          shadowColor: "#1B1740",
          shadowOpacity: 0.1,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: -6 },
          elevation: 16,
        },
        tabBarLabelStyle: { fontSize: 11, fontFamily: FAMILY[700] },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t("tabs.home"), tabBarIcon: icon("home") }} />
      <Tabs.Screen name="bookings" options={{ title: t("tabs.bookings"), tabBarIcon: icon("bookings") }} />
      <Tabs.Screen name="wallet" options={{ title: t("tabs.wallet"), tabBarIcon: icon("wallet") }} />
      <Tabs.Screen name="account" options={{ title: t("tabs.account"), tabBarIcon: icon("account") }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  pill: { width: 52, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
});
