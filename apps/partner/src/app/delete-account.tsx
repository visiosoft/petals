import { useState } from "react";
import { router } from "expo-router";
import { Screen, T, useAuth } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { Banner, Loader, TopBar } from "../components/common";
import { Card, PillButton } from "../components/ui";
import { useApi } from "../hooks/useApi";

type Blocker = "account_suspended" | "open_jobs" | "unsettled_earnings" | "open_issue" | "active_sos";

/** Permanently delete the cleaner account. Jobs, pay and reports have to be settled first. */
export default function DeleteAccount() {
  const { api, signOut } = useAuth();
  const { t } = useT();
  const q = useApi<{ blockers: Blocker[] }>("/v1/me/deletion");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const remove = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await api.del("/v1/me", { confirm: true });
      await signOut();
    } catch {
      setBusy(false);
      setSure(false);
      setFailed(true);
      void q.reload();
    }
  };

  const blockers = q.data?.blockers ?? [];
  return (
    <Screen>
      <TopBar title={t("delete.title")} onBack={() => router.back()} />
      <Card>
        <T style={{ fontWeight: "700" }}>{t("delete.removedTitle")}</T>
        <T variant="bodyS" muted>{t("delete.removed")}</T>
        <T style={{ fontWeight: "700", marginTop: 6 }}>{t("delete.keptTitle")}</T>
        <T variant="bodyS" muted>{t("delete.kept")}</T>
      </Card>
      {failed ? <Banner tone="error" text={t("delete.failed")} /> : null}
      <Loader loading={q.loading} error={q.error} onRetry={() => void q.reload()} hasData={!!q.data}>
        {blockers.length ? (
          <>
            <Banner tone="warning" text={`${t("delete.blockedTitle")}\n${blockers.map((b) => `• ${t(`delete.blocker.${b}`)}`).join("\n")}`} />
            <PillButton tone="soft" label={t("profile.support")} onPress={() => router.push("/support")} />
          </>
        ) : sure ? (
          <>
            <Banner tone="error" text={`${t("delete.sureTitle")} ${t("delete.sureBody")}`} />
            <PillButton tone="dangerSolid" loading={busy} label={t("delete.confirm")} onPress={() => void remove()} />
            <PillButton tone="outline" disabled={busy} label={t("common.cancel")} onPress={() => setSure(false)} />
          </>
        ) : (
          <PillButton tone="dangerSolid" label={t("delete.start")} onPress={() => setSure(true)} />
        )}
      </Loader>
    </Screen>
  );
}
