import { Linking } from "react-native";
import { router } from "expo-router";
import { Card, Row, Screen, T } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { TopBar } from "../components/common";

/** Partner support: questions go to the Petals team as a report; emergencies use SOS / 999. */
export default function Support() {
  const { t } = useT();
  return (
    <Screen>
      <TopBar title={t("profile.support")} onBack={() => router.back()} />
      <T muted>{t("support.body")}</T>
      <Card>
        <Row title={t("support.payout")} subtitle={t("support.payoutSub")} onPress={() => router.push({ pathname: "/incident-new", params: { category: "payout" } })} />
        <Row title={t("support.other")} subtitle={t("support.otherSub")} onPress={() => router.push({ pathname: "/incident-new", params: { category: "other" } })} />
        <Row title={t("incident.report")} onPress={() => router.push("/incident-new")} />
        <Row title={t("profile.incidents")} onPress={() => router.push("/incidents")} />
      </Card>
      <Card>
        <Row title={t("support.sos")} subtitle={t("support.sosSub")} onPress={() => router.push("/sos")} />
        <Row title={t("sos.call999")} onPress={() => void Linking.openURL("tel:999").catch(() => {})} />
      </Card>
    </Screen>
  );
}
