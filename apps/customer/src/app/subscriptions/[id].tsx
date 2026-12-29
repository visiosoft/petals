import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Chip, ErrorBanner, Pill, StatusBadge, T, useAuth } from "@petals/mobile";
import { Btn, Card, ChipRow, ErrorState, Inline, LoadingBlock, Page, Section, Sheet, Stepper, colors } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { useQuery } from "../../hooks/useQuery";
import { clockTime, hoursLabel, localDate, shortDate, weekdayName } from "../../lib/dates";
import { useT } from "../../lib/i18n";
import type { Subscription } from "../../lib/types";
import { ask } from "../../lib/alert";

function timesBetween(first: string, last: string, step: number) {
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const out: string[] = [];
  for (let m = toMin(first); m <= toMin(last); m += Math.max(30, Math.min(step, 60))) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return out;
}

/** Design CustBookings 6: manage subscription — next visits (skip), change, pause ≤ 8 weeks, cancel. */
export default function SubscriptionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useAuth();
  const tr = useT();
  const { t, locale } = tr;
  const { catalog } = useCatalog();
  const q = useQuery<Subscription[]>("/v1/subscriptions", { live: true });
  const s = q.data?.find((x) => x.id === id);
  const [sheet, setSheet] = useState<"change" | "pause" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dow, setDow] = useState(0);
  const [time, setTime] = useState("10:00");
  const [hours, setHours] = useState(3);
  const [weeks, setWeeks] = useState(2);

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await q.reload(true);
      setSheet(null);
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setBusy(null);
    }
  }

  if (!q.data) return <Page onBack title="">{q.error ? <ErrorState error={q.error} onRetry={() => q.reload()} /> : <LoadingBlock />}</Page>;
  if (!s) return <Page onBack title=""><T>{t("sub.notFound")}</T></Page>;

  const cancelled = s.status === "cancelled";
  const paused = !!s.pausedUntil && s.pausedUntil >= localDate();
  const times = catalog ? timesBetween(catalog.slots.firstStart, catalog.slots.lastStart, catalog.slots.stepMinutes) : timesBetween("08:00", "18:00", 60);
  const patch = (body: object) => api.patch(`/v1/subscriptions/${s.id}`, body);

  return (
    <Page onBack title={t("sub.title")} onRefresh={q.refresh} refreshing={q.refreshing}>
      <Card>
        <Inline style={{ justifyContent: "space-between" }}>
          <T variant="h3" style={{ flex: 1 }}>{tr.pick(s.serviceEn, s.serviceEs)} · {t(`freq.${s.frequency}`)}</T>
          <Pill label={paused ? t("sub.paused") : t(`sub.status.${s.status}`)} tone={cancelled ? "neutral" : paused ? "warning" : "success"} />
        </Inline>
        <T muted>{t("sub.schedule", { day: weekdayName(s.dayOfWeek, locale), time: clockTime(s.startTime, locale), hours: hoursLabel(s.durationMin) })}</T>
        {s.pricePerVisitFils != null ? (
          <T variant="h3">
            {tr.money(s.pricePerVisitFils)}
            <T muted> {t("sub.perVisit")}</T>
          </T>
        ) : null}
        {s.savingPerVisitFils ? <T variant="bodyS" style={{ color: colors.success, fontWeight: "700" }}>{t("sub.saving", { amount: tr.money(s.savingPerVisitFils) })}</T> : null}
        {paused ? <T variant="bodyS">{t("sub.pausedUntil", { date: shortDate(s.pausedUntil!, locale) })}</T> : null}
      </Card>
      <ErrorBanner message={error} />

      <Section title={t("sub.nextVisits")}>
        {s.upcoming.length ? (
          s.upcoming.map((v) => {
            const skipped = v.status === "cancelled";
            const canSkip = ["requested", "confirmed", "partner_assigned", "rescheduled"].includes(v.status) && !cancelled;
            return (
              <Card key={v.bookingId} onPress={skipped ? undefined : () => router.push({ pathname: "/booking/[id]", params: { id: v.bookingId } })}>
                <Inline style={{ justifyContent: "space-between" }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T style={{ fontWeight: "700" }}>{tr.date(v.startAt)}</T>
                    {skipped ? <T variant="bodyS" muted>{t("sub.skipped")}</T> : <StatusBadge status={v.status} />}
                  </View>
                  {canSkip ? (
                    <Btn
                      small
                      variant="secondary"
                      label={t("sub.skip")}
                      loading={busy === v.bookingId}
                      onPress={() =>
                        ask(t("sub.skipConfirm"), t("sub.skipBody"), [
                          { text: t("common.cancel"), style: "cancel" },
                          { text: t("sub.skip"), onPress: () => void act(v.bookingId, () => api.post(`/v1/subscriptions/${s.id}/visits/${v.bookingId}/skip`)) },
                        ])
                      }
                    />
                  ) : null}
                </Inline>
              </Card>
            );
          })
        ) : (
          <T muted>{t("sub.noVisits")}</T>
        )}
      </Section>

      {!cancelled ? (
        <View style={{ gap: 8 }}>
          <Btn
            variant="secondary"
            label={t("sub.change")}
            onPress={() => {
              setDow(s.dayOfWeek);
              setTime(s.startTime);
              setHours(s.durationMin / 60);
              setSheet("change");
            }}
          />
          {paused ? (
            <Btn variant="secondary" label={t("sub.resume")} loading={busy === "resume"} onPress={() => act("resume", () => patch({ action: "resume" }))} />
          ) : (
            <Btn variant="secondary" label={t("sub.pause")} onPress={() => setSheet("pause")} />
          )}
          <Btn
            variant="dangerGhost"
            label={t("sub.cancel")}
            loading={busy === "cancel"}
            onPress={() =>
              ask(t("sub.cancelConfirm"), t("sub.cancelBody"), [
                { text: t("common.back"), style: "cancel" },
                { text: t("sub.cancel"), style: "destructive", onPress: () => void act("cancel", () => patch({ action: "cancel" })) },
              ])
            }
          />
        </View>
      ) : null}

      <Sheet
        visible={sheet === "change"}
        onClose={() => setSheet(null)}
        title={t("sub.change")}
        footer={<Btn label={t("common.save")} loading={busy === "change"} onPress={() => act("change", () => patch({ action: "change", dayOfWeek: dow, startTime: time, durationMin: Math.round(hours * 60) }))} />}
      >
        <T style={{ fontWeight: "700" }}>{t("sub.day")}</T>
        <ChipRow>
          {[0, 1, 2, 3, 4, 5, 6].map((d) => (
            <Chip key={d} label={weekdayName(d, locale, "short")} selected={dow === d} onPress={() => setDow(d)} />
          ))}
        </ChipRow>
        <T style={{ fontWeight: "700" }}>{t("book.startTime")}</T>
        <ChipRow>
          {times.map((x) => (
            <Chip key={x} label={clockTime(x, locale)} selected={time === x} onPress={() => setTime(x)} />
          ))}
        </ChipRow>
        <Stepper label={t("book.hours")} value={hours} display={hoursLabel(hours * 60)} min={1} max={10} step={0.5} onChange={setHours} />
        <T variant="bodyS" muted>{t("sub.changeNote")}</T>
      </Sheet>

      <Sheet
        visible={sheet === "pause"}
        onClose={() => setSheet(null)}
        title={t("sub.pause")}
        footer={<Btn label={t("sub.pauseConfirm", { date: shortDate(localDate(weeks * 7), locale) })} loading={busy === "pause"} onPress={() => act("pause", () => patch({ action: "pause", until: localDate(weeks * 7) }))} />}
      >
        <T muted>{t("sub.pauseBody")}</T>
        <ChipRow>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
            <Chip key={w} label={t("sub.weeks", { n: w })} selected={weeks === w} onPress={() => setWeeks(w)} />
          ))}
        </ChipRow>
      </Sheet>
    </Page>
  );
}
