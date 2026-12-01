import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { FAMILY, Icon, useTheme, type IconName } from "@petals/mobile";
import { usePartner } from "../../lib/partner";
import { useT } from "../../lib/i18n";

function TabIcon({ active, on, off, color }: { active: boolean; on: IconName; off: IconName; color: unknown }) {
  return <Icon name={active ? on : off} size={24} color={color as string} />;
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
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopWidth: 0,
          minHeight: 68,
          paddingTop: 8,
          paddingBottom: 10,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          shadowColor: "#14201F",
          shadowOpacity: theme.dark ? 0.4 : 0.1,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: -6 },
          elevation: 16,
        },
        tabBarLabelStyle: { fontSize: 12, fontFamily: FAMILY[700] },
        sceneStyle: { backgroundColor: theme.bg },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t("tabs.home"), tabBarIcon: ({ color, focused }) => <TabIcon active={focused} on="home" off="home-outline" color={color} /> }} />
      <Tabs.Screen name="schedule" options={{ title: t("tabs.schedule"), tabBarIcon: ({ color, focused }) => <TabIcon active={focused} on="calendar" off="calendar-outline" color={color} /> }} />
      <Tabs.Screen name="earnings" options={{ title: t("tabs.earnings"), tabBarIcon: ({ color, focused }) => <TabIcon active={focused} on="wallet" off="wallet-outline" color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: t("tabs.profile"), tabBarIcon: ({ color, focused }) => <TabIcon active={focused} on="person" off="person-outline" color={color} /> }} />
    </Tabs>
  );
}
