import { useEffect, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { ApiRequestError } from "@petals/api-client";
import { ErrorBanner, Field, Icon, T, useAuth, useTheme } from "@petals/mobile";
import { formatUsd, kmToMiles, normalizePhone } from "@petals/shared";
import { useT } from "../lib/i18n";
import type { JobStatus } from "../lib/types";
import { Button, CALL, Card, Label, PageBar } from "./reserve/parts";
import { useWide } from "./site";

type Point = { lat: number; lng: number };

interface Tracked {
  ref: string;
  status: JobStatus;
  service: { nameEn: string; nameEs: string } | null;
  startAt: string;
  durationMin: number;
  cleaners: number;
  addons: { nameEn: string; nameEs: string }[];
  totalFils: number;
  address: { line1: string } & Point;
  team: { name: string | null; rating: number | null; jobsDone: number; location: Point | null }[];
  lateMinutes: number | null;
}

/** How far along the four steps each status is. */
const STAGE: Record<JobStatus, number> = { requested: 0, confirmed: 1, rescheduled: 1, partner_assigned: 2, on_the_way: 3, arrived: 4, in_progress: 4, completed: 5, closed: 5, disputed: 5, cancelled: -1 };

const COPY = {
  en: {
    title: "Track your service",
    lead: "Enter the booking number we gave you and the phone number you booked with.",
    ref: "Booking number",
    phone: "Phone number",
    find: "Track",
    finding: "Searching…",
    errPhone: "Enter your booking number and a valid US phone number.",
    errGeneric: "Something went wrong. Please try again.",
    steps: ["Request received", "Confirmed", "Team assigned", "On the way", "In progress", "Completed"],
    head: ["We have your request", "Your visit is confirmed", "Your team is assigned", "Your team is on the way", "Your cleaning is in progress", "Your visit is complete"],
    sub: ["Our office will check it and confirm.", "We will assign your team before the visit.", "We will update this page when they set off.", "This page refreshes by itself.", "Your team is at your home.", "Thank you for choosing Petals."],
    cancelled: "This booking was cancelled",
    late: (n: number) => `Running about ${n} minutes late.`,
    team: "Your team",
    noTeam: "Not assigned yet. You will see their names here.",
    visits: (n: number) => `${n} visits`,
    call: "Call dispatch",
    visit: "This visit",
    address: "Address",
    service: "Service",
    addons: "Add-ons",
    size: "Team",
    estimate: "Estimate",
    route: "Route",
    noRoute: "The route appears when your team sets off for your home.",
    home: "Your home",
    away: (mi: string) => `Your team is about ${mi} miles away (straight line).`,
    map: "Open route in Google Maps",
    update: "Update",
    updating: "Updating…",
    checked: (t: string) => `Checked at ${t}`,
    another: "Track another booking",
  },
  es: {
    title: "Sigue tu servicio",
    lead: "Escribe el número de reserva y el teléfono con el que reservaste.",
    ref: "Número de reserva",
    phone: "Teléfono",
    find: "Buscar",
    finding: "Buscando…",
    errPhone: "Ingresa el número de reserva y un teléfono de EE. UU. válido.",
    errGeneric: "Algo salió mal. Inténtalo de nuevo.",
    steps: ["Solicitud recibida", "Confirmada", "Equipo asignado", "En camino", "En progreso", "Completada"],
    head: ["Recibimos tu solicitud", "Tu visita está confirmada", "Tu equipo está asignado", "Tu equipo va en camino", "Tu limpieza está en progreso", "Tu visita terminó"],
    sub: ["La oficina la revisará y confirmará.", "Asignaremos tu equipo antes de la visita.", "Actualizaremos esta página cuando salgan.", "Esta página se actualiza sola.", "Tu equipo está en tu casa.", "Gracias por elegir Petals."],
    cancelled: "Esta reserva fue cancelada",
    late: (n: number) => `Llegarán unos ${n} minutos tarde.`,
    team: "Tu equipo",
    noTeam: "Aún sin asignar. Verás sus nombres aquí.",
    visits: (n: number) => `${n} visitas`,
    call: "Llamar a la oficina",
    visit: "Esta visita",
    address: "Dirección",
    service: "Servicio",
    addons: "Extras",
    size: "Equipo",
    estimate: "Estimado",
    route: "Ruta",
    noRoute: "La ruta aparece cuando tu equipo sale hacia tu casa.",
    home: "Tu casa",
    away: (mi: string) => `Tu equipo está a unas ${mi} millas (en línea recta).`,
    map: "Ver ruta en Google Maps",
    update: "Actualizar",
    updating: "Actualizando…",
    checked: (t: string) => `Revisado a las ${t}`,
    another: "Buscar otra reserva",
  },
} as const;

function miles(a: Point, b: Point) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return kmToMiles(2 * 6371 * Math.asin(Math.sqrt(h))).toFixed(1);
}

