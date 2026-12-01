import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { router } from "expo-router";
import MapView, { Marker } from "react-native-maps";
import { Button, Card, Divider, ErrorBanner, Money, Pill, SectionTitle, StatusBadge, T, useAuth, useLiveEvent, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { currentPoint } from "../../lib/device";
import { openNavigation, rememberedNavApp } from "../../lib/navigation";
import { useWork } from "../../lib/work";
import { minutesUntil } from "../../lib/dates";
import type { Gaps, JobAction, JobDetail } from "../../lib/types";
import { Banner, OutlineButton, Stat, clock, useElapsed } from "../common";
import { GapsBanner, RoomCard, jobRooms } from "./RoomCard";

type Apply = (res: JobAction<unknown>) => unknown;

function Address({ job }: { job: JobDetail }) {
  const a = job.address;
  return (
    <View style={{ gap: 2 }}>
      <T variant="bodyM" style={{ fontWeight: "600" }}>{[a.line1, a.area].filter(Boolean).join(", ")}</T>
      {a.city ? <T variant="bodyS" muted>{a.city}</T> : null}
    </View>
  );
}

function JobSummary({ job }: { job: JobDetail }) {
  const tx = useT();
  const { t } = tx;
  const others = job.partners.filter((p) => p.slot !== job.myAssignment.slot);
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T variant="bodyS" muted style={{ flex: 1 }}>#{job.ref}</T>
        <StatusBadge status={job.status} />
      </View>
      <T variant="h2">
        {tx.name(job.service)}
        {job.propertyType ? ` · ${tx.property(job.propertyType, job.bedrooms)}` : ""}
      </T>
      <T variant="bodyS" muted>
        {tx.dt(job.startAt)} – {tx.time(job.endAt)} · {tx.hours(job.durationMin)}
        {job.cleaners > 1 ? ` · ${t("job.teamOf", { n: job.cleaners })}${others.length ? ` (${t("job.with", { names: others.map((o) => o.name ?? "").join(", ") })})` : ""}` : ""}
      </T>
    </View>
  );
}

