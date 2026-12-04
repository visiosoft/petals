import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { FloatingTabBar, useTheme, type IconName } from "@petals/mobile";
import { usePartner } from "../../lib/partner";
import { useT } from "../../lib/i18n";

const ICONS: Record<string, [IconName, IconName]> = {
  home: ["home", "home-outline"],
  schedule: ["calendar", "calendar-outline"],
  earnings: ["wallet", "wallet-outline"],
  profile: ["person", "person-outline"],
};

export default function TabsLayout() {
  const { me } = usePartner();
  const theme = useTheme();
  const { t } = useT();
  if (!me || me.applicationStatus !== "approved") return <Redirect href="/" />;
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: theme.bg } }} tabBar={(props) => <FloatingTabBar {...props} icons={ICONS} />}>
      <Tabs.Screen name="home" options={{ title: t("tabs.home") }} />
      <Tabs.Screen name="schedule" options={{ title: t("tabs.schedule") }} />
      <Tabs.Screen name="earnings" options={{ title: t("tabs.earnings") }} />
      <Tabs.Screen name="profile" options={{ title: t("tabs.profile") }} />
    </Tabs>
  );
}
