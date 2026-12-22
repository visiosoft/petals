import { useEffect, useMemo, useState } from "react";
import { Linking, Modal, Pressable, ScrollView, View } from "react-native";
import { ApiRequestError, createApiClient, type SessionResult } from "@petals/api-client";
import { ErrorBanner, Field, Icon, T, resolveApiUrl, useAuth, useTheme, type IconName } from "@petals/mobile";
import { formatUsd, normalizePhone } from "@petals/shared";
import { useCatalog } from "../hooks/useCatalog";
import { clockTime, dayParts } from "../lib/dates";
import type { Availability, CreateBookingResult, Quote } from "../lib/types";

/** TESTING: false = book without the SMS code (the server only allows this outside production). Set true to require the code again. */
const REQUIRE_CODE = false;

type Lang = "en" | "es";
type Mode = "menu" | "consult" | "book";

const COPY = {
  en: {
    title: "Book your cleaning",
    lead: "Choose how you would like to book. You stay on this page until you decide.",
    online: "Book online",
    onlineText: "Pick a service and time, see the price, and confirm on one screen.",
    onlineCta: "Start booking",
    consult: "Book a consultation",
    consultText: "Tell us about your home or business and we will call you back.",
    consultCta: "Request a call",
    call: "Call for help",
    callText: "Speak to our team, 8 AM – 7 PM.",
    close: "Close",
    back: "Back",
    name: "Your name",
    phone: "Phone number",
    email: "Email (optional)",
    service: "Service",
    notSure: "Not sure yet",
    when: "Best time to call",
    times: ["Morning", "Afternoon", "Evening"],
    message: "Anything we should know? (optional)",
    send: "Send request",
    sending: "Sending…",
    thanksTitle: "Thank you!",
    thanksText: "We have your request and will call you back during contact hours, 8 AM – 7 PM.",
    done: "Done",
    rooms: "Bedrooms",
    supplies: "We bring the supplies",
    day: "Day",
    time: "Time",
    noSlots: "No free times found. Please call us.",
    earliest: "Earliest available time:",
    loading: "Loading…",
    total: "Estimated total",
    duration: (h: string) => `${h} h visit`,
    next: "Continue",
    street: "Address",
    city: "City and ZIP",
    notes: "How do we get in? (optional)",
    sendCode: "Text me a code",
    code: "6-digit code",
    codeSent: (p: string) => `We texted a code to ${p}.`,
    confirm: "Confirm booking",
    working: "Please wait…",
    bookedTitle: "You are booked!",
    bookedText: "Your booking is in. Pay now to secure your time, or we will contact you to confirm.",
    payNow: "Pay now",
    myBookings: "Go to my bookings",
    errPhone: "Enter a valid US phone number.",
    errName: "Please enter your name.",
    errAddress: "We could not find that address. Check the street and ZIP.",
    errGeneric: "Something went wrong. Please try again.",
  },
  es: {
    title: "Reserva tu limpieza",
    lead: "Elige cómo quieres reservar. Te quedas en esta página hasta que decidas.",
    online: "Reservar en línea",
    onlineText: "Elige servicio y horario, ve el precio y confirma en una pantalla.",
    onlineCta: "Empezar",
    consult: "Agendar una consulta",
    consultText: "Cuéntanos sobre tu hogar o negocio y te llamamos.",
    consultCta: "Pedir llamada",
    call: "Llama para ayuda",
    callText: "Habla con nuestro equipo, 8 AM – 7 PM.",
    close: "Cerrar",
    back: "Atrás",
    name: "Tu nombre",
    phone: "Teléfono",
    email: "Correo (opcional)",
    service: "Servicio",
    notSure: "Aún no estoy seguro",
    when: "Mejor hora para llamar",
    times: ["Mañana", "Tarde", "Noche"],
    message: "¿Algo que debamos saber? (opcional)",
    send: "Enviar solicitud",
    sending: "Enviando…",
    thanksTitle: "¡Gracias!",
    thanksText: "Recibimos tu solicitud y te llamaremos en horario de contacto, 8 AM – 7 PM.",
    done: "Listo",
    rooms: "Recámaras",
    supplies: "Llevamos los insumos",
    day: "Día",
    time: "Hora",
    noSlots: "No encontramos horarios libres. Llámanos.",
    earliest: "Primer horario disponible:",
    loading: "Cargando…",
    total: "Total estimado",
    duration: (h: string) => `Visita de ${h} h`,
    next: "Continuar",
    street: "Dirección",
    city: "Ciudad y código postal",
    notes: "¿Cómo entramos? (opcional)",
    sendCode: "Envíame un código",
    code: "Código de 6 dígitos",
    codeSent: (p: string) => `Enviamos un código a ${p}.`,
    confirm: "Confirmar reserva",
    working: "Espera…",
    bookedTitle: "¡Reserva lista!",
    bookedText: "Tu reserva está dentro. Paga ahora para asegurar tu horario, o te contactaremos para confirmar.",
    payNow: "Pagar ahora",
    myBookings: "Ir a mis reservas",
    errPhone: "Ingresa un teléfono de EE. UU. válido.",
    errName: "Ingresa tu nombre.",
    errAddress: "No encontramos esa dirección. Revisa la calle y el código postal.",
    errGeneric: "Algo salió mal. Inténtalo de nuevo.",
  },
} as const;

