import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { T, useAuth } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { offerScreen, useWork } from "../lib/work";
import { SosButton, useCountdown } from "../components/common";

const DARK = { bg: "#0B1413", cell: "#1E2B29", text: "#F4F6F5", muted: "#A3B1AE", accent: "#5EEAD4", line: "#3B4A47" };
const OFFER_SECONDS = 30;

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.cell}>
      <T variant="caption" style={{ color: DARK.muted }}>{label}</T>
      <T variant="bodyL" style={{ color: DARK.text, fontWeight: "700" }} numberOfLines={2}>{value}</T>
    </View>
  );
}

/** Full-screen job offer (dark, per design): payout, details, 30 s countdown, Accept / Decline. */
export default function OfferScreen() {
  const tx = useT();
  const { t } = tx;
  const { api } = useAuth();
  const work = useWork();
  const offer = work.offers[0] ?? null;
  const left = useCountdown(offer?.expiresAt);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    offerScreen.open = true;
    return () => {
      offerScreen.open = false;
    };
  }, []);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  // A notice about the previous offer fades when the next one is shown.
  useEffect(() => {
    if (!offer || !notice) return;
    const id = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(id);
  }, [offer?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Expired while open.
  useEffect(() => {
    if (offer && left === 0) {
      setNotice(t("offer.expired"));
      work.removeOffer(offer.id);
    }
  }, [left, offer]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nothing left to show: close after a moment so they can read the notice.
  useEffect(() => {
    if (offer) return;
    const id = setTimeout(close, notice ? 1800 : 0);
    return () => clearTimeout(id);
  }, [offer, notice]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!offer) {
    return (
      <SafeAreaView style={[styles.fill, { alignItems: "center", justifyContent: "center", padding: 24 }]}>
        <T variant="h3" style={{ color: DARK.text, textAlign: "center" }}>{notice ?? t("offer.none")}</T>
      </SafeAreaView>
    );
  }

  const accept = async () => {
    setBusy("accept");
    try {
      await api.post(`/v1/partner/offers/${offer.id}/accept`);
      work.removeOffer(offer.id);
      work.bumpJobs();
      router.replace(`/job/${offer.bookingId}`);
    } catch (e) {
      const code = (e as { code?: string }).code;
      setNotice(tx.err(e));
      if (code === "offer_gone" || code === "not_found") work.removeOffer(offer.id);
    } finally {
      setBusy(null);
    }
  };

  const decline = async () => {
    setBusy("decline");
    try {
      await api.post(`/v1/partner/offers/${offer.id}/decline`);
    } catch {
      // Already gone: nothing to decline.
    } finally {
      work.removeOffer(offer.id);
      setBusy(null);
    }
  };

  const pct = Math.min(1, left / OFFER_SECONDS);
  const extras = [
    offer.addons.length ? t("offer.addons", { list: offer.addons.map((a) => tx.name(a)).join(", ") }) : null,
    offer.bringSupplies ? t("offer.bringSupplies") : null,
    offer.notes,
  ].filter(Boolean) as string[];

  return (
    <SafeAreaView style={styles.fill} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, flexGrow: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={styles.onlinePill}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: DARK.accent }} />
            <T variant="bodyS" style={{ color: DARK.accent, fontWeight: "700" }}>{work.online ? t("home.online") : t("offer.title")}</T>
          </View>
          <SosButton />
        </View>

        <View style={{ alignItems: "center", gap: 8 }}>
          <View style={[styles.ring, { borderColor: left <= 10 ? "#F87171" : DARK.accent }]} accessibilityLabel={t("offer.secondsLeft", { n: left })}>
            <T variant="display" style={{ color: DARK.text }}>{`0:${String(left).padStart(2, "0")}`}</T>
            <T variant="caption" style={{ color: DARK.muted }}>{t("offer.toRespond")}</T>
          </View>
          <View style={{ height: 4, width: "60%", borderRadius: 2, backgroundColor: DARK.cell }}>
            <View style={{ height: 4, width: `${pct * 100}%`, borderRadius: 2, backgroundColor: left <= 10 ? "#F87171" : DARK.accent }} />
          </View>
          <T variant="bodyS" style={{ color: DARK.muted, fontWeight: "600" }}>{t("offer.title")}</T>
          <T variant="display" style={{ color: DARK.text }}>{tx.money(offer.payoutFils)}</T>
          <T variant="bodyS" style={{ color: DARK.muted }}>{t("offer.payoutNote")}</T>
        </View>

        <View style={styles.grid}>
          <Cell label={t("offer.service")} value={tx.service(offer)} />
          <Cell label={t("offer.area")} value={offer.area || "—"} />
          <Cell label={t("offer.when")} value={tx.dt(offer.startAt)} />
          <Cell label={t("offer.duration")} value={tx.hours(offer.durationMin) + (offer.cleaners > 1 ? ` · ${t("job.cleaners", { n: offer.cleaners })}` : "")} />
          <Cell label={t("offer.property")} value={tx.property(offer.propertyType, offer.bedrooms) || (offer.units ? t("offer.units", { n: offer.units }) : "—")} />
          <Cell
            label={t("offer.distance")}
            value={offer.distanceKm != null ? `${offer.distanceKm.toFixed(1)} km${offer.etaMin != null ? ` · ${t("fmt.min", { n: offer.etaMin })}` : ""}` : "—"}
          />
        </View>
        {extras.length ? (
          <View style={styles.cell}>
            <T variant="bodyM" style={{ color: "#D5DBDA" }}>{extras.join(" · ")}</T>
          </View>
        ) : null}
        {work.offers.length > 1 ? <T variant="bodyS" style={{ color: DARK.muted, textAlign: "center" }}>{t("offer.more", { n: work.offers.length - 1 })}</T> : null}
        {notice ? <T variant="bodyM" style={{ color: "#FCA5A5", textAlign: "center", fontWeight: "600" }}>{notice}</T> : null}

        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => void decline()} style={[styles.btn, styles.decline, { flex: 1, opacity: busy ? 0.6 : 1 }]}>
            <T variant="button" style={{ color: DARK.text }}>{busy === "decline" ? "…" : t("offer.decline")}</T>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={!!busy || left === 0} onPress={() => void accept()} style={[styles.btn, { flex: 2, backgroundColor: DARK.accent, opacity: busy || left === 0 ? 0.6 : 1 }]}>
            <T variant="button" style={{ color: DARK.bg, fontWeight: "800" }}>{busy === "accept" ? "…" : t("offer.accept")}</T>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: DARK.bg },
  onlinePill: { flexDirection: "row", alignItems: "center", gap: 8, height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: "#13332E" },
  ring: { width: 140, height: 140, borderRadius: 70, borderWidth: 8, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { backgroundColor: DARK.cell, borderRadius: 14, padding: 14, gap: 4, flexGrow: 1, flexBasis: "45%" },
  btn: { height: 56, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  decline: { borderWidth: 1.5, borderColor: DARK.line },
});
