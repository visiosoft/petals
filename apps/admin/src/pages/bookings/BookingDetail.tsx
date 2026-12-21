import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { nextStatuses } from "@petals/shared";
import type { BookingDetail, BookingEvent, SettingsMap } from "../../api/types";
import { Avatar, Badge, Card, ErrorText, Loading, Money, Notice, PageHeader, StatusBadge, Tabs } from "../../components/ui";
import { Table, type Column } from "../../components/Table";
import { Icon, type IconName } from "../../components/Icon";
import { Menu, MenuItem, MenuSeparator } from "../../components/Menu";
import { MapView, type MapPoint } from "../../components/MapView";
import { useNames } from "../../components/pickers";
import { useApi, usePermission } from "../../hooks";
import { useRealtime } from "../../realtime";
import { metersToFeet, useFmt } from "../../format";
import { useLocale } from "../../locale";
import { useT, type StringKey } from "../../strings";
import { BookingActionDialog, UnassignDialog, priceDueFils, type ActionKind } from "./BookingActions";

const KNOWN_EVENTS = ["created", "status_changed", "assigned", "unassigned", "paid", "note", "late", "photo", "extra_charge", "extra_charge_paid", "refund", "rescheduled", "payment_link_sent", "issue", "reclean", "check_in", "offer", "cancelled"];

type Tone = "ok" | "warn" | "bad" | "info" | "neutral" | "";
/** Icon and tint of each activity-log event. */
const EVENT_STYLE: Record<string, { icon: IconName; tone: Tone }> = {
  created: { icon: "calendar", tone: "" },
  status_changed: { icon: "refresh", tone: "info" },
  assigned: { icon: "user", tone: "ok" },
  unassigned: { icon: "user", tone: "warn" },
  paid: { icon: "check-circle", tone: "ok" },
  note: { icon: "message", tone: "info" },
  late: { icon: "clock", tone: "bad" },
  photo: { icon: "camera", tone: "neutral" },
  extra_charge: { icon: "receipt", tone: "warn" },
  extra_charge_paid: { icon: "receipt", tone: "ok" },
  refund: { icon: "undo", tone: "warn" },
  rescheduled: { icon: "calendar", tone: "warn" },
  payment_link_sent: { icon: "link", tone: "info" },
  issue: { icon: "alert-triangle", tone: "bad" },
  reclean: { icon: "repeat", tone: "info" },
  check_in: { icon: "map-pin", tone: "ok" },
  offer: { icon: "send", tone: "info" },
  cancelled: { icon: "ban", tone: "bad" },
};

type DetailTab = "info" | "checklist" | "payment" | "activity";
type SideTab = "contact" | "address";