/** The website's tracking page: status, team, visit and route for one booking. */
export function TrackService() {
  const theme = useTheme();
  const tr = useT();
  const lang = tr.locale === "es" ? "es" : "en";
  const c = COPY[lang];
  const wide = useWide();
  const ink = theme.primary;
  const { api } = useAuth();
  const params = useLocalSearchParams<{ ref?: string }>();
  const [ref, setRef] = useState(params.ref ?? "");
  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<Tracked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** When the status on screen was last fetched, so pressing Update visibly does something. */
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const load = () => api.post<Tracked>("/v1/track", { ref: ref.trim(), phone: normalizePhone(phone) });

  async function find() {
    if (ref.trim().length < 3 || !normalizePhone(phone)) return setError(c.errPhone);
    setBusy(true);
    setError(null);
    try {
      setFound(await load());
      setCheckedAt(new Date());
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : c.errGeneric);
    } finally {
      setBusy(false);
    }
  }

  // Keeps the status and the team's position current while the page is open.
  useEffect(() => {
    if (!found) return;
    const timer = setInterval(() => void load().then((t) => { setFound(t); setCheckedAt(new Date()); }).catch(() => {}), 30_000);
    return () => clearInterval(timer);
  }, [found?.ref]);

  const stage = found ? STAGE[found.status] : 0;
  const head = Math.max(0, stage);
  const travelling = found?.team.find((m) => m.location)?.location ?? null;
  const nameOf = (x: { nameEn: string; nameEs: string }) => tr.pick(x.nameEn, x.nameEs);
  const line = (k: string, v: string) => (
    <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", gap: 16 }}>
      <T variant="bodyS" muted>{k}</T>
      <T variant="bodyS" style={{ color: ink, flex: 1, textAlign: "right" }}>{v}</T>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#FAF9F6" }}>
      <PageBar other="book" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ width: "100%", maxWidth: 940, alignSelf: "center", padding: 20, gap: 20, paddingBottom: 56 }}>
        {!found ? (
          <Card style={{ width: "100%", maxWidth: 520, alignSelf: "center" }}>
            <T variant="h2" style={{ color: ink }}>{c.title}</T>
            <T variant="bodyS" muted>{c.lead}</T>
            <Field label={c.ref} placeholder="PC-12345" value={ref} onChangeText={setRef} autoCapitalize="characters" />
            <Field label={c.phone} prefix="+1" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
            <ErrorBanner message={error} />
            <Button label={busy ? c.finding : c.find} disabled={busy} onPress={() => void find()} />
          </Card>
        ) : (
          <View style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 6, overflow: "hidden", backgroundColor: "#FFFFFF" }}>
            <View style={{ backgroundColor: ink, padding: 28, gap: 18 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 16 }}>
                <View style={{ gap: 8, flexShrink: 1 }}>
                  <T variant="caption" style={{ color: theme.cta, fontWeight: "700", letterSpacing: 1.5, textTransform: "uppercase" }}>{found.ref}</T>
                  <T variant="h2" style={{ color: "#FFFFFF" }}>{stage < 0 ? c.cancelled : c.head[head]}</T>
                  {stage >= 0 ? <T variant="bodyS" style={{ color: "#FFFFFF" }}>{c.sub[head]}</T> : null}
                  {found.lateMinutes ? <T variant="bodyS" style={{ color: theme.cta }}>{c.late(found.lateMinutes)}</T> : null}
                </View>
                <T variant="h3" style={{ color: "#FFFFFF" }}>
                  {new Date(found.startAt).toLocaleString(lang === "es" ? "es-US" : "en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </T>
              </View>
              {stage >= 0 ? (
                <View style={{ flexDirection: wide ? "row" : "column", gap: 10 }}>
                  {c.steps.map((s, i) => (
                    <View key={s} style={{ flex: wide ? 1 : undefined, flexDirection: wide ? "column" : "row", alignItems: wide ? "flex-start" : "center", gap: 8 }}>
                      <View style={{ width: wide ? "100%" : 14, height: wide ? 4 : 14, borderRadius: 999, backgroundColor: i <= stage ? theme.cta : "rgba(255,255,255,0.25)" }} />
                      <T variant="caption" style={{ color: "#FFFFFF", fontWeight: i === stage ? "700" : "400", opacity: i <= stage ? 1 : 0.6 }}>{s}</T>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
            <View style={{ flexDirection: wide ? "row" : "column" }}>
              <View style={{ flex: wide ? 1 : undefined, padding: 26, gap: 14 }}>
                <Label>{c.team}</Label>
                {found.team.length ? (
                  found.team.map((m, i) => (
                    <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <View style={{ width: 48, height: 48, borderRadius: 999, backgroundColor: "#F5F6FA", alignItems: "center", justifyContent: "center" }}>
                        <Icon name="person" size={22} color={ink} />
                      </View>
                      <View>
                        <T variant="h4" style={{ color: ink }}>{m.name ?? "—"}</T>
                        <T variant="caption" muted>{[m.rating ? `★ ${m.rating}` : null, m.jobsDone ? c.visits(m.jobsDone) : null].filter(Boolean).join(" · ")}</T>
                      </View>
                    </View>
                  ))
                ) : (
                  <T variant="bodyS" muted>{c.noTeam}</T>
                )}
                <Button label={c.call} tone="outline" onPress={() => void Linking.openURL(CALL)} />
                <View style={{ height: 1, backgroundColor: theme.border }} />
                <Label>{c.visit}</Label>
                {line(c.address, found.address.line1)}
                {found.service ? line(c.service, nameOf(found.service)) : null}
                {found.addons.length ? line(c.addons, found.addons.map(nameOf).join(", ")) : null}
                {line(c.size, `${found.cleaners} × ${found.durationMin / 60} h`)}
                {line(c.estimate, formatUsd(found.totalFils, lang))}
              </View>
              <View style={{ flex: wide ? 1 : undefined, minHeight: 300, padding: 26, gap: 16, justifyContent: "center", backgroundColor: "#F2F4F9" }}>
                <Label>{c.route}</Label>
                {travelling ? (
                  <>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <Icon name="car" size={30} color={theme.cta} />
                      <View style={{ flex: 1, borderTopWidth: 3, borderStyle: "dashed", borderColor: theme.cta }} />
                      <Icon name="home" size={30} color={ink} />
                    </View>
                    <T variant="caption" muted style={{ textAlign: "right" }}>{c.home}</T>
                    <T variant="bodyM" style={{ color: ink, fontWeight: "700" }}>{c.away(miles(travelling, found.address))}</T>
                    <Button label={c.map} onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&origin=${travelling.lat},${travelling.lng}&destination=${found.address.lat},${found.address.lng}`)} />
                  </>
                ) : (
                  <T variant="bodyS" muted>{c.noRoute}</T>
                )}
              </View>
            </View>
          </View>
        )}
        {found ? (
          <View style={{ gap: 10, alignItems: "center" }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
              <Button label={busy ? c.updating : c.update} onPress={() => void find()} disabled={busy} />
              <Button label={c.another} tone="outline" onPress={() => { setFound(null); setRef(""); setError(null); }} />
            </View>
            {checkedAt ? <T variant="caption" muted>{c.checked(checkedAt.toLocaleTimeString(lang === "es" ? "es-US" : "en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" }))}</T> : null}
            <ErrorBanner message={error} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
