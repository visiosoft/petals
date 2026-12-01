import type { ReactNode } from "react";
import { Image, View } from "react-native";
import { T, useTheme } from "@petals/mobile";
import { surprisedHelper } from "../lib/images";

/** Friendly "nothing here yet" / "something went wrong" block: photo on a soft circle, title, one line, action. */
export function EmptyState({ title, body, action, size = 180 }: { title: string; body?: string; action?: ReactNode; size?: number }) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 16, paddingHorizontal: 12 }}>
      <View style={{ width: size + 24, height: size + 24, borderRadius: (size + 24) / 2, backgroundColor: theme.primarySoft, alignItems: "center", justifyContent: "flex-end", overflow: "hidden" }}>
        <Image source={surprisedHelper} resizeMode="contain" accessible={false} accessibilityIgnoresInvertColors style={{ width: size, height: size }} />
      </View>
      <T variant="h4" style={{ textAlign: "center", fontWeight: "800" }}>{title}</T>
      {body ? <T muted style={{ textAlign: "center" }}>{body}</T> : null}
      {action ? <View style={{ alignSelf: "stretch", marginTop: 6 }}>{action}</View> : null}
    </View>
  );
}