/** Looks the address up on OpenStreetMap; the booking needs coordinates to find the right team. */
async function geocode(query: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${encodeURIComponent(query)}`, { headers: { Accept: "application/json" } });
    const rows = (await res.json()) as { lat: string; lon: string }[];
    const first = rows[0];
    return first ? { lat: Number(first.lat), lng: Number(first.lon) } : null;
  } catch {
    return null;
  }
}

export function BookingPopup({ initialMode = "menu", visible, onClose, lang, phone, call, onSignedIn }: { initialMode?: "menu" | "consult"; visible: boolean; onClose: () => void; lang: Lang; phone: string; call: () => void; onSignedIn?: () => void }) {
  const c = COPY[lang];
  const theme = useTheme();
  const ink = theme.primary;
  const { api, completeSignIn } = useAuth();
  const { catalog } = useCatalog();
  const [mode, setMode] = useState<Mode>("menu");

  useEffect(() => {
    if (visible) setMode(initialMode);
  }, [visible]);

  const title = mode === "menu" ? c.title : mode === "consult" ? c.consult : c.online;

  const btn = (label: string, onPress: () => void, tone: "gold" | "outline" = "gold", opts?: { disabled?: boolean }) => (
    <Pressable
      accessibilityRole="button"
      disabled={opts?.disabled}
      onPress={onPress}
      style={{ minHeight: 48, paddingHorizontal: 24, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: tone === "gold" ? theme.cta : "transparent", borderWidth: tone === "gold" ? 0 : 1.5, borderColor: ink, opacity: opts?.disabled ? 0.5 : 1 }}
    >
      <T variant="button" style={{ color: tone === "gold" ? ink : ink, fontWeight: "700" }}>{label}</T>
    </Pressable>
  );

  const chip = (label: string, on: boolean, onPress: () => void, key?: string) => (
    <Pressable key={key ?? label} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: on ? ink : "#F2F4F9", borderWidth: 1, borderColor: on ? ink : theme.border }}>
      <T variant="bodyS" style={{ color: on ? "#FFFFFF" : ink, fontWeight: "600" }}>{label}</T>
    </Pressable>
  );

  // ── Consultation ──
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cService, setCService] = useState<string | null>(null);
  const [cTime, setCTime] = useState<string | null>(null);
  const [cMessage, setCMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const services = catalog?.services ?? [];
  const svcName = (s: { nameEn: string; nameEs: string }) => (lang === "es" ? s.nameEs : s.nameEn);

  async function sendConsult() {
    if (cName.trim().length < 2) return setError(c.errName);
    if (!normalizePhone(cPhone)) return setError(c.errPhone);
    setBusy(true);
    setError(null);
    try {
      await api.post("/v1/consultations", { name: cName.trim(), phone: cPhone.trim(), email: cEmail.trim(), service: cService ?? undefined, bestTime: cTime ?? undefined, message: cMessage.trim() || undefined });
      setSent(true);
    } catch {
      setError(c.errGeneric);
    } finally {
      setBusy(false);
    }
  }

  // ── Online booking ──
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [bedrooms, setBedrooms] = useState(2);
  const [supplies, setSupplies] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [startAt, setStartAt] = useState<string | null>(null);
  const [avail, setAvail] = useState<Availability | null>(null);
  const [availBusy, setAvailBusy] = useState(false);
  const [price, setPrice] = useState<Quote | null>(null);
  const [name, setName] = useState("");
  const [bPhone, setBPhone] = useState("");
  const [street, setStreet] = useState("");
  const [code, setCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [place, setPlace] = useState<{ lat: number; lng: number } | null>(null);
  const [result, setResult] = useState<{ checkoutUrl: string | null; session: SessionResult | null } | null>(null);

  const bookable = useMemo(() => services.filter((s) => s.category === "home"), [services]);
  const service = services.find((s) => s.id === serviceId);
  const perUnit = service?.pricingModel === "per_unit";
  const hours = service && !perUnit ? Math.min(service.maxHours, Math.max(service.minHours, bedrooms + 1)) : 0;
  const durationMin = hours * 60;

  useEffect(() => {
    if (mode === "book" && !serviceId && bookable.length) setServiceId((bookable.find((s) => s.slug === "home-cleaning") ?? bookable[0])!.id);
  }, [mode, serviceId, bookable]);

  useEffect(() => {
    if (mode !== "book" || !service) return;
    let live = true;
    setAvailBusy(true);
    setAvail(null);
    api
      .get<Availability>(`/v1/availability?freeDays=1&serviceId=${service.id}&durationMin=${perUnit ? 120 : durationMin}&cleaners=1${date ? `&date=${date}` : ""}`)
      .then((a) => {
        if (!live) return;
        setAvail(a);
        if (!date) setDate(a.date);
      })
      .catch(() => live && setAvail(null))
      .finally(() => live && setAvailBusy(false));
    return () => {
      live = false;
    };
  }, [mode, service?.id, durationMin, date, api, perUnit]);

  useEffect(() => {
    setStartAt(null);
  }, [serviceId, bedrooms, date]);

  useEffect(() => {
    if (!service || !startAt) {
      setPrice(null);
      return;
    }
    let live = true;
    api
      .post<Quote>("/v1/quote", { serviceId: service.id, ...(perUnit ? { units: 1 } : { cleaners: 1, durationMin, bringSupplies: supplies }), startAt })
      .then((q) => live && setPrice(q))
      .catch(() => live && setPrice(null));
    return () => {
      live = false;
    };
  }, [service?.id, startAt, durationMin, supplies, api, perUnit]);

  const days = avail ? avail.days.filter((d) => !avail.dayFree || (avail.dayFree[d] ?? 0) >= 1).slice(0, 7) : [];
  const slots = (avail?.slots ?? []).filter((s) => s.available && !s.tooSoon);

  // No day or time to choose: the earliest free time is booked, and the team confirms it by phone.
  useEffect(() => {
    if (!avail) return;
    if (slots.length) {
      if (!startAt) setStartAt(slots[0]!.startAt);
    } else if (!availBusy) {
      const next = days.find((d) => d > avail.date);
      if (next) setDate(next);
    }
  }, [avail, startAt, availBusy]);

  async function sendCode() {
    if (name.trim().length < 2) return setError(c.errName);
    const p = normalizePhone(bPhone);
    if (!p) return setError(c.errPhone);
    if (street.trim().length < 3) return setError(c.errAddress);
    setBusy(true);
    setError(null);
    try {
      const where = await geocode(street.trim());
      if (!where) return setError(c.errAddress);
      setPlace(where);
      const res = await api.requestOtp({ phone: p, role: "customer", locale: lang });
      setCodeSentTo(p);
      if (res.devCode) setCode(res.devCode);
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : c.errGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function bookAsGuest() {
    if (name.trim().length < 2) return setError(c.errName);
    const p = normalizePhone(bPhone);
    if (!p) return setError(c.errPhone);
    if (street.trim().length < 3 || !service || !startAt) return setError(c.errAddress);
    setBusy(true);
    setError(null);
    try {
      const where = await geocode(street.trim());
      if (!where) return setError(c.errAddress);
      const booked = await api.post<CreateBookingResult>("/v1/guest-bookings", {
        name: name.trim(),
        phone: p,
        address: { line1: street.trim(), lat: where.lat, lng: where.lng },
        serviceId: service.id,
        startAt,
        ...(perUnit ? { units: 1 } : { cleaners: 1, durationMin, bringSupplies: supplies }),
        bedrooms,
      });
      setResult({ checkoutUrl: booked.checkoutUrl, session: null });
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : c.errGeneric);
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!codeSentTo || !service || !startAt || !place) return;
    setBusy(true);
    setError(null);
    try {
      const session = await api.verifyOtp({ phone: codeSentTo, role: "customer", code: code.trim(), locale: lang });
      // Use the new session for these calls only; the page stays signed out until the customer chooses to open their bookings.
      const mine = createApiClient({ baseUrl: resolveApiUrl(), getAccessToken: () => session.tokens.accessToken });
      await mine.patch("/v1/me", { name: name.trim() });
      const addr = await mine.post<{ id: string }>("/v1/me/addresses", {
        label: lang === "es" ? "Casa" : "Home",
        line1: street.trim(),
        area: "",
        lat: place.lat,
        lng: place.lng,
        propertyType: "apartment",
        bedrooms,
        isDefault: true,
      });
      const booked = await mine.post<CreateBookingResult>("/v1/bookings", {
        serviceId: service.id,
        addressId: addr.id,
        startAt,
        ...(perUnit ? { units: 1 } : { cleaners: 1, durationMin, bringSupplies: supplies }),
        propertyType: "apartment",
        bedrooms,
        frequency: "once",
        payment: "card",
      });
      setResult({ checkoutUrl: booked.checkoutUrl, session });
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : c.errGeneric);
    } finally {
      setBusy(false);
    }
  }

  const card = (icon: IconName, heading: string, text: string, cta: string, run: () => void, tone: "gold" | "outline") => (
    <View key={heading} style={{ flexDirection: "row", gap: 16, padding: 18, backgroundColor: "#F2F4F9", alignItems: "center", flexWrap: "wrap" }}>
      <View style={{ width: 52, height: 52, borderRadius: 999, backgroundColor: ink, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={24} color="#FFFFFF" />
      </View>
      <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
        <T variant="bodyM" style={{ color: ink, fontWeight: "700" }}>{heading}</T>
        <T variant="caption" muted>{text}</T>
      </View>
      {btn(cta, run, tone)}
    </View>
  );

  const label = (t: string) => <T variant="bodyS" style={{ fontWeight: "700", color: ink }}>{t}</T>;

  const finished = mode === "consult" ? sent : !!result;
  const goBack = () => {
    setError(null);
    setMode("menu");
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel={c.close} onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(7,16,46,0.6)", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <Pressable accessible={false} style={{ width: "100%", maxWidth: 600, maxHeight: "94%", backgroundColor: "#FFFFFF", borderTopWidth: 4, borderTopColor: theme.cta }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 26, gap: 16 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                {mode !== "menu" && !finished ? (
                  <Pressable accessibilityRole="button" onPress={goBack} style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 28 }}>
                    <Icon name="chevron-back" size={16} color={theme.cta} />
                    <T variant="caption" style={{ color: theme.cta, fontWeight: "700" }}>{c.back}</T>
                  </Pressable>
                ) : null}
                <T variant="h2" style={{ color: ink }}>{finished ? (mode === "consult" ? c.thanksTitle : c.bookedTitle) : title}</T>
                {mode === "menu" ? <T variant="bodyS" muted>{c.lead}</T> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={c.close} onPress={onClose} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <Icon name="close" size={24} color={ink} />
              </Pressable>
            </View>

            {mode === "menu" ? (
              <>
                {card("calendar-outline", c.online, c.onlineText, c.onlineCta, () => { setError(null); setMode("book"); }, "gold")}
                {card("chatbubbles-outline", c.consult, c.consultText, c.consultCta, () => { setError(null); setMode("consult"); }, "outline")}
                {card("call-outline", c.call, c.callText, phone, call, "outline")}
              </>
            ) : null}

            {mode === "consult" && !sent ? (
              <>
                <Field label={c.name} value={cName} onChangeText={setCName} autoComplete="name" autoFocus />
                <Field label={c.phone} prefix="+1" value={cPhone} onChangeText={setCPhone} keyboardType="phone-pad" autoComplete="tel" />
                <Field label={c.email} value={cEmail} onChangeText={setCEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
                {label(c.service)}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {chip(c.notSure, cService === null, () => setCService(null))}
                  {bookable.slice(0, 10).map((s) => chip(svcName(s), cService === svcName(s), () => setCService(svcName(s)), s.id))}
                </View>
                {label(c.when)}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{c.times.map((t) => chip(t, cTime === t, () => setCTime(cTime === t ? null : t)))}</View>
                <Field label={c.message} value={cMessage} onChangeText={setCMessage} multiline />
                <ErrorBanner message={error} />
                {btn(busy ? c.sending : c.send, () => void sendConsult(), "gold", { disabled: busy })}
              </>
            ) : null}

            {mode === "consult" && sent ? (
              <>
                <T variant="bodyM" muted>{c.thanksText}</T>
                {btn(c.done, onClose, "gold")}
              </>
            ) : null}

            {mode === "book" && !result ? (
              <>
                {label(c.service)}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{bookable.slice(0, 12).map((s) => chip(svcName(s), serviceId === s.id, () => setServiceId(s.id), s.id))}</View>
                {!perUnit ? (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    {label(c.rooms)}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                      <Pressable accessibilityRole="button" accessibilityLabel="−" onPress={() => setBedrooms((b) => Math.max(0, b - 1))} style={{ width: 40, height: 40, borderRadius: 999, borderWidth: 1.5, borderColor: ink, alignItems: "center", justifyContent: "center" }}><T variant="h4" style={{ color: ink }}>−</T></Pressable>
                      <T variant="h4" style={{ color: ink, minWidth: 24, textAlign: "center" }}>{bedrooms}</T>
                      <Pressable accessibilityRole="button" accessibilityLabel="+" onPress={() => setBedrooms((b) => Math.min(8, b + 1))} style={{ width: 40, height: 40, borderRadius: 999, borderWidth: 1.5, borderColor: ink, alignItems: "center", justifyContent: "center" }}><T variant="h4" style={{ color: ink }}>+</T></Pressable>
                    </View>
                  </View>
                ) : null}
                {startAt ? (
                  <T variant="bodyS" muted>
                    {c.earliest} {dayParts(date ?? "", lang).dow} {dayParts(date ?? "", lang).month} {dayParts(date ?? "", lang).num}, {clockTime(slots.find((x) => x.startAt === startAt)?.time ?? "08:00", lang)}
                  </T>
                ) : availBusy ? <T variant="bodyS" muted>{c.loading}</T> : <T variant="bodyS" muted>{c.noSlots}</T>}
                {price ? (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 14, backgroundColor: "#F2F4F9" }}>
                    <T variant="bodyS" muted>{perUnit ? c.total : `${c.duration(String(hours))} · ${c.total}`}</T>
                    <T variant="h3" style={{ color: ink }}>{formatUsd(price.totalFils, lang)}</T>
                  </View>
                ) : null}
              </>
            ) : null}

            {mode === "book" && !result ? (
              <>
                <View style={{ height: 1, backgroundColor: theme.border }} />
                <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
                  <View style={{ flex: 1, minWidth: 200 }}><Field label={c.name} value={name} onChangeText={setName} autoComplete="name" /></View>
                  <View style={{ flex: 1, minWidth: 200 }}><Field label={c.phone} prefix="+1" value={bPhone} onChangeText={setBPhone} keyboardType="phone-pad" autoComplete="tel" /></View>
                </View>
                <Field label={c.street} placeholder="446 Reynolds Circle, San Jose, CA 95112" value={street} onChangeText={setStreet} autoComplete="street-address" />
                {codeSentTo ? (
                  <>
                    <T variant="bodyS" muted>{c.codeSent(codeSentTo)}</T>
                    <Field label={c.code} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" autoFocus />
                  </>
                ) : null}
                <ErrorBanner message={error} />
                {!REQUIRE_CODE
                  ? btn(busy ? c.working : c.confirm, () => void bookAsGuest(), "gold", { disabled: busy || !startAt || !service })
                  : codeSentTo
                    ? btn(busy ? c.working : c.confirm, () => void confirm(), "gold", { disabled: busy || code.length !== 6 })
                    : btn(busy ? c.working : c.sendCode, () => void sendCode(), "gold", { disabled: busy || !startAt || !service })}
              </>
            ) : null}

            {mode === "book" && result ? (
              <>
                <T variant="bodyM" muted>{c.bookedText}</T>
                {result.checkoutUrl ? btn(c.payNow, () => void Linking.openURL(result.checkoutUrl!), "gold") : null}
                {result.session ? btn(c.myBookings, () => { onSignedIn?.(); void completeSignIn(result.session!); }, result.checkoutUrl ? "outline" : "gold") : btn(c.done, onClose, result.checkoutUrl ? "outline" : "gold")}
              </>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
