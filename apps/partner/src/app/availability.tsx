import { useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { router } from "expo-router";
import { ErrorBanner, Field, Screen, SectionTitle, T, useAuth, useTheme } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { usePartner } from "../lib/partner";
import { useApi } from "../hooks/useApi";
import { KM_PER_MILE, kmToMiles } from "@petals/shared";
import { clockTime, dateAtNoon, localDate, maskDate, parseMdy } from "../lib/dates";
import type { Availability, PartnerMe, TimeOff } from "../lib/types";
import { Banner, OutlineButton, ProfileLoading, Stepper, TopBar, confirm } from "../components/common";
import { Card, PillButton, Row } from "../components/ui";

const DAY_KEYS = ["day.sun", "day.mon", "day.tue", "day.wed", "day.thu", "day.fri", "day.sat"] as const;
const ORDER = [0, 1, 2, 3, 4, 5, 6]; // Sunday first, as on US calendars
const MAX_KM = 50; // server limit
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Working days and hours, limits, auto-accept, and time off. */
export default function AvailabilityScreen() {
  const { t } = useT();
  const { me, setMe } = usePartner();
  // Opened directly (or reloaded), the profile arrives after the first render; the form copies it on mount.
  if (!me?.availability) return <ProfileLoading title={t("avail.title")} />;
  return <AvailabilityForm me={me} setMe={setMe} />;
}

function AvailabilityForm({ me, setMe }: { me: PartnerMe; setMe: (me: PartnerMe) => void }) {
  const tx = useT();
  const { t } = tx;
  const { api } = useAuth();
  const theme = useTheme();
  const [a, setA] = useState<Availability>(me.availability);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timeOff = useApi<TimeOff[]>("/v1/partner/time-off");
  const [offFrom, setOffFrom] = useState("");
  const [offTo, setOffTo] = useState("");
  const [offNote, setOffNote] = useState("");
  const [offBusy, setOffBusy] = useState(false);
  const [offError, setOffError] = useState<string | null>(null);

  const set = (patch: Partial<Availability>) => {
    setSaved(false);
    setA({ ...a, ...patch });
  };

  const save = async () => {
    setError(null);
    if (toMin(a.from) >= toMin(a.to)) return setError(t("err.invalid_hours"));
    setSaving(true);
    try {
      const next = await api.put<Availability>("/v1/partner/availability", a);
      setMe({ ...me, availability: next });
      setSaved(true);
    } catch (e) {
      setError(tx.err(e));
    } finally {
      setSaving(false);
    }
  };

  const addOff = async () => {
    setOffError(null);
    const fromDate = parseMdy(offFrom);
    const toDate = parseMdy(offTo || offFrom);
    if (!fromDate || !toDate) return setOffError(t("docs.expiryInvalid"));
    if (toDate < fromDate) return setOffError(t("err.invalid_dates"));
    if (toDate < localDate()) return setOffError(t("timeoff.past"));
    setOffBusy(true);
    try {
      await api.post("/v1/partner/time-off", { fromDate, toDate, ...(offNote.trim() && { note: offNote.trim() }) });
      setOffFrom("");
      setOffTo("");
      setOffNote("");
      await timeOff.reload();
    } catch (e) {
      setOffError(tx.err(e));
    } finally {
      setOffBusy(false);
    }
  };

  const removeOff = async (o: TimeOff) => {
    if (!(await confirm(t("timeoff.removeTitle"), t("timeoff.removeBody"), t("timeoff.remove"), t("common.cancel"), true))) return;
    try {
      await api.del(`/v1/partner/time-off/${o.id}`);
      await timeOff.reload();
    } catch (e) {
      setOffError(tx.err(e));
    }
  };

  const fmtDate = (iso: string) => tx.dt(dateAtNoon(iso), { time: false });

  return (
    <Screen>
      <TopBar title={t("avail.title")} onBack={() => router.back()} sos={false} />
      <SectionTitle>{t("avail.days")}</SectionTitle>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {ORDER.map((d) => {
          const on = a.days.includes(d);
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => set({ days: on ? a.days.filter((x) => x !== d) : [...a.days, d].sort() })}
              style={{ flex: 1, minHeight: 56, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: on ? theme.primary : theme.surface, borderWidth: 1.5, borderColor: on ? theme.primary : theme.border }}
            >
              <T variant="bodyS" style={{ fontWeight: "800", color: on ? theme.onPrimary : theme.text }} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t(DAY_KEYS[d]!)}</T>
            </Pressable>
          );
        })}
      </View>
      <SectionTitle>{t("avail.hours")}</SectionTitle>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <T style={{ flex: 1 }}>{t("avail.from")}</T>
          <Stepper value={toMin(a.from)} onChange={(v) => set({ from: toHhmm(v) })} min={0} max={23 * 60} step={30} format={(v) => clockTime(toHhmm(v), tx.locale)} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <T style={{ flex: 1 }}>{t("avail.to")}</T>
          <Stepper value={toMin(a.to)} onChange={(v) => set({ to: toHhmm(v) })} min={30} max={23 * 60 + 30} step={30} format={(v) => clockTime(toHhmm(v), tx.locale)} />
        </View>
      </Card>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <T style={{ flex: 1 }}>{t("avail.maxJobs")}</T>
          <Stepper value={a.maxJobsPerDay} onChange={(v) => set({ maxJobsPerDay: v })} min={1} max={8} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <T style={{ flex: 1 }}>{t("avail.maxKm")}</T>
          <Stepper value={Math.round(kmToMiles(a.maxKm))} onChange={(v) => set({ maxKm: Math.round(v * KM_PER_MILE * 100) / 100 })} min={1} max={Math.floor(kmToMiles(MAX_KM))} format={(v) => `${v} mi`} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <T style={{ flex: 1 }}>{t("avail.break")}</T>
          <Stepper value={a.breakMin} onChange={(v) => set({ breakMin: v })} min={0} max={120} step={15} format={(v) => t("fmt.min", { n: v })} />
        </View>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: a.autoAccept }} onPress={() => set({ autoAccept: !a.autoAccept })} style={{ flexDirection: "row", alignItems: "center", minHeight: 48 }}>
          <View style={{ flex: 1 }}>
            <T>{t("avail.autoAccept")}</T>
            <T variant="caption" muted>{t("avail.autoAcceptHint")}</T>
          </View>
          <Switch value={a.autoAccept} onValueChange={(v) => set({ autoAccept: v })} trackColor={{ true: theme.primary }} />
        </Pressable>
      </Card>
      <ErrorBanner message={error} />
      {saved ? <Banner tone="success" text={t("common.saved")} /> : null}
      <PillButton icon="checkmark" label={t("common.save")} onPress={() => void save()} loading={saving} />

      <SectionTitle>{t("timeoff.title")}</SectionTitle>
      {timeOff.data?.length ? (
        <Card>
          {timeOff.data.map((o) => (
            <Row
              icon="moon-outline"
              tone="neutral"
              key={o.id}
              title={o.note || t("timeoff.dayOff")}
              subtitle={o.fromDate === o.toDate ? fmtDate(o.fromDate) : `${fmtDate(o.fromDate)} – ${fmtDate(o.toDate)} · ${t("timeoff.noOffers")}`}
              right={<OutlineButton label={t("timeoff.remove")} onPress={() => void removeOff(o)} />}
            />
          ))}
        </Card>
      ) : (
        <T muted>{timeOff.loading ? t("common.loading") : t("timeoff.none")}</T>
      )}
      <Card>
        <T variant="h4" style={{ fontWeight: "800" }}>{t("timeoff.add")}</T>
        <Field label={t("timeoff.from")} placeholder={t("fmt.datePlaceholder")} keyboardType="number-pad" value={offFrom} onChangeText={(v) => setOffFrom(maskDate(v))} maxLength={10} />
        <Field label={t("timeoff.to")} placeholder={t("fmt.datePlaceholder")} keyboardType="number-pad" value={offTo} onChangeText={(v) => setOffTo(maskDate(v))} maxLength={10} />
        <Field label={t("timeoff.note")} placeholder={t("timeoff.notePlaceholder")} value={offNote} onChangeText={setOffNote} maxLength={200} />
        <ErrorBanner message={offError} />
        <OutlineButton label={t("timeoff.addButton")} onPress={() => void addOff()} loading={offBusy} disabled={!offFrom} />
      </Card>
    </Screen>
  );
}