// ── Before the trip ──────────────────────────────────────────────────────────
export function DetailView({ job, apply }: { job: JobDetail; apply: Apply }) {
  const tx = useT();
  const { t } = tx;
  const { api } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mins = minutesUntil(job.startAt);
  const instructions = [job.address.accessNotes, job.notes].filter(Boolean) as string[];

  const startTrip = async () => {
    setError(null);
    setBusy(true);
    try {
      apply(await api.post<JobAction<unknown>>(`/v1/partner/jobs/${job.id}/start-trip`));
      const app = await rememberedNavApp();
      if (app) await openNavigation(app, job.address.lat, job.address.lng).catch(() => {});
      else router.push(`/job/${job.id}/navigate`);
    } catch (e) {
      setError(tx.err(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <JobSummary job={job} />
      <Card>
        <SectionTitle>{t("job.address")}</SectionTitle>
        <Address job={job} />
        <Divider />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T variant="h4">{job.customer.name}</T>
            <T variant="bodyS" muted>{t("job.chatPrivate")}</T>
          </View>
          <OutlineButton label={t("job.chat")} onPress={() => router.push(`/job/${job.id}/chat`)} />
        </View>
      </Card>
      {instructions.length || job.addons.length || job.bringSupplies ? (
        <Card>
          <SectionTitle>{t("job.instructions")}</SectionTitle>
          {instructions.map((i, n) => <T key={n}>{i}</T>)}
          {job.bringSupplies ? <T>{t("job.bringSupplies")}</T> : null}
          {job.addons.length ? <T>{t("job.addons", { list: job.addons.map((a) => tx.name(a)).join(", ") })}</T> : null}
        </Card>
      ) : null}
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <T variant="bodyM" muted style={{ flex: 1 }}>{t("job.yourPayout")}</T>
          <Money fils={job.payoutFils} variant="h3" bold />
        </View>
        <T variant="caption" muted>{t("job.tipsOnTop")}</T>
      </Card>
      {mins > 180 ? <Banner text={t("job.startTripFrom", { time: tx.time(new Date(new Date(job.startAt).getTime() - 3 * 3600_000)) })} /> : null}
      <ErrorBanner message={error} />
      <Button label={t("job.startTrip")} onPress={() => void startTrip()} loading={busy} />
      <OutlineButton label={t("job.cantMakeIt")} tone="danger" onPress={() => router.push(`/job/${job.id}/drop`)} />
    </View>
  );
}

// ── On the way ───────────────────────────────────────────────────────────────
export function OnTheWayView({ job, apply }: { job: JobDetail; apply: Apply }) {
  const tx = useT();
  const { t } = tx;
  const { api } = useAuth();
  const theme = useTheme();
  const work = useWork();
  const [eta, setEta] = useState<{ etaMin: number; distanceKm: number; lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<{ meters: number } | null>(null);

  useEffect(() => {
    work.setTripBooking(job.id);
    return () => work.setTripBooking(null);
  }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Our own position echoed back from the booking room, with the server's ETA.
  useLiveEvent<{ bookingId?: string; etaMin?: number; distanceKm?: number; lat: number; lng: number }>("partner.location", (p) => {
    if (p.bookingId === job.id && p.etaMin != null) setEta({ etaMin: p.etaMin, distanceKm: p.distanceKm ?? 0, lat: p.lat, lng: p.lng });
  });

  const arrival = eta ? new Date(Date.now() + eta.etaMin * 60_000) : null;
  const diff = arrival ? Math.round((new Date(job.startAt).getTime() - arrival.getTime()) / 60_000) : null;

  const navigate = async () => {
    const app = await rememberedNavApp();
    if (app) await openNavigation(app, job.address.lat, job.address.lng).catch(() => router.push(`/job/${job.id}/navigate`));
    else router.push(`/job/${job.id}/navigate`);
  };

  const checkIn = async () => {
    setError(null);
    setBusy(true);
    try {
      const at = await currentPoint();
      const res = await api.post<JobAction<{ distanceM: number; matched: boolean }>>(`/v1/partner/jobs/${job.id}/check-in`, { lat: at.lat, lng: at.lng });
      if (!res.result.matched) setMismatch({ meters: res.result.distanceM });
      apply(res);
    } catch (e) {
      setError(tx.err(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: theme.dark ? "#13332E" : "#CCFBF1", borderRadius: 999, paddingHorizontal: 14, minHeight: 36, alignSelf: "flex-start" }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#14B8A6" }} />
        <T variant="bodyS" style={{ color: theme.dark ? "#5EEAD4" : "#115E59", fontWeight: "700" }}>{t("trip.sharing", { name: job.customer.name })}</T>
      </View>
      {Platform.OS !== "web" ? (
        <View style={{ height: 200, borderRadius: 16, overflow: "hidden", backgroundColor: theme.raised }}>
          <MapView
            style={{ flex: 1 }}
            showsUserLocation
            initialRegion={{ latitude: job.address.lat, longitude: job.address.lng, latitudeDelta: 0.06, longitudeDelta: 0.06 }}
          >
            <Marker coordinate={{ latitude: job.address.lat, longitude: job.address.lng }} title={job.address.line1 ?? job.ref} />
          </MapView>
        </View>
      ) : null}
      <View>
        <T variant="h1">{eta ? `${t("fmt.min", { n: eta.etaMin })} · ${eta.distanceKm.toFixed(1)} km` : t("trip.etaPending")}</T>
        {arrival && diff != null ? (
          <T muted>
            {t("trip.arrive", { time: tx.time(arrival) })} · {diff >= 0 ? t("trip.early", { n: diff }) : t("trip.late", { n: -diff })}
          </T>
        ) : null}
        {job.lateMinutes ? <T variant="bodyS" style={{ color: "#B45309", fontWeight: "600" }}>{t("trip.toldLate", { n: job.lateMinutes })}</T> : null}
      </View>
      <JobSummary job={job} />
      <Card>
        <Address job={job} />
        {job.address.accessNotes ? <T variant="bodyS" muted>{job.address.accessNotes}</T> : null}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><OutlineButton label={t("trip.navigate")} onPress={() => void navigate()} /></View>
          <View style={{ flex: 1 }}><OutlineButton label={t("job.chat")} onPress={() => router.push(`/job/${job.id}/chat`)} /></View>
        </View>
      </Card>
      {!work.sharingLocation ? <Banner tone="warning" text={t("trip.locationOff")} /> : null}
      {mismatch ? <Banner tone="warning" text={t("checkin.mismatch", { n: mismatch.meters })} /> : null}
      <ErrorBanner message={error} />
      <OutlineButton label={t("trip.runningLate", { name: job.customer.name })} onPress={() => router.push({ pathname: "/job/[id]/late", params: { id: job.id, name: job.customer.name } })} />
      <Button label={t("trip.arrived")} onPress={() => void checkIn()} loading={busy} />
      <T variant="caption" muted style={{ textAlign: "center" }}>{t("trip.privacy", { name: job.customer.name })}</T>
    </View>
  );
}

// ── Arrived: check-in result and before photos ───────────────────────────────
function CheckInCard({ job }: { job: JobDetail }) {
  const tx = useT();
  const { t } = tx;
  const mine = job.partners.find((p) => p.slot === job.myAssignment.slot);
  if (!job.myAssignment.checkedInAt) return null;
  const flagged = !!mine?.checkInFlagged;
  const early = Math.round((new Date(job.startAt).getTime() - new Date(job.myAssignment.checkedInAt).getTime()) / 60_000);
  return (
    <Card>
      <T variant="h4">{flagged ? t("checkin.flaggedTitle") : t("checkin.okTitle")}</T>
      <T muted>
        {flagged
          ? t("checkin.flaggedBody", { n: mine?.checkInDistanceM ?? 0 })
          : t("checkin.okBody", { n: mine?.checkInDistanceM ?? 0, time: tx.time(job.myAssignment.checkedInAt) })}
      </T>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Stat label={t("checkin.arrival")} value={early >= 0 ? t("trip.early", { n: early }) : t("trip.late", { n: -early })} />
        <Stat label={t("checkin.next")} value={t("checkin.beforePhotos", { n: jobRooms(job, t("job.room.general")).length })} />
      </View>
    </Card>
  );
}

export function ArrivedView({ job, apply, onGaps }: { job: JobDetail; apply: Apply; onGaps: (g: Gaps) => void }) {
  const { t } = useT();
  const rooms = jobRooms(job, t("job.room.general"));
  return (
    <View style={{ gap: 16 }}>
      <JobSummary job={job} />
      <CheckInCard job={job} />
      <SectionTitle>{t("before.title")}</SectionTitle>
      <T muted>{t("before.hint")}</T>
      {rooms.map((r) => <RoomCard key={r} job={job} room={r} mode="before" apply={apply} onGaps={onGaps} />)}
    </View>
  );
}

// ── In progress: checklist, after photos, extra charges ──────────────────────
export function WorkView({ job, apply, onGaps }: { job: JobDetail; apply: Apply; onGaps: (g: Gaps) => void }) {
  const tx = useT();
  const { t } = tx;
  const firstBefore = job.photos.find((p) => p.kind === "before")?.createdAt ?? job.myAssignment.checkedInAt;
  const elapsed = useElapsed(firstBefore);
  const rooms = jobRooms(job, t("job.room.general"));
  const total = job.checklist.length;
  const done = job.checklist.filter((c) => c.done || c.skippedReason).length;
  const finished = !!job.myAssignment.completedAt;
  const ecTone = { pending: "warning", approved: "info", paid: "success", declined: "error" } as const;

  return (
    <View style={{ gap: 16 }}>
      <JobSummary job={job} />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <T variant="bodyS" muted>{t("work.timeOnJob")}</T>
            <T variant="h1" style={{ fontVariant: ["tabular-nums"] }}>{clock(elapsed)}</T>
          </View>
          <T muted>{t("work.of", { time: tx.hours(job.durationMin) })}</T>
        </View>
        <T variant="bodyS" muted>{t("work.progress", { done, total })}</T>
      </Card>
      {finished ? <Banner tone="success" text={t("work.youFinished")} /> : null}
      <GapsBanner gaps={job.gaps} />
      <T variant="bodyS" muted>{t("work.hint")}</T>
      {rooms.map((r) => <RoomCard key={r} job={job} room={r} mode="work" apply={apply} onGaps={onGaps} />)}

      <SectionTitle>{t("extra.title")}</SectionTitle>
      {job.extraCharges.map((e) => (
        <Card key={e.id}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T variant="h4" style={{ flex: 1 }}>{e.description}</T>
            <Pill tone={ecTone[e.status]} label={t(`extra.status.${e.status}`)} />
          </View>
          <T variant="bodyS" muted>{tx.money(e.amountFils + e.vatFils)} · {tx.dt(e.createdAt)}</T>
          {e.status === "pending" ? <T variant="bodyS" muted>{t("extra.waiting", { name: job.customer.name })}</T> : null}
          {e.status === "declined" ? <T variant="bodyS" muted>{t("extra.declinedHint")}</T> : null}
          {e.status === "approved" ? <T variant="bodyS" muted>{t("extra.approvedHint")}</T> : null}
        </Card>
      ))}
      <T variant="bodyS" muted>{t("extra.hint")}</T>
      <OutlineButton label={t("extra.request")} onPress={() => router.push(`/job/${job.id}/extra`)} />
      <OutlineButton label={t("job.chat")} onPress={() => router.push(`/job/${job.id}/chat`)} />
      {!finished ? <Button label={t("complete.button")} onPress={() => router.push(`/job/${job.id}/complete`)} /> : null}
    </View>
  );
}

// ── Done ─────────────────────────────────────────────────────────────────────
export function DoneView({ job }: { job: JobDetail }) {
  const tx = useT();
  const { t } = tx;
  const start = job.photos.find((p) => p.kind === "before")?.createdAt ?? job.myAssignment.checkedInAt;
  const end = job.myAssignment.completedAt ?? job.completedAt;
  const minutes = start && end ? Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000) : null;
  const total = job.checklist.length;
  const done = job.checklist.filter((c) => c.done).length;
  const before = job.photos.filter((p) => p.kind === "before").length;
  const after = job.photos.filter((p) => p.kind === "after").length;
  const autoAt = end ? new Date(new Date(end).getTime() + 24 * 3600_000) : null;
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 6, alignItems: "center", paddingVertical: 12 }}>
        <StatusBadge status={job.status} />
        <T variant="h1" style={{ textAlign: "center" }}>{t("done.title")}</T>
        <T muted style={{ textAlign: "center" }}>
          {job.status === "completed" && autoAt ? t("done.body", { name: job.customer.name, when: tx.dt(autoAt) }) : t("done.bodyClosed")}
        </T>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Stat label={t("done.time")} value={minutes != null ? tx.hours(minutes) : "—"} />
        <Stat label={t("done.checklist")} value={t("done.ofTotal", { done, total })} />
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Stat label={t("done.photos")} value={t("done.photoCounts", { before, after })} />
        <Stat label={t("job.yourPayout")} value={tx.money(job.payoutFils)} />
      </View>
      {job.rating ? (
        <Card>
          <T variant="h4">{"★".repeat(job.rating.stars)}{"☆".repeat(Math.max(0, 5 - job.rating.stars))}</T>
          {job.rating.comment ? <T muted>“{job.rating.comment}”</T> : null}
        </Card>
      ) : null}
      <Button label={t("done.home")} onPress={() => router.replace("/home")} />
      <OutlineButton label={t("done.earnings")} onPress={() => router.replace("/earnings")} />
      <OutlineButton label={t("incident.report")} onPress={() => router.push({ pathname: "/incident-new", params: { bookingId: job.id, ref: job.ref } })} />
    </View>
  );
}
