import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { ApiRequestError } from "@petals/api-client";
import { ErrorBanner, Field, Icon, T, useAuth, useTheme } from "@petals/mobile";
import { formatUsd, normalizePhone } from "@petals/shared";
import { useCatalog } from "../../hooks/useCatalog";
import { clockTime, dayParts } from "../../lib/dates";
import { geocode } from "../../lib/geocode";
import { useT } from "../../lib/i18n";
import type { Availability, CreateBookingResult, Quote } from "../../lib/types";
import { useWide } from "../site";
import { Button, CALL, Card, Label, PHONE, PageBar } from "./parts";

type Frequency = "once" | "weekly" | "biweekly" | "monthly";

/** The display serif of the booking design; falls back to Georgia where it is not installed. */
const SERIF = '"Noto Serif Display", "Playfair Display", Georgia, serif';

const COPY = {
  en: {
    steps: ["Date & time", "Frequency & notes", "Review & confirm"],
    service: "Service",
    pick: "Pick a date and arrival window",
    live: "Availability is live. Windows show how many teams are open — fewer teams means less flexibility if we run long at an earlier home.",
    closed: "Closed",
    teams: (n: number) => (n === 1 ? "1 team" : `${n} teams`),
    open: (n: number) => (n === 1 ? "1 team open" : `${n} teams open`),
    booked: "Fully booked",
    soon: "Too soon",
    arrival: "Arrival window",
    loading: "Loading…",
    none: "No free times on this day. Please pick another.",
    often: "How often, and anything we should know",
    oftenText: "Our team sets up repeat visits and confirms them with you.",
    freq: { once: ["One time", "No commitment"], weekly: ["Weekly", "Same day each week"], biweekly: ["Bi-weekly", "Every other week"], monthly: ["Monthly", "Once a month"] },
    save: (n: number) => `Save ${n}%`,
    instructions: "Special instructions",
    placeholder: "Entry and alarm code, parking, rooms to skip, pets, products you prefer, anything fragile.",
    chips: ["Dog on site", "Lockbox entry", "Skip home office", "No bleach products", "Alarm code on file", "Park in driveway"],
    review: "Review and confirm",
    details: "Your details",
    name: "Your name",
    phone: "Phone number",
    address: "Home address",
    baths: "Bathrooms",
    sqft: "Home size (sq ft)",
    included: "What's included",
    edit: "Edit",
    rows: ["Date and time", "Service", "Instructions"],
    noNotes: "None added",
    pay: "No payment now. Our team checks your request, confirms it and then arranges payment.",
    back: "Back",
    next: "Continue",
    confirm: "Confirm request",
    working: "Please wait…",
    visit: "Your visit",
    choose: "Choose a date",
    window: "arrival window",
    total: "Total per visit",
    freqKey: { once: "", weekly: "Weekly", biweekly: "Every 2 weeks", monthly: "Monthly" },
    cleanersN: (n: number) => (n === 1 ? "1 cleaner" : `${n} cleaners`),
    each: (h: string) => `${h} hrs each`,
    hrs: "hrs",
    discount: "discount",
    errName: "Please enter your name.",
    errPhone: "Enter a valid US phone number.",
    errAddress: "We could not find that address. Check the street, city and ZIP.",
    errGeneric: "Something went wrong. Please try again.",
    doneTag: "Request received",
    doneTitle: "Thank you! We will confirm your visit.",
    number: "Your booking number",
    keep: "Keep this number. Use it with your phone number to track your service.",
    track: "Track your service",
    website: "Back to the website",
    help: "Questions? Call",
  },
  es: {
    steps: ["Fecha y hora", "Frecuencia y notas", "Revisar y confirmar"],
    service: "Servicio",
    pick: "Elige fecha y horario de llegada",
    live: "Disponibilidad en vivo. Cada horario muestra cuántos equipos quedan libres: con menos equipos hay menos margen si nos retrasamos en una casa anterior.",
    closed: "Cerrado",
    teams: (n: number) => (n === 1 ? "1 equipo" : `${n} equipos`),
    open: (n: number) => (n === 1 ? "1 equipo libre" : `${n} equipos libres`),
    booked: "Lleno",
    soon: "Muy pronto",
    arrival: "Horario de llegada",
    loading: "Cargando…",
    none: "No hay horarios ese día. Elige otro.",
    often: "Con qué frecuencia y qué debemos saber",
    oftenText: "Nuestro equipo programa las visitas repetidas y las confirma contigo.",
    freq: { once: ["Una vez", "Sin compromiso"], weekly: ["Semanal", "El mismo día"], biweekly: ["Quincenal", "Cada dos semanas"], monthly: ["Mensual", "Una vez al mes"] },
    save: (n: number) => `Ahorra ${n}%`,
    instructions: "Instrucciones especiales",
    placeholder: "Código de entrada o alarma, estacionamiento, mascotas, productos que prefieres, cosas frágiles.",
    chips: ["Hay perro", "Caja de llaves", "Omitir oficina", "Sin cloro", "Código de alarma", "Estacionar en la entrada"],
    review: "Revisar y confirmar",
    details: "Tus datos",
    name: "Tu nombre",
    phone: "Teléfono",
    address: "Dirección",
    baths: "Baños",
    sqft: "Tamaño (pies²)",
    included: "Qué incluye",
    edit: "Editar",
    rows: ["Fecha y hora", "Servicio", "Instrucciones"],
    noNotes: "Ninguna",
    pay: "No se cobra ahora. Revisamos tu solicitud, la confirmamos y luego coordinamos el pago.",
    back: "Atrás",
    next: "Continuar",
    confirm: "Enviar solicitud",
    working: "Espera…",
    visit: "Tu visita",
    choose: "Elige una fecha",
    window: "horario de llegada",
    total: "Total por visita",
    freqKey: { once: "", weekly: "Weekly", biweekly: "Every 2 weeks", monthly: "Monthly" },
    cleanersN: (n: number) => (n === 1 ? "1 limpiador" : `${n} limpiadores`),
    each: (h: string) => `${h} h cada uno`,
    hrs: "h",
    discount: "descuento",
    errName: "Ingresa tu nombre.",
    errPhone: "Ingresa un teléfono de EE. UU. válido.",
    errAddress: "No encontramos esa dirección. Revisa calle, ciudad y código postal.",
    errGeneric: "Algo salió mal. Inténtalo de nuevo.",
    doneTag: "Solicitud recibida",
    doneTitle: "¡Gracias! Confirmaremos tu visita.",
    number: "Tu número de reserva",
    keep: "Guarda este número. Úsalo con tu teléfono para seguir tu servicio.",
    track: "Sigue tu servicio",
    website: "Volver al sitio",
    help: "¿Preguntas? Llama al",
  },
} as const;

