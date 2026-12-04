import Tabs from "expo-router/js-tabs";
import { FloatingTabBar, type IconName } from "@petals/mobile";
import { useT } from "../../lib/i18n";

const ICONS: Record<string, [IconName, IconName]> = {
  home: ["home", "home-outline"],
  bookings: ["calendar", "calendar-outline"],
  wallet: ["wallet", "wallet-outline"],
  account: ["person", "person-outline"],
};

/** Home · Bookings · Wallet · Account in a floating bar. */
export default function TabsLayout() {
  const { t } = useT();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }} tabBar={(props) => <FloatingTabBar {...props} icons={ICONS} />}>
      <Tabs.Screen name="home" options={{ title: t("tabs.home") }} />
      <Tabs.Screen name="bookings" options={{ title: t("tabs.bookings") }} />
      <Tabs.Screen name="wallet" options={{ title: t("tabs.wallet") }} />
      <Tabs.Screen name="account" options={{ title: t("tabs.account") }} />
    </Tabs>
  );
}
