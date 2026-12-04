import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { Divider, ErrorBanner, Icon, Pill, StatusBadge, T, useAuth, useBookingRoom, useLiveEvent, useTheme } from "@petals/mobile";
import { CancelSheet, RescheduleSheet } from "../../../components/BookingSheets";
import { PartnerCard, PriceLines, Timeline, useStatusTimeline } from "../../../components/booking";
import { TrackingMap } from "../../../components/maps";
import { Banner, Btn, Card, ErrorState, Inline, KV, LinkBtn, LoadingBlock, Page, ProgressBar, Section, colors } from "../../../components/ui";
import { useCatalog } from "../../../hooks/useCatalog";
import { useQuery } from "../../../hooks/useQuery";
import { clock, hoursLabel } from "../../../lib/dates";
import { useT } from "../../../lib/i18n";
import { bookHref } from "../../../lib/nav";
import { openCheckout } from "../../../lib/pay";
import type { BookingDetail, ExtraCharge, Favourite } from "../../../lib/types";

type LiveLoc = { bookingId: string; lat: number; lng: number; etaMin?: number | null };

/**
 * Booking detail (design CustBookings 2, CompletionFlow): status, live tracking while On the Way,
 * timer + checklist while In Progress, job report when done, extra-charge approval, actions.
 */
