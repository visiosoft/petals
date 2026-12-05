import { useState } from "react";
import { View } from "react-native";
import { Icon, T, useTheme, type IconName } from "@petals/mobile";
import { useCatalog } from "../hooks/useCatalog";
import { useT } from "../lib/i18n";
import type { BookingDetail } from "../lib/types";
import { Timeline, useStatusTimeline } from "./booking";
import { TrackingMap, type LatLng } from "./maps";
import { Card, LinkBtn } from "./ui";

const STAGES: { key: "tracker.booked" | "tracker.assigned" | "tracker.onTheWay" | "tracker.cleaning"; icon: IconName }[] = [
  { key: "tracker.booked", icon: "calendar-outline" },
  { key: "tracker.assigned", icon: "person-outline" },
  { key: "tracker.onTheWay", icon: "navigate-outline" },
  { key: "tracker.cleaning", icon: "sparkles-outline" },
];

/** How many stages are finished, and which one is happening right now (if any). */
function progress(b: BookingDetail): { done: number; active: number | null } {
  switch (b.status) {
    case "requested":
      return { done: 0, active: 0 };
    case "confirmed":
    case "rescheduled":
      return b.partners.length ? { done: 2, active: null } : { done: 1, active: 1 };
    case "partner_assigned":
      return { done: 2, active: null };
    case "on_the_way":
      return { done: 2, active: 2 };
    case "arrived":
    case "in_progress":
      return { done: 3, active: 3 };
    default:
      return { done: STAGES.length, active: null };
  }
}

/**
 * Where the booking stands: a headline, four stages, the map while the visit is still ahead,
 * and the dated history on request. A cancelled booking shows only the history.
 */
export function BookingTracker({ b, home, partner, etaMin, now }: { b: BookingDetail; home: LatLng; partner: LatLng | null; etaMin: number | null; now: number }) {
  const tr = useT();
  const { t } = tr;
  const theme = useTheme();
  const { catalog } = useCatalog();
  const history = useStatusTimeline(b).filter((i) => i.done);
  const [open, setOpen] = useState(false);

  const toggle = <LinkBtn label={t(open ? "tracker.hideHistory" : "tracker.showHistory")} onPress={() => setOpen(!open)} />;
  if (b.status === "cancelled") {
    return (
      <View style={{ gap: 8 }}>
        {toggle}
        {open ? <Timeline items={history} /> : null}
      </View>
    );
  }

  const { done, active } = progress(b);
  const names = b.partners.map((p) => p.name).join(" & ");
  const unpaid = b.status === "requested" && b.paymentStatus === "unpaid";
  const upcoming = !unpaid && !["completed", "closed", "disputed"].includes(b.status);
  const farOff = !!catalog && new Date(b.startAt).getTime() - now > catalog.assignHoursBefore * 3600_000;

  let title: string;
  let body: string | null = null;
  if (b.status === "requested") title = t("tracker.requested");
  else if (active === 1) {
    title = t("detail.noPartnerYet");
    body = farOff ? t("detail.noPartnerYetBody", { hours: catalog!.assignHoursBefore }) : t("detail.noPartnerSoonBody");
  } else if (b.status === "on_the_way") {
    title = etaMin != null ? t("track.eta", { min: etaMin }) : t("track.onTheWay");
    body = etaMin != null ? t("track.arriving", { time: tr.time(new Date(now + etaMin * 60_000)) }) : partner ? null : t("track.waiting");
  } else if (b.status === "arrived") title = t("track.arrived", { name: names });
  else if (b.status === "in_progress") title = t("tracker.inProgress");
  else if (b.status === "disputed") title = t("status.disputed");
  else if (done === STAGES.length) title = t("report.allDone");
  else {
    title = t("tracker.assignedTitle");
    body = names ? t("tracker.assignedBody", { name: names }) : null;
  }

  return (
    <Card style={{ gap: 16 }}>
      <View style={{ gap: 4 }}>
        <T variant="h3">{title}</T>
        {body ? <T variant="bodyS" muted>{body}</T> : null}
      </View>

      <View style={{ flexDirection: "row" }}>
        {STAGES.map((s, i) => {
          const finished = i < done;
          const current = i === active;
          const lit = finished || current;
          return (
            <View key={s.key} accessible accessibilityLabel={`${t(s.key)}: ${t(current ? "tracker.now" : finished ? "tracker.finished" : "tracker.next")}`} style={{ flex: 1, alignItems: "center", gap: 6 }}>
              <View style={{ alignSelf: "stretch", flexDirection: "row", alignItems: "center" }}>
                <View style={{ flex: 1, height: 3, backgroundColor: i === 0 ? "transparent" : lit ? theme.primary : theme.raised }} />
                <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: lit ? theme.primary : theme.border, backgroundColor: finished ? theme.primary : current ? theme.primarySoft : theme.surface }}>
                  <Icon name={finished ? "checkmark" : s.icon} size={18} color={finished ? theme.onPrimary : current ? theme.primary : theme.textMuted} />
                </View>
                <View style={{ flex: 1, height: 3, backgroundColor: i === STAGES.length - 1 ? "transparent" : i < done ? theme.primary : theme.raised }} />
              </View>
              <T variant="caption" numberOfLines={2} style={{ textAlign: "center", color: lit ? theme.text : theme.textMuted, fontWeight: current ? "800" : "600" }}>{t(s.key)}</T>
            </View>
          );
        })}
      </View>

      {upcoming ? <TrackingMap home={home} partner={partner} height={b.status === "on_the_way" ? 240 : 140} /> : null}

      {toggle}
      {open ? <Timeline items={history} /> : null}
    </Card>
  );
}
