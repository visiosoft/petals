import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { formatUsd, parseLocationText } from "@petals/shared";
import { api } from "../../auth";
import type { Address, BookingDetail, CustomerDetail, CustomerLookup, Quote, Service } from "../../api/types";
import { Card, ErrorText, Loading, Notice, PageHeader } from "../../components/ui";
import { Checkbox, Chips, Field, FormGrid, MoneyInput, Radio, Select, TextInput } from "../../components/Field";
import { PinPicker, reverseGeocode } from "../../components/MapView";
import { MonthCalendar } from "../../components/MonthCalendar";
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
  tooSoon?: boolean;
}

/** A number with − and + buttons (empty until used). */
function Stepper({ value, min, max, onChange }: { value: number | null; min: number; max: number; onChange: (v: number | null) => void }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, v)));
  return (
    <div className="stepper">
      <button type="button" aria-label="−" onClick={() => set((value ?? min + 1) - 1)} disabled={value != null && value <= min}>−</button>
      <span>{value ?? "—"}</span>
      <button type="button" aria-label="+" onClick={() => set((value ?? min - 1) + 1)} disabled={value != null && value >= max}>+</button>
    </div>
  );
}

/** Photo for a service button, matched on the service name (files live in public/services). */
function serviceImage(nameEn: string): string | null {
  const n = nameEn.toLowerCase();
  if (n.includes("deep")) return "/services/deep-cleaning.jpg";
  if (n.includes("move")) return "/services/move-in-out.jpg";
  if (n.includes("sofa") || n.includes("carpet") || n.includes("mattress")) return "/services/sofa-carpet.jpg";
  if (/(^|[^a-z])ac([^a-z]|$)|air.?con/.test(n)) return "/services/ac-cleaning.jpg";
  if (n.includes("disinfect") || n.includes("sanit")) return "/services/disinfection.jpg";
  if (n.includes("office") || n.includes("commercial")) return "/services/office-cleaning.jpg";
  if (n.includes("construct")) return "/services/post-construction.jpg";
  if (n.includes("home")) return "/services/home-hero.jpg";
  return null;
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
  const STEP_KEYS = ["pb.step.location", "pb.step.customer", "pb.step.service", "pb.step.details", "pb.step.extras", "pb.step.when", "pb.step.review"] as const;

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
  // A location sent by the customer (WhatsApp share, SMS link or typed coordinates).
  const [pasteText, setPasteText] = useState("");
  const [pasteBusy, setPasteBusy] = useState(false);
  async function applyPaste(raw: string) {
    const text = raw.trim();
    if (!text) return;
    setGeoMsg(null);
    let point = parseLocationText(text);
    if (!point) {
      // A short link (maps.app.goo.gl) holds no coordinates until it is opened; the server does that.
      const link = text.match(/https?:\/\/\S+/)?.[0];
      if (link) {
        setPasteBusy(true);
        try {
          const out = await api.post<{ urls: string[] }>("/v1/admin/geo/resolve", { url: link });
          for (const u of out.urls) {
            point = parseLocationText(u);
            if (point) break;
          }
        } catch {
          /* fall through to the message below */
        } finally {
          setPasteBusy(false);
        }
      }
    }
    if (!point) {
      setGeoMsg(tr("pb.pasteFailed"));
      return;
    }
    setPasteText("");
    await placePin(point.lat, point.lng);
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
  /** The services picked, in the order clicked. Hourly services go first so the team size comes from one of them. */
  const [picked, setPicked] = useState<string[]>([]);
  const pickedServices = useMemo(() => {
    const list = picked.map((id) => services.find((sv) => sv.id === id)).filter((sv): sv is Service => !!sv);
    return [...list.filter((sv) => sv.pricingModel !== "per_unit"), ...list.filter((sv) => sv.pricingModel === "per_unit")];
  }, [picked, services]);
  const service: Service | undefined = pickedServices[0];
  const serviceId = service?.id ?? "";
  const extraServices = pickedServices.slice(1);
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const perUnit = service?.pricingModel === "per_unit";

  /** Per-service choices: hours or units, supplies and add-ons. */
  interface SvcCfg {
    hours: number;
    units: number;
    supplies: boolean;
    addonIds: string[];
  }
  const defaultCfg = (sv: Service): SvcCfg => ({ hours: Math.min(Math.max(3, sv.minHours), sv.maxHours), units: 1, supplies: false, addonIds: [] });
  const [cfgs, setCfgs] = useState<Record<string, SvcCfg>>({});
  const cfgOf = (sv: Service): SvcCfg => cfgs[sv.id] ?? defaultCfg(sv);
  const setCfg = (sv: Service, patch: Partial<SvcCfg>) => setCfgs((c) => ({ ...c, [sv.id]: { ...(c[sv.id] ?? defaultCfg(sv)), ...patch } }));
  const mainCfg = service ? cfgOf(service) : null;
  const hours = mainCfg?.hours ?? 3;
  const units = mainCfg?.units ?? 1;
  const supplies = mainCfg?.supplies ?? false;
  const addonIds = mainCfg?.addonIds ?? [];

  const [cleaners, setCleaners] = useState(1);
  const [propertyType, setPropertyType] = useState("");
  const [bedrooms, setBedrooms] = useState("");
  const [bathrooms, setBathrooms] = useState("");
  const [sqft, setSqft] = useState<number | null>(null);
  const maxTeam = Math.min(10, ...pickedServices.filter((sv) => sv.pricingModel !== "per_unit").map((sv) => sv.maxCleaners));
  useEffect(() => {
    setCleaners((c) => Math.min(Math.max(1, c), maxTeam));
  }, [maxTeam]);
  const hourOptionsOf = (sv: Service) => {
    const out: number[] = [];
    for (let h = sv.minHours; h <= sv.maxHours; h += 0.5) out.push(h);
    return out;
  };
  const addonsOf = (sv: Service) => (sv.addons ?? []).filter((a) => a.active && !a.onSiteOnly);
  const minutesOf = (sv: Service) => (sv.pricingModel === "per_unit" ? Math.max(60, cfgOf(sv).units * (sv.minutesPerUnit ?? 60)) : Math.round(cfgOf(sv).hours * 60));
  /** How long the whole visit lasts: every picked service one after the other. */
  const visitMin = pickedServices.reduce((sum, sv) => sum + minutesOf(sv), 0);
  /** What the server needs for each service after the first. */
  const extraPayload = extraServices.map((sv) => {
    const c = cfgOf(sv);
    const pu = sv.pricingModel === "per_unit";
    return { serviceId: sv.id, durationMin: pu ? undefined : Math.round(c.hours * 60), units: pu ? c.units : undefined, bringSupplies: pu ? false : c.supplies, addonIds: c.addonIds };
  });

  // ── When and where ──
  const [date, setDate] = useState(addDays(localToday(), 1));
  const [time, setTime] = useState("10:00");
  const [addressId, setAddressId] = useState<string>("new");
  const [addr, setAddr] = useState<{ label: string; line1: string; area: string; lat: number | null; lng: number | null; accessNotes: string }>({ label: "", line1: "", area: "", lat: null, lng: null, accessNotes: "" });
  const [notes, setNotes] = useState("");
  const addresses: Address[] = lookup?.addresses ?? [];
  const chosenAddress = addresses.find((a) => a.id === addressId);
  const durationMin = perUnit ? undefined : Math.round(hours * 60);

  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [openDays, setOpenDays] = useState<string[]>([]);
  const [freeDays, setFreeDays] = useState<string[] | null>(null);
  const [slotsFailed, setSlotsFailed] = useState(false);
  /** A time works when enough field staff are free for the whole visit (the server counts their shifts, time off and other jobs). */
  const needed = perUnit ? 1 : cleaners;
  const staffFree = (sl: Slot) => !sl.tooSoon && sl.available && sl.free >= needed;
  const [slotsTry, setSlotsTry] = useState(0);
  const pickedByHand = useRef("");
  const extraKey = extraServices.map((sv) => sv.id).join(",");
  useEffect(() => {
    // Which days have field staff free for the whole visit (not tied to the picked day).
    if (!serviceId) return;
    const q = new URLSearchParams({ serviceId, durationMin: String(visitMin || 120), cleaners: String(perUnit ? 1 : cleaners), freeDays: "1" });
    if (extraKey) q.set("extraServiceIds", extraKey);
    if (chosenAddress?.zoneId) q.set("zoneId", chosenAddress.zoneId);
    let live = true;
    api
      .get<{ days?: string[]; freeDays?: string[] }>(`/v1/availability?${q}`)
      .then((r) => {
        if (!live) return;
        setFreeDays(r.freeDays ?? []);
        if (r.days?.length) setOpenDays(r.days);
      })
      .catch(() => live && setFreeDays(null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceId, visitMin, extraKey, cleaners, perUnit, chosenAddress?.zoneId, step === 6, slotsTry]);
  useEffect(() => {
    // Jump to the first day with staff free if the chosen day has none.
    if (freeDays && freeDays.length && !freeDays.includes(date)) setDate(freeDays[0]!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freeDays]);
  useEffect(() => {
    if (!serviceId || !date) return;
    const q = new URLSearchParams({ serviceId, date, durationMin: String(visitMin || 120), cleaners: String(perUnit ? 1 : cleaners) });
    if (extraKey) q.set("extraServiceIds", extraKey);
    if (chosenAddress?.zoneId) q.set("zoneId", chosenAddress.zoneId);
    let live = true;
    setSlotsFailed(false);
    api
      .get<{ days?: string[]; slots: Slot[] }>(`/v1/availability?${q}`)
      .then((r) => {
        if (!live) return;
        setSlots(r.slots);
        if (r.days?.length) setOpenDays(r.days);
      })
      .catch(() => {
        if (!live) return;
        setSlots(null);
        setSlotsFailed(true);
      });
    return () => {
      live = false;
    };
    // Asks again each time the When step opens, and when "Try again" is pressed.
  }, [serviceId, date, visitMin, extraKey, cleaners, perUnit, chosenAddress?.zoneId, step === 6, slotsTry]);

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
            extraServices: extraPayload.length ? extraPayload : undefined,
            startAt: localIso(date, time),
            promoCode: promo.trim() || undefined,
            manualDiscountFils: discountFils > 0 ? discountFils : undefined,
            customerId: lookup?.id,
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [service, date, time, perUnit, cleaners, durationMin, units, supplies, addonIds, JSON.stringify(extraPayload), promo, discountFils, lookup?.id],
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
              ? { label: addr.label.trim() || "Home", line1: addr.line1.trim(), area: addr.area.trim(), lat: addr.lat, lng: addr.lng, accessNotes: addr.accessNotes.trim() || null, propertyType: propertyType || null, bedrooms: bedrooms ? Number(bedrooms) : null }
              : undefined,
          serviceId: service.id,
          startAt: localIso(date, time),
          cleaners: perUnit ? undefined : cleaners,
          durationMin,
          units: perUnit ? units : undefined,
          bringSupplies: perUnit ? false : supplies,
          addonIds,
          extraServices: extraPayload.length ? extraPayload : undefined,
          notes: notes.trim() || null,
          propertyType: propertyType || null,
          bedrooms: bedrooms ? Number(bedrooms) : null,
          bathrooms: bathrooms ? Number(bathrooms) : null,
          sqft: sqft != null && sqft >= 100 ? sqft : null,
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
  const canNext = step === 1 ? locationOk : step === 2 ? customerOk : step === 3 ? pickedServices.length > 0 : step === 4 ? true : step === 5 ? true : step === 6 ? !!date && !!time : true;
  async function next() {
    if (step === 2 && lookup === undefined) {
      // Look the customer up first (this also fills in their name and saved addresses).
      const ok = await doLookup();
      if (!ok) return;
    }
    setStep((n) => Math.min(7, n + 1));
  }
  const whereLabel = chosenAddress ? `${chosenAddress.line1}${chosenAddress.area ? `, ${chosenAddress.area}` : ""}` : `${addr.line1}${addr.area ? `, ${addr.area}` : ""}`;
  useEffect(() => {
    // When the day's times arrive, pick the first one with staff free unless the chosen time already has staff.
    if (!slots || pickedByHand.current === `${date} ${time}`) return;
    const ok = slots.filter(staffFree);
    if (ok.length && !ok.some((sl) => sl.time === time)) setTime(ok[0]!.time);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, needed]);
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
              <div className="pb-helpers">
                <div className="pb-paste">
                  <TextInput
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    onPaste={(e) => {
                      // Pasting a link or coordinates is the whole action: read it straight away.
                      const text = e.clipboardData.getData("text");
                      if (!text.trim()) return;
                      e.preventDefault();
                      setPasteText(text);
                      void applyPaste(text);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void applyPaste(pasteText);
                      }
                    }}
                    placeholder={tr("pb.pasteHint")}
                    aria-label={tr("pb.pasteHint")}
                  />
                  <button type="button" className="btn secondary" onClick={() => void applyPaste(pasteText)} disabled={!pasteText.trim() || pasteBusy}>
                    {pasteBusy ? tr("pb.pasteReading") : tr("pb.pasteApply")}
                  </button>
                </div>
              </div>
              <div className="form-grid cols-4 pb-fields">
                <TextInput aria-label={tr("pb.line1")} placeholder={tr("pb.line1")} value={addr.line1} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} maxLength={300} />
                <TextInput aria-label={tr("c.area")} placeholder={tr("c.area")} value={addr.area} onChange={(e) => setAddr({ ...addr, area: e.target.value })} maxLength={100} />
                <TextInput aria-label={tr("pb.addrLabel")} placeholder={tr("pb.addrLabelHint")} value={addr.label} onChange={(e) => setAddr({ ...addr, label: e.target.value })} maxLength={40} />
                <TextInput aria-label={tr("pb.access")} placeholder={tr("pb.access")} value={addr.accessNotes} onChange={(e) => setAddr({ ...addr, accessNotes: e.target.value })} maxLength={500} />
                            </div>
              <div className="pb-map">
                <PinPicker height="auto" lat={addr.lat} lng={addr.lng} onChange={(lat, lng) => void placePin(lat, lng)} />
              </div>
              {geoBusy && <p className="hint" style={{ margin: 0 }}>{tr("pb.locating")}</p>}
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
              <FormGrid cols={4}>
                <Field label={tr("pb.property")}>
                  <Select value={propertyType} onChange={(e) => setPropertyType(e.target.value)} placeholder="—" options={PROPERTY_TYPES.map((pt) => ({ value: pt, label: tr(`bk.ptype.${pt}` as StringKey) }))} />
                </Field>
                <Field label={tr("pb.bedrooms")}>
                  <Stepper value={bedrooms === "" ? null : Number(bedrooms)} min={0} max={20} onChange={(v) => setBedrooms(v == null ? "" : String(v))} />
                </Field>
                <Field label={tr("pb.bathrooms")}>
                  <Stepper value={bathrooms === "" ? null : Number(bathrooms)} min={0} max={20} onChange={(v) => setBathrooms(v == null ? "" : String(v))} />
                </Field>
                {(pickedServices.length === 0 || pickedServices.some((sv) => sv.pricingModel !== "per_unit")) && (
                  <Field label={tr("bk.cleaners")}>
                    <Select value={String(cleaners)} onChange={(e) => setCleaners(Number(e.target.value))} options={Array.from({ length: maxTeam }, (_, k) => ({ value: String(k + 1), label: String(k + 1) }))} />
                  </Field>
                )}
              </FormGrid>
              <div className="stack gap4">
                <div className="row gap12" style={{ justifyContent: "flex-start", alignItems: "center" }}>
                  <span className="label">{tr("pb.sqft")}</span>
                  <span className="row gap8" style={{ alignItems: "center" }}>
                    <input
                      type="number"
                      className="input sqft-input"
                      min={100}
                      max={50000}
                      step={50}
                      inputMode="numeric"
                      placeholder={tr("pb.sqftNone")}
                      aria-label={tr("pb.sqft")}
                      value={sqft ?? ""}
                      onChange={(e) => setSqft(e.target.value === "" ? null : Math.max(0, Math.min(50000, Math.round(Number(e.target.value) || 0))))}
                      onBlur={() => sqft != null && sqft < 100 && setSqft(sqft === 0 ? null : 100)}
                    />
                    <span className="hint">sq ft</span>
                    {sqft != null && <button type="button" className="btn secondary small" onClick={() => setSqft(null)}>{tr("pb.sqftClear")}</button>}
                  </span>
                </div>
                <input type="range" className="sqft-range" min={600} max={8000} step={100} value={sqft ?? 600} onChange={(e) => setSqft(Number(e.target.value))} aria-label={tr("pb.sqft")} />
                <div className="row hint" style={{ justifyContent: "space-between" }}><span>600</span><span>8,000 sq ft</span></div>
              </div>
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
                        <div className="svc-tiles">
                          {list.map((sv) => {
                            const on = picked.includes(sv.id);
                            const img = serviceImage(sv.nameEn);
                            return (
                              <button key={sv.id} type="button" className={`svc-tile${on ? " on" : ""}`} aria-pressed={on} onClick={() => togglePick(sv.id)}>
                                {img ? <img src={img} alt="" loading="lazy" /> : <span className="svc-ph" aria-hidden="true" />}
                                <span className="tick" aria-hidden="true">✓</span>
                                <span className="svc-name">{name(sv)}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </Step>
          )}

          {step === 4 && service && (
            <Step n={4} title={tr("pb.step.details")}>
              <div className="svc-cards">
                {pickedServices.map((sv, idx) => {
                  const c = cfgOf(sv);
                  const pu = sv.pricingModel === "per_unit";
                  const img = serviceImage(sv.nameEn);
                  return (
                    <div key={sv.id} className="svc-card">
                      <span className="svc-num">{idx + 1}</span>
                      {img ? <img src={img} alt="" /> : <span className="svc-ph" aria-hidden="true" />}
                      <strong className="svc-card-name">{name(sv)}</strong>
                      <span className="hint">{pu ? tr("pb.unitPrice", { price: formatUsd(sv.rateFils, locale) }) : tr("pb.rate", { price: formatUsd(sv.rateFils, locale) })}</span>
                      {pu ? (
                        <Field label={tr("pb.units", { unit: (locale === "es" ? sv.unitLabelEs : sv.unitLabelEn) ?? "" })}>
                          <input type="number" className="input" min={1} max={50} value={c.units} onChange={(e) => setCfg(sv, { units: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })} />
                        </Field>
                      ) : (
                        <Field label={tr("pb.hours")}>
                          <Select value={String(c.hours)} onChange={(e) => setCfg(sv, { hours: Number(e.target.value) })} options={hourOptionsOf(sv).map((h) => ({ value: String(h), label: tr("c.hours", { n: h }) }))} />
                        </Field>
                      )}
                    </div>
                  );
                })}
              </div>
            </Step>
          )}

          {step === 5 && service && (
            <Step n={5} title={tr("pb.step.extras")}>
              {!pickedServices.some((sv) => (sv.pricingModel !== "per_unit" && sv.suppliesPerHourFils > 0) || addonsOf(sv).length > 0) && <p className="hint">{tr("pb.noExtras")}</p>}
              {pickedServices.some((sv) => (sv.pricingModel !== "per_unit" && sv.suppliesPerHourFils > 0) || addonsOf(sv).length > 0) && (
                <div className="stack gap12">
                  {pickedServices.map((sv, idx) => {
                    const c = cfgOf(sv);
                    const pu = sv.pricingModel === "per_unit";
                    const ad = addonsOf(sv);
                    if ((pu || sv.suppliesPerHourFils <= 0) && !ad.length) return null;
                    return (
                      <div key={sv.id} className="stack gap8">
                        <span className="label">{idx + 1}. {name(sv)}</span>
                        {!pu && sv.suppliesPerHourFils > 0 && <Checkbox checked={c.supplies} onChange={(v) => setCfg(sv, { supplies: v })} label={tr("pb.supplies", { price: formatUsd(sv.suppliesPerHourFils, locale) })} />}
                        {ad.length > 0 && (
                          <div className="addon-cards">
                            {ad.map((a) => {
                              const on = c.addonIds.includes(a.id);
                              return (
                                <button key={a.id} type="button" role="checkbox" aria-checked={on} className={`addon-card${on ? " on" : ""}`} onClick={() => setCfg(sv, { addonIds: on ? c.addonIds.filter((x) => x !== a.id) : [...c.addonIds, a.id] })}>
                                  <span className="addon-box" aria-hidden="true">{on ? "✓" : ""}</span>
                                  <span className="addon-text">
                                    <b>{name(a)}</b>
                                    {a.extraMinutes > 0 && <small>{tr("pb.addonTime", { h: String(Math.round((a.extraMinutes / 60) * 10) / 10) })}</small>}
                                  </span>
                                  <span className="addon-price">+{fmt.money(a.priceFils)}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Step>
          )}

          {step === 6 && (
            <Step n={6} title={tr("pb.step.when")}>
              <MonthCalendar
                locale={locale}
                days={freeDays && freeDays.length ? freeDays : openDays.length ? openDays : [date]}
                value={date}
                onChange={(d) => setDate(d)}
                panel={
                  <div className="cal-panel-card">
                    <h3>
                      {tr("pb.availableOn")} <b>{new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`))}</b>
                    </h3>
                    {slots === null && slotsFailed ? (
                      <div className="stack gap8" style={{ alignItems: "center" }}>
                        <p className="hint" style={{ margin: 0 }}>{tr("pb.slotsFailed")}</p>
                        <button type="button" className="btn secondary small" onClick={() => setSlotsTry((n) => n + 1)}>{tr("pb.tryAgain")}</button>
                      </div>
                    ) : slots === null ? (
                      <Loading />
                    ) : slots.filter((sl) => !sl.tooSoon).length === 0 ? (
                      <p className="hint" style={{ margin: 0, textAlign: "center" }}>{tr("pb.noSlots")}</p>
                    ) : (
                      <div className="slot-grid">
                        {slots
                          .filter((sl) => !sl.tooSoon)
                          .map((sl) => (
                            <button
                              key={sl.time}
                              type="button"
                              aria-pressed={sl.time === time}
                              className={`slot-box${sl.time === time ? " on" : ""}${staffFree(sl) ? "" : " none"}`}
                              onClick={() => {
                                pickedByHand.current = `${date} ${sl.time}`;
                                setTime(sl.time);
                              }}
                            >
                              <span className="t">{fmt.clock(sl.time)}</span>
                              {sl.hint && <span className="h">{sl.hint}</span>}
                              <span className="s">{staffFree(sl) ? tr("pb.free", { n: sl.free }) : tr("pb.noStaff")}</span>
                            </button>
                          ))}
                      </div>
                    )}
                    <div className="cal-slot">
                      <div className="s">{tr("pb.otherTime")}</div>
                      <input type="time" className="input" style={{ maxWidth: 160 }} step={1800} value={time} onChange={(e) => setTime(e.target.value)} />
                    </div>
                  </div>
                }
              />
              {freeDays && freeDays.length === 0 && <Notice tone="warn">{tr("pb.noFreeDays")}</Notice>}
              <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder={tr("pb.notes")} aria-label={tr("pb.notes")} />
              {slotsFree === 0 && <Notice tone="warn">{tr("pb.noneFree")}</Notice>}
            </Step>
          )}

          {step === 7 && (
            <>
              <Step n={7} title={tr("pb.step.review")}>
                <dl className="form-grid cols-4" style={{ margin: 0 }}>
                  <div><dt className="label">{tr("pb.step.location")}</dt><dd style={{ margin: 0 }}>{whereLabel}</dd></div>
                  <div><dt className="label">{tr("c.customer")}</dt><dd style={{ margin: 0 }}>{custName || "—"} · {phone}</dd></div>
                  <div><dt className="label">{tr("c.service")}</dt><dd style={{ margin: 0 }}>{pickedServices.length ? pickedServices.map((sv) => name(sv)).join(", ") : "—"}</dd></div>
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
            {step < 7 && (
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
            {step === 7 && (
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
