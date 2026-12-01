import { useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { nextStatuses } from "@petals/shared";
import type { BookingDetail, BookingEvent } from "../../api/types";
import { Badge, Card, ErrorText, KV, Loading, Money, Notice, PageHeader, StatusBadge } from "../../components/ui";
import { Table, type Column } from "../../components/Table";
import { MapView, type MapPoint } from "../../components/MapView";
import { useNames } from "../../components/pickers";
import { useApi, usePermission } from "../../hooks";
import { useRealtime } from "../../realtime";
import { useFmt } from "../../format";
import { useLocale } from "../../locale";
import { useT, type StringKey } from "../../strings";
import { BookingActionDialog, UnassignDialog, type ActionKind } from "./BookingActions";

const KNOWN_EVENTS = ["created", "status_changed", "assigned", "unassigned", "paid", "note", "late", "photo", "extra_charge", "extra_charge_paid", "refund", "rescheduled", "payment_link_sent", "issue", "reclean", "check_in", "offer", "cancelled"];

/** Admin › Booking detail with every action ops, support and finance need. */
export function BookingDetailPage() {
  const { id = "" } = useParams();
  const tr = useT();
  const { t, locale } = useLocale();
  const fmt = useFmt();
  const { can } = usePermission();
  const { name } = useNames();
  const { data: b, error, loading, reload, setData } = useApi<BookingDetail>(`/v1/admin/bookings/${id}`);
  const [action, setAction] = useState<ActionKind | null>(null);
  const [unassign, setUnassign] = useState<string | null>(null);

  useRealtime({
    "booking.updated": (p) => {
      if ((p as { id?: string }).id === id) void reload();
    },
  });

  function done(fresh?: BookingDetail) {
    setAction(null);
    setUnassign(null);
    if (fresh && fresh.id) setData(fresh);
    void reload();
  }

  if (loading && !b) return <div className="page"><Loading /></div>;
  if (!b) return <div className="page"><ErrorText error={error} onRetry={() => void reload()} /></div>;

  const s = b.status;
  const openSlots = b.cleaners - b.partners.length;
  const refundable = b.paidFils - b.refundedFils;
  const due = b.totalFils - b.paidFils;
  const serviceName = b.service ? (locale === "es" ? b.service.nameEs : b.service.nameEn) : "—";
  const canEdit = can("bookings.edit");
  const canAssign = can("dispatch.assign");

  const show = {
    assign: canAssign && ["confirmed", "rescheduled", "partner_assigned"].includes(s) && openSlots > 0,
    reassign: canAssign && ["partner_assigned", "rescheduled", "confirmed"].includes(s) && b.partners.length > 0,
    broadcast: canAssign && ["confirmed", "rescheduled", "partner_assigned"].includes(s) && openSlots > 0,
    reschedule: canEdit && ["requested", "confirmed", "partner_assigned", "rescheduled"].includes(s),
    cancel: canEdit && b.cancelQuote.allowed,
    refund: can("payments.refund") && refundable > 0,
    markPaid: can("payments.mark_paid") && s !== "cancelled" && due > 0,
    paymentLink: canEdit && s === "requested" && b.paymentStatus === "unpaid",
    status: canEdit && nextStatuses(s, "admin").some((x) => x !== "cancelled"),
  };

  const before = b.photos.filter((p) => p.kind === "before");
  const after = b.photos.filter((p) => p.kind === "after");
  const otherPhotos = b.photos.filter((p) => p.kind !== "before" && p.kind !== "after");
  const done_ = b.checklist.filter((c) => c.done).length;
  const charges = b.payments.filter((p) => p.kind === "charge");
  const refunds = b.payments.filter((p) => p.kind === "refund");

  const mapPoints: MapPoint[] = [
    { id: "address", lat: b.address.lat, lng: b.address.lng, color: "#0F766E", radius: 9, label: b.address.line1 ?? tr("bk.address") },
    ...b.partners.filter((p) => p.location && p.location.lng != null).map((p) => ({ id: p.id, lat: p.location!.lat, lng: p.location!.lng!, color: "#FF6B5B", label: p.name ?? "" })),
  ];

  return (
    <div className="page">
      <PageHeader
        back={{ to: "/bookings", label: t("admin.nav.bookings") }}
        title={
          <span className="row wrap gap12">
            <span>
              #{b.ref} · {serviceName}
            </span>
            <StatusBadge status={s} />
            {b.paymentStatus !== "paid" && <Badge tone={b.paymentStatus === "unpaid" ? "warn" : "info"}>{tr(`payStatus.${b.paymentStatus}`)}</Badge>}
            {(b.lateMinutes ?? 0) > 0 && <Badge tone="bad">{tr("bk.lateBy", { n: b.lateMinutes ?? 0 })}</Badge>}
          </span>
        }
        subtitle={tr("bk.createdBy", { who: tr(b.createdByRole === "admin" ? "bk.createdBy.admin" : b.createdByRole === "system" ? "bk.createdBy.system" : "bk.createdBy.customer") })}
        actions={
          <>
            {show.assign && <ActionBtn primary onClick={() => setAction("assign")}>{tr("bk.act.assign")}</ActionBtn>}
            {show.reassign && <ActionBtn onClick={() => setAction("reassign")}>{tr("bk.act.reassign")}</ActionBtn>}
            {show.broadcast && <ActionBtn onClick={() => setAction("broadcast")}>{tr("bk.act.broadcast")}</ActionBtn>}
            {show.reschedule && <ActionBtn onClick={() => setAction("reschedule")}>{tr("bk.act.reschedule")}</ActionBtn>}
            {show.markPaid && <ActionBtn onClick={() => setAction("markPaid")}>{tr("bk.act.markPaid")}</ActionBtn>}
            {show.paymentLink && <ActionBtn onClick={() => setAction("paymentLink")}>{tr("bk.act.paymentLink")}</ActionBtn>}
            {show.refund && <ActionBtn onClick={() => setAction("refund")}>{tr("bk.act.refund")}</ActionBtn>}
            {show.status && <ActionBtn onClick={() => setAction("status")}>{tr("bk.act.status")}</ActionBtn>}
            <ActionBtn onClick={() => setAction("note")}>{tr("c.addNote")}</ActionBtn>
            {show.cancel && (
              <button className="btn secondary danger small" onClick={() => setAction("cancel")}>
                {tr("bk.act.cancel")}
              </button>
            )}
          </>
        }
      />
      <ErrorText error={error} onRetry={() => void reload()} />
      {b.holdExpiresAt && b.paymentStatus === "unpaid" && s === "requested" && <Notice tone="warn">{tr("bk.holdUntil", { time: fmt.dateTime(b.holdExpiresAt) })}</Notice>}
      {s === "cancelled" && (
        <Notice tone="bad">
          {tr("bk.cancelledNotice", { reason: b.cancelReason ?? "—" })} {b.cancelFeeFils > 0 && tr("bk.cancelledFee", { fee: fmt.money(b.cancelFeeFils) })}
        </Notice>
      )}
      {b.issues.length > 0 && (
        <Notice tone="warn">
          <span className="row wrap gap8">
            {tr("bk.issues")}
            {b.issues.map((i) => (
              <Link key={i.id} to={`/support/${i.id}`}>
                {i.ref} · {i.type}
              </Link>
            ))}
          </span>
        </Notice>
      )}

      <div className="split">
        <div className="stack">
          <Card title={tr("bk.section.details")}>
            <div className="grid two">
              <KV
                items={[
                  [tr("bk.when"), `${fmt.dateTime(b.startAt, { year: true })} – ${fmt.time(b.endAt)} (${tr("c.hours", { n: b.durationMin / 60 })})`],
                  [
                    tr("bk.address"),
                    <span key="a">
                      {[b.address.line1, b.address.area, b.address.city].filter(Boolean).join(", ")}
                      {b.address.accessNotes && <div className="hint">{b.address.accessNotes}</div>}
                    </span>,
                  ],
                  [tr("bk.property"), [b.propertyType ? tr(`bk.ptype.${b.propertyType}` as StringKey) : null, b.bedrooms != null ? tr("bk.bedrooms", { n: b.bedrooms }) : null, b.bringSupplies ? tr("bk.suppliesYes") : tr("bk.suppliesNo")].filter(Boolean).join(" · ")],
                  [b.units ? tr("bk.unitsLabel") : tr("bk.cleaners"), b.units ? tr("c.units", { n: b.units }) : tr("c.cleanersHours", { cleaners: b.cleaners, hours: b.durationMin / 60 })],
                  [tr("bk.addons"), b.addons.length ? b.addons.map((a) => name(a)).join(", ") : tr("c.none")],
                  [tr("c.notes"), b.notes || "—"],
                  ...(b.subscriptionId ? ([[tr("bk.subscription"), tr("bk.subscriptionYes")]] as [ReactNode, ReactNode][]) : []),
                  ...(b.businessId ? ([[tr("bk.business"), <Link key="biz" to={`/customers/business/${b.businessId}`}>{tr("bk.openBusiness")}</Link>]] as [ReactNode, ReactNode][]) : []),
                ]}
              />
              <MapView points={mapPoints} height={240} />
            </div>
          </Card>

          <Card title={tr("bk.section.partners")} actions={openSlots > 0 && s !== "cancelled" ? <Badge tone="warn">{tr("bk.openSlots", { n: openSlots, total: b.cleaners })}</Badge> : undefined}>
            {b.partners.length === 0 ? (
              <p className="muted">{tr("bk.noPartner")}</p>
            ) : (
              <div className="list">
                {b.partners.map((p) => (
                  <div key={p.id} className="list-item">
                    <div className="grow">
                      <div className="row wrap gap8">
                        <Link to={`/partners/${p.id}`} className="strong">
                          {p.name ?? "—"}
                        </Link>
                        {p.rating != null && <span className="small">{p.rating} ★</span>}
                        <span className="hint">{tr("bk.jobsCount", { n: p.jobsDone })}</span>
                        {p.assignedBy && <Badge>{tr("bk.assignedBy", { by: p.assignedBy })}{p.score != null ? ` · ${tr("bk.score", { n: p.score })}` : ""}</Badge>}
                      </div>
                      <div className="hint">
                        {p.phone ?? ""} {p.payoutFils != null && <>· {tr("bk.payout")} {fmt.money(p.payoutFils)}</>}
                      </div>
                      <div className="row wrap gap8 small" style={{ marginTop: 6 }}>
                        <span>{tr("bk.p.trip")}: {p.startedTripAt ? fmt.time(p.startedTripAt) : "—"}</span>
                        <span>
                          {tr("bk.p.checkIn")}: {p.checkedInAt ? fmt.time(p.checkedInAt) : "—"}
                          {p.checkInDistanceM != null && <> · {tr("bk.p.distance", { m: p.checkInDistanceM })}</>}
                        </span>
                        {p.checkInFlagged && <Badge tone="bad">{tr("bk.p.flagged")}</Badge>}
                        <span>{tr("bk.p.completed")}: {p.completedAt ? fmt.time(p.completedAt) : "—"}</span>
                      </div>
                    </div>
                    {can("dispatch.assign") && ["partner_assigned", "confirmed", "rescheduled"].includes(s) && (
                      <button className="btn ghost small" onClick={() => setUnassign(p.id)}>
                        {tr("bk.unassign.do")}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title={tr("bk.section.timeline")}>
            <Timeline events={b.timeline} />
          </Card>

          <Card title={tr("bk.section.checklist")} actions={b.checklist.length ? <Badge tone={done_ === b.checklist.length ? "ok" : "neutral"}>{tr("bk.checklistDone", { done: done_, total: b.checklist.length })}</Badge> : undefined}>
            <Checklist items={b.checklist} />
          </Card>

          <Card title={tr("bk.section.photos")} actions={<span className="hint">{tr("bk.photoCounts", { before: before.length, after: after.length })}</span>}>
            {b.photos.length === 0 ? (
              <p className="muted">{tr("bk.noPhotos")}</p>
            ) : (
              <div className="stack gap12">
                <PhotoGrid title={tr("bk.before")} photos={before} />
                <PhotoGrid title={tr("bk.after")} photos={after} />
                {otherPhotos.length > 0 && <PhotoGrid title={tr("bk.otherPhotos")} photos={otherPhotos} />}
              </div>
            )}
          </Card>

          {b.extraCharges.length > 0 && (
            <Card title={tr("bk.section.extras")}>
              <ExtraCharges rows={b.extraCharges} />
            </Card>
          )}
        </div>

        <div className="stack">
          <Card title={tr("bk.section.people")}>
            <KV
              items={[
                [
                  tr("c.customer"),
                  b.customer ? (
                    <span key="c">
                      <Link to={`/customers?id=${b.customer.id}`} className="strong">
                        {b.customer.name ?? b.customer.phone}
                      </Link>
                      <div className="hint">{[b.customer.phone, b.customer.email].filter(Boolean).join(" · ")}</div>
                    </span>
                  ) : (
                    "—"
                  ),
                ],
                [tr("c.partners"), b.partners.length ? b.partners.map((p) => p.name).join(", ") : <Badge key="u" tone="warn">{tr("c.unassigned")}</Badge>],
                ...(b.rating ? ([[tr("bk.rating"), `${b.rating.stars} ★${b.rating.comment ? ` · “${b.rating.comment}”` : ""}${b.rating.tipFils ? ` · ${tr("bk.tip")} ${fmt.money(b.rating.tipFils)}` : ""}`]] as [ReactNode, ReactNode][]) : []),
              ]}
            />
          </Card>

          <Card title={tr("bk.section.payment")}>
            <div className="price-lines">
              {b.price.lines.map((l, i) => (
                <div key={i} className={`line${l.kind === "discount" ? " discount" : ""}`}>
                  <span>{l.label}</span>
                  <Money fils={l.amountFils} />
                </div>
              ))}
              {b.price.manualDiscountReason && <div className="hint">{tr("bk.manualDiscountReason", { reason: b.price.manualDiscountReason })}</div>}
              <div className="line">
                <span>{tr("bk.subtotal")}</span>
                <Money fils={b.subtotalFils} />
              </div>
              <div className="line">
                <span>{tr("bk.vat")}</span>
                <Money fils={b.vatFils} />
              </div>
              <div className="line total">
                <span>{tr("c.total")}</span>
                <Money fils={b.totalFils} />
              </div>
              <div className="line">
                <span>
                  {tr("bk.paid")} · {tr(`pay.${b.paymentMethod}`)}
                </span>
                <Money fils={b.paidFils} />
              </div>
              {b.refundedFils > 0 && (
                <div className="line">
                  <span>{tr("bk.refunded")}</span>
                  <Money fils={-b.refundedFils} />
                </div>
              )}
              {due > 0 && s !== "cancelled" && (
                <div className="line strong">
                  <span>{tr("bk.due")}</span>
                  <Money fils={due} />
                </div>
              )}
              <hr className="divider" />
              <div className="line">
                <span>{tr("bk.partnerPayout")}</span>
                <span>
                  <Money fils={b.partnerPayFils} /> {b.cleaners > 1 && <span className="hint">× {b.cleaners}</span>}
                </span>
              </div>
            </div>
            {b.pendingCheckoutUrl && (
              <a href={b.pendingCheckoutUrl} target="_blank" rel="noreferrer" className="small">
                {tr("bk.openCheckout")}
              </a>
            )}
          </Card>

          <Card title={tr("bk.section.payments")}>
            <PaymentsTable rows={charges} />
          </Card>

          <Card title={tr("bk.section.refunds")}>{refunds.length ? <PaymentsTable rows={refunds} /> : <p className="muted">{tr("bk.noRefunds")}</p>}</Card>
        </div>
      </div>

      {action && <BookingActionDialog kind={action} booking={b} onClose={() => setAction(null)} onDone={done} />}
      {unassign && <UnassignDialog booking={b} partnerId={unassign} onClose={() => setUnassign(null)} onDone={done} />}
    </div>
  );
}

function ActionBtn({ children, onClick, primary }: { children: ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button className={`btn ${primary ? "primary" : "secondary"} small`} onClick={onClick}>
      {children}
    </button>
  );
}

function Timeline({ events }: { events: BookingEvent[] }) {
  const tr = useT();
  const { t } = useLocale();
  const fmt = useFmt();
  if (!events.length) return <p className="muted">{tr("c.noResults")}</p>;
  const label = (e: BookingEvent) => {
    if (e.type === "status_changed" && e.to) return e.from ? `${t(`status.${e.from}`)} → ${t(`status.${e.to}`)}` : t(`status.${e.to}`);
    return KNOWN_EVENTS.includes(e.type) ? tr(`bk.ev.${e.type}` as StringKey) : e.type.replace(/_/g, " ");
  };
  return (
    <ol className="timeline">
      {[...events].reverse().map((e, i) => (
        <li key={i}>
          <div>
            <div className="strong">{label(e)}</div>
            {e.message && <div className="small">{e.message}</div>}
            {e.actorRole && <div className="hint">{tr("bk.by", { who: tr(`bk.actor.${e.actorRole}` as StringKey) || e.actorRole })}</div>}
          </div>
          <span className="hint nowrap">{fmt.dateTime(e.at)}</span>
        </li>
      ))}
    </ol>
  );
}

function Checklist({ items }: { items: BookingDetail["checklist"] }) {
  const tr = useT();
  const rooms = useMemo(() => {
    const m = new Map<string, BookingDetail["checklist"]>();
    for (const c of items) m.set(c.room, [...(m.get(c.room) ?? []), c]);
    return [...m.entries()];
  }, [items]);
  if (!items.length) return <p className="muted">{tr("bk.noChecklist")}</p>;
  return (
    <div className="grid three">
      {rooms.map(([room, tasks]) => (
        <div key={room} className="stack gap4">
          <p className="section-title">{room}</p>
          {tasks.map((c) => (
            <div key={c.id} className="row gap8 small">
              <span aria-hidden style={{ color: c.done ? "var(--color-success-fg)" : c.skippedReason ? "var(--color-error-fg)" : "var(--color-gray-400)", fontWeight: 800 }}>
                {c.done ? "✓" : c.skippedReason ? "✗" : "○"}
              </span>
              <span>
                {c.task}
                {c.isAddon && <span className="hint"> · {tr("bk.addon")}</span>}
                {c.skippedReason && <div className="hint err">{tr("bk.skipped", { reason: c.skippedReason })}</div>}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function PhotoGrid({ title, photos }: { title: string; photos: BookingDetail["photos"] }) {
  const tr = useT();
  const fmt = useFmt();
  return (
    <div className="stack gap8">
      <p className="section-title">
        {title} · {photos.length}
      </p>
      {photos.length === 0 ? (
        <p className="muted small">{tr("bk.noPhotos")}</p>
      ) : (
        <div className="photos">
          {photos.map((p) => (
            <a key={p.id} className="photo" href={p.url} target="_blank" rel="noreferrer">
              <img src={p.url} alt={`${title} · ${p.room ?? ""}`} loading="lazy" />
              <span>
                {p.room ?? "—"} · {fmt.time(p.createdAt)}
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function ExtraCharges({ rows }: { rows: BookingDetail["extraCharges"] }) {
  const tr = useT();
  const fmt = useFmt();
  const cols: Column<BookingDetail["extraCharges"][number]>[] = [
    {
      key: "d",
      header: tr("bk.extra.item"),
      wrap: true,
      render: (e) => (
        <div>
          <div className="strong">{e.description}</div>
          {e.note && <div className="hint">{e.note}</div>}
          {e.photoUrl && (
            <a href={e.photoUrl} target="_blank" rel="noreferrer" className="small">
              {tr("bk.extra.photo")}
            </a>
          )}
        </div>
      ),
    },
    { key: "when", header: tr("c.date"), render: (e) => fmt.dateTime(e.createdAt) },
    { key: "s", header: tr("c.status"), render: (e) => <Badge tone={e.status === "paid" || e.status === "approved" ? "ok" : e.status === "declined" ? "bad" : "warn"}>{tr(`bk.extra.${e.status}` as StringKey)}</Badge> },
    { key: "a", header: tr("c.amount"), align: "right", render: (e) => <Money fils={e.amountFils + e.vatFils} /> },
  ];
  return <Table columns={cols} rows={rows} rowKey={(e) => e.id} compact />;
}

function PaymentsTable({ rows }: { rows: BookingDetail["payments"] }) {
  const tr = useT();
  const fmt = useFmt();
  const cols: Column<BookingDetail["payments"][number]>[] = [
    {
      key: "d",
      header: tr("c.date"),
      render: (p) => (
        <div>
          <div>{fmt.dateTime(p.createdAt)}</div>
          <div className="hint">
            {tr(`pay.${p.method}`)}
            {p.reference ? ` · ${p.reference}` : ""}
          </div>
          {p.reason && <div className="hint">{p.reason}</div>}
        </div>
      ),
      wrap: true,
    },
    { key: "s", header: tr("c.status"), render: (p) => <Badge tone={p.state === "succeeded" ? "ok" : p.state === "pending" ? "warn" : "bad"}>{tr(`payState.${p.state}`)}</Badge> },
    { key: "a", header: tr("c.amount"), align: "right", render: (p) => <Money fils={p.kind === "refund" ? -p.amountFils : p.amountFils} /> },
  ];
  return <Table columns={cols} rows={rows} rowKey={(p) => p.id} compact empty={<p className="muted small">{tr("bk.noPayments")}</p>} />;
}
