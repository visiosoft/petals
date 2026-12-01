import { View } from "react-native";
import { Redirect, router } from "expo-router";
import { Button, Card, ErrorBanner, Screen, T, useAuth, useTheme } from "@petals/mobile";
import { usePartner } from "../lib/partner";
import { useT } from "../lib/i18n";
import type { StringKey } from "../strings";
import { Banner, OutlineButton } from "../components/common";

function Check({ done, label, sub }: { done: boolean; label: string; sub?: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center", minHeight: 44 }}>
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: done ? theme.primary : "transparent",
          borderWidth: done ? 0 : 2,
          borderColor: theme.border,
        }}
      >
        {done ? <T variant="bodyS" style={{ color: theme.onPrimary, fontWeight: "800" }}>✓</T> : null}
      </View>
      <View style={{ flex: 1 }}>
        <T variant="bodyM" style={{ fontWeight: "600" }}>{label}</T>
        {sub ? <T variant="bodyS" muted>{sub}</T> : null}
      </View>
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
      <OutlineButton label={t("common.switchLanguage")} onPress={toggle} />
      <Button variant="ghost" label={t("profile.signOut")} onPress={() => void signOut()} />
    </>
  );

  if (me.applicationStatus === "rejected") {
    return (
      <Screen footer={footer}>
        <View style={{ marginTop: 48, gap: 12 }}>
          <T variant="h1">{t("review.rejectedTitle")}</T>
          <T muted>{t("review.rejectedBody")}</T>
          {me.reviewNote ? <Banner tone="error" text={me.reviewNote} /> : null}
        </View>
      </Screen>
    );
  }

  if (me.applicationStatus === "changes_requested") {
    const rejected = me.documents.filter((d) => d.status === "rejected");
    const count = Math.max(1, rejected.length);
    return (
      <Screen footer={footer}>
        <View style={{ marginTop: 32, gap: 12 }}>
          <T variant="h1">{count === 1 ? t("review.changesOne") : t("review.changesMany", { n: count })}</T>
          {me.reviewNote ? <Banner tone="warning" text={me.reviewNote} /> : null}
        </View>
        {rejected.map((d) => (
          <Card key={d.id}>
            <T variant="h4">{t(`doc.${d.type}` as StringKey)}</T>
            <ErrorBanner message={d.rejectReason ?? t("review.needsNewPhoto")} />
            <OutlineButton
              label={d.daysLeft != null && d.daysLeft < 0 ? t("review.upload") : t("docs.retake")}
              onPress={() => router.push({ pathname: "/signup", params: { step: d.type === "selfie" ? "3" : "2" } })}
            />
          </Card>
        ))}
        <T muted>{t("review.changesFooter")}</T>
        <Button label={t("review.fixAndResubmit")} onPress={() => router.push(rejected.length ? { pathname: "/signup", params: { step: rejected[0]!.type === "selfie" ? "3" : "2" } } : "/signup")} />
      </Screen>
    );
  }

  return (
    <Screen footer={footer}>
      <View style={{ marginTop: 32, gap: 10 }}>
        <T variant="h1">{t("review.title", { name: first })}</T>
        <T muted>{t("review.body")}</T>
      </View>
      <Card>
        <Check done label={t("review.step.submitted")} />
        <Check done={(me.quizScore ?? 0) >= 4} label={t("review.step.training", { score: me.quizScore ?? 0, total: 5 })} />
        <Check done={false} label={t("review.step.checks")} sub={t("review.inProgress")} />
        <Check done={false} label={t("review.step.kit")} sub={t("review.afterApproval")} />
      </Card>
      <OutlineButton label={t("review.checkStatus")} onPress={() => void refresh()} loading={loading} />
    </Screen>
  );
}
