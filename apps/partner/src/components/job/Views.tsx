import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { router } from "expo-router";
import { JobMap } from "./JobMap";
import { Avatar, ErrorBanner, Icon, RoundButton, T, useAuth, useLiveEvent, useTheme, type IconName } from "@petals/mobile";
import { START_TRIP_WINDOW_MIN, kmToMiles } from "@petals/shared";
import { useT } from "../../lib/i18n";
import { currentPoint } from "../../lib/device";
import { openNavigation, rememberedNavApp } from "../../lib/navigation";
import { useWork } from "../../lib/work";
import type { Gaps, JobAction, JobDetail } from "../../lib/types";
import { Banner, clock, useElapsed } from "../common";
import { Card, Heading, IconBadge, PillButton, ProgressBar, StatTile, StatusPill } from "../ui";
import { serviceIcon } from "../JobCard";
import { JobFrame } from "./JobFrame";
import { GapsBanner, RoomCard, jobRooms } from "./RoomCard";

type Apply = (res: JobAction<unknown>) => unknown;

/** The API measures check-in distance in meters; show feet. */
const feet = (meters: number) => Math.round(meters * 3.28084);

function Address({ job }: { job: JobDetail }) {
  const theme = useTheme();
  const a = job.address;
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      <IconBadge name="location" />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyM" style={{ fontWeight: "700" }}>{[a.line1, a.area].filter(Boolean).join(", ")}</T>
        {a.city ? <T variant="bodyS" style={{ color: theme.textMuted }}>{a.city}</T> : null}
      </View>
    </View>
  );
}

function jobTitle(tx: ReturnType<typeof useT>, job: JobDetail) {
  return `${tx.name(job.service)}${job.propertyType ? ` · ${tx.property(job.propertyType, job.bedrooms)}` : ""}`;
}

