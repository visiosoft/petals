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

const COPY = {
  en: {
    steps: ["Date & time", "Frequency & notes", "Review & confirm"],
    home: "Your home and service",
    service: "Service",
    bedrooms: "Bedrooms",
    bathrooms: "Bathrooms",
    sqft: "Square feet (optional)",
    cleaners: "Cleaners",
    hours: "Hours",
    quantity: "Quantity",
    addons: "Add-ons",
    pick: "Pick a date and arrival time",
    live: "Times come from our team calendar.",
    closed: "Full",
    open: (n: number) => `${n} open`,
    booked: "Not available",
    arrival: "Arrival time",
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
    edit: "Edit",
    rows: ["Date and time", "Home", "Service", "Instructions"],
    noNotes: "None added",
    pay: "No payment now. Our team checks your request, confirms it and then arranges payment.",
    back: "Back",
    next: "Continue",
    confirm: "Confirm request",
    working: "Please wait…",
    visit: "Your visit",
    choose: "Choose a date",
    window: "arrival",
    total: "Estimated total per visit",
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
    home: "Tu hogar y servicio",
    service: "Servicio",
    bedrooms: "Recámaras",
    bathrooms: "Baños",
    sqft: "Pies cuadrados (opcional)",
    cleaners: "Limpiadores",
    hours: "Horas",
    quantity: "Cantidad",
    addons: "Extras",
    pick: "Elige fecha y hora de llegada",
    live: "Los horarios vienen del calendario del equipo.",
    closed: "Lleno",
    open: (n: number) => `${n} libres`,
    booked: "No disponible",
    arrival: "Hora de llegada",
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
    edit: "Editar",
    rows: ["Fecha y hora", "Hogar", "Servicio", "Instrucciones"],
    noNotes: "Ninguna",
    pay: "No se cobra ahora. Revisamos tu solicitud, la confirmamos y luego coordinamos el pago.",
    back: "Atrás",
    next: "Continuar",
    confirm: "Enviar solicitud",
    working: "Espera…",
    visit: "Tu visita",
    choose: "Elige una fecha",
    window: "llegada",
    total: "Total estimado por visita",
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

  const [step, setStep] = useState(0);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [bedrooms, setBedrooms] = useState(2);
  const [bathrooms, setBathrooms] = useState(1);
  const [sqft, setSqft] = useState("");
  const [cleaners, setCleaners] = useState(1);
  const [hoursPick, setHours] = useState<number | null>(null);
  const [units, setUnits] = useState(1);
  const [addonIds, setAddonIds] = useState<string[]>([]);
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
  const [price, setPrice] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ ref: string } | null>(null);

  const services = (catalog?.services ?? []).filter((s) => s.category === "home");
  const service = services.find((s) => s.id === serviceId) ?? services.find((s) => s.slug === "home-cleaning") ?? services[0];
  const perUnit = service?.pricingModel === "per_unit";
  const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
  const hours = service && !perUnit ? clamp(hoursPick ?? bedrooms + 1, service.minHours, service.maxHours) : 2;
  const durationMin = hours * 60;
  const team = service ? clamp(cleaners, 1, service.maxCleaners) : 1;
  const addons = (service?.addons ?? []).filter((a) => addonIds.includes(a.id));
  const size = service ? (perUnit ? { units } : { cleaners: team, durationMin }) : {};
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
  }, [service?.id, durationMin, team, date, api, perUnit]);

  const priceKey = JSON.stringify([service?.id, size, addonIds, startAt, frequency]);
  useEffect(() => {
    if (!service) return;
    let live = true;
    api
      .post<Quote>("/v1/quote", { serviceId: service.id, ...size, addonIds: addons.map((a) => a.id), frequency, ...(startAt ? { startAt } : {}) })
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
  const homeLine = `${bedrooms} ${tr.pick("bed", "rec.")} · ${bathrooms} ${tr.pick("bath", "baño")}${sqft ? ` · ${sqft} sq ft` : ""}`;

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
        addonIds: addons.map((a) => a.id),
        frequency,
        bedrooms,
        bathrooms,
        sqft: Number(sqft) >= 100 ? Number(sqft) : null,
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

  const counter = (label: string, value: number, set: (n: number) => void, min: number, max: number) => (
    <View style={{ gap: 6, minWidth: 130 }}>
      <Label>{label}</Label>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {([["−", -1], [null, 0], ["+", 1]] as const).map(([sign, by]) =>
          sign ? (
            <Pressable key={sign} accessibilityRole="button" accessibilityLabel={`${label} ${sign}`} onPress={() => set(clamp(value + by, min, max))} style={{ width: 40, height: 40, borderRadius: 6, borderWidth: 1, borderColor: theme.border, alignItems: "center", justifyContent: "center" }}>
              <T variant="h4" style={{ color: ink }}>{sign}</T>
            </Pressable>
          ) : (
            <T key="value" variant="h4" style={{ color: ink, minWidth: 24, textAlign: "center" }}>{value}</T>
          ),
        )}
      </View>
    </View>
  );

  const days = avail?.days ?? [];
  const shown = days.slice(page * 7, page * 7 + 7);

  const stepOne = (
    <>
      <Card>
        {title(c.home)}
        <Label>{c.service}</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {services.map((s) => choice(nameOf(s), service?.id === s.id, () => { setServiceId(s.id); setAddonIds([]); setHours(null); }, s.id))}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 24 }}>
          {counter(c.bedrooms, bedrooms, setBedrooms, 0, 8)}
          {counter(c.bathrooms, bathrooms, setBathrooms, 0, 8)}
          {perUnit ? counter(c.quantity, units, setUnits, 1, 20) : (
            <>
              {counter(c.cleaners, team, setCleaners, 1, service?.maxCleaners ?? 1)}
              {counter(c.hours, hours, setHours, service?.minHours ?? 1, service?.maxHours ?? 8)}
            </>
          )}
        </View>
        <Field label={c.sqft} value={sqft} onChangeText={(v) => setSqft(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" />
        {service?.addons.length ? (
          <>
            <Label>{c.addons}</Label>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {service.addons.map((a) => choice(`${nameOf(a)} · ${formatUsd(a.priceFils, lang)}`, addonIds.includes(a.id), () => setAddonIds((l) => (l.includes(a.id) ? l.filter((x) => x !== a.id) : [...l, a.id])), a.id))}
            </View>
          </>
        ) : null}
      </Card>
      <Card>
        {title(c.pick, c.live)}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Label>{shown[0] ? `${dayParts(shown[0], lang).month} ${shown[0].slice(0, 4)}` : ""}</Label>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="‹" tone="outline" disabled={page === 0} onPress={() => setPage(page - 1)} />
            <Button label="›" tone="outline" disabled={(page + 1) * 7 >= days.length} onPress={() => setPage(page + 1)} />
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {shown.map((d) => {
            const p = dayParts(d, lang);
            const free = avail?.dayFree?.[d] ?? 0;
            const on = date === d;
            return (
              <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { setDate(d); setStartAt(null); }} style={{ flexGrow: 1, flexBasis: wide ? 0 : 72, alignItems: "center", gap: 4, paddingVertical: 14, borderRadius: 6, borderWidth: 1, borderColor: on ? ink : theme.border, backgroundColor: on ? ink : "#FFFFFF" }}>
                <T variant="caption" style={{ color: on ? "#FFFFFF" : theme.textMuted, textTransform: "uppercase" }}>{p.dow}</T>
                <T variant="h3" style={{ color: on ? "#FFFFFF" : ink }}>{p.num}</T>
                {free ? <T variant="caption" style={{ color: on ? "#FFFFFF" : theme.textMuted }}>{c.open(free)}</T> : null}
              </Pressable>
            );
          })}
        </View>
        <Label>{date ? `${c.arrival} · ${longDate(date)}` : c.arrival}</Label>
        {availBusy ? <T variant="bodyS" muted>{c.loading}</T> : null}
        {!availBusy && avail && !avail.slots.some((s) => s.available) ? <T variant="bodyS" muted>{c.none}</T> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(avail?.slots ?? []).map((s) => {
            const on = startAt === s.startAt;
            return (
              <Pressable key={s.startAt} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !s.available }} disabled={!s.available} onPress={() => setStartAt(s.startAt)} style={{ flexGrow: 1, flexBasis: wide ? "22%" : "45%", padding: 12, gap: 4, borderRadius: 6, borderWidth: 1, borderColor: on ? ink : theme.border, backgroundColor: on ? ink : s.available ? "#FFFFFF" : "#F5F6FA", opacity: s.available ? 1 : 0.55 }}>
                <T variant="bodyM" style={{ color: on ? "#FFFFFF" : ink, fontWeight: "700" }}>{clockTime(s.time, lang)}</T>
                <T variant="caption" style={{ color: on ? "#FFFFFF" : theme.textMuted }}>{!s.available ? c.booked : s.free ? c.open(s.free) : " "}</T>
              </Pressable>
            );
          })}
        </View>
      </Card>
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
    [c.rows[0], when ?? "—", 0],
    [c.rows[1], homeLine, 0],
    [c.rows[2], [service ? nameOf(service) : "", c.freq[frequency][0], ...addons.map(nameOf)].join(" · "), 0],
    [c.rows[3], notes || c.noNotes, 1],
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
      <T variant="caption" muted>{c.pay}</T>
      <ErrorBanner message={error} />
    </Card>
  );

  const summary = (
    <View style={{ width: wide ? 340 : "100%", borderWidth: 1, borderColor: theme.border, borderRadius: 6, overflow: "hidden", backgroundColor: "#FFFFFF" }}>
      <View style={{ backgroundColor: ink, padding: 22, gap: 6 }}>
        <T variant="caption" style={{ color: theme.cta, fontWeight: "700", letterSpacing: 1.5, textTransform: "uppercase" }}>{c.visit}</T>
        <T variant="h3" style={{ color: "#FFFFFF" }}>{date && slot ? longDate(date) : c.choose}</T>
        {slot ? <T variant="bodyS" style={{ color: "#FFFFFF" }}>{clockTime(slot.time, lang)} {c.window}</T> : null}
      </View>
      <View style={{ padding: 22, gap: 12 }}>
        <T variant="bodyS" muted>{homeLine}</T>
        {(price?.lines ?? []).map((l, i) => (
          <View key={i} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <T variant="bodyS" style={{ flex: 1, color: l.kind === "discount" ? theme.cta : theme.textMuted }}>{l.label}</T>
            <T variant="bodyS" style={{ color: l.kind === "discount" ? theme.cta : ink }}>{formatUsd(l.amountFils, lang)}</T>
          </View>
        ))}
        <View style={{ height: 1, backgroundColor: theme.border }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <T variant="bodyS" style={{ flex: 1, color: ink, fontWeight: "700" }}>{c.total}</T>
          <T variant="h2" style={{ color: ink }}>{price ? formatUsd(price.totalFils, lang) : "—"}</T>
        </View>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#FAF9F6" }}>
      <PageBar other="track" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ width: "100%", maxWidth: 1060, alignSelf: "center", padding: 20, gap: 24, paddingBottom: 56 }}>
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
              {c.steps.map((s, i) => (
                <View key={s} style={{ flex: i ? 1 : undefined, flexDirection: "row", alignItems: "center", gap: 10 }}>
                  {i ? <View style={{ flex: 1, height: 1, backgroundColor: step >= i ? ink : theme.border }} /> : null}
                  <View style={{ width: 26, height: 26, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: step >= i ? ink : "#E3E8F1" }}>
                    <T variant="caption" style={{ color: step >= i ? "#FFFFFF" : ink, fontWeight: "700" }}>{i + 1}</T>
                  </View>
                  {wide || step === i ? <T variant="bodyS" style={{ color: step === i ? ink : theme.textMuted, fontWeight: "700" }}>{s}</T> : null}
                </View>
              ))}
            </View>
            <View style={{ flexDirection: wide ? "row" : "column", alignItems: "flex-start", gap: 24 }}>
              <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : "100%", gap: 20 }}>
                {step === 0 ? stepOne : step === 1 ? stepTwo : stepThree}
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
                  <Button label={c.back} tone="outline" onPress={() => (step ? setStep(step - 1) : router.push("/"))} />
                  {step < 2 ? (
                    <Button label={c.next} disabled={!startAt} onPress={() => setStep(step + 1)} />
                  ) : (
                    <Button label={busy ? c.working : c.confirm} disabled={busy || !startAt} onPress={() => void submit()} />
                  )}
                </View>
                <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(CALL)}>
                  <T variant="caption" muted>{c.help} {PHONE}</T>
                </Pressable>
              </View>
              {summary}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