/** The website's booking page: date and time, then frequency and notes, then review. */
export function Reserve() {
  const theme = useTheme();
  const tr = useT();
  const lang = tr.locale === "es" ? "es" : "en";
  const c = COPY[lang];
  const wide = useWide();
  const ink = theme.primary;
  const { api } = useAuth();
  const { catalog } = useCatalog();

  const [step, setStep] = useState(1);
  const [date, setDate] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [startAt, setStartAt] = useState<string | null>(null);
  const [avail, setAvail] = useState<Availability | null>(null);
  const [availBusy, setAvailBusy] = useState(false);
  const [frequency, setFrequency] = useState<Frequency>("once");
  const [text, setText] = useState("");
  const [chips, setChips] = useState<number[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [street, setStreet] = useState("");
  const [baths, setBaths] = useState("");
  const [sqft, setSqft] = useState("");
  const [price, setPrice] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ ref: string } | null>(null);

  // The website books a standard home cleaning (1 cleaner, 3 hours): customers do not choose a service or size.
  const services = (catalog?.services ?? []).filter((s) => s.category === "home");
  const service = services.find((s) => s.slug === "home-cleaning") ?? services[0];
  const perUnit = service?.pricingModel === "per_unit";
  const team = 1;
  const durationMin = service ? Math.min(service.maxHours, Math.max(service.minHours, 3)) * 60 : 180;
  const size = service ? (perUnit ? { units: 1 } : { cleaners: team, durationMin }) : {};
  // Size is only asked when the office charges by it (Admin › Services & pricing).
  const sizing = catalog?.sizePricing;
  const bySize = !!sizing && !perUnit && (sizing.extraBathroomFils > 0 || sizing.stepFils > 0);
  const homeSize = bySize
    ? { bathrooms: /^\d{1,2}$/.test(baths) && Number(baths) <= 20 ? Number(baths) : null, sqft: /^\d{3,5}$/.test(sqft) ? Number(sqft) : null }
    : {};
  const nameOf = (x: { nameEn: string; nameEs: string }) => tr.pick(x.nameEn, x.nameEs);

  useEffect(() => {
    if (!service) return;
    let live = true;
    setAvailBusy(true);
    api
      .get<Availability>(`/v1/availability?freeDays=1&serviceId=${service.id}&durationMin=${perUnit ? 120 : durationMin}&cleaners=${perUnit ? 1 : team}${date ? `&date=${date}` : ""}`)
      .then((a) => {
        if (!live) return;
        setAvail(a);
        if (!date) setDate(a.date);
        // Keep the chosen time only if it is still free.
        setStartAt((was) => (a.slots.some((s) => s.startAt === was && s.available) ? was : null));
      })
      .catch(() => live && setAvail(null))
      .finally(() => live && setAvailBusy(false));
    return () => {
      live = false;
    };
  }, [service?.id, durationMin, date, api, perUnit]);

  const priceKey = JSON.stringify([service?.id, size, homeSize, startAt, frequency]);
  useEffect(() => {
    if (!service) return;
    let live = true;
    api
      .post<Quote>("/v1/quote", { serviceId: service.id, ...size, ...homeSize, frequency, ...(startAt ? { startAt } : {}) })
      .then((q) => live && setPrice(q))
      .catch(() => live && setPrice(null));
    return () => {
      live = false;
    };
  }, [priceKey, api]);

  const plans = catalog?.plans;
  const saving: Record<Frequency, number> = { once: 0, weekly: (plans?.weeklyBps ?? 0) / 100, biweekly: (plans?.biweeklyBps ?? 0) / 100, monthly: (plans?.monthlyBps ?? 0) / 100 };
  const notes = [...chips.map((i) => c.chips[i]), text.trim()].filter(Boolean).join(". ");

  const longDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(lang === "es" ? "es-US" : "en-US", { weekday: "long", month: "long", day: "numeric" });
  const slot = avail?.slots.find((s) => s.startAt === startAt);
  const when = date && slot ? `${longDate(date)} · ${clockTime(slot.time, lang)}` : null;
  const serviceName = service ? nameOf(service) : "";
  // A "team" is as many cleaners as this visit needs.
  const teamsOf = (free: number) => Math.floor(free / team);
  const hoursText = (min: number) => String(Math.round((min / 60) * 100) / 100);

  async function submit() {
    if (name.trim().length < 2) return setError(c.errName);
    const p = normalizePhone(phone);
    if (!p) return setError(c.errPhone);
    if (street.trim().length < 5 || !service || !startAt) return setError(c.errAddress);
    setBusy(true);
    setError(null);
    try {
      const where = await geocode(street.trim());
      if (!where) return setError(c.errAddress);
      const res = await api.post<CreateBookingResult>("/v1/guest-bookings", {
        name: name.trim(),
        phone: p,
        address: { line1: street.trim(), lat: where.lat, lng: where.lng },
        serviceId: service.id,
        startAt,
        ...size,
        ...homeSize,
        frequency,
        notes: notes || null,
      });
      setDone({ ref: res.booking.ref });
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : c.errGeneric);
    } finally {
      setBusy(false);
    }
  }

  const title = (t: string, sub?: string) => (
    <View style={{ gap: 8 }}>
      <T variant="h2" style={{ color: ink }}>{t}</T>
      {sub ? <T variant="bodyS" muted>{sub}</T> : null}
    </View>
  );

  const choice = (label: string, on: boolean, onPress: () => void, key: string) => (
    <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 999, justifyContent: "center", borderWidth: 1, borderColor: on ? ink : theme.border, backgroundColor: on ? ink : "#FFFFFF" }}>
      <T variant="bodyS" style={{ color: on ? "#FFFFFF" : ink, fontWeight: "600" }}>{label}</T>
    </Pressable>
  );

  const days = avail?.days ?? [];
  const shown = days.slice(page * 7, page * 7 + 7);
  // With no cleaners for a service yet the office still takes requests, so no day is greyed out.
  const anyStaff = Object.values(avail?.dayFree ?? {}).some((n) => n > 0);
  const serif = { fontFamily: SERIF, fontWeight: "400" as const };

  const arrow = (label: string, name: string, off: boolean, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} disabled={off} onPress={onPress} style={{ width: 32, height: 32, borderRadius: 6, borderWidth: 1, borderColor: theme.border, alignItems: "center", justifyContent: "center", opacity: off ? 0.4 : 1 }}>
      <T variant="bodyM" style={{ color: ink }}>{label}</T>
    </Pressable>
  );

  const dateStep = (
    <>
      <View style={{ gap: 8 }}>
        <T variant="h2" style={{ color: ink, ...serif, fontSize: 28, lineHeight: 36 }}>{c.pick}</T>
        <T variant="bodyS" muted>{c.live}</T>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
        <Label>{shown[0] ? `${dayParts(shown[0], lang).month} ${shown[0].slice(0, 4)}` : ""}</Label>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {arrow("‹", tr.pick("Earlier days", "Días anteriores"), page === 0, () => setPage(page - 1))}
          {arrow("›", tr.pick("Later days", "Días siguientes"), (page + 1) * 7 >= days.length, () => setPage(page + 1))}
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: wide ? 8 : 4 }}>
        {shown.map((d) => {
          const p = dayParts(d, lang);
          const free = teamsOf(avail?.dayFree?.[d] ?? 0);
          const off = anyStaff && !free;
          const on = date === d;
          const soft = on ? "#FFFFFF" : theme.textMuted;
          return (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on, disabled: off }} disabled={off} onPress={() => { setDate(d); setStartAt(null); }} style={{ flex: 1, alignItems: "center", gap: 2, paddingVertical: 10, borderRadius: 6, borderWidth: 1, borderColor: on ? ink : theme.border, backgroundColor: on ? ink : off ? "#F7F8FB" : "#FFFFFF", opacity: off ? 0.5 : 1 }}>
              <T variant="caption" style={{ color: soft, fontSize: 11, textTransform: "uppercase" }}>{p.dow}</T>
              <T variant="h3" style={{ color: on ? "#FFFFFF" : ink }}>{p.num}</T>
              <T variant="caption" numberOfLines={1} style={{ color: soft, fontSize: wide ? 11 : 9, fontWeight: "400" }}>{free ? c.teams(free) : off ? c.closed : " "}</T>
            </Pressable>
          );
        })}
      </View>
      <View style={{ marginTop: 8 }}>
        <Label>{date ? `${c.arrival} · ${longDate(date)}` : c.arrival}</Label>
      </View>
      {availBusy ? <T variant="bodyS" muted>{c.loading}</T> : null}
      {!availBusy && avail && !avail.slots.some((s) => s.available) ? <T variant="bodyS" muted>{c.none}</T> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", margin: -4 }}>
        {(avail?.slots ?? []).map((s) => {
          const on = startAt === s.startAt;
          const free = teamsOf(s.free);
          return (
            <View key={s.startAt} style={{ width: wide ? "25%" : "50%", padding: 4 }}>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: on, disabled: !s.available }} disabled={!s.available} onPress={() => setStartAt(s.startAt)} style={{ paddingVertical: 8, paddingHorizontal: 8, gap: 2, borderRadius: 6, borderWidth: 1, borderColor: on ? ink : theme.border, backgroundColor: on ? ink : s.available ? "#FFFFFF" : "#F7F8FB", opacity: s.available ? 1 : 0.5 }}>
                <T variant="bodyM" style={{ color: on ? "#FFFFFF" : ink, fontWeight: "700" }}>{clockTime(s.time, lang)}</T>
                <T variant="caption" numberOfLines={1} style={{ color: on ? "#FFFFFF" : theme.textMuted, fontSize: 11, fontWeight: "400" }}>{!s.available ? (s.tooSoon ? c.soon : c.booked) : free ? c.open(free) : " "}</T>
              </Pressable>
            </View>
          );
        })}
      </View>
    </>
  );

  const stepTwo = (
    <Card>
      {title(c.often, c.oftenText)}
      {(["once", "weekly", "biweekly", "monthly"] as const).map((f) => {
        const on = frequency === f;
        return (
          <Pressable key={f} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setFrequency(f)} style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 6, borderWidth: 1, borderColor: on ? ink : theme.border, backgroundColor: on ? "#F5F6FA" : "#FFFFFF" }}>
            <Icon name={on ? "checkbox" : "square-outline"} size={20} color={on ? ink : theme.textMuted} />
            <View style={{ flex: 1 }}>
              <T variant="bodyM" style={{ color: ink, fontWeight: "700" }}>{c.freq[f][0]}</T>
              <T variant="caption" muted>{c.freq[f][1]}</T>
            </View>
            {saving[f] ? <T variant="caption" style={{ color: theme.cta, fontWeight: "700", textTransform: "uppercase" }}>{c.save(saving[f])}</T> : null}
          </Pressable>
        );
      })}
      <Label>{c.instructions}</Label>
      <Field label="" placeholder={c.placeholder} value={text} onChangeText={(v) => setText(v.slice(0, 600))} multiline />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {c.chips.map((label, i) => choice(label, chips.includes(i), () => setChips((l) => (l.includes(i) ? l.filter((x) => x !== i) : [...l, i])), label))}
      </View>
    </Card>
  );

  const rows: [string, string, number][] = [
    [c.rows[0], when ?? "—", 1],
    [c.rows[1], `${serviceName} · ${c.freq[frequency][0]}`, 2],
    [c.rows[2], notes || c.noNotes, 2],
  ];

  const stepThree = (
    <Card>
      {title(c.review)}
      <View style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 6 }}>
        {rows.map(([k, v, to], i) => (
          <View key={k} style={{ flexDirection: "row", gap: 12, padding: 14, alignItems: "center", borderTopWidth: i ? 1 : 0, borderTopColor: theme.border }}>
            <View style={{ width: wide ? 130 : 90 }}><Label>{k}</Label></View>
            <T variant="bodyS" style={{ flex: 1, color: ink }}>{v}</T>
            <Pressable accessibilityRole="button" accessibilityLabel={`${c.edit} ${k}`} onPress={() => setStep(to)}>
              <T variant="caption" style={{ color: theme.cta, fontWeight: "700" }}>{c.edit}</T>
            </Pressable>
          </View>
        ))}
      </View>
      <Label>{c.details}</Label>
      <Field label={c.name} value={name} onChangeText={setName} autoComplete="name" />
      <Field label={c.phone} prefix="+1" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
      <Field label={c.address} placeholder="446 Reynolds Circle, San Jose, CA 95112" value={street} onChangeText={setStreet} autoComplete="street-address" />
      {bySize ? (
        <View style={{ flexDirection: wide ? "row" : "column", gap: 12 }}>
          {sizing!.extraBathroomFils > 0 ? <View style={{ flex: wide ? 1 : undefined }}><Field label={c.baths} value={baths} onChangeText={setBaths} keyboardType="number-pad" /></View> : null}
          {sizing!.stepFils > 0 ? <View style={{ flex: wide ? 1 : undefined }}><Field label={c.sqft} value={sqft} onChangeText={setSqft} keyboardType="number-pad" /></View> : null}
        </View>
      ) : null}
      <T variant="caption" muted>{c.pay}</T>
      <ErrorBanner message={error} />
    </Card>
  );

  // "Cleaning (2 × 3 hrs × $45)" reads as "Cleaning · 2 × 3 hrs × $45"; repeat discounts show their rate.
  const lineLabel = (l: Quote["lines"][number]) =>
    l.kind === "discount" && saving[frequency] && l.label === c.freqKey[frequency]
      ? `${c.freq[frequency][0]} ${c.discount} · ${saving[frequency]}%`
      : l.label.replace(/^(.+?) \((.+)\)$/, "$1 · $2").replace("· 1 × ", "· ");

  const summary = (
    <View style={{ width: wide ? 308 : "100%", borderWidth: 1, borderColor: theme.border, borderRadius: 6, overflow: "hidden", backgroundColor: "#FFFFFF" }}>
      <View style={{ backgroundColor: ink, padding: 20, gap: 4 }}>
        <T variant="caption" style={{ color: theme.cta, fontWeight: "700", letterSpacing: 1.5, textTransform: "uppercase" }}>{c.visit}</T>
        <T variant="h3" style={{ color: "#FFFFFF", ...serif, fontSize: 23, lineHeight: 30 }}>{date && slot ? longDate(date) : c.choose}</T>
        {slot ? <T variant="caption" style={{ color: "#FFFFFF" }}>{clockTime(slot.time, lang)} {c.window}{perUnit ? "" : ` · ${c.cleanersN(team)}`}</T> : null}
      </View>
      <View style={{ padding: 20, gap: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
          <T variant="bodyS" muted style={{ flex: 1 }}>{serviceName}</T>
          {price && !perUnit ? <T variant="bodyS" style={{ color: ink, fontWeight: "700" }}>{hoursText(price.durationMin * price.cleaners)} {c.hrs}</T> : null}
        </View>
        {(price?.lines ?? []).map((l, i) => (
          <View key={i} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <T variant="bodyS" style={{ flex: 1, color: l.kind === "discount" ? theme.cta : theme.textMuted, fontWeight: l.kind === "discount" ? "700" : "400" }}>{lineLabel(l)}</T>
            <T variant="bodyS" style={{ color: l.kind === "discount" ? theme.cta : ink, fontWeight: l.kind === "discount" ? "700" : "400" }}>{formatUsd(l.amountFils, lang)}</T>
          </View>
        ))}
        <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 6 }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <T variant="bodyS" style={{ flex: 1, color: ink, fontWeight: "700" }}>{c.total}</T>
          <T variant="h2" style={{ color: ink, ...serif, fontSize: 30, lineHeight: 36 }}>{price ? formatUsd(price.totalFils, lang) : "—"}</T>
        </View>
        {price && !perUnit ? (
          <View style={{ flexDirection: "row", gap: 6, padding: 12, borderRadius: 6, backgroundColor: "#F7F8FB" }}>
            <T variant="caption" style={{ color: theme.cta }}>✦</T>
            <T variant="caption" muted style={{ flex: 1 }}>{c.cleanersN(price.cleaners)}, {c.each(hoursText(price.durationMin))}{street.trim().length >= 5 ? ` · ${street.trim()}` : ""}</T>
          </View>
        ) : null}
        {service?.checklist.length ? (
          <View style={{ gap: 6, marginTop: 4 }}>
            <Label>{c.included}</Label>
            {service.checklist.map((r) => (
              <T key={r.room} variant="caption" muted>
                <T variant="caption" style={{ color: ink, fontWeight: "700" }}>{r.room}: </T>
                {r.tasks.join(", ")}
              </T>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );

  const nav = (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
      <Button label={c.back} tone="outline" onPress={() => (step > 1 ? setStep(step - 1) : router.push("/"))} />
      {step < 3 ? (
        <Button label={c.next} disabled={!startAt} onPress={() => setStep(step + 1)} />
      ) : (
        <Button label={busy ? c.working : c.confirm} disabled={busy || !startAt} onPress={() => void submit()} />
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#FAF9F6" }}>
      <PageBar other="track" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ width: "100%", maxWidth: 850, alignSelf: "center", padding: 20, gap: 24, paddingBottom: 56 }}>
        {done ? (
          <Card style={{ alignItems: "center", maxWidth: 620, width: "100%", alignSelf: "center" }}>
            <Icon name="checkmark-circle" size={56} color={theme.cta} />
            <Label>{c.doneTag}</Label>
            <T variant="h2" style={{ color: ink, textAlign: "center" }}>{c.doneTitle}</T>
            <T variant="bodyS" muted>{c.number}</T>
            <T variant="display" selectable style={{ color: ink }}>{done.ref}</T>
            <T variant="bodyS" muted style={{ textAlign: "center" }}>{c.keep}</T>
            <Button label={c.track} onPress={() => router.push({ pathname: "/track", params: { ref: done.ref } })} />
            <Button label={c.website} tone="outline" onPress={() => router.push("/")} />
          </Card>
        ) : (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              {c.steps.map((s, i) => {
                const reached = step >= i + 1;
                const current = step === i + 1;
                return (
                  <View key={s} style={{ flex: i ? 1 : undefined, flexDirection: "row", alignItems: "center", gap: 10 }}>
                    {i ? <View style={{ flex: 1, height: 1, backgroundColor: theme.border }} /> : null}
                    <View style={{ width: 22, height: 22, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: reached ? ink : "#E3E8F1" }}>
                      <T variant="caption" style={{ color: reached ? "#FFFFFF" : theme.textMuted, fontWeight: "700", fontSize: 11 }}>{i + 1}</T>
                    </View>
                    {wide || current ? <T variant="bodyS" style={{ color: current ? ink : theme.textMuted, fontWeight: "700", fontSize: 13 }}>{s}</T> : null}
                  </View>
                );
              })}
            </View>
            <View style={{ flexDirection: wide ? "row" : "column", alignItems: "flex-start", gap: 22 }}>
              <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : "100%", gap: 20 }}>
                {step === 1 ? (
                  <Card style={{ padding: wide ? 28 : 16, gap: 14 }}>
                    {dateStep}
                    <View style={{ borderTopWidth: 1, borderTopColor: theme.border, marginTop: 10, paddingTop: 20 }}>{nav}</View>
                  </Card>
                ) : (
                  <>
                    {step === 2 ? stepTwo : stepThree}
                    {nav}
                    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(CALL)}>
                      <T variant="caption" muted>{c.help} {PHONE}</T>
                    </Pressable>
                  </>
                )}
              </View>
              {summary}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
