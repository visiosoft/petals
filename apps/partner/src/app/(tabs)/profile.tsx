import { ScrollView, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatPhone } from "@petals/shared";
import { Avatar, Icon, T, useAuth, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { usePartner } from "../../lib/partner";
import { useWork } from "../../lib/work";
import { clockTime } from "../../lib/dates";
import { SosButton, confirm } from "../../components/common";
import { BrandGradient, Card, PillButton, Row, StatusPill } from "../../components/ui";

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
  const expiring = me.documents.filter((d) => d.daysLeft != null && d.daysLeft <= 30).length;
  const a = me.availability;
  const days = [...a.days].sort().map((d) => t(DAY_KEYS[d]!)).join(", ");
  const tier: "bronze" | "silver" | "gold" = me.tier === "gold" || me.tier === "silver" ? me.tier : "bronze";

  const doSignOut = async () => {
    if (await confirm(t("profile.signOutTitle"), t("profile.signOutBody"), t("profile.signOut"), t("common.cancel"))) {
      if (work.online) await work.setOnline(false).catch(() => {});
      await signOut();
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
        <BrandGradient>
          <SafeAreaView edges={["top"]}>
            <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24, gap: 14 }}>
              <View style={{ alignItems: "flex-end" }}>
                <SosButton />
              </View>
              <View style={{ alignItems: "center", gap: 8 }}>
                <Avatar name={name} size={88} verified />
                <T variant="h2" style={{ color: "#FFFFFF", fontWeight: "800", textAlign: "center" }}>{name}</T>
                <T variant="bodyS" style={{ color: "rgba(255,255,255,0.8)", textAlign: "center" }}>
                  {me.code}
                  {me.phone ? ` · ${formatPhone(me.phone)}` : ""}
                </T>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                  <StatusPill tone={tier === "gold" ? "warning" : "neutral"} icon="ribbon-outline" label={t(`tier.${tier}`)} />
                  {me.stats?.rating != null ? <StatusPill tone="warning" icon="star" label={`${me.stats.rating} (${me.stats.ratingCount})`} /> : null}
                </View>
              </View>
            </View>
          </SafeAreaView>
        </BrandGradient>

        <View style={{ padding: 20, gap: 14 }}>
          <Card>
            <Row icon="document-text-outline" title={t("profile.documents")} subtitle={expiring ? t("profile.expiringCount", { n: expiring }) : t("profile.documentsOk")} onPress={() => router.push("/documents")} right={expiring ? <StatusPill tone="warning" label={String(expiring)} /> : undefined} />
            <Row icon="calendar-outline" tone="info" title={t("profile.availability")} subtitle={`${days || t("profile.noDays")} · ${clockTime(a.from, tx.locale)}–${clockTime(a.to, tx.locale)}`} onPress={() => router.push("/availability")} />
            <Row icon="sparkles-outline" title={t("profile.skills")} subtitle={t("profile.skillsCount", { skills: me.profile.skills.length, areas: me.profile.zoneIds.length })} onPress={() => router.push("/skills")} />
            <Row icon="card-outline" tone="success" title={t("profile.bank")} subtitle={me.bank ? `${me.bank.bankName ?? t("bank.bank")} · •••• ${me.bank.last4}` : t("profile.noBank")} onPress={() => router.push("/bank")} />
            <Row icon="language-outline" tone="info" title={t("profile.language")} subtitle={tx.locale === "es" ? "Español" : "English"} onPress={tx.toggle} right={<T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("common.switchLanguage")}</T>} />
            <Row icon="notifications-outline" tone="accent" title={t("profile.notifications")} subtitle={work.unreadNotifications ? t("profile.unread", { n: work.unreadNotifications }) : null} onPress={() => router.push("/notifications")} />
          </Card>

          <Card>
            <Row icon="chatbubbles-outline" title={t("profile.support")} subtitle={t("profile.supportSub")} onPress={() => router.push("/support")} />
            <Row icon="flag-outline" tone="warning" title={t("incident.report")} onPress={() => router.push("/incident-new")} />
            <Row icon="list-outline" tone="neutral" title={t("profile.incidents")} onPress={() => router.push("/incidents")} />
          </Card>

          <PillButton label={t("profile.signOut")} tone="danger" icon="log-out-outline" onPress={() => void doSignOut()} />
          <View style={{ flexDirection: "row", gap: 6, justifyContent: "center", alignItems: "center" }}>
            <Icon name="moon-outline" size={14} color={theme.textMuted} />
            <T variant="caption" muted style={{ textAlign: "center", flexShrink: 1 }}>{t("profile.darkModeNote")}</T>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
