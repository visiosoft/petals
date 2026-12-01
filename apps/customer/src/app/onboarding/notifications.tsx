import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { T, useAuth } from "@petals/mobile";
import { Btn, Card, Page, colors } from "../../components/ui";
import { useT } from "../../lib/i18n";
import { enableNotifications } from "../../lib/push";

/** Design CustOnboarding 7: ask for notifications with an example of what they'll get. */
export default function NotificationsStep() {
  const { api } = useAuth();
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const done = () => router.replace("/home");

  return (
    <Page
      footer={
        <>
          <Btn
            label={t("onboarding.notif.allow")}
            loading={busy}
            onPress={async () => {
              setBusy(true);
              await enableNotifications(api);
              setBusy(false);
              done();
            }}
          />
          <Btn variant="ghost" label={t("onboarding.notif.later")} onPress={done} />
        </>
      }
    >
      <View style={{ gap: 12, marginTop: 40, backgroundColor: colors.sand, borderRadius: 24, padding: 20 }}>
        <Card>
          <T style={{ fontWeight: "700" }}>{t("onboarding.notif.sample1")}</T>
          <T variant="bodyS" muted>{t("onboarding.notif.sample1Body")}</T>
        </Card>
        <Card>
          <T style={{ fontWeight: "700" }}>{t("onboarding.notif.sample2")}</T>
          <T variant="bodyS" muted>{t("onboarding.notif.sample2Body")}</T>
        </Card>
      </View>
      <View style={{ gap: 8 }}>
        <T variant="h2">{t("onboarding.notif.title")}</T>
        <T muted>{t("onboarding.notif.body")}</T>
      </View>
    </Page>
  );
}
