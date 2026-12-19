import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { formatUsd } from "@petals/shared";
import { api } from "../../auth";
import type { Address, BookingDetail, CustomerDetail, CustomerLookup, Quote, Service } from "../../api/types";
import { Card, ErrorText, Loading, Notice, PageHeader } from "../../components/ui";
import { Checkbox, Chips, Field, FormGrid, MoneyInput, Radio, Select, TextInput } from "../../components/Field";
import { PinPicker, reverseGeocode } from "../../components/MapView";
import { useNames } from "../../components/pickers";
import { useAction, usePermission } from "../../hooks";
import { addDays, localIso, localToday, toFils, useFmt } from "../../format";
import { useLocale } from "../../locale";
import { useT, type StringKey } from "../../strings";

type Payment = "link" | "cash" | "invoice" | "wallet";
const PROPERTY_TYPES = ["apartment", "villa", "office", "warehouse", "other"] as const;

interface Slot {
  time: string;
  startAt: string;
  free: number;
  available: boolean;
  hint: string | null;
}

function Step({ n, title, children, className }: { n: number; title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card${className ? ` ${className}` : ""}`}>
      <div className="row gap12">
        <span className="avatar" style={{ width: 28, height: 28, fontSize: 13 }}>
          {n}
        </span>
        <h2 className="h3">{title}</h2>
      </div>
      {children}
    </section>
  );
}

/** Admin › New phone booking: the agent fills this in while the customer is on the line. */
export function PhoneBookingPage() {
  const tr = useT();
  const { t, locale, err } = useLocale();
  const fmt = useFmt();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { can } = usePermission();
  const { catalog, name } = useNames();

  // The visit is booked one screen at a time: location → customer → service → when → payment and review.
  const [step, setStep] = useState(1);
  const STEP_KEYS = ["pb.step.location", "pb.step.customer", "pb.step.service", "pb.step.when", "pb.step.review"] as const;

  // ── Location: the map click and "use my location" fill the street and area ──
  const geoSeq = useRef(0);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoMsg, setGeoMsg] = useState<string | null>(null);
  async function placePin(lat: number, lng: number) {
    setAddr((a) => ({ ...a, lat, lng }));
    setGeoMsg(null);
    const mine = ++geoSeq.current;
    setGeoBusy(true);
    try {
      const found = await reverseGeocode(lat, lng);
      if (mine !== geoSeq.current) return;
      if (found) setAddr((a) => ({ ...a, line1: found.line1 || a.line1, area: found.area || a.area }));
      else setGeoMsg(tr("pb.noAddress"));
    } catch {
      if (mine === geoSeq.current) setGeoMsg(tr("pb.noAddress"));
    } finally {
      if (mine === geoSeq.current) setGeoBusy(false);
    }
  }
  function locateMe() {
    if (!navigator.geolocation) {
      setGeoMsg(tr("pb.locateFailed"));
      return;
    }
    setGeoBusy(true);
    setGeoMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => void placePin(pos.coords.latitude, pos.coords.longitude),
      () => {
        setGeoBusy(false);
        setGeoMsg(tr("pb.locateFailed"));
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  // ── Customer ──
  const [phone, setPhone] = useState(params.get("phone") ?? "");
  const [custName, setCustName] = useState("");
  const [lookup, setLookup] = useState<CustomerLookup | null | undefined>(undefined);
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  async function doLookup(): Promise<boolean> {
    if (phone.trim().length < 7) return false;
    setLookingUp(true);
    setLookupError(null);
    try {
      const out = await api.get<CustomerLookup | null>(`/v1/admin/customers/lookup?phone=${encodeURIComponent(phone.trim())}`);
      setLookup(out);
      setDetail(null);
      if (out) {
        setCustName(out.name ?? "");
        // The location placed in step 1 wins; otherwise fall back to the customer's default saved address.
        setAddressId(newAddressOk ? "new" : out.addresses.find((a) => a.isDefault)?.id ?? out.addresses[0]?.id ?? "new");
        api.get<CustomerDetail>(`/v1/admin/customers/${out.id}`).then(setDetail).catch(() => undefined);
      } else setAddressId("new");
      return true;
    } catch (e) {
      setLookupError(err(e));
      return false;
    } finally {
      setLookingUp(false);
    }
  }
  useEffect(() => {
    if (params.get("phone")) void doLookup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Service ──
  const services = useMemo(() => (catalog?.services ?? []).filter((s) => s.active), [catalog]);
  const [serviceId, setServiceId] = useState("");
  const service: Service | undefined = services.find((s) => s.id === serviceId);
  useEffect(() => {
    if (!serviceId && services[0]) setServiceId(services[0].id);
  }, [services, serviceId]);
  const perUnit = service?.pricingModel === "per_unit";
  const [cleaners, setCleaners] = useState(1);
  const [hours, setHours] = useState(3);
  const [units, setUnits] = useState(1);
  const [supplies, setSupplies] = useState(false);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [propertyType, setPropertyType] = useState("");
  const [bedrooms, setBedrooms] = useState("");
  useEffect(() => {
    if (!service) return;
    setAddonIds([]);
    setCleaners((c) => Math.min(Math.max(1, c), service.maxCleaners));
    setHours((h) => Math.min(Math.max(h, service.minHours), service.maxHours));
  }, [service]);
  const hourOptions = useMemo(() => {
    if (!service) return [];
    const out: number[] = [];
    for (let h = service.minHours; h <= service.maxHours; h += 0.5) out.push(h);
    return out;
  }, [service]);
  const addons = (service?.addons ?? []).filter((a) => a.active && !a.onSiteOnly);

  // ── When and where ──
  const [date, setDate] = useState(addDays(localToday(), 1));
  const [time, setTime] = useState("10:00");
  const [addressId, setAddressId] = useState<string>("new");
  const [addr, setAddr] = useState<{ label: string; line1: string; area: string; lat: number | null; lng: number | null; accessNotes: string }>({ label: "Home", line1: "", area: "", lat: null, lng: null, accessNotes: "" });
  const [notes, setNotes] = useState("");
  const addresses: Address[] = lookup?.addresses ?? [];
  const chosenAddress = addresses.find((a) => a.id === addressId);
  const durationMin = perUnit ? undefined : Math.round(hours * 60);

  const [slots, setSlots] = useState<Slot[] | null>(null);
  useEffect(() => {
    if (!serviceId || !date) return;
    const q = new URLSearchParams({ serviceId, date, durationMin: String(durationMin ?? 120), cleaners: String(perUnit ? 1 : cleaners) });
    if (chosenAddress?.zoneId) q.set("zoneId", chosenAddress.zoneId);
    let live = true;
    api
      .get<{ slots: Slot[] }>(`/v1/availability?${q}`)
      .then((r) => live && setSlots(r.slots))
      .catch(() => live && setSlots(null));
    return () => {
      live = false;
    };
  }, [serviceId, date, durationMin, cleaners, perUnit, chosenAddress?.zoneId]);

  // ── Payment and discounts ──
  const [payment, setPayment] = useState<Payment>("link");
  const [businessId, setBusinessId] = useState("");
  const [promo, setPromo] = useState("");
  const [discount, setDiscount] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const discountFils = toFils(discount) ?? 0;
  const businesses = detail?.businesses ?? [];
  useEffect(() => {
    if (payment === "invoice" && !businessId && businesses[0]) setBusinessId(businesses[0].id);
  }, [payment, businessId, businesses]);

  // ── Live price ──
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const quoteBody = useMemo(
    () =>
      service && date && time
        ? {
            serviceId: service.id,
            cleaners: perUnit ? undefined : cleaners,
            durationMin,
            units: perUnit ? units : undefined,
            bringSupplies: perUnit ? false : supplies,
            addonIds,
            startAt: localIso(date, time),
            promoCode: promo.trim() || undefined,
            manualDiscountFils: discountFils > 0 ? discountFils : undefined,
            customerId: lookup?.id,
          }
        : null,
    [service, date, time, perUnit, cleaners, durationMin, units, supplies, addonIds, promo, discountFils, lookup?.id],
  );
  useEffect(() => {
    if (!quoteBody) return;
    let live = true;
    setQuoting(true);
    const id = window.setTimeout(() => {
      api
        .post<Quote>("/v1/admin/quote", quoteBody)
        .then((q) => {
          if (!live) return;
          setQuote(q);
          setQuoteError(null);
        })
        .catch((e) => live && setQuoteError(err(e)))
        .finally(() => live && setQuoting(false));
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [quoteBody, err]);

  // ── Submit ──
  const act = useAction();
  const newAddressOk = addr.line1.trim().length >= 3 && addr.lat != null && addr.lng != null;
  const problems: string[] = [];
  if (phone.trim().length < 7) problems.push(tr("pb.need.phone"));
  if (lookup === null && !custName.trim()) problems.push(tr("pb.need.name"));
  if (!service) problems.push(tr("pb.need.service"));
  if (addressId === "new" && !newAddressOk) problems.push(tr("pb.need.address"));
  if (discountFils > 0 && !discountReason.trim()) problems.push(tr("pb.need.discountReason"));
  if (payment === "invoice" && !businessId) problems.push(tr("pb.need.business"));
  if (payment === "wallet" && detail && quote && detail.walletFils < quote.totalFils) problems.push(tr("pb.need.wallet"));

  async function submit() {
    if (!service || problems.length) return;
    await act.run(
      () =>
        api.post<{ booking: BookingDetail; checkoutUrl: string | null }>("/v1/admin/bookings", {
          customer: { phone: phone.trim(), name: custName.trim() || undefined },
          addressId: addressId !== "new" ? addressId : undefined,
          address:
            addressId === "new"
              ? { label: addr.label.trim() || undefined, line1: addr.line1.trim(), area: addr.area.trim(), lat: addr.lat, lng: addr.lng, accessNotes: addr.accessNotes.trim() || null, propertyType: propertyType || null, bedrooms: bedrooms ? Number(bedrooms) : null }
              : undefined,
          serviceId: service.id,
          startAt: localIso(date, time),
          cleaners: perUnit ? undefined : cleaners,
          durationMin,
          units: perUnit ? units : undefined,
          bringSupplies: perUnit ? false : supplies,
          addonIds,
          notes: notes.trim() || null,
          propertyType: propertyType || null,
          bedrooms: bedrooms ? Number(bedrooms) : null,
          promoCode: promo.trim() || null,
          payment,
          businessId: payment === "invoice" ? businessId : null,
          manualDiscountFils: discountFils > 0 ? discountFils : undefined,
          manualDiscountReason: discountFils > 0 ? discountReason.trim() : undefined,
        }),
      (r) => navigate(`/bookings/${r.booking.id}`),
    );
  }

  if (!can("bookings.edit"))
    return (
      <div className="page">
        <PageHeader back={{ to: "/bookings", label: t("admin.nav.bookings") }} title={tr("pb.title")} />
        <Notice tone="warn">{tr("c.noPermission")}</Notice>
      </div>
    );

  const customerOk = phone.trim().length >= 7 && !(lookup === null && !custName.trim());
  const locationOk = newAddressOk || addressId !== "new";
  const canNext = step === 1 ? locationOk : step === 2 ? customerOk : step === 3 ? !!service : step === 4 ? !!date && !!time : true;
  async function next() {
    if (step === 2 && lookup === undefined) {
      // Look the customer up first (this also fills in their name and saved addresses).
      const ok = await doLookup();
      if (!ok) return;
    }
    setStep((n) => Math.min(5, n + 1));
  }
  const whereLabel = chosenAddress ? `${chosenAddress.line1}${chosenAddress.area ? `, ${chosenAddress.area}` : ""}` : `${addr.line1}${addr.area ? `, ${addr.area}` : ""}`;
  const slotsFree = slots?.find((sl) => sl.time === time)?.free;

  return (
    <div className="page pb-large">
      <PageHeader back={{ to: "/bookings", label: t("admin.nav.bookings") }} title={tr("pb.title")} />

      <ol className="row gap8" style={{ listStyle: "none", padding: 0, margin: "0 0 16px", flexWrap: "wrap" }} aria-label={tr("pb.title")}>
        {STEP_KEYS.map((k, i) => {
          const n = i + 1;
          const done = n < step;
          return (
            <li key={k} className="row gap8" style={{ opacity: n > step ? 0.55 : 1 }} aria-current={n === step ? "step" : undefined}>
              <button
                type="button"
                className="row gap8"
                disabled={n > step}
                onClick={() => setStep(n)}
                style={{ background: "none", border: 0, padding: "4px 8px 4px 0", cursor: n > step ? "default" : "pointer", font: "inherit", fontWeight: n === step ? 700 : 500 }}
              >
                <span className="avatar" style={{ width: 28, height: 28, fontSize: 13 }}>
                  {done ? "✓" : n}
                </span>
                {tr(k)}
              </button>
              {n < STEP_KEYS.length && <span aria-hidden style={{ opacity: 0.4 }}>›</span>}
            </li>
          );
        })}
      </ol>

      <div className={step >= 3 ? "split wide-side" : "pb-body"}>
        <div className="stack">
          {step === 1 && (
            <Step n={1} title={tr("pb.locationTitle")} className="pb-fill">
              <div className="row gap12" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
                <p className="hint" style={{ margin: 0 }}>{tr("pb.locationHint")}</p>
                {addr.lat != null && addr.lng != null && (
                  <span className="hint" style={{ marginInlineStart: "auto" }}>
                    {addr.lat.toFixed(5)}, {addr.lng.toFixed(5)}
                  </span>
                )}
                <button type="button" className="btn secondary small" onClick={locateMe} disabled={geoBusy}>
                  {geoBusy ? tr("pb.locating") : tr("pb.useMyLocation")}
                </button>
              </div>
              <FormGrid cols={4}>
                <Field label={tr("pb.line1")}>
                  <TextInput value={addr.line1} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} maxLength={300} placeholder={tr("pb.line1Placeholder")} />
                </Field>
                <Field label={tr("c.area")}>
                  <TextInput value={addr.area} onChange={(e) => setAddr({ ...addr, area: e.target.value })} maxLength={100} />
                </Field>
                <Field label={tr("pb.addrLabel")}>
                  <TextInput value={addr.label} onChange={(e) => setAddr({ ...addr, label: e.target.value })} maxLength={40} />
                </Field>
                <Field label={tr("pb.access")}>
                  <TextInput value={addr.accessNotes} onChange={(e) => setAddr({ ...addr, accessNotes: e.target.value })} maxLength={500} />
                </Field>
              </FormGrid>
              <div className="pb-map">
                <PinPicker height="auto" lat={addr.lat} lng={addr.lng} onChange={(lat, lng) => void placePin(lat, lng)} />
              </div>
              {geoMsg && <p className="hint err" style={{ margin: 0 }}>{geoMsg}</p>}
            </Step>
          )}

          {step === 2 && (
            <Step n={2} title={tr("c.customer")}>
              <FormGrid cols={2}>
                <Field label={tr("c.phone")} hint={tr("pb.phoneHint")}>
                  <div className="row gap8">
                    <TextInput
                      type="tel"
                      value={phone}
                      placeholder="(310) 555-0123"
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setLookup(undefined);
                      }}
                      onBlur={() => lookup === undefined && void doLookup()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void doLookup();
                        }
                      }}
                    />
                    <button type="button" className="btn secondary small" onClick={() => void doLookup()} disabled={lookingUp}>
                      {lookingUp ? tr("c.loading") : tr("pb.lookup")}
                    </button>
                  </div>
                </Field>
                <Field label={tr("c.name")}>
                  <TextInput value={custName} onChange={(e) => setCustName(e.target.value)} maxLength={120} disabled={!!lookup?.name} />
                </Field>
              </FormGrid>
              <ErrorText error={lookupError} />
              {lookup && (
                <Notice tone="ok">
                  {tr("pb.existing", {
                    bookings: lookup.pastBookings,
                    addresses: lookup.addresses.length,
                    lang: lookup.locale === "es" ? "Español" : "English",
                  })}
                  {detail && <> · {tr("pb.wallet", { amount: fmt.money(detail.walletFils) })}</>}
                </Notice>
              )}
              {lookup === null && <Notice tone="info">{tr("pb.newCustomer")}</Notice>}
              {lookup && addresses.length > 0 && (
                <div className="stack gap8">
                  <span className="label">{tr("pb.visitAddress")}</span>
                  {newAddressOk && (
                    <Radio
                      name="address"
                      checked={addressId === "new"}
                      onChange={() => setAddressId("new")}
                      label={
                        <span>
                          <b>{tr("pb.fromStep1")}</b> · {whereLabel === "" ? addr.line1 : `${addr.line1}${addr.area ? `, ${addr.area}` : ""}`}
                        </span>
                      }
                    />
                  )}
                  {addresses.map((a) => (
                    <Radio
                      key={a.id}
                      name="address"
                      checked={addressId === a.id}
                      onChange={() => setAddressId(a.id)}
                      label={
                        <span>
                          <b>{a.label}</b> · {a.line1}
                          {a.area ? `, ${a.area}` : ""}
                        </span>
                      }
                    />
                  ))}
                </div>
              )}
            </Step>
          )}

          {step === 3 && (
            <Step n={3} title={tr("c.service")}>
              {!catalog ? (
                <Loading />
              ) : (
                <>
                  {(["home", "business"] as const).map((cat) => {
                    const list = services.filter((sv) => sv.category === cat);
                    if (!list.length) return null;
                    return (
                      <div key={cat} className="stack gap8">
                        <p className="section-title">{tr(cat === "home" ? "pb.home" : "pb.business")}</p>
                        <Chips options={list.map((sv) => ({ value: sv.id, label: name(sv) }))} value={[serviceId]} onChange={(v) => setServiceId(v[0] ?? "")} />
                      </div>
                    );
                  })}
                  {service && (
                    <>
                      <FormGrid cols={4}>
                        <Field label={tr("pb.property")}>
                          <Select value={propertyType} onChange={(e) => setPropertyType(e.target.value)} placeholder="—" options={PROPERTY_TYPES.map((pt) => ({ value: pt, label: tr(`bk.ptype.${pt}` as StringKey) }))} />
                        </Field>
                        <Field label={tr("pb.bedrooms")}>
                          <input type="number" className="input" min={0} max={20} value={bedrooms} onChange={(e) => setBedrooms(e.target.value)} />
                        </Field>
                        {perUnit ? (
                          <Field label={tr("pb.units", { unit: (locale === "es" ? service.unitLabelEs : service.unitLabelEn) ?? "" })} hint={tr("pb.unitPrice", { price: formatUsd(service.rateFils, locale) })}>
                            <input type="number" className="input" min={1} max={50} value={units} onChange={(e) => setUnits(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} />
                          </Field>
                        ) : (
                          <>
                            <Field label={tr("bk.cleaners")} hint={tr("pb.rate", { price: formatUsd(service.rateFils, locale) })}>
                              <Select value={String(cleaners)} onChange={(e) => setCleaners(Number(e.target.value))} options={Array.from({ length: service.maxCleaners }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
                            </Field>
                            <Field label={tr("pb.hours")}>
                              <Select value={String(hours)} onChange={(e) => setHours(Number(e.target.value))} options={hourOptions.map((h) => ({ value: String(h), label: tr("c.hours", { n: h }) }))} />
                            </Field>
                          </>
                        )}
                      </FormGrid>
                      {!perUnit && service.suppliesPerHourFils > 0 && (
                        <Checkbox checked={supplies} onChange={setSupplies} label={tr("pb.supplies", { price: formatUsd(service.suppliesPerHourFils, locale) })} />
                      )}
                      {addons.length > 0 && (
                        <div className="stack gap8">
                          <span className="label">{tr("bk.addons")}</span>
                          <Chips multiple options={addons.map((a) => ({ value: a.id, label: `${name(a)} +${fmt.money(a.priceFils)}` }))} value={addonIds} onChange={setAddonIds} />
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </Step>
          )}

          {step === 4 && (
            <Step n={4} title={tr("pb.step.when")}>
              <FormGrid cols={3}>
                <Field label={tr("c.date")}>
                  <input type="date" className="input" value={date} min={localToday()} onChange={(e) => setDate(e.target.value)} />
                </Field>
                <Field label={tr("bk.startTime")} hint={tr("bk.localTime")}>
                  <input type="time" className="input" step={1800} value={time} onChange={(e) => setTime(e.target.value)} />
                </Field>
                <Field label={tr("pb.notes")}>
                  <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder={tr("pb.notesPlaceholder")} />
                </Field>
              </FormGrid>
              {slots && slots.length > 0 && (
                <div className="stack gap8">
                  <span className="label">{tr("pb.slots")}</span>
                  <Chips
                    options={slots.map((sl) => ({ value: sl.time, label: `${fmt.clock(sl.time)} · ${tr("pb.free", { n: sl.free })}${sl.hint ? ` · ${sl.hint}` : ""}` }))}
                    value={[time]}
                    onChange={(v) => v[0] && setTime(v[0])}
                  />
                </div>
              )}
              {slotsFree === 0 && <Notice tone="warn">{tr("pb.noneFree")}</Notice>}
            </Step>
          )}

          {step === 5 && (
            <>
              <Step n={5} title={tr("pb.step.review")}>
                <dl className="form-grid cols-4" style={{ margin: 0 }}>
                  <div><dt className="label">{tr("pb.step.location")}</dt><dd style={{ margin: 0 }}>{whereLabel}</dd></div>
                  <div><dt className="label">{tr("c.customer")}</dt><dd style={{ margin: 0 }}>{custName || "—"} · {phone}</dd></div>
                  <div><dt className="label">{tr("c.service")}</dt><dd style={{ margin: 0 }}>{service ? name(service) : "—"}</dd></div>
                  <div><dt className="label">{tr("pb.step.when")}</dt><dd style={{ margin: 0 }}>{date} · {fmt.clock(time)}</dd></div>
                </dl>
              </Step>
              <section className="card">
                <h2 className="h3">{tr("pb.payment")}</h2>
                <div className="stack gap4">
                  <Radio name="pay" checked={payment === "link"} onChange={() => setPayment("link")} label={tr("pb.pay.link")} />
                  <Radio name="pay" checked={payment === "cash"} onChange={() => setPayment("cash")} label={tr("pb.pay.cash")} />
                  <Radio name="pay" checked={payment === "wallet"} onChange={() => setPayment("wallet")} disabled={!lookup} label={detail ? tr("pb.pay.walletBal", { amount: fmt.money(detail.walletFils) }) : tr("pb.pay.wallet")} />
                  <Radio name="pay" checked={payment === "invoice"} onChange={() => setPayment("invoice")} disabled={!businesses.length} label={tr("pb.pay.invoice")} />
                </div>
                {payment === "invoice" && businesses.length > 0 && (
                  <Field label={tr("bk.business")}>
                    <Select value={businessId} onChange={(e) => setBusinessId(e.target.value)} options={businesses.map((b) => ({ value: b.id, label: b.name }))} />
                  </Field>
                )}
                <p className="hint">{tr(`pb.payHint.${payment}` as StringKey)}</p>
                <FormGrid cols={3}>
                  <Field label={tr("pb.promo")}>
                    <TextInput value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} maxLength={40} />
                  </Field>
                  <Field label={tr("pb.manualDiscount")}>
                    <MoneyInput value={discount} onChange={setDiscount} />
                  </Field>
                  <Field label={tr("pb.discountReason")} hint={discountFils > 0 ? tr("c.required") : undefined}>
                    <TextInput value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} maxLength={200} />
                  </Field>
                </FormGrid>
              </section>
            </>
          )}

          <div className="row gap8" style={{ justifyContent: "space-between", position: "sticky", bottom: 0, padding: "12px 0", background: "var(--color-bg)", borderTop: "1px solid var(--color-gray-200)" }}>
            <button type="button" className="btn secondary" disabled={step === 1} onClick={() => setStep((n) => Math.max(1, n - 1))}>
              {tr("pb.back")}
            </button>
            {step < 5 && (
              <button type="button" className="btn primary" disabled={!canNext || lookingUp} onClick={() => void next()}>
                {tr("pb.next")}
              </button>
            )}
          </div>
        </div>

        {step >= 3 && (
        <div className="panel-sticky">
          <Card title={tr("pb.price")} actions={quoting ? <span className="spinner" aria-hidden /> : undefined}>
            <ErrorText error={quoteError} />
            {quote ? (
              <div className="price-lines">
                {quote.lines.map((l, i) => (
                  <div key={i} className={`line${l.kind === "discount" ? " discount" : ""}`}>
                    <span>{l.label}</span>
                    <span className="money">{l.amountFils < 0 ? `−${fmt.money(-l.amountFils)}` : fmt.money(l.amountFils)}</span>
                  </div>
                ))}
                <div className="line">
                  <span>{tr("bk.subtotal")}</span>
                  <span className="money">{fmt.money(quote.subtotalFils)}</span>
                </div>
                {quote.vatFils !== 0 && (
                  <div className="line">
                    <span>{tr("bk.tax")}</span>
                    <span className="money">{fmt.money(quote.vatFils)}</span>
                  </div>
                )}
                <div className="line total">
                  <span>{tr("c.total")}</span>
                  <span className="money">{fmt.money(quote.totalFils)}</span>
                </div>
              </div>
            ) : (
              !quoteError && <Loading />
            )}
            {step === 5 && (
              <>
                <Notice tone="brand">{tr("pb.readTotal")}</Notice>
                {problems.length > 0 && (
                  <ul className="hint" style={{ margin: 0, paddingInlineStart: 18 }}>
                    {problems.map((pr) => (
                      <li key={pr}>{pr}</li>
                    ))}
                  </ul>
                )}
                <ErrorText error={act.error} />
                <button className="btn primary" disabled={act.busy || problems.length > 0 || !!quoteError} onClick={() => void submit()}>
                  {act.busy ? tr("c.saving") : tr(payment === "link" ? "pb.submitLink" : "pb.submit")}
                </button>
                <p className="hint">{tr("pb.dispatchHint")}</p>
              </>
            )}
          </Card>
        </div>
        )}
      </div>
    </div>
  );
}
