import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon, T, useAuth, type IconName } from "@petals/mobile";
import { kmToMiles } from "@petals/shared";
import { useT } from "../lib/i18n";
import { offerScreen, useWork } from "../lib/work";
import { SosButton, useCountdown } from "../components/common";

const DARK = { bg: "#0E0D1C", cell: "#211F3A", text: "#F4F3FF", muted: "#A9A6C8", accent: "#B3A8FF", line: "#3A3760" };
const OFFER_SECONDS = 30;

function Cell({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={styles.cell}>
      <View style={styles.cellIcon}>
        <Icon name={icon} size={18} color={DARK.accent} />
      </View>
      <T variant="caption" style={{ color: DARK.muted }}>{label}</T>
      <T variant="bodyM" style={{ color: DARK.text, fontWeight: "700" }} numberOfLines={3}>{value}</T>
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
  const urgent = left <= 10;
  const chips = [
    ...offer.addons.map((a) => tx.name(a)),
    offer.bringSupplies ? t("offer.bringSupplies") : null,
  ].filter(Boolean) as string[];

  return (
    <SafeAreaView style={styles.fill} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, flexGrow: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={styles.onlinePill}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#22C55E" }} />
            <T variant="bodyS" style={{ color: DARK.accent, fontWeight: "700" }}>{work.online ? t("home.online") : t("offer.title")}</T>
          </View>
          <SosButton />
        </View>

        <View style={styles.hero}>
          <T variant="bodyS" style={{ color: DARK.muted, fontWeight: "700" }}>{t("offer.title")}</T>
          <T variant="display" style={{ color: DARK.text, fontSize: 52, lineHeight: 60, fontWeight: "800" }} adjustsFontSizeToFit numberOfLines={1}>{tx.money(offer.payoutFils)}</T>
          <T variant="bodyS" style={{ color: DARK.muted, textAlign: "center" }}>{t("offer.payoutNote")}</T>
          <View style={{ alignItems: "center", gap: 10, marginTop: 8 }}>
            <View style={[styles.ring, { borderColor: urgent ? "#F87171" : DARK.accent }]} accessibilityLabel={t("offer.secondsLeft", { n: left })}>
              <T variant="display" style={{ color: DARK.text }}>{`0:${String(left).padStart(2, "0")}`}</T>
              <T variant="caption" style={{ color: DARK.muted }}>{t("offer.toRespond")}</T>
            </View>
            <View style={{ height: 8, width: "70%", borderRadius: 4, backgroundColor: "#2E2B52" }}>
              <View style={{ height: 8, width: `${pct * 100}%`, borderRadius: 4, backgroundColor: urgent ? "#F87171" : DARK.accent }} />
            </View>
          </View>
        </View>

        <View style={styles.grid}>
          <Cell icon="sparkles-outline" label={t("offer.service")} value={tx.service(offer)} />
          <Cell icon="location-outline" label={t("offer.area")} value={offer.area || "—"} />
          <Cell icon="calendar-outline" label={t("offer.when")} value={tx.dt(offer.startAt)} />
          <Cell icon="time-outline" label={t("offer.duration")} value={tx.hours(offer.durationMin) + (offer.cleaners > 1 ? ` · ${t("job.cleaners", { n: offer.cleaners })}` : "")} />
          <Cell icon="home-outline" label={t("offer.property")} value={tx.property(offer.propertyType, offer.bedrooms) || (offer.units ? t("offer.units", { n: offer.units }) : "—")} />
          <Cell
            icon="navigate-outline"
            label={t("offer.distance")}
            value={offer.distanceKm != null ? `${kmToMiles(offer.distanceKm).toFixed(1)} mi${offer.etaMin != null ? ` · ${t("fmt.min", { n: offer.etaMin })}` : ""}` : "—"}
          />
        </View>
        {chips.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {chips.map((c) => (
              <View key={c} style={styles.chip}>
                <T variant="bodyS" style={{ color: DARK.accent, fontWeight: "700" }}>{c}</T>
              </View>
            ))}
          </View>
        ) : null}
        {offer.notes ? (
          <View style={styles.cell}>
            <T variant="bodyM" style={{ color: "#D9D6F5" }}>{offer.notes}</T>
          </View>
        ) : null}
        {work.offers.length > 1 ? <T variant="bodyS" style={{ color: DARK.muted, textAlign: "center" }}>{t("offer.more", { n: work.offers.length - 1 })}</T> : null}
        {notice ? <T variant="bodyM" style={{ color: "#FCA5A5", textAlign: "center", fontWeight: "600" }}>{notice}</T> : null}

        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => void decline()} style={[styles.btn, styles.decline, { flex: 1, opacity: busy ? 0.6 : 1 }]}>
            <T variant="button" style={{ color: DARK.text }}>{busy === "decline" ? "…" : t("offer.decline")}</T>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={!!busy || left === 0} onPress={() => void accept()} style={[styles.btn, { flex: 2, backgroundColor: DARK.accent, opacity: busy || left === 0 ? 0.6 : 1, flexDirection: "row", gap: 8 }]}>
            {busy === "accept" ? null : <Icon name="checkmark-circle" size={22} color={DARK.bg} />}
            <T variant="button" style={{ color: DARK.bg, fontWeight: "800", fontSize: 17 }}>{busy === "accept" ? "…" : t("offer.accept")}</T>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: DARK.bg },
  onlinePill: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: "#26234A" },
  hero: { alignItems: "center", gap: 4, backgroundColor: "#17162A", borderRadius: 28, padding: 20 },
  ring: { width: 120, height: 120, borderRadius: 60, borderWidth: 8, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { backgroundColor: DARK.cell, borderRadius: 20, padding: 14, gap: 4, flexGrow: 1, flexBasis: "45%" },
  cellIcon: { width: 32, height: 32, borderRadius: 12, backgroundColor: "#26234A", alignItems: "center", justifyContent: "center", marginBottom: 4 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: "#26234A", alignItems: "center", justifyContent: "center" },
  btn: { minHeight: 58, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  decline: { borderWidth: 1.5, borderColor: DARK.line },
});
