import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon, StatusBadge, T, useTheme } from "@petals/mobile";
import type { JobStatus } from "@petals/shared";
import { useT } from "../../lib/i18n";
import { SosButton } from "../common";
import { BrandGradient, HeaderButton, ON_HEADER_MUTED, StickyBar } from "../ui";
import { LightStatusBar } from "../LightStatusBar";

const WHITE = "#FFFFFF";

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/home");
}

/**
 * Job screen shell: a teal gradient header (back, title, status, SOS), a scrolling body and an optional sticky action bar.
 * `chip` is a small line under the title (elapsed time, start time).
 */
export function JobFrame({ title, subtitle, status, chip, chipIcon = "time-outline", bookingId, headerExtra, children, footer, scroll = true }: {
  title: string;
  subtitle?: string | null;
  status?: JobStatus;
  chip?: string | null;
  chipIcon?: "time-outline" | "timer-outline";
  bookingId?: string | null;
  headerExtra?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
}) {
  const theme = useTheme();
  const { t } = useT();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <LightStatusBar />
      <BrandGradient>
        <SafeAreaView edges={["top"]}>
          <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <HeaderButton icon="chevron-back" label={t("common.back")} onPress={goBack} />
              <View style={{ flex: 1 }}>
                {subtitle ? <T variant="bodyS" numberOfLines={1} style={{ color: ON_HEADER_MUTED }}>{subtitle}</T> : null}
                <T variant="h3" numberOfLines={2} style={{ color: WHITE, fontWeight: "800" }}>{title}</T>
              </View>
              <SosButton bookingId={bookingId} size={42} />
            </View>
            {status || chip ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {status ? <StatusBadge status={status} /> : null}
                {chip ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 26, paddingHorizontal: 10, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)" }}>
                    <Icon name={chipIcon} size={14} color={WHITE} />
                    <T variant="caption" style={{ color: WHITE, fontWeight: "700" }}>{chip}</T>
                  </View>
                ) : null}
              </View>
            ) : null}
            {headerExtra}
          </View>
        </SafeAreaView>
      </BrandGradient>
      {scroll ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, padding: 16, gap: 14 }}>{children}</View>
      )}
      {footer ? <StickyBar>{footer}</StickyBar> : null}
    </View>
  );
}
