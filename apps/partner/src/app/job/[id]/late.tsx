import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Chip, ErrorBanner, Field, Screen, SectionTitle, T, useAuth } from "@petals/mobile";
import { useT } from "../../../lib/i18n";
import { TopBar } from "../../../components/common";

const MINUTES = [5, 10, 15, 20, 30, 45, 60];

/** Running late: minutes + reason; the customer and ops are told. */
export default function Late() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { t, err } = useT();
  const { api } = useAuth();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reasons = [t("late.traffic"), t("late.previousJob"), t("late.parking"), t("late.transport")];

  const send = async () => {
    if (!minutes) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/v1/partner/jobs/${id}/late`, { minutes, ...(reason.trim() && { reason: reason.trim() }) });
      router.back();
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Button label={t("late.send")} onPress={() => void send()} loading={busy} disabled={!minutes} />}>
      <TopBar title={t("late.title")} onBack={() => router.back()} bookingId={id} />
      <T muted>{t("late.subtitle", { name: name ?? t("late.theCustomer") })}</T>
      <SectionTitle>{t("late.howLate")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {MINUTES.map((m) => <Chip key={m} label={t("fmt.min", { n: m })} selected={minutes === m} onPress={() => setMinutes(m)} />)}
      </View>
      <SectionTitle>{t("late.why")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {reasons.map((r) => <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(r)} />)}
      </View>
      <Field label={t("late.reason")} value={reason} onChangeText={setReason} maxLength={200} />
      <ErrorBanner message={error} />
    </Screen>
  );
}