/** Admin › Booking detail: customer and payment on the left, tabs on the right, one primary action in the bottom bar. */
export function BookingDetailPage() {
  const { id = "" } = useParams();
  const tr = useT();
  const { t, locale } = useLocale();
  const fmt = useFmt();
  const { can } = usePermission();
  const { name } = useNames();
  const { data: b, error, loading, reload, setData } = useApi<BookingDetail>(`/v1/admin/bookings/${id}`);
  const dispatch = useApi<SettingsMap>("/v1/admin/settings").data?.dispatch;
  const [action, setAction] = useState<ActionKind | null>(null);
  const [unassign, setUnassign] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailTab>("info");
  const [sideTab, setSideTab] = useState<SideTab>("contact");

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
  const paidExtras = b.extraCharges.filter((e) => e.status === "paid");
  const paidExtrasFils = paidExtras.reduce((sum, e) => sum + e.amountFils + e.vatFils, 0);
  const due = priceDueFils(b);
  const serviceName = b.service ? (locale === "es" ? b.service.nameEs : b.service.nameEn) : "—";
  const canEdit = can("bookings.edit");
  const canAssign = can("dispatch.assign");
  const customerName = b.customer?.name ?? fmt.phone(b.customer?.phone);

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
  const openIssue = b.issues.find((i) => i.status !== "resolved");

  // One primary action for the situation; everything else goes into "More actions".
  type Item = { key: string; label: string; icon: IconName; run: () => void; danger?: boolean };
  const items: Item[] = [
    ...(show.assign ? [{ key: "assign", label: tr("bk.act.assign"), icon: "user" as const, run: () => setAction("assign") }] : []),
    ...(show.markPaid ? [{ key: "markPaid", label: tr("bk.act.markPaid"), icon: "banknote" as const, run: () => setAction("markPaid") }] : []),
    ...(show.paymentLink ? [{ key: "paymentLink", label: tr("bk.act.paymentLink"), icon: "send" as const, run: () => setAction("paymentLink") }] : []),
    ...(show.status ? [{ key: "status", label: tr("bk.act.status"), icon: "refresh" as const, run: () => setAction("status") }] : []),
    ...(show.reassign ? [{ key: "reassign", label: tr("bk.act.reassign"), icon: "repeat" as const, run: () => setAction("reassign") }] : []),
    ...(show.broadcast ? [{ key: "broadcast", label: tr("bk.act.broadcast"), icon: "megaphone" as const, run: () => setAction("broadcast") }] : []),
    ...(show.reschedule ? [{ key: "reschedule", label: tr("bk.act.reschedule"), icon: "calendar" as const, run: () => setAction("reschedule") }] : []),
    ...(show.refund ? [{ key: "refund", label: tr("bk.act.refund"), icon: "undo" as const, run: () => setAction("refund") }] : []),
    { key: "note", label: tr("c.addNote"), icon: "message" as const, run: () => setAction("note") },
  ];
  const primaryKey = ["assign", "markPaid", "paymentLink"].find((k) => items.some((i) => i.key === k)) ?? (openIssue ? "issue" : items.find((i) => i.key !== "note")?.key ?? "note");
  const primary = items.find((i) => i.key === primaryKey);
  const more = items.filter((i) => i.key !== primaryKey);

  const before = b.photos.filter((p) => p.kind === "before");
  const after = b.photos.filter((p) => p.kind === "after");
  const otherPhotos = b.photos.filter((p) => p.kind !== "before" && p.kind !== "after");
  const done_ = b.checklist.filter((c) => c.done).length;
  const charges = b.payments.filter((p) => p.kind === "charge");
  const refunds = b.payments.filter((p) => p.kind === "refund");
  const shownPayable = due > 0 && s !== "cancelled" ? due : b.totalFils;

  const mapPoints: MapPoint[] = [
    { id: "address", lat: b.address.lat, lng: b.address.lng, color: "#0088C4", radius: 9, label: b.address.line1 ?? tr("bk.address") },
    ...b.partners.filter((p) => p.location && p.location.lng != null).map((p) => ({ id: p.id, lat: p.location!.lat, lng: p.location!.lng!, color: "#FF6B5B", label: p.name ?? "" })),
  ];

  return (
    <div className="page">
      <PageHeader
        back={{ to: "/bookings", label: t("admin.nav.bookings") }}
        title={`#${b.ref} · ${serviceName}`}
        subtitle={tr("bk.createdBy", { who: tr(b.createdByRole === "admin" ? "bk.createdBy.admin" : b.createdByRole === "system" ? "bk.createdBy.system" : "bk.createdBy.customer") })}
      />
      <ErrorText error={error} onRetry={() => void reload()} />
      {b.holdExpiresAt && b.paymentStatus === "unpaid" && b.paidFils === 0 && s === "requested" && <Notice tone="warn">{tr("bk.holdUntil", { time: fmt.dateTime(b.holdExpiresAt) })}</Notice>}
      {b.paymentStatus === "unpaid" && b.paidFils > 0 && s === "requested" && <Notice tone="warn">{tr("bk.partPaid", { amount: fmt.money(due) })}</Notice>}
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

      <div className="bd">
        {/* ── Left column ── */}
        <aside className="bd-left">
          <Card>
            <div className="bd-person">
              <Avatar name={customerName} size={56} />
              <div className="grow">
                <div className="bd-name">
                  {b.customer ? (
                    <Link to={`/customers?id=${b.customer.id}`} className="strong">
                      {customerName}
                    </Link>
                  ) : (
                    customerName
                  )}
                </div>
                <div className="hint">#{b.ref}</div>
              </div>
            </div>
            <div className="bd-status">
              <small>{tr("bd.currentStatus")}</small>
              <span className="row gap8">
                {(b.lateMinutes ?? 0) > 0 && <Badge tone="bad">{tr("bk.lateBy", { n: b.lateMinutes ?? 0 })}</Badge>}
                <StatusBadge status={s} />
              </span>
            </div>
          </Card>

          <Card className="pay-card">
            <div className="section-title">{tr("bd.payable")}</div>
            <div className="pay-amount">
              <Money fils={shownPayable} />
            </div>
            <div className="pay-pills">
              <Badge tone="neutral">
                {tr("c.total")} · <Money fils={b.totalFils} />
              </Badge>
              {b.paidFils > 0 && (
                <Badge tone="ok" dot>
                  {tr("bk.paid")} · <Money fils={b.paidFils} />
                </Badge>
              )}
              {due > 0 && s !== "cancelled" && (
                <Badge tone="warn" dot>
                  {tr("bk.due")} · <Money fils={due} />
                </Badge>
              )}
              {b.refundedFils > 0 && (
                <Badge tone="info">
                  {tr("bk.refunded")} · <Money fils={b.refundedFils} />
                </Badge>
              )}
            </div>
            <div className="row between small">
              <span className="muted">{tr("bd.paymentMethod")}</span>
              <span className="row gap8">
                <strong>{tr(`pay.${b.paymentMethod}`)}</strong>
                {b.paymentStatus !== "paid" && <Badge tone={b.paymentStatus === "unpaid" ? "warn" : "info"}>{tr(`payStatus.${b.paymentStatus}`)}</Badge>}
              </span>
            </div>
          </Card>

          <Card>
            <div className="mini-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={sideTab === "contact"} className={sideTab === "contact" ? "on" : undefined} onClick={() => setSideTab("contact")}>
                {tr("bd.tab.contact")}
              </button>
              <button type="button" role="tab" aria-selected={sideTab === "address"} className={sideTab === "address" ? "on" : undefined} onClick={() => setSideTab("address")}>
                {tr("bd.tab.address")}
              </button>
            </div>
            {sideTab === "contact" ? (
              b.customer ? (
                <dl className="fields">
                  <div>
                    <dt>{tr("c.name")}</dt>
                    <dd>{b.customer.name ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>{tr("c.phone")}</dt>
                    <dd>{b.customer.phone ? <a href={`tel:${b.customer.phone}`}>{fmt.phone(b.customer.phone)}</a> : "—"}</dd>
                  </div>
                  <div>
                    <dt>{tr("c.email")}</dt>
                    <dd>{b.customer.email ? <a href={`mailto:${b.customer.email}`}>{b.customer.email}</a> : "—"}</dd>
                  </div>
                  {b.rating && (
                    <div>
                      <dt>{tr("bk.rating")}</dt>
                      <dd className="row gap4">
                        {b.rating.stars}
                        <Icon name="star" size={14} />
                        {b.rating.tipFils ? <span className="hint">· {tr("bk.tip")} {fmt.money(b.rating.tipFils)}</span> : null}
                      </dd>
                      {b.rating.comment && <dd className="hint">“{b.rating.comment}”</dd>}
                    </div>
                  )}
                </dl>
              ) : (
                <p className="muted">{tr("bd.noContact")}</p>
              )
            ) : (
              <div className="stack gap12">
                <dl className="fields">
                  <div>
                    <dt>{tr("bk.address")}</dt>
                    <dd>{[b.address.line1, b.address.area, b.address.city].filter(Boolean).join(", ") || "—"}</dd>
                  </div>
                  <div>
                    <dt>{tr("bd.tab.address")}</dt>
                    <dd>{b.address.accessNotes || <span className="muted">{tr("bd.noAccessNotes")}</span>}</dd>
                  </div>
                </dl>
                <MapView points={mapPoints} height={170} />
              </div>
            )}
          </Card>

          {b.photos.length > 0 && (
            <Card title={tr("bd.documents")}>
              <div className="file-cards">
                {b.photos.slice(0, 5).map((p) => (
                  <a key={p.id} className="file-card" href={p.url} target="_blank" rel="noreferrer">
                    <span className="file-thumb">
                      <img src={p.url} alt="" loading="lazy" />
                    </span>
                    <span className="grow">
                      <div className="file-name">{(p.kind === "before" ? tr("bk.before") : p.kind === "after" ? tr("bk.after") : p.kind) + (p.room ? ` · ${p.room}` : "")}</div>
                      <div className="hint">{fmt.dateTime(p.createdAt)}</div>
                    </span>
                    <Icon name="download" size={16} />
                  </a>
                ))}
                {b.photos.length > 5 && (
                  <button type="button" className="link-btn small" onClick={() => setTab("checklist")}>
                    {tr("live.more", { n: b.photos.length - 5 })}
                  </button>
                )}
              </div>
            </Card>
          )}
        </aside>

        {/* ── Right column ── */}
        <section className="bd-right">
          <Tabs<DetailTab>
            label={tr("bk.section.details")}
            value={tab}
            onChange={setTab}
            tabs={[
              { key: "info", label: tr("bd.tab.info") },
              { key: "checklist", label: tr("bd.tab.checklist"), count: b.checklist.length ? done_ : null },
              { key: "payment", label: tr("bd.tab.payment") },
              { key: "activity", label: tr("bd.tab.activity"), count: b.timeline.length || null },
            ]}
          />

          {tab === "info" && (
            <>
              <Card title={tr("bk.section.details")}>
                <dl className="info-grid">
                  <div>
                    <dt>{tr("bk.when")}</dt>
                    <dd>{fmt.dateTime(b.startAt, { year: true })}</dd>
                  </div>
                  <div>
                    <dt>{tr("c.time")}</dt>
                    <dd>
                      {fmt.time(b.startAt)} – {fmt.time(b.endAt)} ({tr("c.hours", { n: b.durationMin / 60 })})
                    </dd>
                  </div>
                  <div>
                    <dt>{tr("c.service")}</dt>
                    <dd>{serviceName}</dd>
                  </div>
                  <div>
                    <dt>{tr("bk.property")}</dt>
                    <dd>{[b.propertyType ? tr(`bk.ptype.${b.propertyType}` as StringKey) : null, b.bedrooms != null ? tr("bk.bedrooms", { n: b.bedrooms }) : null, b.bathrooms != null ? tr("bk.bathrooms", { n: b.bathrooms }) : null, b.sqft != null ? tr("bk.sqft", { n: b.sqft.toLocaleString() }) : null, b.bringSupplies ? tr("bk.suppliesYes") : tr("bk.suppliesNo")].filter(Boolean).join(" · ")}</dd>
                  </div>
                  <div>
                    <dt>{b.units ? tr("bk.unitsLabel") : tr("bk.cleaners")}</dt>
                    <dd>{b.units ? tr("c.units", { n: b.units }) : tr("c.cleanersHours", { cleaners: b.cleaners, hours: b.durationMin / 60 })}</dd>
                  </div>
                  <div>
                    <dt>{tr("bk.addons")}</dt>
                    <dd>{b.addons.length ? b.addons.map((a) => name(a)).join(", ") : tr("c.none")}</dd>
                  </div>
                  {b.subscriptionId && (
                    <div>
                      <dt>{tr("bk.subscription")}</dt>
                      <dd>{tr("bk.subscriptionYes")}</dd>
                    </div>
                  )}
                  {b.businessId && (
                    <div>
                      <dt>{tr("bk.business")}</dt>
                      <dd>
                        <Link to={`/customers/business/${b.businessId}`}>{tr("bk.openBusiness")}</Link>
                      </dd>
                    </div>
                  )}
                  <div className="span-all">
                    <dt>{tr("c.notes")}</dt>
                    <dd>{b.notes || "—"}</dd>
                  </div>
                </dl>
              </Card>

              <Card title={tr("bk.section.partners")} actions={openSlots > 0 && s !== "cancelled" ? <Badge tone="warn">{tr("bk.openSlots", { n: openSlots, total: b.cleaners })}</Badge> : undefined}>
                {b.partners.length === 0 ? (
                  <p className="muted">
                    {tr("bk.noPartner")}
                    {["confirmed", "rescheduled"].includes(s) && dispatch?.autoAssign && ` ${tr("bk.autoAssignWhen", { n: dispatch.assignHoursBefore })}`}
                  </p>
                ) : (
                  <div>
                    {b.partners.map((p) => (
                      <div key={p.id} className="partner-row">
                        <Avatar name={p.name} size={40} />
                        <div className="grow">
                          <div className="row wrap gap8">
                            <Link to={`/partners/${p.id}`} className="strong">
                              {p.name ?? "—"}
                            </Link>
                            {p.rating != null && (
                              <span className="small row gap4">
                                {p.rating}
                                <Icon name="star" size={13} />
                              </span>
                            )}
                            <span className="hint">{tr("bk.jobsCount", { n: p.jobsDone })}</span>
                            {p.assignedBy && (
                              <Badge>
                                {tr("bk.assignedBy", { by: p.assignedBy })}
                                {p.score != null ? ` · ${tr("bk.score", { n: p.score })}` : ""}
                              </Badge>
                            )}
                          </div>
                          <div className="hint">
                            {p.phone ? fmt.phone(p.phone) : ""} {p.payoutFils != null && <>· {tr("bk.payout")} {fmt.money(p.payoutFils)}</>}
                          </div>
                          <div className="row wrap gap8 small" style={{ marginTop: 8 }}>
                            <span>
                              {tr("bk.p.trip")}: {p.startedTripAt ? fmt.time(p.startedTripAt) : "—"}
                            </span>
                            <span>
                              {tr("bk.p.checkIn")}: {p.checkedInAt ? fmt.time(p.checkedInAt) : "—"}
                            </span>
                            {p.checkInDistanceM != null && (
                              <span className={`chip-info${p.checkInFlagged ? " flag" : ""}`}>
                                <Icon name="map-pin" size={12} />
                                {tr("bd.checkInChip", { ft: metersToFeet(p.checkInDistanceM) })}
                              </span>
                            )}
                            {p.checkInFlagged && <Badge tone="bad">{tr("bk.p.flagged")}</Badge>}
                            <span>
                              {tr("bk.p.completed")}: {p.completedAt ? fmt.time(p.completedAt) : "—"}
                            </span>
                          </div>
                        </div>
                        {canAssign && ["partner_assigned", "confirmed", "rescheduled"].includes(s) && (
                          <button className="btn ghost small" onClick={() => setUnassign(p.id)}>
                            {tr("bk.unassign.do")}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card title={tr("bd.priceBreakdown")}>
                <table className="charges">
                  <thead>
                    <tr>
                      <th>{tr("bd.line")}</th>
                      <th>{tr("c.amount")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.price.lines.map((l, i) => (
                      <tr key={i} className={l.kind === "discount" ? "discount" : undefined}>
                        <td>{l.label}</td>
                        <td>
                          <Money fils={l.amountFils} />
                        </td>
                      </tr>
                    ))}
                    {b.price.manualDiscountReason && (
                      <tr>
                        <td colSpan={2} className="hint">
                          {tr("bk.manualDiscountReason", { reason: b.price.manualDiscountReason })}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td>{tr("bk.subtotal")}</td>
                      <td>
                        <Money fils={b.subtotalFils} />
                      </td>
                    </tr>
                    {b.vatFils !== 0 && (
                      <tr>
                        <td>{tr("bk.tax")}</td>
                        <td>
                          <Money fils={b.vatFils} />
                        </td>
                      </tr>
                    )}
                    <tr className="sum">
                      <td>{tr("c.total")}</td>
                      <td>
                        <Money fils={b.totalFils} />
                      </td>
                    </tr>
                    {paidExtras.map((e) => (
                      <tr key={e.id}>
                        <td>
                          {tr("bk.extraLine", { item: e.description })}
                        </td>
                        <td>
                          <Money fils={e.amountFils + e.vatFils} />
                        </td>
                      </tr>
                    ))}
                    {paidExtras.length > 0 && (
                      <tr className="sum">
                        <td>{tr("bk.totalWithExtras")}</td>
                        <td>
                          <Money fils={b.totalFils + paidExtrasFils} />
                        </td>
                      </tr>
                    )}
                    <tr className="paid">
                      <td>
                        {tr("bk.paid")}
                        {/* With paid extras the total mixes payment methods, so none is named. */}
                        {paidExtras.length ? null : <> · {tr(`pay.${b.paymentMethod}`)}</>}
                      </td>
                      <td>
                        <Money fils={b.paidFils} />
                      </td>
                    </tr>
                    {b.refundedFils > 0 && (
                      <tr>
                        <td>{tr("bk.refunded")}</td>
                        <td>
                          <Money fils={-b.refundedFils} />
                        </td>
                      </tr>
                    )}
                    {due > 0 && s !== "cancelled" && (
                      <tr className="due">
                        <td>{tr("bk.due")}</td>
                        <td>
                          <Money fils={due} />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                <div className="row between small muted">
                  <span>{tr("bk.partnerPayout")}</span>
                  <span>
                    <Money fils={b.partnerPayFils} /> {b.cleaners > 1 && <span className="hint">× {b.cleaners}</span>}
                  </span>
                </div>
              </Card>
            </>
          )}

          {tab === "checklist" && (
            <>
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
            </>
          )}

          {tab === "payment" && (
            <>
              <Card title={tr("bk.section.payments")}>
                <PaymentsTable rows={charges} />
                {b.pendingCheckoutUrl && (
                  <a href={b.pendingCheckoutUrl} target="_blank" rel="noreferrer" className="small row gap4">
                    <Icon name="external" size={14} />
                    {tr("bk.openCheckout")}
                  </a>
                )}
              </Card>
              <Card title={tr("bk.section.refunds")}>{refunds.length ? <PaymentsTable rows={refunds} /> : <p className="muted">{tr("bk.noRefunds")}</p>}</Card>
              {b.extraCharges.length > 0 && (
                <Card title={tr("bk.section.extras")}>
                  <ExtraCharges rows={b.extraCharges} />
                </Card>
              )}
            </>
          )}

          {tab === "activity" && (
            <Card title={tr("bk.section.timeline")}>
              <Timeline events={b.timeline} />
            </Card>
          )}
        </section>
      </div>

      {/* ── Sticky action bar ── */}
      <div className="action-bar">
        <span className="grow">
          {due > 0 && s !== "cancelled" ? (
            <>
              {tr("bk.due")}: <Money fils={due} strong />
            </>
          ) : (
            `#${b.ref}`
          )}
        </span>
        {show.cancel && (
          <button className="btn secondary danger" onClick={() => setAction("cancel")}>
            {tr("bk.act.cancel")}
          </button>
        )}
        {more.length > 0 && (
          <Menu label={tr("ui.moreActions")} direction="up" trigger={<><Icon name="more-horizontal" size={16} />{tr("ui.moreActions")}</>} triggerClassName="btn secondary">
            {more.map((m) => (
              <MenuItem key={m.key} icon={m.icon} onClick={m.run}>
                {m.label}
              </MenuItem>
            ))}
            {show.cancel && <MenuSeparator />}
            {show.cancel && (
              <MenuItem icon="ban" danger onClick={() => setAction("cancel")}>
                {tr("bk.act.cancel")}
              </MenuItem>
            )}
          </Menu>
        )}
        {primaryKey === "issue" && openIssue ? (
          <Link to={`/support/${openIssue.id}`} className="btn primary large">
            <Icon name="check-circle" size={18} />
            {tr("bd.resolveIssue")}
          </Link>
        ) : primary ? (
          <button className="btn primary large" onClick={primary.run}>
            <Icon name={primary.icon} size={18} />
            {primary.label}
          </button>
        ) : null}
      </div>

      {action && <BookingActionDialog kind={action} booking={b} onClose={() => setAction(null)} onDone={done} />}
      {unassign && <UnassignDialog booking={b} partnerId={unassign} onClose={() => setUnassign(null)} onDone={done} />}
    </div>
  );
}

function Timeline({ events }: { events: BookingEvent[] }) {
  const tr = useT();
  const { t } = useLocale();
  const fmt = useFmt();
  if (!events.length) return <p className="muted">{tr("bd.noActivity")}</p>;
  const label = (e: BookingEvent) => {
    if (e.type === "status_changed" && e.to) return e.from ? `${t(`status.${e.from}`)} → ${t(`status.${e.to}`)}` : t(`status.${e.to}`);
    return KNOWN_EVENTS.includes(e.type) ? tr(`bk.ev.${e.type}` as StringKey) : e.type.replace(/_/g, " ");
  };
  return (
    <ol className="tl">
      {[...events].reverse().map((e, i) => {
        const st = EVENT_STYLE[e.type] ?? { icon: "info" as const, tone: "neutral" as const };
        // Stored messages carry ISO times; show them like every other date.
        const message = e.message?.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, (iso) => fmt.dateTime(iso));
        const block = message && (e.type === "note" || e.type === "issue" || e.type === "late" || e.type === "cancelled");
        const who = e.actorRole ? tr("bk.by", { who: tr(`bk.actor.${e.actorRole}` as StringKey) || e.actorRole }) : null;
        return (
          <li key={i} className="tl-item">
            <span className={`tl-ico ${st.tone}`} aria-hidden>
              <Icon name={st.icon} size={17} />
            </span>
            <div className="min0">
              <div className="tl-title">{label(e)}</div>
              {who && <div className="tl-desc">{who}</div>}
              {message && !block && <div className="tl-desc">{message}</div>}
              {block && <div className={`tl-msg${e.type === "note" ? "" : " peach"}`}>{message}</div>}
            </div>
            <span className="tl-time">{fmt.dateTime(e.at)}</span>
          </li>
        );
      })}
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
        <div key={room} className="stack gap8">
          <p className="section-title">{room}</p>
          {tasks.map((c) => (
            <div key={c.id} className="task">
              <span className={`task-ico${c.done ? " done" : c.skippedReason ? " skip" : ""}`} aria-hidden>
                <Icon name={c.done ? "check" : c.skippedReason ? "x" : "minus"} size={12} strokeWidth={2.5} />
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

