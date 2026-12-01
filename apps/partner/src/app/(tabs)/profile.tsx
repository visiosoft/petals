import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatPhone } from "@petals/shared";
import { Card, Pill, Row, T, useAuth, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useWork } from "../../lib/work";
import { OutlineButton, SosButton, confirm } from "../../components/common";

const DAY_KEYS = ["day.sun", "day.mon", "day.tue", "day.wed", "day.thu", "day.fri", "day.sat"] as const;

export default function Profile() {
  const tx = useT();
  const { t } = tx;
  const theme = useTheme();
  const { signOut } = useAuth();
  const { me } = usePartner();
  const work = useWork();
  if (!me) return null;
  const name = me.profile.fullName ?? me.name ?? "";
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  const expiring = me.documents.filter((d) => d.daysLeft != null && d.daysLeft <= 30).length;
  const a = me.availability;
  const days = [...a.days].sort().map((d) => t(DAY_KEYS[d]!)).join(", ");

  const doSignOut = async () => {
    if (await confirm(t("profile.signOutTitle"), t("profile.signOutBody"), t("profile.signOut"), t("common.cancel"))) {
      if (work.online) await work.setOnline(false).catch(() => {});
      await signOut();
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: theme.primarySoft, alignItems: "center", justifyContent: "center" }}>
            <T variant="h3" style={{ color: theme.primary }}>{initials}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T variant="h3">{name}</T>
            <T variant="bodyS" muted>
              {t(`tier.${(["bronze", "silver", "gold"].includes(me.tier) ? me.tier : "bronze") as "bronze"}`)} · {me.code}
              {me.phone ? ` · ${formatPhone(me.phone)}` : ""}
            </T>
          </View>
          <SosButton />
        </View>

        <Card>
          <Row title={t("profile.documents")} subtitle={expiring ? t("profile.expiringCount", { n: expiring }) : t("profile.documentsOk")} onPress={() => router.push("/documents")} right={expiring ? <Pill tone="warning" label={String(expiring)} /> : undefined} />
          <Row title={t("profile.availability")} subtitle={`${days || t("profile.noDays")} · ${a.from}–${a.to}`} onPress={() => router.push("/availability")} />
          <Row title={t("profile.skills")} subtitle={t("profile.skillsCount", { skills: me.profile.skills.length, areas: me.profile.zoneIds.length })} onPress={() => router.push("/skills")} />
          <Row title={t("profile.bank")} subtitle={me.bank ? `${me.bank.bankName ?? t("bank.bank")} · •••• ${me.bank.last4}` : t("profile.noBank")} onPress={() => router.push("/bank")} />
          <Row title={t("profile.language")} subtitle={tx.locale === "es" ? "Español" : "English"} onPress={tx.toggle} right={<T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("common.switchLanguage")}</T>} />
          <Row title={t("profile.notifications")} subtitle={work.unreadNotifications ? t("profile.unread", { n: work.unreadNotifications }) : null} onPress={() => router.push("/notifications")} />
        </Card>

        <Card>
          <Row title={t("profile.support")} subtitle={t("profile.supportSub")} onPress={() => router.push("/support")} />
          <Row title={t("incident.report")} onPress={() => router.push("/incident-new")} />
          <Row title={t("profile.incidents")} onPress={() => router.push("/incidents")} />
        </Card>

        <OutlineButton label={t("profile.signOut")} onPress={() => void doSignOut()} />
        <T variant="caption" muted style={{ textAlign: "center" }}>{t("profile.darkModeNote")}</T>
      </ScrollView>
    </SafeAreaView>
  );
}
