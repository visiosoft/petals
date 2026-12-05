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
import { BrandGradient, Card, Heading, ON_HEADER_MUTED, OVERLAP, PillButton, Row, StatusPill, SummaryCard, SummaryStats } from "../../components/ui";
import { LightStatusBar } from "../../components/LightStatusBar";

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
      <LightStatusBar />
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
        <BrandGradient>
          <SafeAreaView edges={["top"]}>
            <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: me.stats ? OVERLAP + 16 : 18, flexDirection: "row", alignItems: "center", gap: 14 }}>
              <Avatar name={name} size={64} verified />
              <View style={{ flex: 1, gap: 4 }}>
                <T variant="h3" numberOfLines={2} style={{ color: "#FFFFFF", fontWeight: "800" }}>{name}</T>
                <T variant="caption" style={{ color: ON_HEADER_MUTED }}>
                  {me.code}
                  {me.phone ? ` · ${formatPhone(me.phone)}` : ""}
                </T>
                <StatusPill tone={tier === "gold" ? "warning" : "neutral"} icon="ribbon-outline" label={t(`tier.${tier}`)} />
              </View>
              <SosButton size={42} />
            </View>
          </SafeAreaView>
        </BrandGradient>

        {me.stats ? (
          <SummaryCard>
            <SummaryStats
              items={[
                { icon: "star", tint: "#F5A623", label: t("perf.rating"), value: me.stats.rating != null ? String(me.stats.rating) : t("home.noRating"), onPress: () => router.push("/earnings") },
                { icon: "checkmark-done", label: t("home.jobs"), value: String(me.stats.jobsDone) },
                { icon: "time-outline", label: t("perf.onTime"), value: `${me.stats.onTimePct}%` },
              ]}
            />
          </SummaryCard>
        ) : null}

        <View style={{ padding: 16, gap: 10 }}>
          <Heading>{t("profile.sectionWork")}</Heading>
          <Card>
            <Row icon="document-text-outline" title={t("profile.documents")} subtitle={expiring ? t("profile.expiringCount", { n: expiring }) : t("profile.documentsOk")} onPress={() => router.push("/documents")} right={expiring ? <StatusPill tone="warning" label={String(expiring)} /> : undefined} />
            <Row icon="calendar-outline" tone="info" title={t("profile.availability")} subtitle={`${days || t("profile.noDays")} · ${clockTime(a.from, tx.locale)}–${clockTime(a.to, tx.locale)}`} onPress={() => router.push("/availability")} />
            <Row icon="sparkles-outline" title={t("profile.skills")} subtitle={t("profile.skillsCount", { skills: me.profile.skills.length, areas: me.profile.zoneIds.length })} onPress={() => router.push("/skills")} />
          </Card>

          <Heading>{t("profile.sectionAccount")}</Heading>
          <Card>
            <Row icon="card-outline" tone="success" title={t("profile.bank")} subtitle={me.bank ? `${me.bank.bankName ?? t("bank.bank")} · •••• ${me.bank.last4}` : t("profile.noBank")} onPress={() => router.push("/bank")} />
            <Row icon="language-outline" tone="info" title={t("profile.language")} subtitle={tx.locale === "es" ? "Español" : "English"} onPress={tx.toggle} right={<T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("common.switchLanguage")}</T>} />
            <Row icon="notifications-outline" tone="accent" title={t("profile.notifications")} subtitle={work.unreadNotifications ? t("profile.unread", { n: work.unreadNotifications }) : null} onPress={() => router.push("/notifications")} />
          </Card>

          <Heading>{t("profile.sectionHelp")}</Heading>
          <Card>
            <Row icon="chatbubbles-outline" title={t("profile.support")} subtitle={t("profile.supportSub")} onPress={() => router.push("/support")} />
            <Row icon="flag-outline" tone="warning" title={t("incident.report")} onPress={() => router.push("/incident-new")} />
            <Row icon="list-outline" tone="neutral" title={t("profile.incidents")} onPress={() => router.push("/incidents")} />
            <Row icon="trash-outline" danger title={t("delete.title")} onPress={() => router.push("/delete-account")} />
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
