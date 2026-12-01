import { useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Card, ErrorBanner, Screen, T, useTheme } from "@petals/mobile";
import { useT } from "../../../lib/i18n";
import { useJob } from "../../../hooks/useJob";
import { NAV_APPS, openNavigation, rememberNavApp, type NavApp } from "../../../lib/navigation";
import { Loader, OutlineButton, TopBar } from "../../../components/common";

/** Navigation handoff: open Google Maps, Waze or Apple Maps to the job address. */
export default function Navigate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, err } = useT();
  const theme = useTheme();
  const { job, error, loading, reload } = useJob(id);
  const [remember, setRemember] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  const done = () => (router.canGoBack() ? router.back() : router.replace(`/job/${id}`));

  const pick = async (app: NavApp) => {
    if (!job) return;
    setOpenError(null);
    try {
      if (remember) await rememberNavApp(app);
      await openNavigation(app, job.address.lat, job.address.lng);
      done();
    } catch (e) {
      setOpenError(err(e));
    }
  };

  return (
    <Screen>
      <TopBar title={t("nav.title")} subtitle={job ? `#${job.ref}` : null} onBack={done} bookingId={id} />
      <Loader loading={loading} error={error} onRetry={() => void reload()} hasData={!!job}>
        {job ? (
          <View style={{ gap: 12 }}>
            <T muted>{[job.address.line1, job.address.area].filter(Boolean).join(", ")}</T>
            {NAV_APPS.map((app) => (
              <Card key={app} onPress={() => void pick(app)}>
                <T variant="h4">{t(`nav.${app}`)}</T>
              </Card>
            ))}
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: remember }} onPress={() => setRemember(!remember)} style={{ flexDirection: "row", alignItems: "center", minHeight: 48, gap: 12 }}>
              <T style={{ flex: 1 }}>{t("nav.remember")}</T>
              <Switch value={remember} onValueChange={setRemember} trackColor={{ true: theme.primary }} />
            </Pressable>
            <T variant="bodyS" muted>{t("trip.privacy", { name: job.customer.name })}</T>
            <ErrorBanner message={openError} />
            <OutlineButton label={t("nav.skip")} onPress={done} />
          </View>
        ) : null}
      </Loader>
    </Screen>
  );
}
