import type { ReactNode } from "react";
import { Link } from "react-router";
import type { Alert } from "../../api/types";
import { useT, type StringKey } from "../../strings";
import { Icon, type IconName } from "../../components/Icon";

const ALERT_ICON: Record<string, IconName> = { sos: "alert-triangle", unassigned: "user", late: "clock", over_time: "clock", approval: "shield", away_from_site: "alert-triangle", no_signal: "info" };

const TYPES = ["sos", "unassigned", "late", "over_time", "approval", "away_from_site", "no_signal"];

/** Translated label for an alert type ("Late 18m" for late alerts). */
export function useAlertLabel() {
  const tr = useT();
  return (a: Alert) => {
    if (a.type === "late" && a.meta?.minutes != null) return tr("alert.lateMin", { n: a.meta.minutes });
    return tr((TYPES.includes(a.type) ? `alert.${a.type}` : "alert.other") as StringKey);
  };
}

/** One alert line: severity dot, label, ref + detail, and an action on the right. */
export function AlertRow({ alert, action }: { alert: Alert; action?: ReactNode }) {
  const label = useAlertLabel();
  // The server's message starts with the booking ref; drop it since we link the ref separately.
  const detail = alert.ref && alert.message.startsWith(alert.ref) ? alert.message.slice(alert.ref.length).replace(/^\s*·\s*/, "") : alert.message;
  return (
    <div className={`list-item alert-row sev-${alert.severity}`}>
      <span className="alert-ico" aria-hidden>
        <Icon name={ALERT_ICON[alert.type] ?? "info"} size={16} />
      </span>
      <div className="grow">
        <div className="strong">{label(alert)}</div>
        <div className="small muted">
          {alert.ref && alert.bookingId ? <Link to={`/bookings/${alert.bookingId}`}>{alert.ref}</Link> : alert.ref}
          {alert.ref && detail ? " · " : ""}
          {detail}
        </div>
      </div>
      {action}
    </div>
  );
}
