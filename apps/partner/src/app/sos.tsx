import { useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Card, ErrorBanner, Loading, Screen, T, useAuth } from "@petals/mobile";
import { EMERGENCY_NUMBER } from "@petals/shared";
import { useT } from "../lib/i18n";
import { tryPoint } from "../lib/device";
import type { SosEvent } from "../lib/types";
import { OutlineButton, SOS_RED } from "../components/common";

/** SOS: confirm → alert ops with location → "Help is on the way" with cancel and Call 911. */
export default function Sos() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const tx = useT();
  const { t } = tx;
  const { api } = useAuth();
  const [active, setActive] = useState<SosEvent | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  // Asked on this screen: system pop-ups don't appear in the browser version.
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<SosEvent | null>("/v1/partner/sos/active").then(
      (s) => {
        setActive(s);
        setChecking(false);
      },
      () => setChecking(false),
    );
  }, [api]);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const call911 = () => void Linking.openURL(`tel:${EMERGENCY_NUMBER}`).catch(() => setError(t("sos.callFailed")));

  const raise = async () => {
    setBusy(true);
    setError(null);
    try {
      const at = await tryPoint();
      const s = await api.post<SosEvent>("/v1/partner/sos", { bookingId: bookingId || null, ...(at && { lat: at.lat, lng: at.lng }) });
      setActive(s);
      setConfirming(false);
    } catch (e) {
      setError(tx.err(e));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!active) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/v1/partner/sos/${active.id}/cancel`);
      setActive(null);
      close();
    } catch (e) {
      if ((e as { code?: string }).code === "not_found") {
        setActive(null);
        close();
      } else setError(tx.err(e));
    } finally {
      setBusy(false);
    }
  };

  if (checking) return <Loading />;

  if (active) {
    return (
      <Screen
        footer={
          <>
            <Pressable accessibilityRole="button" onPress={call911} style={{ minHeight: 56, borderRadius: 999, backgroundColor: SOS_RED, alignItems: "center", justifyContent: "center" }}>
              <T variant="button" style={{ color: "#FFFFFF", fontWeight: "800" }}>{t("sos.call911")}</T>
            </Pressable>
            <OutlineButton label={t("sos.imSafe")} onPress={() => void cancel()} loading={busy} />
          </>
        }
      >
        <View style={{ alignItems: "center", gap: 12, marginTop: 32 }}>
          <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: SOS_RED, alignItems: "center", justifyContent: "center", borderWidth: 10, borderColor: "rgba(220,38,38,0.25)" }}>
            <T variant="h2" style={{ color: "#FFFFFF" }}>SOS</T>
          </View>
          <T variant="h1" style={{ textAlign: "center" }}>{t("sos.helpTitle")}</T>
          <T muted style={{ textAlign: "center" }}>{t("sos.helpBody")}</T>
        </View>
        <Card>
          <T variant="bodyS" muted>{t("sos.location")}</T>
          <T variant="h4">{active.lat != null && active.lng != null ? `${active.lat.toFixed(5)}, ${active.lng.toFixed(5)}` : t("sos.noLocation")}</T>
          <T variant="bodyS" muted>{t("sos.sentAt")}</T>
          <T variant="h4">{tx.time(active.createdAt)}</T>
        </Card>
        <ErrorBanner message={error} />
      </Screen>
    );
  }

  if (confirming) {
    return (
      <Screen
        footer={
          <>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void raise()} style={{ minHeight: 56, borderRadius: 999, backgroundColor: SOS_RED, alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : 1 }}>
              <T variant="button" style={{ color: "#FFFFFF", fontWeight: "800" }}>{busy ? t("sos.sending") : t("sos.confirmYes")}</T>
            </Pressable>
            <OutlineButton label={t("common.cancel")} onPress={() => setConfirming(false)} disabled={busy} />
          </>
        }
      >
        <View style={{ alignItems: "center", gap: 12, marginTop: 80 }}>
          <T variant="h1" style={{ textAlign: "center" }}>{t("sos.confirmTitle")}</T>
          <T muted style={{ textAlign: "center" }}>{t("sos.confirmBody")}</T>
          <Pressable accessibilityRole="button" onPress={call911} style={{ minHeight: 48, justifyContent: "center" }}>
            <T variant="button" style={{ color: SOS_RED }}>{t("sos.call911")}</T>
          </Pressable>
          <ErrorBanner message={error} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen footer={<OutlineButton label={t("common.cancel")} onPress={close} />}>
      <View style={{ alignItems: "center", gap: 16, marginTop: 40 }}>
        <T variant="h1" style={{ textAlign: "center" }}>{t("sos.title")}</T>
        <T muted style={{ textAlign: "center" }}>{t("sos.body")}</T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("sos.send")}
          disabled={busy}
          onPress={() => setConfirming(true)}
          style={({ pressed }) => ({ width: 200, height: 200, borderRadius: 100, backgroundColor: SOS_RED, alignItems: "center", justifyContent: "center", borderWidth: 14, borderColor: "rgba(220,38,38,0.25)", opacity: busy ? 0.6 : pressed ? 0.85 : 1, marginVertical: 16 })}
        >
          <T variant="display" style={{ color: "#FFFFFF" }}>SOS</T>
          <T variant="bodyS" style={{ color: "#FFFFFF", fontWeight: "700" }}>{busy ? t("sos.sending") : t("sos.tap")}</T>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={call911} style={{ minHeight: 48, justifyContent: "center" }}>
          <T variant="button" style={{ color: SOS_RED }}>{t("sos.call911")}</T>
        </Pressable>
        <ErrorBanner message={error} />
      </View>
    </Screen>
  );
}