export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const { catalog } = useCatalog();
  useBookingRoom(id);
  const q = useQuery<BookingDetail>(`/v1/bookings/${id}`, { live: true, onLive: (e, p) => e === "notification" || (p as { id?: string })?.id === id });
  const favs = useQuery<Favourite[]>("/v1/me/favourites");
  const b = q.data;

  const [live, setLive] = useState<LiveLoc | null>(null);
  useLiveEvent<LiveLoc>("partner.location", (p) => {
    if (p.bookingId === id) setLive(p);
  });
  const [sheet, setSheet] = useState<"reschedule" | "cancel" | null>(null);
  const [lateDismissed, setLateDismissed] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (b?.status !== "in_progress" && b?.status !== "on_the_way") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [b?.status]);

  const timeline = useMemo(() => b, [b]);

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setBusy(null);
    }
  }

  if (!b) return <Page onBack title="">{q.error ? <ErrorState error={q.error} onRetry={() => q.reload()} /> : <LoadingBlock />}</Page>;

  const partner = b.partners[0];
  const partnerName = b.partners.map((p) => p.name).join(" & ");
  const isFav = !!partner && !!favs.data?.some((f) => f.partnerId === partner.id);
  const active = ["requested", "confirmed", "partner_assigned", "rescheduled", "on_the_way", "arrived", "in_progress"].includes(b.status);
  const done = ["completed", "closed", "disputed"].includes(b.status);
  const canReschedule = ["requested", "confirmed", "partner_assigned", "rescheduled"].includes(b.status);
  const unpaid = b.status === "requested" && b.paymentStatus === "unpaid";
  const pendingExtras = b.status === "cancelled" ? [] : b.extraCharges.filter((e) => e.status === "pending" || (e.status === "approved" && b.paymentMethod !== "invoice"));
  const paidExtras = b.extraCharges.filter((e) => e.status === "paid");
  const paidExtrasFils = paidExtras.reduce((s, e) => s + e.amountFils + e.vatFils, 0);
  // Money paid for extras doesn't count towards the booking price.
  const priceDueFils = b.totalFils - b.paidFils + paidExtras.reduce((s, e) => s + (e.onAccount ? 0 : e.amountFils + e.vatFils), 0);
  const partPaid = b.paymentStatus === "unpaid" && b.paidFils > 0 && b.status !== "cancelled";
  const doneTasks = b.checklist.filter((c) => c.done).length;
  const startedAt = [...b.timeline].reverse().find((e) => e.to === "in_progress")?.at ?? partner?.checkedInAt ?? null;
  const loc = live ? { latitude: live.lat, longitude: live.lng } : partner?.location ? { latitude: partner.location.lat, longitude: partner.location.lng } : null;
  const home = { latitude: b.address.lat, longitude: b.address.lng };
  const late = (b.lateMinutes ?? 0) > 0 && ["partner_assigned", "on_the_way"].includes(b.status) && !lateDismissed;
  const lateCredit = catalog && (b.lateMinutes ?? 0) >= catalog.cancellation.partnerLateMinutes;
  const what = b.units ? t("booking.units", { n: b.units }) : t("booking.hours", { n: hoursLabel(b.durationMin) });

  const payNow = () =>
    act("pay", async () => {
      const url = b.pendingCheckoutUrl ?? (await api.post<{ checkoutUrl: string | null }>(`/v1/bookings/${b.id}/pay`)).checkoutUrl;
      if (url) await openCheckout(url);
      router.push({ pathname: "/book/result", params: { id: b.id } });
    });

  return (
    <Page onBack title={`#${b.ref}`} right={<StatusBadge status={b.status} />} onRefresh={q.refresh} refreshing={q.refreshing}>
      <LinearGradient colors={[theme.primary, theme.primaryAlt]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 28, padding: 20, gap: 8, overflow: "hidden" }}>
        <View pointerEvents="none" style={{ position: "absolute", top: -40, right: -30, width: 150, height: 150, borderRadius: 75, backgroundColor: "rgba(255,255,255,0.12)" }} />
        <T variant="h2" style={{ color: theme.onPrimary }}>
          {tr.name(b.service)} · {what}
          {b.subscriptionId ? ` · ${t("booking.recurring")}` : ""}
        </T>
        <Inline gap={6}>
          <Icon name="calendar-outline" size={16} color={theme.onPrimaryMuted} />
          <T style={{ color: theme.onPrimaryMuted, flex: 1 }}>
            {tr.date(b.startAt)} – {tr.time(b.endAt)}
          </T>
        </Inline>
        <Inline gap={6}>
          <Icon name="location-outline" size={16} color={theme.onPrimaryMuted} />
          <T variant="bodyS" style={{ color: theme.onPrimaryMuted, flex: 1 }}>
            {[b.address.line1, b.address.area].filter(Boolean).join(", ")}
            {b.propertyType ? ` · ${t(`property.${b.propertyType as "apartment"}`)}` : ""}
            {b.bedrooms ? ` · ${t("book.bedroomsShort", { n: b.bedrooms })}` : ""}
          </T>
        </Inline>
      </LinearGradient>

      <ErrorBanner message={error} />

      {unpaid ? (
        <Banner tone="warning" title={t("detail.unpaidTitle")} body={b.holdExpiresAt ? t("detail.unpaidBody", { time: tr.time(b.holdExpiresAt) }) : undefined}>
          <Btn small label={t("book.pay", { amount: tr.money(b.totalFils - b.paidFils) })} loading={busy === "pay"} onPress={payNow} />
        </Banner>
      ) : null}

      {late && partner ? (
        <Banner tone="warning" title={t("late.title", { name: partner.name, min: b.lateMinutes ?? 0 })} body={lateCredit ? t("late.credit", { amount: tr.money(catalog!.cancellation.partnerLateCreditFils) }) : t("late.body")}>
          <Inline gap={8} style={{ flexWrap: "wrap" }}>
            <Btn small variant="secondary" label={t("late.wait")} onPress={() => setLateDismissed(true)} />
            {canReschedule ? <Btn small variant="ghost" label={t("late.reschedule")} onPress={() => setSheet("reschedule")} /> : null}
            {b.cancelQuote.rule === "partner_late" ? <Btn small variant="dangerGhost" label={t("late.cancelFree")} onPress={() => setSheet("cancel")} /> : null}
          </Inline>
        </Banner>
      ) : null}

      {b.status === "on_the_way" ? (
        <Section title={live?.etaMin != null ? t("track.eta", { min: live.etaMin }) : t("track.onTheWay")}>
          {live?.etaMin != null ? <T variant="bodyS" muted>{t("track.arriving", { time: tr.time(new Date(now + live.etaMin * 60_000)) })}</T> : null}
          <TrackingMap home={home} partner={loc} />
          {!loc ? <T variant="bodyS" muted>{t("track.waiting")}</T> : null}
        </Section>
      ) : null}

      {b.status === "arrived" ? <Banner tone="success" title={t("track.arrived", { name: partnerName })} /> : null}

      {b.status === "in_progress" ? (
        <Card style={{ alignItems: "center" }}>
          <T muted>{startedAt ? t("progress.started", { time: tr.time(startedAt), name: partnerName }) : t("status.in_progress")}</T>
          <T variant="display" style={{ color: theme.primary }}>{startedAt ? clock(now - new Date(startedAt).getTime()) : "—"}</T>
          <T variant="bodyS" muted>{t("progress.of", { hours: hoursLabel(b.durationMin) })}</T>
        </Card>
      ) : null}

      {pendingExtras.map((e) => (
        <ExtraChargeCard
          key={e.id}
          e={e}
          b={b}
          partnerName={partner?.name ?? ""}
          busy={busy}
          onPay={() =>
            act(`extra-${e.id}-pay`, async () => {
              const res = await api.post<{ checkoutUrl: string | null }>(`/v1/bookings/${b.id}/extra-charges/${e.id}/pay`);
              if (res.checkoutUrl) await openCheckout(res.checkoutUrl);
              await q.reload(true);
            })
          }
          onDecide={(approve) =>
            act(`extra-${e.id}-${approve}`, async () => {
              const res = await api.post<{ status: string; checkoutUrl?: string }>(`/v1/bookings/${b.id}/extra-charges/${e.id}`, { approve });
              if (res.checkoutUrl) await openCheckout(res.checkoutUrl);
              await q.reload(true);
            })
          }
        />
      ))}

      {b.partners.length ? (
        b.partners.map((p) => (
          <PartnerCard
            key={p.id}
            name={p.name}
            rating={p.rating}
            jobs={p.jobsDone}
            note={favs.data?.some((f) => f.partnerId === p.id) ? t("partner.favourite") : undefined}
            onChat={active ? () => router.push({ pathname: "/booking/[id]/chat", params: { id: b.id } }) : undefined}
          />
        ))
      ) : active && !unpaid ? (
        <Card>
          <T style={{ fontWeight: "700" }}>{t("detail.noPartnerYet")}</T>
          <T variant="bodyS" muted>{t("detail.noPartnerYetBody")}</T>
        </Card>
      ) : null}

      {(b.status === "in_progress" || done) && b.checklist.length ? (
        <Section title={t("report.checklist")} right={<T variant="bodyS" muted>{t("report.tasksDone", { done: doneTasks, total: b.checklist.length })}</T>}>
          <ProgressBar value={doneTasks / b.checklist.length} />
          <Card>
            {b.checklist.map((c) => (
              <Inline key={c.id} gap={10}>
                <Icon name={c.done ? "checkmark-circle" : c.skippedReason ? "remove-circle-outline" : "ellipse-outline"} size={20} color={c.done ? colors.success : theme.textMuted} />
                <View style={{ flex: 1 }}>
                  <T style={{ color: c.done ? theme.text : theme.textMuted }}>{c.room} · {c.task}</T>
                  {c.skippedReason ? <T variant="bodyS" muted>{t("report.skipped", { reason: c.skippedReason })}</T> : null}
                </View>
              </Inline>
            ))}
          </Card>
        </Section>
      ) : null}

      {done ? (
        <>
          <Section title={b.status === "completed" ? t("report.allDone") : t("report.title")}>
            {b.completedAt ? <T variant="bodyS" muted>{t("report.finishedAt", { time: tr.date(b.completedAt) })}</T> : null}
            <PhotoPairs photos={b.photos} />
          </Section>
          {b.status === "completed" ? (
            <Card>
              <T style={{ fontWeight: "700" }}>{t("report.confirmTitle")}</T>
              <T variant="bodyS" muted>{t("report.confirmBody")}</T>
              <Btn
                label={t("report.confirm")}
                loading={busy === "confirm"}
                onPress={() =>
                  act("confirm", async () => {
                    q.setData(await api.post<BookingDetail>(`/v1/bookings/${b.id}/confirm`));
                  })
                }
              />
            </Card>
          ) : null}
          {!b.rating && b.status !== "disputed" ? (
            <Btn label={partner ? t("report.rate", { name: partner.name }) : t("rate.title")} variant={b.status === "completed" ? "secondary" : "primary"} onPress={() => router.push({ pathname: "/booking/[id]/rate", params: { id: b.id } })} />
          ) : b.rating ? (
            <Card>
              <T style={{ fontWeight: "700" }}>{t("report.yourRating", { stars: String(b.rating.stars) + " / 5" })}</T>
              {b.rating.comment ? <T variant="bodyS" muted>“{b.rating.comment}”</T> : null}
              {b.rating.tipFils ? <T variant="bodyS">{t("report.tipped", { amount: tr.money(b.rating.tipFils) })}</T> : null}
            </Card>
          ) : null}
          {partner ? (
            <Btn
              variant="ghost"
              label={isFav ? t("fav.remove", { name: partner.name }) : t("fav.add", { name: partner.name })}
              loading={busy === "fav"}
              onPress={() =>
                act("fav", async () => {
                  if (isFav) await api.del(`/v1/me/favourites/${partner.id}`);
                  else await api.put(`/v1/me/favourites/${partner.id}`);
                  await favs.reload(true);
                })
              }
            />
          ) : null}
          {b.service && !b.subscriptionId && !b.businessId ? (
            <Banner tone="sand" title={catalog?.plans.weeklyBps ? t("report.makeWeekly", { pct: catalog.plans.weeklyBps / 100 }) : t("report.bookAgain")}>
              <Inline gap={8}>
                {catalog?.plans.weeklyBps ? <Btn small label={t("report.makeWeeklyCta")} onPress={() => router.push(bookHref({ fromBooking: b, frequency: "weekly" }))} /> : null}
                <Btn small variant="ghost" label={partner ? t("report.rebookName", { name: partner.name }) : t("report.bookAgain")} onPress={() => router.push(bookHref({ fromBooking: b }))} />
              </Inline>
            </Banner>
          ) : null}
        </>
      ) : null}

      {b.status === "cancelled" ? (
        <Banner
          tone="error"
          title={t("detail.cancelled")}
          body={[b.cancelReason, b.cancelFeeFils ? t("detail.cancelFee", { fee: tr.money(b.cancelFeeFils) }) : null, b.refundedFils ? t("detail.refunded", { amount: tr.money(b.refundedFils) }) : null]
            .filter(Boolean)
            .join(" · ")}
        />
      ) : null}

      <Section title={t("detail.timeline")}>
        <StatusTimeline b={timeline!} />
      </Section>

      <Section title={t("detail.payment")}>
        <Card>
          {b.price?.lines?.length ? (
            <PriceLines lines={b.price.lines} subtotalFils={b.subtotalFils} vatFils={b.vatFils} totalFils={b.totalFils} addons={b.addons} />
          ) : (
            <KV label={t("price.total")} value={tr.money(b.totalFils)} strong />
          )}
          {paidExtras.length ? (
            <>
              <Divider />
              {paidExtras.map((e) => (
                <KV key={e.id} label={e.description} value={tr.money(e.amountFils + e.vatFils)} />
              ))}
              <KV label={t("price.totalWithExtras")} value={tr.money(b.totalFils + paidExtrasFils)} strong />
            </>
          ) : null}
          <Divider />
          {partPaid ? (
            <>
              <KV label={t("detail.paidSoFar")} value={tr.money(b.paidFils)} />
              <KV label={t(b.paymentMethod === "cash" ? "detail.dueCash" : "detail.stillDue")} value={tr.money(priceDueFils)} strong />
            </>
          ) : (
            <KV label={t(`pay.method.${b.paymentMethod}`)} value={b.paymentStatus === "unpaid" ? t("detail.notPaid") : t("detail.paidAmount", { amount: tr.money(b.paidFils) })} />
          )}
          {b.refundedFils ? <KV label={t("detail.refund")} value={tr.money(b.refundedFils)} /> : null}
        </Card>
      </Section>

      {b.notes ? (
        <Section title={t("book.notes")}>
          <T muted>{b.notes}</T>
        </Section>
      ) : null}

      {b.issues.length ? (
        <Section title={t("issues.title")}>
          {b.issues.map((i) => (
            <Card key={i.id} onPress={() => router.push({ pathname: "/issues/[id]", params: { id: i.id } })}>
              <Inline style={{ justifyContent: "space-between" }}>
                <T style={{ fontWeight: "700" }}>#{i.ref} · {t(`issue.type.${i.type as "other"}`)}</T>
                <Pill label={t(`issue.status.${i.status}`)} tone={i.status === "resolved" ? "success" : "warning"} />
              </Inline>
            </Card>
          ))}
        </Section>
      ) : null}

      <View style={{ gap: 8 }}>
        {canReschedule ? <Btn variant="secondary" label={t("detail.reschedule")} onPress={() => setSheet("reschedule")} /> : null}
        {b.cancelQuote.allowed ? <Btn variant="dangerGhost" label={t("detail.cancel")} onPress={() => setSheet("cancel")} /> : null}
        {b.status !== "requested" && b.status !== "cancelled" ? (
          <LinkBtn label={t("detail.reportIssue")} onPress={() => router.push({ pathname: "/issues/new", params: { bookingId: b.id } })} />
        ) : null}
      </View>

      <RescheduleSheet b={b} visible={sheet === "reschedule"} onClose={() => setSheet(null)} onDone={(u) => q.setData(u)} />
      <CancelSheet b={b} visible={sheet === "cancel"} onClose={() => setSheet(null)} onDone={(u) => q.setData(u)} onReschedule={() => setSheet("reschedule")} />
    </Page>
  );
}

