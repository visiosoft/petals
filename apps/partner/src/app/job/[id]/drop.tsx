import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Chip, ErrorBanner, Field, Screen, T, useAuth } from "@petals/mobile";
import { useT } from "../../../lib/i18n";
import { useWork } from "../../../lib/work";
import { useJob } from "../../../hooks/useJob";
import { Banner, OutlineButton, TopBar } from "../../../components/common";

/** "Can't make it": gives the job back to dispatch (a strike if within 24 h). */
export default function Drop() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, err, dt } = useT();
  const { api } = useAuth();
  const work = useWork();
  const { job } = useJob(id);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const within24h = job ? new Date(job.startAt).getTime() - Date.now() < 24 * 3600_000 : false;
  const presets = [t("drop.unwell"), t("drop.emergency"), t("drop.transport"), t("drop.clash")];

  const drop = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/v1/partner/jobs/${id}/drop`, { reason: reason.trim() });
      work.bumpJobs();
      router.replace("/home");
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<OutlineButton tone="danger" label={t("drop.confirm")} onPress={() => void drop()} loading={busy} disabled={reason.trim().length < 3} />}>
      <TopBar title={t("drop.title")} subtitle={job ? `#${job.ref} · ${dt(job.startAt)}` : null} onBack={() => router.back()} sos={false} />
      <T muted>{t("drop.subtitle")}</T>
      {within24h ? <Banner tone="warning" text={t("drop.strikeWarning")} /> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {presets.map((p) => <Chip key={p} label={p} selected={reason === p} onPress={() => setReason(p)} />)}
      </View>
      <Field label={t("drop.reason")} value={reason} onChangeText={setReason} maxLength={300} multiline />
      <ErrorBanner message={error} />
    </Screen>
  );
}
