import { useRef, useState, type ComponentRef } from "react";
import { Image, Linking, Pressable, ScrollView, View } from "react-native";
import { Icon, T, useTheme, type IconName } from "@petals/mobile";
import { useCatalog } from "../hooks/useCatalog";
import { useT } from "../lib/i18n";
import { logo, serviceImage, siteRoom, siteTeam } from "../lib/images";
import { serviceIcon } from "../lib/serviceIcon";
import { useWide } from "./site";
import { TrustSection } from "./Trust";

const PHONE = "408-883-8003";
const CALL = "tel:+14088838003";
const SITE = "www.petalsre.com";
/** The consultation form on the company website. */
const CONSULT = "https://www.petalsre.com/#calendar";

// Wording taken or shortened from petalsre.com. Don't add ratings, counts or prices that aren't real.
const COPY = {
  en: {
    services: "Services",
    plans: "Plans",
    how: "How it works",
    about: "About",
    book: "Book now",
    signIn: "Sign in",
    callHelp: "Call for help",
    visit: "Visit our website",
    tagline: "Estate and commercial care services",
    title: "A higher standard of",
    titleAccent: "home care.",
    lead: "Meticulous, reliable and exceptional cleaning for homes, estates and businesses.",
    explore: "Explore our services",
    aboutTag: "About Petals",
    aboutTitle: "Why choose our care?",
    aboutText: "Every visit is done by an ID-checked cleaner, and you see the price before you confirm.",
    badge: "Before and after photos on every job",
    servicesTag: "Our services",
    servicesTitle: "Care tailored to every space",
    also: "We also do",
    howTag: "How it works",
    howTitle: "Booked in three simple steps",
    steps: [
      ["Choose your service", "Tell us about your home and pick what needs doing."],
      ["Pick your time", "See the free times and the price before you confirm."],
      ["Enjoy your space", "We arrive, do the work and share before and after photos."],
    ],
    plansTag: "Recurring plans",
    plansTitle: "Care tailored to every home",
    consult: "Book a consultation",
    planList: [
      { name: "Daisy Essentials", text: "Dependable recurring care that keeps your home clean, fresh and comfortable.", best: "Ongoing maintenance and essential cleaning." },
      { name: "Magnolia Signature", text: "Complete routine cleaning with added detailing throughout your home.", best: "Homes that benefit from more detailed, whole-home care." },
      { name: "Orchid Estate", text: "Our most comprehensive service, with elevated cleaning and detailed finish care.", best: "Estates, luxury residences and the highest level of ongoing care." },
    ],
    best: "Best for",
    ready: "Ready when you are",
    talk: "Prefer to talk? Call us.",
    rights: "Petals. All rights reserved.",
  },
  es: {
    services: "Servicios",
    plans: "Planes",
    how: "Cómo funciona",
    about: "Nosotros",
    book: "Reservar",
    signIn: "Entrar",
    callHelp: "Llama para ayuda",
    visit: "Visita nuestro sitio",
    tagline: "Servicios de cuidado para fincas y empresas",
    title: "Un nivel superior de",
    titleAccent: "cuidado del hogar.",
    lead: "Limpieza meticulosa, confiable y excepcional para hogares, fincas y empresas.",
    explore: "Ver nuestros servicios",
    aboutTag: "Sobre Petals",
    aboutTitle: "¿Por qué elegir nuestro cuidado?",
    aboutText: "Cada visita la hace un profesional con identidad verificada, y ves el precio antes de confirmar.",
    badge: "Fotos de antes y después en cada servicio",
    servicesTag: "Nuestros servicios",
    servicesTitle: "Cuidado a la medida de cada espacio",
    also: "También hacemos",
    howTag: "Cómo funciona",
    howTitle: "Reserva en tres pasos",
    steps: [
      ["Elige el servicio", "Cuéntanos sobre tu hogar y elige lo que necesitas."],
      ["Elige la hora", "Mira las horas libres y el precio antes de confirmar."],
      ["Disfruta tu espacio", "Llegamos, trabajamos y compartimos fotos de antes y después."],
    ],
    plansTag: "Planes recurrentes",
    plansTitle: "Cuidado a la medida de cada hogar",
    consult: "Agendar una consulta",
    planList: [
      { name: "Daisy Essentials", text: "Cuidado recurrente que mantiene tu hogar limpio, fresco y cómodo.", best: "Mantenimiento continuo y limpieza esencial." },
      { name: "Magnolia Signature", text: "Limpieza de rutina completa con más detalle en todo el hogar.", best: "Hogares que necesitan un cuidado más detallado." },
      { name: "Orchid Estate", text: "Nuestro servicio más completo, con limpieza superior y acabados detallados.", best: "Fincas, residencias de lujo y el máximo nivel de cuidado." },
    ],
    best: "Ideal para",
    ready: "Cuando quieras",
    talk: "¿Prefieres hablar? Llámanos.",
    rights: "Petals. Todos los derechos reservados.",
  },
} as const;