/** Service card: icon, service, date/time and team. */
function JobSummary({ job }: { job: JobDetail }) {
  const tx = useT();
  const { t } = tx;
  const others = job.partners.filter((p) => p.slot !== job.myAssignment.slot);
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <IconBadge name={serviceIcon(tx.name(job.service))} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="h4" style={{ fontWeight: "800" }}>{jobTitle(tx, job)}</T>
          <T variant="bodyS" muted>
            {tx.dt(job.startAt)} – {tx.time(job.endAt)} · {tx.hours(job.durationMin)}
          </T>
          {job.cleaners > 1 ? (
            <T variant="bodyS" muted>{`${t("job.teamOf", { n: job.cleaners })}${others.length ? ` (${t("job.with", { names: others.map((o) => o.name ?? "").join(", ") })})` : ""}`}</T>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

function CustomerRow({ job }: { job: JobDetail }) {
  const { t } = useT();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Avatar name={job.customer.name} size={48} />
      <View style={{ flex: 1 }}>
        <T variant="bodyM" style={{ fontWeight: "800" }}>{job.customer.name}</T>
        <T variant="bodyS" muted>{t("job.chatPrivate")}</T>
      </View>
      <RoundButton icon="chatbubble-ellipses-outline" label={t("job.chat")} onPress={() => router.push(`/job/${job.id}/chat`)} size={48} />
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
  // Redraw while waiting, so the button unlocks without leaving the screen.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);
  const opensAt = new Date(new Date(job.startAt).getTime() - START_TRIP_WINDOW_MIN * 60_000);
  const early = Date.now() < opensAt.getTime();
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
    <JobFrame
      title={`#${job.ref}`}
      subtitle={job.customer.name}
      status={job.status}
      chip={tx.time(job.startAt)}
      footer={
        <>
          {early ? <Banner text={t("job.startTripFrom", { time: tx.dt(opensAt) })} /> : null}
          <PillButton label={t("job.startTrip")} icon="navigate" onPress={() => void startTrip()} loading={busy} disabled={early} />
          <PillButton label={t("job.cantMakeIt")} tone="danger" onPress={() => router.push(`/job/${job.id}/drop`)} />
        </>
      }
    >
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <IconBadge name="cash-outline" tone="success" size={48} />
        <View style={{ flex: 1 }}>
          <T variant="bodyS" muted>{t("job.yourPayout")}</T>
          <T variant="h2" style={{ fontWeight: "800" }}>{tx.money(job.payoutFils)}</T>
          <T variant="caption" muted>{t("job.tipsOnTop")}</T>
        </View>
      </Card>
      <JobSummary job={job} />
      <Card>
        <Address job={job} />
        <CustomerRow job={job} />
      </Card>
      {instructions.length || job.addons.length || job.bringSupplies ? (
        <Card>
          <Heading>{t("job.instructions")}</Heading>
          {instructions.map((i, n) => <T key={n}>{i}</T>)}
          {job.bringSupplies ? <StatusPill tone="warning" icon="bag-handle-outline" label={t("job.bringSupplies")} /> : null}
          {job.addons.length ? <T>{t("job.addons", { list: job.addons.map((a) => tx.name(a)).join(", ") })}</T> : null}
        </Card>
      ) : null}
      <ErrorBanner message={error} />
    </JobFrame>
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
    <JobFrame
      title={`#${job.ref}`}
      subtitle={job.customer.name}
      status={job.status}
      chip={tx.time(job.startAt)}
      bookingId={job.id}
      footer={
        <>
          <PillButton label={t("trip.arrived")} icon="checkmark-circle" onPress={() => void checkIn()} loading={busy} />
          <PillButton label={t("trip.runningLate", { name: job.customer.name })} tone="soft" icon="alarm-outline" onPress={() => router.push({ pathname: "/job/[id]/late", params: { id: job.id, name: job.customer.name } })} />
        </>
      }
    >
      <View style={{ marginTop: -14, marginHorizontal: -16 }}>
        <JobMap lat={job.address.lat} lng={job.address.lng} title={job.address.line1 ?? job.ref} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: theme.primarySoft, borderRadius: 999, paddingHorizontal: 14, minHeight: 36, alignSelf: "flex-start" }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#22C55E" }} />
        <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700", flexShrink: 1 }}>{t("trip.sharing", { name: job.customer.name })}</T>
      </View>
      <Card>
        <T variant="h1" style={{ fontWeight: "800" }}>{eta ? `${t("fmt.min", { n: eta.etaMin })} · ${kmToMiles(eta.distanceKm).toFixed(1)} mi` : t("trip.etaPending")}</T>
        {arrival && diff != null ? (
          <T muted>
            {t("trip.arrive", { time: tx.time(arrival) })} · {diff >= 0 ? t("trip.early", { n: diff }) : t("trip.late", { n: -diff })}
          </T>
        ) : null}
        {job.lateMinutes ? <T variant="bodyS" style={{ color: "#B45309", fontWeight: "600" }}>{t("trip.toldLate", { n: job.lateMinutes })}</T> : null}
      </Card>
      <JobSummary job={job} />
      <Card>
        <Address job={job} />
        {job.address.accessNotes ? <T variant="bodyS" muted>{job.address.accessNotes}</T> : null}
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <PillButton style={{ flex: 1 }} tone="outline" icon="navigate-outline" label={t("trip.navigate")} onPress={() => void navigate()} />
          <RoundButton icon="chatbubble-ellipses-outline" label={t("job.chat")} onPress={() => router.push(`/job/${job.id}/chat`)} size={54} />
        </View>
      </Card>
      {!work.sharingLocation ? <Banner tone="warning" text={t("trip.locationOff")} /> : null}
      {mismatch ? <Banner tone="warning" text={t("checkin.mismatch", { n: feet(mismatch.meters) })} /> : null}
      <ErrorBanner message={error} />
      <T variant="caption" muted style={{ textAlign: "center" }}>{t("trip.privacy", { name: job.customer.name })}</T>
    </JobFrame>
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
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <IconBadge name={flagged ? "warning" : "checkmark-circle"} tone={flagged ? "warning" : "success"} size={48} />
        <View style={{ flex: 1 }}>
          <T variant="h4" style={{ fontWeight: "800" }}>{flagged ? t("checkin.flaggedTitle") : t("checkin.okTitle")}</T>
          <T variant="bodyS" muted>
            {flagged
              ? t("checkin.flaggedBody", { n: feet(mine?.checkInDistanceM ?? 0) })
              : t("checkin.okBody", { n: feet(mine?.checkInDistanceM ?? 0), time: tx.time(job.myAssignment.checkedInAt) })}
          </T>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatTile icon="time-outline" label={t("checkin.arrival")} value={early >= 0 ? t("trip.early", { n: early }) : t("trip.late", { n: -early })} />
        <StatTile icon="camera-outline" tone="info" label={t("checkin.next")} value={t("checkin.beforePhotos", { n: jobRooms(job, t("job.room.general")).length })} />
      </View>
    </Card>
  );
}

export function ArrivedView({ job, apply, onGaps }: { job: JobDetail; apply: Apply; onGaps: (g: Gaps) => void }) {
  const tx = useT();
  const { t } = tx;
  const rooms = jobRooms(job, t("job.room.general"));
  return (
    <JobFrame title={`#${job.ref}`} subtitle={job.customer.name} status={job.status} chip={tx.time(job.startAt)} bookingId={job.id}>
      <JobSummary job={job} />
      <CheckInCard job={job} />
      <Heading>{t("before.title")}</Heading>
      <T muted>{t("before.hint")}</T>
      {rooms.map((r) => <RoomCard key={r} job={job} room={r} mode="before" apply={apply} onGaps={onGaps} />)}
      <Card>
        <CustomerRow job={job} />
      </Card>
    </JobFrame>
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
    <JobFrame
      title={`#${job.ref}`}
      subtitle={job.customer.name}
      status={job.status}
      chip={clock(elapsed)}
      bookingId={job.id}
      footer={!finished ? <PillButton label={t("complete.button")} icon="checkmark-done" onPress={() => router.push(`/job/${job.id}/complete`)} /> : undefined}
    >
      <Card>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <T variant="bodyS" muted>{t("work.timeOnJob")}</T>
            <T variant="h1" style={{ fontVariant: ["tabular-nums"], fontWeight: "800" }}>{clock(elapsed)}</T>
          </View>
          <T muted>{t("work.of", { time: tx.hours(job.durationMin) })}</T>
        </View>
        <ProgressBar value={total ? done / total : 0} height={10} />
        <T variant="bodyS" muted>{t("work.progress", { done, total })}</T>
      </Card>
      {finished ? <Banner tone="success" text={t("work.youFinished")} /> : null}
      <GapsBanner gaps={job.gaps} />
      <T variant="bodyS" muted>{t("work.hint")}</T>
      {rooms.map((r) => <RoomCard key={r} job={job} room={r} mode="work" apply={apply} onGaps={onGaps} />)}

      <Heading>{t("extra.title")}</Heading>
      {job.extraCharges.map((e) => (
        <Card key={e.id}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T variant="h4" style={{ flex: 1 }}>{e.description}</T>
            <StatusPill tone={ecTone[e.status]} label={t(`extra.status.${e.status}`)} />
          </View>
          <T variant="bodyS" muted>{tx.money(e.amountFils + e.vatFils)} · {tx.dt(e.createdAt)}</T>
          {e.status === "pending" ? <T variant="bodyS" muted>{t("extra.waiting", { name: job.customer.name })}</T> : null}
          {e.status === "declined" ? <T variant="bodyS" muted>{t("extra.declinedHint")}</T> : null}
          {e.status === "approved" ? <T variant="bodyS" muted>{t("extra.approvedHint")}</T> : null}
        </Card>
      ))}
      <T variant="bodyS" muted>{t("extra.hint")}</T>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <PillButton style={{ flex: 1 }} tone="soft" icon="add-circle-outline" label={t("extra.request")} onPress={() => router.push(`/job/${job.id}/extra`)} />
        <RoundButton icon="chatbubble-ellipses-outline" label={t("job.chat")} onPress={() => router.push(`/job/${job.id}/chat`)} size={54} />
      </View>
    </JobFrame>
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
  const stars = job.rating?.stars ?? 0;
  return (
    <JobFrame
      title={`#${job.ref}`}
      subtitle={job.customer.name}
      status={job.status}
      headerExtra={
        <View style={{ alignItems: "center", gap: 8, paddingTop: 8 }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
              <Icon name="checkmark" size={44} color="#16A34A" />
            </View>
          </View>
          <T variant="h1" style={{ textAlign: "center", color: "#FFFFFF", fontWeight: "800" }}>{t("done.title")}</T>
          <T style={{ textAlign: "center", color: "rgba(255,255,255,0.85)" }}>
            {job.status === "completed" && autoAt ? t("done.body", { name: job.customer.name, when: tx.dt(autoAt) }) : t("done.bodyClosed")}
          </T>
        </View>
      }
      footer={
        <>
          <PillButton label={t("done.home")} icon="home" onPress={() => router.replace("/home")} />
          <PillButton label={t("done.earnings")} tone="soft" icon="wallet-outline" onPress={() => router.replace("/earnings")} />
        </>
      }
    >
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatTile icon="time-outline" label={t("done.time")} value={minutes != null ? tx.hours(minutes) : "—"} />
        <StatTile icon="checkbox-outline" tone="success" label={t("done.checklist")} value={t("done.ofTotal", { done, total })} />
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatTile icon="camera-outline" tone="info" label={t("done.photos")} value={t("done.photoCounts", { before, after })} />
        <StatTile icon="cash-outline" tone="warning" label={t("job.yourPayout")} value={tx.money(job.payoutFils)} />
      </View>
      {job.rating ? (
        <Card>
          <View style={{ flexDirection: "row", gap: 2 }}>
            {[1, 2, 3, 4, 5].map((n) => <Icon key={n} name={n <= stars ? "star" : "star-outline"} size={22} color="#F59E0B" />)}
          </View>
          {job.rating.comment ? <T muted>“{job.rating.comment}”</T> : null}
        </Card>
      ) : null}
      <PillButton label={t("incident.report")} tone="outline" icon="flag-outline" onPress={() => router.push({ pathname: "/incident-new", params: { bookingId: job.id, ref: job.ref } })} />
    </JobFrame>
  );
}
