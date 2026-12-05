import { Link } from "react-router";
import type { Cleaner, PresenceState } from "../../api/types";
import { Badge, Card } from "../../components/ui";
import { useFmt } from "../../format";
import { useT, type StringKey } from "../../strings";

export const PRESENCE_COLOR: Record<PresenceState, string> = {
  on_site: "#15803D",
  travelling: "#1D4ED8",
  away: "#B91C1C",
  no_signal: "#B45309",
  available: "#6B7776",
};

const TONE = { on_site: "ok", travelling: "info", away: "bad", no_signal: "warn", available: "neutral" } as const;
const ORDER: PresenceState[] = ["away", "no_signal", "travelling", "on_site", "available"];

const googleMaps = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

/** Everyone on duty: whether they're at the job, how far off, and ways to find or reach them. */
export function CleanerList({ cleaners, trailOf, onTrail }: { cleaners: Cleaner[]; trailOf: string | null; onTrail: (id: string | null) => void }) {
  const tr = useT();
  const fmt = useFmt();
  const sorted = [...cleaners].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.name.localeCompare(b.name));
  return (
    <Card title={tr("live.cleanersTitle")}>
      <div className="list">
        {sorted.map((c) => (
          <div key={c.id} className="list-item">
            <div className="grow">
              <div className="row wrap gap8">
                <Link className="strong" to={`/partners/${c.id}`}>
                  {c.name}
                </Link>
                <Badge tone={TONE[c.state]}>{tr(`live.state.${c.state}` as StringKey)}</Badge>
                {!c.online && <Badge tone="neutral">{tr("live.offline")}</Badge>}
              </div>
              <div className="small muted">
                {c.job ? <Link to={`/bookings/${c.job.id}`}>{c.job.ref}</Link> : tr("live.noJob")}
                {c.job && c.distanceM != null ? ` · ${tr("live.fromJob", { mi: (c.distanceM / 1609.344).toFixed(1) })}` : ""}
                {c.lastSeenAt ? ` · ${tr("live.seen", { time: fmt.time(c.lastSeenAt) })}` : ""}
              </div>
            </div>
            <div className="row wrap gap8">
              <button className="btn ghost xs" aria-pressed={trailOf === c.id} onClick={() => onTrail(trailOf === c.id ? null : c.id)}>
                {tr(trailOf === c.id ? "live.hideRoute" : "live.showRoute")}
              </button>
              {c.lat != null && c.lng != null && (
                <a className="btn secondary xs" href={googleMaps(c.lat, c.lng)} target="_blank" rel="noreferrer">
                  {tr("live.directions")}
                </a>
              )}
              {c.phone && (
                <a className="btn ghost xs" href={`tel:${c.phone}`}>
                  {tr("live.callPartner")}
                </a>
              )}
            </div>
          </div>
        ))}
        {!sorted.length && <p className="muted small">{tr("live.noCleaners")}</p>}
      </div>
    </Card>
  );
}
