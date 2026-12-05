import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T, useTheme } from "./ui";
import { Icon, type IconName } from "./design";

/** The parts of Expo Router's tab bar props (BottomTabBarProps) that this bar uses. */
interface Props {
  state: { index: number; routes: { key: string; name: string }[] };
  descriptors: Record<string, { options: { title?: string } }>;
  emitter: { emit: (e: { type: "tabPress"; target: string; canPreventDefault: true }) => { defaultPrevented: boolean } };
  navigateToTab: (routeKey: string) => void;
}

/**
 * White tab bar: filled icon, teal label and a short underline on the active tab.
 * `docked` sits flush with the bottom of the screen and marks the active tab with a pill behind its icon.
 */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab, icons, docked }: Props & { /** route name → [active icon, idle icon] */ icons: Record<string, [IconName, IconName]>; docked?: boolean }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={docked ? { backgroundColor: theme.bg } : { backgroundColor: theme.bg, paddingHorizontal: 12, paddingTop: 6, paddingBottom: Math.max(10, insets.bottom) }}>
      <View style={[styles.bar, { backgroundColor: theme.surface }, docked && [styles.docked, { paddingBottom: Math.max(8, insets.bottom), borderTopColor: theme.border }]]}>
        {state.routes.map((route, i) => {
          const pair = icons[route.name];
          if (!pair) return null;
          const focused = state.index === i;
          const label = descriptors[route.key]?.options.title ?? route.name;
          const color = focused ? theme.primary : theme.textMuted;
          const press = () => {
            const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label} onPress={press} style={styles.item}>
              <View style={docked && [styles.pill, focused && { backgroundColor: theme.primarySoft }]}>
                <Icon name={pair[focused ? 0 : 1]} size={23} color={color} />
              </View>
              <T variant="caption" numberOfLines={1} style={{ color, fontWeight: focused ? "800" : "600", fontSize: 11 }}>{label}</T>
              {docked ? null : <View style={[styles.line, focused && { backgroundColor: theme.primary }]} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderRadius: 30, paddingTop: 10, paddingBottom: 6, shadowColor: "#0F766E", shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 4 }, elevation: 12 },
  docked: { borderRadius: 0, paddingTop: 8, borderTopWidth: 1 },
  pill: { width: 60, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  item: { flex: 1, alignItems: "center", gap: 3, minHeight: 48 },
  line: { width: 34, height: 3, borderRadius: 2 },
});
