import type { ReactNode } from "react";
import { View } from "react-native";
import { Icon, T, useTheme, type IconName } from "@petals/mobile";

/** Friendly "nothing here yet" / "something went wrong" block: icon on a soft circle, title, one line, action. */
export function EmptyState({ title, body, action, size = 96, icon = "calendar-clear-outline" }: { title: string; body?: string; action?: ReactNode; size?: number; icon?: IconName }) {
  const theme = useTheme();
  const side = Math.min(size, 96);
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 16, paddingHorizontal: 12 }}>
      <View style={{ width: side, height: side, borderRadius: side / 2, backgroundColor: theme.primarySoft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={side * 0.46} color={theme.primary} />
      </View>
      <T variant="h4" style={{ textAlign: "center", fontWeight: "800" }}>{title}</T>
      {body ? <T muted style={{ textAlign: "center" }}>{body}</T> : null}
      {action ? <View style={{ alignSelf: "stretch", marginTop: 6 }}>{action}</View> : null}
    </View>
  );
}