function StatusTimeline({ b }: { b: BookingDetail }) {
  const items = useStatusTimeline(b);
  return <Timeline items={items} />;
}

/** Design CustIssues 5: the technician asks for an extra; nothing changes unless approved. */
function ExtraChargeCard({ e, b, partnerName, busy, onDecide, onPay }: { e: ExtraCharge; b: BookingDetail; partnerName: string; busy: string | null; onDecide: (approve: boolean) => void; onPay: () => void }) {
  const tr = useT();
  const { t } = tr;
  const total = e.amountFils + e.vatFils;
  if (e.status === "approved") {
    return (
      // Approved but not paid yet: the checkout page was closed or the card was declined.
      <Banner tone="warning" title={t("extra.awaitingPayment", { item: e.description })} body={t("extra.payHelp", { amount: tr.money(total) })}>
        <Btn small label={t("book.pay", { amount: tr.money(total) })} loading={busy === `extra-${e.id}-pay`} onPress={onPay} />
      </Banner>
    );
  }
  return (
    <Card style={{ borderWidth: 2, borderColor: colors.warning }}>
      <Pill label={t("extra.approvalNeeded")} tone="warning" />
      <T variant="h4">{t("extra.needsOk", { name: partnerName || t("track.cleaner") })}</T>
      <T style={{ fontWeight: "700" }}>{e.description}</T>
      {e.note ? <T variant="bodyS" muted>“{e.note}”</T> : null}
      {e.photoUrl ? <Image source={{ uri: e.photoUrl }} style={{ width: "100%", height: 160, borderRadius: 12 }} resizeMode="cover" accessibilityLabel={t("extra.photo")} /> : null}
      <KV label={t("extra.booked")} value={tr.money(b.totalFils)} />
      <KV label={e.description} value={tr.money(e.amountFils)} />
      {e.vatFils ? <KV label={t("price.vat")} value={tr.money(e.vatFils)} /> : null}
      <KV label={t("extra.newTotal")} value={tr.money(b.totalFils + total)} strong />
      <T variant="bodyS" muted>{t("extra.note")}</T>
      <Inline gap={8}>
        <Btn flex label={t("extra.approve", { amount: tr.money(total) })} loading={busy === `extra-${e.id}-true`} onPress={() => onDecide(true)} />
        <Btn flex variant="ghost" label={t("extra.decline")} loading={busy === `extra-${e.id}-false`} onPress={() => onDecide(false)} />
      </Inline>
    </Card>
  );
}

