import { useEffect, useState } from "react";
import { Linking, Modal, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { ErrorBanner, Field, Icon, T, useAuth, useTheme, type IconName } from "@petals/mobile";
import { normalizePhone } from "@petals/shared";
import { useCatalog } from "../hooks/useCatalog";

type Lang = "en" | "es";
type Mode = "menu" | "consult";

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
    track: "Track your service",
    trackText: "Already booked? See your team, time and route.",
    trackCta: "Track",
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
    errPhone: "Enter a valid US phone number.",
    errName: "Please enter your name.",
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
    track: "Sigue tu servicio",
    trackText: "¿Ya reservaste? Ve tu equipo, hora y ruta.",
    trackCta: "Seguir",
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
    errPhone: "Ingresa un teléfono de EE. UU. válido.",
    errName: "Ingresa tu nombre.",
    errGeneric: "Algo salió mal. Inténtalo de nuevo.",
  },
} as const;

export function BookingPopup({ initialMode = "menu", visible, onClose, lang, phone, call }: { initialMode?: "menu" | "consult"; visible: boolean; onClose: () => void; lang: Lang; phone: string; call: () => void }) {
  const c = COPY[lang];
  const theme = useTheme();
  const ink = theme.primary;
  const { api } = useAuth();
  const { catalog } = useCatalog();
  const [mode, setMode] = useState<Mode>("menu");

  useEffect(() => {
    if (visible) setMode(initialMode);
  }, [visible]);

  const title = mode === "menu" ? c.title : c.consult;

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
  const bookable = services.filter((x) => x.category === "home");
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

  const finished = mode === "consult" && sent;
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
                <T variant="h2" style={{ color: ink }}>{finished ? c.thanksTitle : title}</T>
                {mode === "menu" ? <T variant="bodyS" muted>{c.lead}</T> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={c.close} onPress={onClose} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <Icon name="close" size={24} color={ink} />
              </Pressable>
            </View>

            {mode === "menu" ? (
              <>
                {card("calendar-outline", c.online, c.onlineText, c.onlineCta, () => { onClose(); router.push("/reserve"); }, "gold")}
                {card("chatbubbles-outline", c.consult, c.consultText, c.consultCta, () => { setError(null); setMode("consult"); }, "outline")}
                {card("call-outline", c.call, c.callText, phone, call, "outline")}
                {card("navigate-outline", c.track, c.trackText, c.trackCta, () => { onClose(); router.push("/track"); }, "outline")}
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

          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