const PHOTOGRAPHED = ["home-cleaning", "deep-cleaning", "sofa-carpet", "ac-cleaning", "move-in-out", "office-cleaning"];
const STEP_ICONS: IconName[] = ["sparkles-outline", "calendar-outline", "home-outline"];
/** site-team.jpg is 1600 x 800. */
const teamRatio = 2;

/**
 * The public front page of the website, in a classic cleaning-company layout: an info strip,
 * a menu bar, a split hero, then about, services, steps, plans and a footer.
 * `onStart` goes to sign-in, which leads into booking.
 */
export function Landing({ onStart }: { onStart: () => void }) {
  const theme = useTheme();
  const tr = useT();
  const c = COPY[tr.locale === "es" ? "es" : "en"];
  const wide = useWide();
  const { catalog } = useCatalog();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [at, setAt] = useState<Record<string, number>>({});
  const mark = (key: string) => (e: { nativeEvent: { layout: { y: number } } }) => {
    const { y } = e.nativeEvent.layout;
    setAt((prev) => ({ ...prev, [key]: y }));
  };
  const go = (key: string) => scroll.current?.scrollTo({ y: at[key] ?? 0, animated: true });
  const call = () => void Linking.openURL(CALL);

  const services = catalog?.services ?? [];
  const featured = PHOTOGRAPHED.flatMap((slug) => services.filter((s) => s.slug === slug));
  const others = services.filter((s) => !PHOTOGRAPHED.includes(s.slug));
  const column = { width: "100%", maxWidth: 1160, alignSelf: "center", paddingHorizontal: 20 } as const;
  const ink = theme.primary;

  const button = (label: string, onPress: () => void, tone: "gold" | "navy" | "outline" | "light" = "gold", icon?: IconName) => {
    const look = {
      gold: { bg: theme.cta, fg: theme.onCta, border: theme.cta },
      navy: { bg: theme.primary, fg: "#FFFFFF", border: theme.primary },
      outline: { bg: "transparent", fg: theme.primary, border: theme.primary },
      light: { bg: "transparent", fg: "#FFFFFF", border: "#FFFFFF" },
    }[tone];
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={{ minHeight: 52, flexDirection: "row", gap: 10, justifyContent: "center", alignItems: "center", paddingHorizontal: 28, borderRadius: 999, borderWidth: 1.5, borderColor: look.border, backgroundColor: look.bg }}
      >
        <T variant="button" style={{ color: look.fg }}>{label}</T>
        {icon ? <Icon name={icon} size={18} color={look.fg} /> : null}
      </Pressable>
    );
  };

  /** A small gold label, a big left-aligned heading. */
  const heading = (tag: string, title: string, light?: boolean) => (
    <View style={{ gap: 10, maxWidth: 620 }}>
      <T variant="bodyM" style={{ color: theme.cta, fontWeight: "600" }}>— {tag} —</T>
      <T variant="h1" style={{ color: light ? "#FFFFFF" : ink, fontSize: wide ? 38 : 30, lineHeight: wide ? 48 : 38 }}>{title}</T>
    </View>
  );

  const info = (icon: IconName, small: string, big: string, onPress?: () => void) => (
    <Pressable accessibilityRole={onPress ? "link" : undefined} disabled={!onPress} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Icon name={icon} size={30} color={theme.cta} />
      <View>
        <T variant="caption" muted>{small}</T>
        <T variant="bodyM" style={{ color: ink, fontWeight: "700" }}>{big}</T>
      </View>
    </Pressable>
  );

  const language = (
    <Pressable accessibilityRole="button" onPress={tr.toggle} style={{ minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center" }}>
      <T variant="bodyS" style={{ color: ink, fontWeight: "700" }}>{tr.locale === "es" ? "EN" : "ES"}</T>
    </Pressable>
  );

  const heroHeight = wide ? 560 : 0;
  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
      {wide ? (
        <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border }}>
          <View style={[column, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 88 }]}>
            <Image source={logo} resizeMode="contain" accessibilityLabel="Petals" style={{ width: 170, height: 58 }} />
            <View style={{ flexDirection: "row", gap: 48 }}>
              {info("call-outline", c.callHelp, PHONE, call)}
              {info("globe-outline", c.visit, SITE, () => void Linking.openURL(`https://${SITE}`))}
              {info("ribbon-outline", c.tagline, "Petals")}
            </View>
          </View>
        </View>
      ) : null}

      <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: "#FFFFFF" }}>
        <View style={[column, { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 64 }]}>
          {!wide ? <Image source={logo} resizeMode="contain" accessibilityLabel="Petals" style={{ width: 120, height: 44 }} /> : null}
          <View style={{ flex: 1, flexDirection: "row", gap: 32 }}>
            {wide
              ? ([["top", c.about], ["services", c.services], ["how", c.how], ["plans", c.plans]] as const).map(([key, label]) => (
                  <Pressable key={key} accessibilityRole="link" onPress={() => go(key)} style={{ minHeight: 64, justifyContent: "center", borderBottomWidth: 3, borderBottomColor: key === "top" ? theme.cta : "transparent" }}>
                    <T variant="bodyM" style={{ color: ink, fontWeight: "600" }}>{label}</T>
                  </Pressable>
                ))
              : null}
          </View>
          {language}
          {button(wide ? c.book : c.signIn, onStart, "gold")}
        </View>
      </View>

      <ScrollView ref={scroll}>
        {/* Hero: words on the left, a big photo on the right. */}
        <View onLayout={mark("top")} style={{ backgroundColor: "#F5F6FA", overflow: "hidden" }}>
          <View style={[column, { minHeight: heroHeight, justifyContent: "center", paddingVertical: wide ? 40 : 36 }]}>
            {wide ? (
              <T aria-hidden style={{ position: "absolute", left: 10, bottom: -40, fontSize: 280, lineHeight: 300, fontFamily: "Poppins_800ExtraBold", color: "#EAECF3" }}>Petals</T>
            ) : null}
            <View style={{ gap: 18, width: wide ? "48%" : "100%" }}>
              <T variant="bodyM" style={{ color: ink, fontWeight: "700" }}>{c.tagline}</T>
              <T variant="display" style={{ color: ink, fontSize: wide ? 58 : 36, lineHeight: wide ? 70 : 44 }}>
                {c.title} <T variant="display" style={{ color: theme.cta, fontSize: wide ? 58 : 36, lineHeight: wide ? 70 : 44 }}>{c.titleAccent}</T>
              </T>
              <T variant="bodyL" style={{ color: theme.textMuted, maxWidth: 440 }}>{c.lead}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 6 }}>
                {button(c.book, onStart, "gold", "calendar-outline")}
                {button(c.explore, () => go("services"), "navy", "arrow-forward")}
              </View>
            </View>
          </View>
          {wide ? (
            <View style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: "46%", overflow: "hidden" }}>
              <Image source={siteTeam} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: "absolute", top: 0, bottom: 0, right: 0, height: heroHeight, width: heroHeight * teamRatio }} />
              <View style={{ position: "absolute", left: 0, bottom: 56, width: 200, height: 140, borderWidth: 6, borderColor: "#FFFFFF", borderRadius: 4, overflow: "hidden" }}>
                <Image source={siteRoom} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: "100%" }} />
              </View>
            </View>
          ) : (
            <Image source={siteTeam} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: 260 }} />
          )}
        </View>

        {/* About */}
        <View style={[column, { paddingVertical: wide ? 80 : 48, flexDirection: wide ? "row" : "column", alignItems: "center", gap: 48 }]}>
          <View style={{ flex: wide ? 1 : undefined, gap: 20 }}>
            {heading(c.aboutTag, c.aboutTitle)}
            <T variant="bodyL" style={{ color: theme.textMuted }}>{c.aboutText}</T>
            <TrustSection align="left" />
          </View>
          <View style={{ flex: wide ? 1 : undefined, width: "100%", minHeight: wide ? 380 : 240 }}>
            <Image source={siteRoom} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: wide ? "88%" : "100%", height: wide ? 380 : 240, alignSelf: "flex-end" }} />
            <View style={{ position: "absolute", left: wide ? 0 : 12, bottom: 24, flexDirection: "row", alignItems: "center", gap: 12, maxWidth: 280, padding: 16, borderRadius: 8, backgroundColor: "#FFFFFF", shadowColor: "#0B1F5B", shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } }}>
              <View style={{ width: 46, height: 46, borderRadius: 8, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
                <Icon name="camera-outline" size={24} color="#FFFFFF" />
              </View>
              <T variant="bodyS" style={{ flex: 1, color: ink, fontWeight: "700" }}>{c.badge}</T>
            </View>
          </View>
        </View>

        {/* Services */}
        <View onLayout={mark("services")} style={{ backgroundColor: "#F5F6FA" }}>
          <View style={[column, { gap: 32, paddingVertical: wide ? 80 : 48 }]}>
            {heading(c.servicesTag, c.servicesTitle)}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 24 }}>
              {featured.map((s) => (
                <Pressable key={s.id} accessibilityRole="button" onPress={onStart} style={{ width: wide ? "31.5%" : "100%", backgroundColor: "#FFFFFF", borderRadius: 6, overflow: "hidden", borderBottomWidth: 4, borderBottomColor: theme.cta }}>
                  <Image source={serviceImage(s.slug)} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: 200 }} />
                  <View style={{ padding: 22, gap: 8 }}>
                    <T variant="h3" style={{ color: ink }}>{tr.name(s)}</T>
                    <T variant="bodyS" muted numberOfLines={3}>{tr.pick(s.descriptionEn, s.descriptionEs)}</T>
                  </View>
                </Pressable>
              ))}
            </View>
            {others.length ? (
              <View style={{ gap: 12 }}>
                <T variant="bodyS" muted>{c.also}</T>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {others.map((s) => (
                    <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 38, borderRadius: 999, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: theme.border }}>
                      <Icon name={serviceIcon(s.slug)} size={14} color={ink} />
                      <T variant="bodyS">{tr.name(s)}</T>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        </View>

        {/* How it works */}
        <View onLayout={mark("how")} style={{ backgroundColor: theme.primary }}>
          <View style={[column, { gap: 32, paddingVertical: wide ? 80 : 48 }]}>
            {heading(c.howTag, c.howTitle, true)}
            <View style={{ flexDirection: wide ? "row" : "column", gap: 24 }}>
              {c.steps.map(([title, text], i) => (
                <View key={title} style={{ flex: wide ? 1 : undefined, gap: 14, padding: 28, borderRadius: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.22)" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <T variant="display" style={{ color: theme.cta }}>0{i + 1}</T>
                    <Icon name={STEP_ICONS[i]!} size={32} color="#FFFFFF" />
                  </View>
                  <T variant="h3" style={{ color: "#FFFFFF" }}>{title}</T>
                  <T variant="bodyM" style={{ color: theme.onPrimaryMuted }}>{text}</T>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Plans */}
        <View onLayout={mark("plans")} style={[column, { gap: 32, paddingVertical: wide ? 80 : 48 }]}>
          {heading(c.plansTag, c.plansTitle)}
          <View style={{ flexDirection: wide ? "row" : "column", gap: 24 }}>
            {c.planList.map((p, i) => {
              const middle = i === 1;
              return (
                <View key={p.name} style={{ flex: wide ? 1 : undefined, borderRadius: 6, padding: 28, gap: 14, backgroundColor: middle ? theme.primary : "#FFFFFF", borderWidth: 1, borderColor: middle ? theme.primary : theme.border, borderTopWidth: 4, borderTopColor: theme.cta }}>
                  <T variant="h2" style={{ color: middle ? "#FFFFFF" : ink }}>{p.name}</T>
                  <T variant="bodyM" style={{ color: middle ? theme.onPrimaryMuted : theme.textMuted }}>{p.text}</T>
                  <View style={{ gap: 4, flexGrow: 1 }}>
                    <T variant="caption" style={{ color: theme.cta, fontWeight: "700" }}>{c.best}</T>
                    <T variant="bodyS" style={{ color: middle ? "#FFFFFF" : theme.text }}>{p.best}</T>
                  </View>
                  {button(c.consult, () => void Linking.openURL(CONSULT), middle ? "gold" : "outline")}
                </View>
              );
            })}
          </View>
        </View>

        {/* Call to action and footer */}
        <View style={{ backgroundColor: "#F5F6FA" }}>
          <View style={[column, { paddingVertical: 56, flexDirection: wide ? "row" : "column", alignItems: wide ? "center" : "flex-start", justifyContent: "space-between", gap: 20 }]}>
            <View style={{ gap: 6 }}>
              <T variant="h1" style={{ color: ink }}>{c.ready}</T>
              <T variant="bodyL" style={{ color: theme.textMuted }}>{c.talk}</T>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {button(c.book, onStart, "gold")}
              {button(PHONE, call, "outline", "call-outline")}
            </View>
          </View>
        </View>
        <View style={{ backgroundColor: theme.primary }}>
          <View style={[column, { paddingVertical: 24, flexDirection: wide ? "row" : "column", justifyContent: "space-between", gap: 8 }]}>
            <T variant="bodyS" style={{ color: theme.onPrimaryMuted }}>© {new Date().getFullYear()} {c.rights}</T>
            <T variant="bodyS" style={{ color: theme.onPrimaryMuted }}>{PHONE} · {SITE}</T>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
