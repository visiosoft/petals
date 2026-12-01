import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { Redirect, router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, ErrorBanner, T, useAuth, useTheme } from "@petals/mobile";
import { usePartner } from "../lib/partner";
import { useT } from "../lib/i18n";
import type { StringKey } from "../strings";
import { Banner, OutlineButton } from "../components/common";
import { HeroPhoto } from "../components/HeroPhoto";
import { Card, CheckCircle, IconBadge, PillButton } from "../components/ui";

function Check({ done, label, sub }: { done: boolean; label: string; sub?: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center", minHeight: 48 }}>
      <CheckCircle state={done ? "done" : "open"} />
      <View style={{ flex: 1 }}>
        <T variant="bodyM" style={{ fontWeight: "700" }}>{label}</T>
        {sub ? <T variant="bodyS" muted>{sub}</T> : null}
      </View>
    </View>
  );
}

/** Page shell: photo hero with the headline, scrolling body, footer buttons. */
function Shell({ title, footer, children, photo = true }: { title: string; footer: ReactNode; children: ReactNode; photo?: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 12 }}>
        {photo ? (
          <HeroPhoto height={300}>
            <T variant="h1" style={{ fontWeight: "800", maxWidth: "62%" }}>{title}</T>
          </HeroPhoto>
        ) : (
          <SafeAreaView edges={["top"]}>
            <View style={{ padding: 20, paddingTop: 32, gap: 12 }}>
              <IconBadge name="alert-circle" tone="warning" size={56} />
              <T variant="h1" style={{ fontWeight: "800" }}>{title}</T>
            </View>
          </SafeAreaView>
        )}
        <View style={{ padding: 20, gap: 14 }}>{children}</View>
      </ScrollView>
      <SafeAreaView edges={["bottom"]}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 8 }}>{footer}</View>
      </SafeAreaView>
    </View>
  );
}

/** Application submitted / changes requested / not approved. */
export default function Review() {
  const { me, refresh, loading } = usePartner();
  const { signOut } = useAuth();
  const { t, toggle } = useT();

  if (!me) return <Redirect href="/" />;
  if (me.applicationStatus === "approved" || me.applicationStatus === "draft") return <Redirect href="/" />;
  const first = (me.profile.fullName ?? me.name ?? "").split(" ")[0] ?? "";
  const footer = (
    <>
      <OutlineButton label={t("common.switchLanguage")} icon="language-outline" onPress={toggle} />
      <Button variant="ghost" label={t("profile.signOut")} onPress={() => void signOut()} />
    </>
  );

  if (me.applicationStatus === "rejected") {
    return (
      <Shell title={t("review.rejectedTitle")} footer={footer} photo={false}>
        <T muted>{t("review.rejectedBody")}</T>
        {me.reviewNote ? <Banner tone="error" text={me.reviewNote} /> : null}
      </Shell>
    );
  }

  if (me.applicationStatus === "changes_requested") {
    const rejected = me.documents.filter((d) => d.status === "rejected");
    const count = Math.max(1, rejected.length);
    const target = rejected.length ? { pathname: "/signup" as const, params: { step: rejected[0]!.type === "selfie" ? "3" : "2" } } : "/signup";
    return (
      <Shell title={count === 1 ? t("review.changesOne") : t("review.changesMany", { n: count })} footer={footer} photo={false}>
        {me.reviewNote ? <Banner tone="warning" text={me.reviewNote} /> : null}
        {rejected.map((d) => (
          <Card key={d.id}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <IconBadge name="document-text-outline" tone="error" />
              <T variant="h4" style={{ flex: 1, fontWeight: "800" }}>{t(`doc.${d.type}` as StringKey)}</T>
            </View>
            <ErrorBanner message={d.rejectReason ?? t("review.needsNewPhoto")} />
            <PillButton
              tone="soft"
              icon="cloud-upload-outline"
              label={d.daysLeft != null && d.daysLeft < 0 ? t("review.upload") : t("docs.retake")}
              onPress={() => router.push({ pathname: "/signup", params: { step: d.type === "selfie" ? "3" : "2" } })}
            />
          </Card>
        ))}
        <T muted>{t("review.changesFooter")}</T>
        <PillButton label={t("review.fixAndResubmit")} icon="arrow-forward" onPress={() => router.push(target)} />
      </Shell>
    );
  }

  return (
    <Shell title={t("review.title", { name: first })} footer={footer}>
      <T muted>{t("review.body")}</T>
      <Card>
        <Check done label={t("review.step.submitted")} />
        <Check done={(me.quizScore ?? 0) >= 4} label={t("review.step.training", { score: me.quizScore ?? 0, total: 5 })} />
        <Check done={false} label={t("review.step.checks")} sub={t("review.inProgress")} />
        <Check done={false} label={t("review.step.kit")} sub={t("review.afterApproval")} />
      </Card>
      <PillButton tone="soft" icon="refresh" label={t("review.checkStatus")} onPress={() => void refresh()} loading={loading} />
    </Shell>
  );
}
