import { useState } from "react";
import { router } from "expo-router";
import { T, useAuth } from "@petals/mobile";
import { Async, Banner, Btn, Card, Page } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";

type Blocker = "account_suspended" | "open_bookings" | "active_subscription" | "wallet_balance" | "business_owner" | "open_issue";

/** Permanently delete the account. Money, bookings and disputes have to be settled first. */
export default function DeleteAccount() {
  const { api, signOut } = useAuth();
  const { t } = useT();
  const q = useQuery<{ blockers: Blocker[] }>("/v1/me/deletion");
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
      void q.reload(true);
    }
  };

  return (
    <Page onBack title={t("delete.title")} onRefresh={q.refresh} refreshing={q.refreshing}>
      <Card style={{ gap: 10 }}>
        <T style={{ fontWeight: "700" }}>{t("delete.removedTitle")}</T>
        <T variant="bodyS" muted>{t("delete.removed")}</T>
        <T style={{ fontWeight: "700", marginTop: 6 }}>{t("delete.keptTitle")}</T>
        <T variant="bodyS" muted>{t("delete.kept")}</T>
      </Card>
      {failed ? <Banner tone="error" body={t("delete.failed")} /> : null}
      <Async data={q.data} error={q.error} loading={q.loading} onRetry={() => q.reload()}>
        {({ blockers }) =>
          blockers.length ? (
            <>
              <Banner tone="warning" title={t("delete.blockedTitle")} body={blockers.map((b) => `• ${t(`delete.blocker.${b}`)}`).join("\n")} />
              <Btn variant="secondary" label={t("account.help")} onPress={() => router.push("/issues")} />
            </>
          ) : sure ? (
            <>
              <Banner tone="error" title={t("delete.sureTitle")} body={t("delete.sureBody")} />
              <Btn variant="danger" loading={busy} label={t("delete.confirm")} onPress={() => void remove()} />
              <Btn variant="ghost" disabled={busy} label={t("common.cancel")} onPress={() => setSure(false)} />
            </>
          ) : (
            <Btn variant="danger" label={t("delete.start")} onPress={() => setSure(true)} />
          )
        }
      </Async>
    </Page>
  );
}