/** Before / after photos side by side per room. */
function PhotoPairs({ photos }: { photos: BookingDetail["photos"] }) {
  const { t } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const rooms = [...new Set(photos.filter((p) => p.kind !== "evidence").map((p) => p.room ?? ""))];
  if (!photos.length) return <T variant="bodyS" muted>{t("report.noPhotos")}</T>;
  return (
    <View style={{ gap: 10 }}>
      {rooms.map((room) => {
        const before = photos.find((p) => p.kind === "before" && (p.room ?? "") === room);
        const after = photos.find((p) => p.kind === "after" && (p.room ?? "") === room);
        return (
          <View key={room} style={{ flexDirection: "row", gap: 8 }}>
            {[before, after].map((p, i) => (
              <Pressable key={i} style={styles.photo} onPress={() => p && setOpen(open === p.id ? null : p.id)} accessibilityLabel={`${i ? t("report.after") : t("report.before")} ${room}`}>
                {p ? <Image source={{ uri: p.url }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
                <View style={styles.photoLabel}>
                  <T variant="caption" style={{ color: "#fff", fontWeight: "700" }}>
                    {(i ? t("report.after") : t("report.before")).toUpperCase()}
                    {room ? ` · ${room}` : ""}
                  </T>
                </View>
                {!p ? <T variant="caption" muted style={{ textAlign: "center" }}>{t("report.noPhoto")}</T> : null}
              </Pressable>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { flex: 1, aspectRatio: 1, borderRadius: 20, overflow: "hidden", backgroundColor: "#ECEFEE", justifyContent: "center" },
  photoLabel: { position: "absolute", left: 6, bottom: 6, backgroundColor: "rgba(20,32,31,0.6)", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
});
