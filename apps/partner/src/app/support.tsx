import { Linking } from "react-native";
import { router } from "expo-router";
import { Screen, T } from "@petals/mobile";
import { EMERGENCY_NUMBER } from "@petals/shared";
import { useT } from "../lib/i18n";
import { TopBar } from "../components/common";
import { Card, Row } from "../components/ui";

/** Partner support: questions go to the Petals team as a report; emergencies use SOS / 911. */
export default function Support() {
  const { t } = useT();
  return (
    <Screen>
      <TopBar title={t("profile.support")} onBack={() => router.back()} />
      <T muted>{t("support.body")}</T>
      <Card>
        <Row icon="cash-outline" tone="success" title={t("support.payout")} subtitle={t("support.payoutSub")} onPress={() => router.push({ pathname: "/incident-new", params: { category: "payout" } })} />
        <Row icon="help-circle-outline" tone="info" title={t("support.other")} subtitle={t("support.otherSub")} onPress={() => router.push({ pathname: "/incident-new", params: { category: "other" } })} />
        <Row icon="flag-outline" tone="warning" title={t("incident.report")} onPress={() => router.push("/incident-new")} />
        <Row icon="list-outline" tone="neutral" title={t("profile.incidents")} onPress={() => router.push("/incidents")} />
      </Card>
      <Card>
        <Row danger icon="warning" title={t("support.sos")} subtitle={t("support.sosSub")} onPress={() => router.push("/sos")} />
        <Row danger icon="call-outline" title={t("sos.call911")} onPress={() => void Linking.openURL(`tel:${EMERGENCY_NUMBER}`).catch(() => {})} />
      </Card>
    </Screen>
  );
}
