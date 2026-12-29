import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Image, Linking, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { Icon, T, useTheme, type IconName } from "@petals/mobile";
import { useCatalog } from "../hooks/useCatalog";
import { useT } from "../lib/i18n";
import { fleetKit, fleetRow, fleetVans, logo, serviceImage, siteFloral, siteRoom, siteTeam } from "../lib/images";
import { serviceIcon } from "../lib/serviceIcon";
import { beforeAfterJobs } from "../lib/beforeAfter";
import { BeforeAfter } from "./BeforeAfter";
import { BookingPopup } from "./BookingPopup";
import { CustomerRemarks } from "./CustomerRemarks";
import { Dots } from "./Dots";
import { HeroSlides } from "./HeroSlides";
import { HeroVideo } from "./HeroVideo";
import { useWide } from "./site";
import { RatingBadges } from "./Trust";

const PHONE = "408-883-8003";
const CALL = "tel:+14088838003";
const SITE = "www.petalsre.com";
const ADDRESS_STREET = "446 Reynolds Circle";
const ADDRESS_CITY = "San Jose, CA 95112";
const MAP = "https://www.google.com/maps/search/?api=1&query=446+Reynolds+Circle+San+Jose+CA+95112";
/** The consultation form on the company website. */

// Wording taken or shortened from petalsre.com. Don't add ratings, counts or prices that aren't real.
const COPY = {
  en: {
    services: "Services",
    plans: "Plans",
    how: "How it works",
    about: "About",
    soon: "SOON",
    readMore: "Read more",
    showAll: "Show all services",
    showLess: "Show fewer",
    teamTag: "Our staff",
    teamTitle: "People you can trust in your home",
    teamText: "Our cleaners arrive in Petals uniform, and every one of them is checked before their first job.",
    teamPoints: [
      ["shield-checkmark-outline", "ID-checked cleaners", "We check each cleaner's ID and right to work before their first job."],
      ["shirt-outline", "In Petals uniform", "You know who is at your door, and that they are ours."],
      ["camera-outline", "Before and after photos", "You can see the work that was done on every visit."],
    ] as readonly (readonly [IconName, string, string])[],
    fleetTag: "Our fleet",
    fleetTitle: "Equipped vans, tracked to your door",
    fleetText: "Our teams arrive with the tools and supplies for the job, and you can follow your cleaner on the way.",
    fleetPoints: ["Supplies and equipment on board", "Live arrival tracking", "On time, with the right kit"],
    statServices: "Services",
    statPlans: "Care plans",
    statLanguages: "Languages",
    statPromises: "Promises on every booking",
    baTag: "See the difference",
    baTitle: "Before and after, in one move",
    baText: "Slide across the photo: left shows how it started, right shows the clean result.",
    baBefore: "Before",
    baAfter: "After",
    resultsTag: "Fresh results",
    resultsTitle: "Spaces we have cared for",
    resultsText: "A look at the kind of work we do, from everyday homes to offices and move-outs.",
    contactTag: "Get in touch",
    contactTitle: "Feel free to contact us for any kind of query",
    phoneLabel: "Phone number",
    officeLabel: "Office address",
    hoursLabel: "Contact hours",
    consultLabel: "Consultation",
    consultText: "Tell us about your home or business",
    weAre: "We are",
    workTitle: "Our work",
    weAreText: "Meticulous, reliable and exceptional cleaning for homes, estates and businesses.",
    quick: "Quick links",
    official: "Official info",
    menu: [["top", "Welcome"], ["about", "Our Story"], ["services", "Care Services"], ["plans", "Petal Plans"], ["team", "Our Staff"], ["fleet", "Our Fleet"], ["gallery", "Fresh Results"], ["journal", "Journal", true], ["hello", "Say Hello"]] as readonly (readonly [string, string, boolean?])[],
    nav: [["Welcome", "top"], ["About", "", [["Our Story", "about"], ["Our Staff", "team"], ["Our Fleet", "fleet"]]], ["Services", "", [["Care Services", "services"], ["Petal Plans", "plans"], ["Fresh Results", "gallery"]]], ["Journal", "journal", true], ["Contact", "contact"]] as readonly NavItem[],
    book: "Book now",
    bookTitle: "Book your cleaning",
    bookLead: "Choose how you would like to book. You stay on this page until you decide.",
    bookOnline: "Book online",
    bookOnlineText: "Pick your service and time, and see the price before you confirm.",
    bookContinue: "Continue to booking",
    bookConsultText: "Tell us about your home or business and we will plan it with you.",
    bookCallText: "Speak to our team during contact hours, 8 AM – 7 PM.",
    close: "Close",
    signIn: "Sign in",
    callHelp: "Call for help",
    question: "Have a question?",
    contact: "Contact us",
    hours: "Contact hours",
    visit: "Visit our website",
    tagline: "Estate and commercial care services",
    title: "A higher standard of",
    titleAccent: "home care.",
    lead: "Meticulous, reliable and exceptional cleaning for homes, estates and businesses.",
    explore: "Explore our services",
    aboutTag: "About Petals",
    aboutTitle: "Why choose our care?",
    aboutText: "Every visit is done by an ID-checked cleaner, and you see the price before you confirm.",
    badgeServices: "Services",
    badgePlans: "Care plans",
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
    pictures: "Some pictures are illustrations.",
  },
  es: {
    services: "Servicios",
    plans: "Planes",
    how: "Cómo funciona",
    about: "Nosotros",
    soon: "PRONTO",
    readMore: "Ver más",
    showAll: "Ver todos los servicios",
    showLess: "Ver menos",
    teamTag: "Nuestro personal",
    teamTitle: "Personas de confianza en tu hogar",
    teamText: "Nuestro personal llega con uniforme de Petals, y cada persona es verificada antes de su primer trabajo.",
    teamPoints: [
      ["shield-checkmark-outline", "Personal con identidad verificada", "Verificamos la identidad y el permiso de trabajo antes del primer servicio."],
      ["shirt-outline", "Con uniforme de Petals", "Sabes quién está en tu puerta y que es de los nuestros."],
      ["camera-outline", "Fotos de antes y después", "Puedes ver el trabajo realizado en cada visita."],
    ] as readonly (readonly [IconName, string, string])[],
    fleetTag: "Nuestra flota",
    fleetTitle: "Vehículos equipados, con seguimiento hasta tu puerta",
    fleetText: "Nuestros equipos llegan con las herramientas y productos del trabajo, y puedes seguir a tu profesional en camino.",
    fleetPoints: ["Productos y equipo a bordo", "Seguimiento de llegada en vivo", "Puntuales y con el equipo correcto"],
    statServices: "Servicios",
    statPlans: "Planes de cuidado",
    statLanguages: "Idiomas",
    statPromises: "Promesas en cada reserva",
    baTag: "Mira la diferencia",
    baTitle: "Antes y después, de un vistazo",
    baText: "Desliza sobre la foto: a la izquierda ves cómo estaba, a la derecha el resultado limpio.",
    baBefore: "Antes",
    baAfter: "Después",
    resultsTag: "Resultados",
    resultsTitle: "Espacios que hemos cuidado",
    resultsText: "Un vistazo al tipo de trabajo que hacemos, desde hogares hasta oficinas y mudanzas.",
    contactTag: "Contáctanos",
    contactTitle: "Escríbenos para cualquier consulta",
    phoneLabel: "Teléfono",
    officeLabel: "Dirección de la oficina",
    hoursLabel: "Horario de contacto",
    consultLabel: "Consulta",
    consultText: "Cuéntanos sobre tu hogar o negocio",
    weAre: "¡Somos",
    workTitle: "Nuestro trabajo",
    weAreText: "Limpieza meticulosa, confiable y excepcional para hogares, fincas y empresas.",
    quick: "Enlaces rápidos",
    official: "Información oficial",
    menu: [["top", "Bienvenida"], ["about", "Nuestra historia"], ["services", "Servicios de cuidado"], ["plans", "Planes Petals"], ["team", "Personal"], ["fleet", "Flota"], ["gallery", "Resultados"], ["journal", "Diario", true], ["hello", "Escríbenos"]] as readonly (readonly [string, string, boolean?])[],
    nav: [["Inicio", "top"], ["Nosotros", "", [["Nuestra historia", "about"], ["Personal", "team"], ["Flota", "fleet"]]], ["Servicios", "", [["Servicios de cuidado", "services"], ["Planes Petals", "plans"], ["Resultados", "gallery"]]], ["Diario", "journal", true], ["Contacto", "contact"]] as readonly NavItem[],
    book: "Reservar",
    bookTitle: "Reserva tu limpieza",
    bookLead: "Elige cómo quieres reservar. Te quedas en esta página hasta que decidas.",
    bookOnline: "Reservar en línea",
    bookOnlineText: "Elige tu servicio y horario, y ve el precio antes de confirmar.",
    bookContinue: "Continuar con la reserva",
    bookConsultText: "Cuéntanos sobre tu hogar o negocio y lo planeamos contigo.",
    bookCallText: "Habla con nuestro equipo en horario de contacto, 8 AM – 7 PM.",
    close: "Cerrar",
    signIn: "Entrar",
    callHelp: "Llama para ayuda",
    question: "¿Tienes preguntas?",
    contact: "Contáctanos",
    hours: "Horario de contacto",
    visit: "Visita nuestro sitio",
    tagline: "Servicios de cuidado para fincas y empresas",
    title: "Un nivel superior de",
    titleAccent: "cuidado del hogar.",
    lead: "Limpieza meticulosa, confiable y excepcional para hogares, fincas y empresas.",
    explore: "Ver nuestros servicios",
    aboutTag: "Sobre Petals",
    aboutTitle: "¿Por qué elegir nuestro cuidado?",
    aboutText: "Cada visita la hace un profesional con identidad verificada, y ves el precio antes de confirmar.",
    badgeServices: "Servicios",
    badgePlans: "Planes de cuidado",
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
    pictures: "Algunas imágenes son ilustraciones.",
  },
} as const;

/** A number that counts up from 0 when the page opens. */
function CountUp({ to, style }: { to: number; style: object }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / 1400);
      setN(Math.round(to * (1 - Math.pow(1 - t, 3))));
      if (t >= 1) clearInterval(id);
    }, 40);
    return () => clearInterval(id);
  }, [to]);
  return <T variant="display" style={style}>{n}</T>;
}

type NavItem = readonly [string, string, (boolean | (readonly (readonly [string, string])[]))?];

/** Our own pictures, for services that have no photo of their own yet. */
const FALLBACK_PHOTOS = [siteRoom, siteTeam, siteFloral];

const PHOTOGRAPHED = ["home-cleaning", "deep-cleaning", "sofa-carpet", "ac-cleaning", "move-in-out", "office-cleaning"];
const STEP_ICONS: IconName[] = ["sparkles-outline", "calendar-outline", "home-outline"];
/** site-team.jpg is 1600 x 800. */
const teamRatio = 2;

/**
 * The public front page of the website, in a classic cleaning-company layout: an info strip,
 * a menu bar, a split hero, then about, services, steps, plans and a footer.
 * `onStart` goes to sign-in, which leads into booking.
 */
export function Landing({ onStart: goBooking }: { onStart: () => void }) {
  const theme = useTheme();
  const tr = useT();
  const c = COPY[tr.locale === "es" ? "es" : "en"];
  const wide = useWide();
  const { catalog } = useCatalog();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  /** Scrolled past the top: the big info header slides away and only the menu bar stays. */
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  /** "Book now" opens a pop-up on this same page instead of leaving it. */
  const [bookOpen, setBookOpen] = useState(false);
  const [popupMode, setPopupMode] = useState<"menu" | "consult">("menu");
  const [jobIndex, setJobIndex] = useState(0);
  const job = beforeAfterJobs[jobIndex];
  const onStart = () => { setPopupMode("menu"); setBookOpen(true); };
  const openConsult = () => { setPopupMode("consult"); setBookOpen(true); };
  const sections = useRef<Record<string, ComponentRef<typeof View> | null>>({});
  const mark = (key: string) => (node: ComponentRef<typeof View> | null) => {
    sections.current[key] = node;
  };
  /** Measures at click time: sections move when the catalog loads or "Show all services" opens. */
  const go = (key: string) => {
    const target = sections.current[key];
    const top = sections.current.top; // the first section, so its position is the start of the page
    if (!target || !top) return;
    top.measureInWindow((_x, startY) => target.measureInWindow((_tx, y) => scroll.current?.scrollTo({ y: y - startY, animated: true })));
  };
  const call = () => void Linking.openURL(CALL);

  const services = catalog?.services ?? [];
  const featured = PHOTOGRAPHED.flatMap((slug) => services.filter((s) => s.slug === slug));
  const others = services.filter((s) => !PHOTOGRAPHED.includes(s.slug));
  const column = { width: "100%", maxWidth: 1160, alignSelf: "center", paddingHorizontal: 20 } as const;
  const ink = theme.primary;

  const button = (label: string, onPress: () => void, tone: "gold" | "navy" | "outline" | "light" = "gold", icon?: IconName, font?: "roboto") => {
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
        <T variant="button" style={[{ color: look.fg }, font ? { fontFamily: font } : null]}>{label}</T>
        {icon ? <Icon name={icon} size={18} color={look.fg} /> : null}
      </Pressable>
    );
  };

  /** A small gold label, a big left-aligned heading. */
  const heading = (tag: string, title: string, light?: boolean, center?: boolean) => (
    <View style={{ gap: 10, maxWidth: 620, alignSelf: center ? "center" : "flex-start", alignItems: center ? "center" : "flex-start" }}>
      <T variant="bodyM" style={{ color: theme.cta, fontWeight: "500" }}>— {tag} —</T>
      <T variant="h1" style={{ color: light ? "#FFFFFF" : ink, fontSize: wide ? 38 : 30, lineHeight: wide ? 48 : 38, textAlign: center ? "center" : "left" }}>{title}</T>
    </View>
  );

  const info = (icon: IconName, small: string, big: string, onPress?: () => void) => (
    <Pressable accessibilityRole={onPress ? "link" : undefined} disabled={!onPress} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Icon name={icon} size={34} color={theme.cta} />
      <View>
        <T variant="caption" muted>{small}</T>
        <T variant="bodyM" style={{ color: ink, fontWeight: "700", fontSize: 18, fontFamily: "heading" }}>{big}</T>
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
        <View style={[{ borderBottomWidth: scrolled ? 0 : 1, borderBottomColor: theme.border, overflow: "hidden", height: scrolled ? 0 : 109, opacity: scrolled ? 0 : 1 }, { transitionProperty: "height, opacity", transitionDuration: "250ms" } as object]}>
          <View style={[column, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 108 }]}>
            <Image source={logo} resizeMode="contain" accessibilityLabel="Petals" style={{ width: 230, height: 80 }} />
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {[
                info("chatbubbles-outline", c.question, c.contact, () => openConsult()),
                info("call-outline", c.callHelp, PHONE, call),
                info("time-outline", c.hours, "8 AM – 7 PM"),
                info("location-outline", ADDRESS_STREET, ADDRESS_CITY, () => void Linking.openURL(MAP)),
              ].map((block, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "center" }}>
                  {i ? <View style={{ width: 0, height: 44, marginHorizontal: 16, borderLeftWidth: 1.5, borderLeftColor: theme.border, borderStyle: "dashed" }} /> : null}
                  {block}
                </View>
              ))}
            </View>
          </View>
        </View>
      ) : null}

      <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: "#FFFFFF", zIndex: 40 }}>
        <View style={[column, { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 64 }]}>
          {!wide ? <Image source={logo} resizeMode="contain" accessibilityLabel="Petals" style={{ width: 170, height: 58 }} /> : null}
          {/* Wide screens: the big header carries the logo; once it hides on scroll, the menu bar takes over. */}
          {wide && scrolled ? (
            <Pressable accessibilityRole="link" accessibilityLabel="Petals" onPress={() => go("top")}>
              <Image source={logo} resizeMode="contain" style={{ width: 140, height: 49 }} />
            </Pressable>
          ) : null}
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
            {wide
              ? c.nav.map(([label, key, extra]) => {
                  const kids = Array.isArray(extra) ? extra : null;
                  const soon = extra === true;
                  const isOpen = open === label;
                  return (
                    <View
                      key={label}
                      onMouseEnter={() => kids && setOpen(label)}
                      onMouseLeave={() => setOpen(null)}
                      style={{ position: "relative", zIndex: isOpen ? 30 : 1 }}
                    >
                      <Pressable
                        accessibilityRole={kids ? "button" : "link"}
                        accessibilityState={{ disabled: soon, expanded: kids ? isOpen : undefined }}
                        disabled={soon}
                        onPress={() => (kids ? setOpen(isOpen ? null : label) : go(key))}
                        style={{ minHeight: 64, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 18, borderBottomWidth: 3, borderBottomColor: key === "top" ? theme.cta : "transparent", opacity: soon ? 0.55 : 1 }}
                      >
                        <T variant="bodyM" style={{ color: ink, fontWeight: "600", fontSize: 15, fontFamily: "heading" }}>{label}</T>
                        {kids ? <Icon name={isOpen ? "chevron-up" : "chevron-down"} size={14} color={theme.cta} /> : null}
                        {soon ? <T variant="caption" style={{ color: theme.cta, fontWeight: "700", fontSize: 9 }}>{c.soon}</T> : null}
                      </Pressable>
                      {kids && isOpen ? (
                        <View style={{ position: "absolute", top: 64, left: 0, minWidth: 220, paddingVertical: 10, backgroundColor: "#FFFFFF", borderTopWidth: 3, borderTopColor: theme.cta, shadowColor: "#0B1F5B", shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 14 } }}>
                          {kids.map(([kl, kk]) => (
                            <Pressable key={kk} accessibilityRole="link" onPress={() => { setOpen(null); go(kk); }} style={{ paddingHorizontal: 22, paddingVertical: 12 }}>
                              <T variant="bodyM" style={{ color: ink, fontWeight: "500", fontSize: 14, fontFamily: "heading" }}>{kl}</T>
                            </Pressable>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              : null}
            {wide ? (
              <>
                <View style={{ width: 1, height: 24, backgroundColor: theme.border }} />
                <Pressable accessibilityRole="button" accessibilityLabel={c.services} onPress={() => go("services")} style={{ minHeight: 44, minWidth: 32, justifyContent: "center" }}>
                  <Icon name="search" size={18} color={ink} />
                </Pressable>
              </>
            ) : null}
          </View>
          {language}
          {wide ? button(tr.pick("Track your service", "Sigue tu servicio"), () => router.push("/track"), "outline") : null}
          {button(wide ? c.book : c.signIn, wide ? onStart : goBooking, "gold")}
        </View>
      </View>

      <BookingPopup initialMode={popupMode} visible={bookOpen} onClose={() => setBookOpen(false)} lang={tr.locale === "es" ? "es" : "en"} phone={PHONE} call={call} />

      <ScrollView
        ref={scroll}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          setScrolled((was) => (was ? y > 20 : y > 120));
        }}
      >
        {/* Hero: words on the left, a big photo on the right. */}
        <View ref={mark("top")} style={{ backgroundColor: "#F5F6FA", overflow: "hidden" }}>
          <View style={[column, { minHeight: heroHeight, justifyContent: "center", paddingVertical: wide ? 40 : 36 }]}>
            {wide ? (
              <T aria-hidden style={{ position: "absolute", left: 10, bottom: -40, fontSize: 280, lineHeight: 300, fontFamily: "Poppins_800ExtraBold", color: "#EAECF3" }}>Petals</T>
            ) : null}
            <View style={{ gap: 18, width: wide ? "48%" : "100%" }}>
              <T variant="bodyL" style={{ color: ink, fontFamily: "roboto", fontWeight: "700", fontSize: 20, lineHeight: 25 }}>{c.tagline}</T>
              <T variant="display" style={{ color: ink, fontWeight: "400", fontSize: wide ? 58 : 36, lineHeight: wide ? 70 : 44 }}>
                {c.title} <T variant="display" style={{ color: theme.cta, fontWeight: "700", fontSize: wide ? 58 : 36, lineHeight: wide ? 70 : 44 }}>{c.titleAccent}</T>
              </T>
              <T variant="bodyL" style={{ color: theme.textMuted, maxWidth: 440, fontFamily: "roboto" }}>{c.lead}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 6 }}>
                {button(c.book, onStart, "gold", "calendar-outline", "roboto")}
                {button(c.explore, () => go("services"), "navy", "arrow-forward", "roboto")}
              </View>
            </View>
          </View>
          {wide ? (
            <>
            <View style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: "46%", overflow: "hidden" }}>
              <HeroSlides photo={<Image source={siteTeam} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: "absolute", top: 0, bottom: 0, right: 0, height: heroHeight, width: heroHeight * teamRatio }} />} />
            </View>
            <HeroVideo />
            </>
          ) : (
            <View style={{ width: "100%", height: 260 }}>
              <HeroSlides photo={<Image source={siteTeam} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: 260 }} />} />
            </View>
          )}
        </View>

        {/* About: words and a tick list, a photo collage with a round badge and a stat card. */}
        <View ref={mark("about")} style={[column, { paddingVertical: wide ? 80 : 48, flexDirection: wide ? "row" : "column", alignItems: "center", gap: 48 }]}>
          <View style={{ flex: wide ? 1 : undefined, gap: 20 }}>
            {heading(c.aboutTag, c.aboutTitle)}
            <T variant="bodyL" style={{ color: theme.textMuted }}>{c.aboutText}</T>
            <View style={{ gap: 12, marginTop: 4 }}>
              {(["trust.id.title", "trust.photos.title", "trust.live.title", "trust.price.title"] as const).map((key) => (
                <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <FontAwesome name="check" size={17} color={theme.cta} />
                  <T variant="bodyM" style={{ color: ink, fontWeight: "500" }}>{tr.t(key)}</T>
                </View>
              ))}
            </View>
            <RatingBadges />
          </View>
          <View style={{ flex: wide ? 1 : undefined, width: "100%", height: wide ? 440 : 300 }}>
            <Image source={siteRoom} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: "absolute", left: wide ? 50 : 0, top: 20, width: wide ? "62%" : "70%", height: wide ? 340 : 220, borderWidth: 10, borderColor: "#FFFFFF" }} />
            <View style={{ position: "absolute", right: 0, bottom: wide ? 30 : 10, width: wide ? "46%" : "50%", height: wide ? 330 : 200, overflow: "hidden" }}>
              <Image source={serviceImage("deep-cleaning")} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: "100%" }} />
              <View style={{ position: "absolute", inset: 0, backgroundColor: "rgba(11,31,91,0.38)" }} />
            </View>
            <View style={{ position: "absolute", left: 0, top: 0, width: wide ? 124 : 96, height: wide ? 124 : 96, borderRadius: 999, backgroundColor: theme.primary, borderWidth: 8, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
              <T variant="h2" style={{ color: "#FFFFFF" }}>{services.length || 24}</T>
              <T variant="caption" style={{ color: theme.cta, fontWeight: "700" }}>{c.badgeServices}</T>
            </View>
            <View style={{ position: "absolute", left: wide ? 20 : 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 12, padding: 14, paddingRight: 20, borderRadius: 8, backgroundColor: "#FFFFFF", shadowColor: "#0B1F5B", shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } }}>
              <View style={{ width: 52, height: 52, borderRadius: 8, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
                <Icon name="ribbon-outline" size={28} color="#FFFFFF" />
              </View>
              <View>
                <T variant="h2" style={{ color: ink }}>3</T>
                <T variant="bodyS" style={{ color: ink, fontWeight: "700" }}>{c.badgePlans}</T>
              </View>
            </View>
          </View>
        </View>

        {/* Counters: only facts about Petals that are true (the catalog, the plans, the two languages, the four promises) */}
        <View style={{ backgroundColor: "#07102E", overflow: "hidden" }}>
          <Dots />
          <View style={[column, { paddingVertical: 48, flexDirection: "row", flexWrap: "wrap", rowGap: 28 }]}>
            {([
              ["apps-outline", services.length || 24, c.statServices],
              ["ribbon-outline", 3, c.statPlans],
              ["language-outline", 2, c.statLanguages],
              ["shield-checkmark-outline", 4, c.statPromises],
            ] as const).map(([icon, n, label]) => (
              <View key={label} style={{ width: wide ? "25%" : "50%", flexDirection: "row", alignItems: "center", gap: 14 }}>
                <Icon name={icon} size={wide ? 52 : 38} color={theme.cta} />
                <View style={{ flexShrink: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
                    <CountUp to={n} style={{ color: "#FFFFFF", fontSize: wide ? 38 : 28, lineHeight: wide ? 44 : 34 }} />
                    <T variant="h3" style={{ color: theme.cta }}>+</T>
                  </View>
                  <T variant="bodyM" style={{ color: "#FFFFFF", fontWeight: "700" }}>{label}</T>
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* Services */}
        <View ref={mark("services")} style={{ backgroundColor: "#F5F6FA" }}>
          <View style={[column, { gap: 32, paddingVertical: wide ? 80 : 48 }]}>
            {heading(c.servicesTag, c.servicesTitle, false, true)}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 24 }}>
              {(showAll ? [...featured, ...others] : featured).map((s, i) => {
                const hot = hover === s.id;
                const photo = serviceImage(s.slug) ?? FALLBACK_PHOTOS[i % FALLBACK_PHOTOS.length];
                return (
                  <Pressable
                    key={s.id}
                    accessibilityRole="button"
                    onPress={onStart}
                    onHoverIn={() => setHover(s.id)}
                    onHoverOut={() => setHover((h) => (h === s.id ? null : h))}
                    onFocus={() => setHover(s.id)}
                    onBlur={() => setHover((h) => (h === s.id ? null : h))}
                    style={{ width: wide ? "31.5%" : "100%", minHeight: 340, overflow: "hidden", backgroundColor: hot ? "#FFFFFF" : "#E3E8F1", borderBottomWidth: 4, borderBottomColor: hot ? theme.cta : "transparent", ...(hot ? { shadowColor: "#0B1F5B", shadowOpacity: 0.2, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } } : null) }}
                  >
                    {hot ? <Image source={photo} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: 150 }} /> : null}
                    <View style={{ padding: 24, paddingTop: hot ? 0 : 24, gap: 10 }}>
                      <View style={{ width: 64, height: 64, borderRadius: 999, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", marginTop: hot ? -32 : 0, borderWidth: hot ? 4 : 0, borderColor: theme.primary, shadowColor: "#0B1F5B", shadowOpacity: 0.12, shadowRadius: 12 }}>
                        <Icon name={serviceIcon(s.slug)} size={28} color={theme.primary} />
                      </View>
                      <T variant="h3" style={{ color: ink }}>{tr.name(s)}</T>
                      <View style={{ width: 30, height: 2, backgroundColor: theme.cta }} />
                      <T variant="bodyS" muted numberOfLines={3}>{tr.pick(s.descriptionEn, s.descriptionEs)}</T>
                      <View style={{ alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 18, minHeight: 36, justifyContent: "center", backgroundColor: theme.primary }}>
                        <T variant="caption" style={{ color: "#FFFFFF", fontWeight: "700" }}>{c.readMore}</T>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {others.length ? (
              <View style={{ alignItems: "center" }}>
                {button(showAll ? c.showLess : c.showAll, () => setShowAll((v) => !v), "outline")}
              </View>
            ) : null}
          </View>
        </View>

        {/* How it works */}
        <View ref={mark("how")} style={{ backgroundColor: theme.primary }}>
          <Dots />
          <View style={[column, { gap: 32, paddingVertical: wide ? 80 : 48 }]}>
            {heading(c.howTag, c.howTitle, true, true)}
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
        <View ref={mark("plans")} style={[column, { gap: 32, paddingVertical: wide ? 80 : 48 }]}>
          {heading(c.plansTag, c.plansTitle, false, true)}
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
                  {button(c.consult, () => openConsult(), middle ? "gold" : "outline")}
                </View>
              );
            })}
          </View>
        </View>

        {/* Staff */}
        <View ref={mark("team")} style={{ backgroundColor: "#F5F6FA" }}>
          <View style={[column, { paddingVertical: wide ? 80 : 48, flexDirection: wide ? "row" : "column", alignItems: "center", gap: 48 }]}>
            <View style={{ flex: wide ? 1 : undefined, width: "100%", height: wide ? 400 : 240, overflow: "hidden", borderBottomWidth: 4, borderBottomColor: theme.cta }}>
              <Image source={siteTeam} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: "absolute", right: 0, top: 0, height: wide ? 400 : 240, width: (wide ? 400 : 240) * teamRatio }} />
            </View>
            <View style={{ flex: wide ? 1 : undefined, gap: 18 }}>
              {heading(c.teamTag, c.teamTitle)}
              <T variant="bodyL" style={{ color: theme.textMuted }}>{c.teamText}</T>
              {c.teamPoints.map(([icon, title, text]) => (
                <View key={title} style={{ flexDirection: "row", gap: 14, alignItems: "flex-start" }}>
                  <View style={{ width: 46, height: 46, borderRadius: 8, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
                    <Icon name={icon} size={24} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T variant="bodyM" style={{ color: ink, fontWeight: "700" }}>{title}</T>
                    <T variant="bodyS" muted>{text}</T>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Fleet */}
        <View ref={mark("fleet")}>
          <View style={[column, { paddingVertical: wide ? 80 : 48, flexDirection: wide ? "row" : "column", alignItems: "center", gap: 48 }]}>
            <View style={{ flex: wide ? 1 : undefined, gap: 18 }}>
              {heading(c.fleetTag, c.fleetTitle)}
              <T variant="bodyL" style={{ color: theme.textMuted }}>{c.fleetText}</T>
              {c.fleetPoints.map((p) => (
                <View key={p} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <FontAwesome name="check" size={17} color={theme.cta} />
                  <T variant="bodyM" style={{ color: ink, fontWeight: "500" }}>{p}</T>
                </View>
              ))}
            </View>
            <View style={{ flex: wide ? 1 : undefined, width: "100%", gap: 16 }}>
              <Image source={fleetVans} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: wide ? 250 : 200, borderBottomWidth: 4, borderBottomColor: theme.cta }} />
              <View style={{ flexDirection: "row", gap: 16 }}>
                <Image source={fleetRow} resizeMode="cover" accessibilityIgnoresInvertColors style={{ flex: 1, height: wide ? 170 : 130 }} />
                <Image source={fleetKit} resizeMode="cover" accessibilityIgnoresInvertColors style={{ flex: 1, height: wide ? 170 : 130 }} />
              </View>
            </View>
          </View>
        </View>

        {/* Before and after portfolio: only shown once real jobs are listed in lib/beforeAfter.ts */}
        {job ? (
          <View style={[column, { paddingBottom: wide ? 80 : 48, gap: 28 }]}>
            {heading(c.baTag, c.baTitle, false, true)}
            <T variant="bodyL" style={{ color: theme.textMuted, textAlign: "center", alignSelf: "center", maxWidth: 560 }}>{c.baText}</T>
            <View style={{ width: "100%", maxWidth: 900, alignSelf: "center" }}>
              <BeforeAfter key={jobIndex} before={job.before} after={job.after} height={wide ? 520 : 300} labels={{ before: c.baBefore, after: c.baAfter }} />
            </View>
            {beforeAfterJobs.length > 1 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
                {beforeAfterJobs.map((j, i) => (
                  <Pressable key={j.title} accessibilityRole="button" accessibilityState={{ selected: i === jobIndex }} onPress={() => setJobIndex(i)} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 20, borderRadius: 999, borderWidth: 1.5, borderColor: theme.primary, backgroundColor: i === jobIndex ? theme.primary : "transparent" }}>
                    <T variant="bodyM" style={{ color: i === jobIndex ? "#FFFFFF" : ink, fontWeight: "600" }}>{tr.pick(j.title, j.titleEs)}</T>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Fresh results: a dark band with a strip of photos */}
        <View ref={mark("gallery")} style={{ backgroundColor: "#0A1640" }}>
          <Dots />
          <View style={[column, { paddingVertical: wide ? 80 : 48, gap: 36 }]}>
            <View style={{ flexDirection: wide ? "row" : "column", justifyContent: "space-between", alignItems: wide ? "flex-end" : "flex-start", gap: 16 }}>
              {heading(c.resultsTag, c.resultsTitle, true)}
              <T variant="bodyL" style={{ color: theme.onPrimaryMuted, maxWidth: 420 }}>{c.resultsText}</T>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
              {featured.slice(0, 4).map((s) => (
                <View key={s.id} style={{ width: wide ? "23.5%" : "100%" }}>
                  <Image source={serviceImage(s.slug)} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: wide ? 280 : 200 }} />
                  <View style={{ backgroundColor: "#FFFFFF", padding: 14, borderBottomWidth: 4, borderBottomColor: theme.cta }}>
                    <T variant="bodyM" style={{ color: ink, fontWeight: "700" }}>{tr.name(s)}</T>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Google rating and customer remarks, both entered in the admin panel */}
        <CustomerRemarks es={tr.locale === "es"} wide={wide} />

        {/* Contact */}
        <View ref={mark("contact")} style={{ backgroundColor: "#F5F6FA" }}>
          <View style={[column, { paddingVertical: wide ? 80 : 48, gap: 32 }]}>
            {heading(c.contactTag, c.contactTitle, false, true)}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
              {([
                ["call-outline", c.phoneLabel, PHONE, call],
                ["location-outline", c.officeLabel, `${ADDRESS_STREET}, ${ADDRESS_CITY}`, () => void Linking.openURL(MAP)],
                ["time-outline", c.hoursLabel, "8 AM – 7 PM", undefined],
                ["chatbubbles-outline", c.consultLabel, c.consultText, () => openConsult()],
              ] as const).map(([icon, label, value, press]) => (
                <Pressable key={label} accessibilityRole={press ? "link" : undefined} disabled={!press} onPress={press} style={{ width: wide ? "23.5%" : "100%", backgroundColor: "#FFFFFF", padding: 24, gap: 12, borderBottomWidth: 4, borderBottomColor: theme.cta, alignItems: "center" }}>
                  <View style={{ width: 60, height: 60, borderRadius: 999, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
                    <Icon name={icon} size={28} color="#FFFFFF" />
                  </View>
                  <T variant="bodyS" muted>{label}</T>
                  <T variant="bodyM" style={{ color: ink, fontWeight: "700", textAlign: "center" }}>{value}</T>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
              {button(c.book, onStart, "gold", "calendar-outline")}
              {button(c.consult, () => openConsult(), "outline")}
            </View>
          </View>
        </View>

        {/* Footer: round logo badge on the top edge, four columns, copyright bar */}
        <View style={{ backgroundColor: "#07102E", marginTop: 60 }}>
          <Dots />
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", zIndex: 2 }}>
            <View style={{ marginTop: -92, width: 184, height: 184, borderRadius: 999, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 16 }}>
              <Image source={logo} resizeMode="contain" accessibilityLabel="Petals" style={{ width: 160, height: 70 }} />
            </View>
          </View>
          <View style={[column, { paddingTop: 124, paddingBottom: 56, flexDirection: wide ? "row" : "column", gap: 40 }]}>
            <View style={{ flex: 1, gap: 14 }}>
              <T variant="h3" style={{ color: "#FFFFFF" }}>{c.weAre} <T variant="h3" style={{ color: theme.cta }}>Petals!</T></T>
              <T variant="bodyM" style={{ color: theme.onPrimaryMuted, lineHeight: 26 }}>{c.weAreText}</T>
              <T variant="bodyM" style={{ color: "#FFFFFF", fontWeight: "700", marginTop: 8 }}>{c.hoursLabel}:</T>
              <T variant="bodyS" style={{ color: theme.onPrimaryMuted }}>8 AM – 7 PM</T>
            </View>
            <View style={{ flex: 1, gap: 12 }}>
              <T variant="h3" style={{ color: "#FFFFFF" }}>{c.quick}</T>
              {([["about", c.about], ["services", c.services], ["plans", c.plans], ["team", c.teamTag], ["fleet", c.fleetTag], ["contact", c.contactTag]] as const).map(([key, label]) => (
                <Pressable key={key} accessibilityRole="link" onPress={() => go(key)} style={{ minHeight: 28, flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Icon name="chevron-forward" size={14} color={theme.cta} />
                  <T variant="bodyM" style={{ color: theme.onPrimaryMuted }}>{label}</T>
                </Pressable>
              ))}
            </View>
            <View style={{ flex: 1, gap: 14 }}>
              <T variant="h3" style={{ color: "#FFFFFF" }}>{c.official}:</T>
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(MAP)} style={{ flexDirection: "row", gap: 10 }}>
                <Icon name="location" size={18} color={theme.cta} />
                <T variant="bodyM" style={{ color: theme.onPrimaryMuted, flex: 1 }}>{ADDRESS_STREET}, {ADDRESS_CITY}</T>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={call} style={{ flexDirection: "row", gap: 10 }}>
                <Icon name="call" size={18} color={theme.cta} />
                <T variant="bodyM" style={{ color: theme.onPrimaryMuted }}>{PHONE}</T>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`https://${SITE}`)} style={{ flexDirection: "row", gap: 10 }}>
                <Icon name="globe" size={18} color={theme.cta} />
                <T variant="bodyM" style={{ color: theme.onPrimaryMuted }}>{SITE}</T>
              </Pressable>
            </View>
            <View style={{ flex: 1, gap: 14 }}>
              <T variant="h3" style={{ color: "#FFFFFF" }}>{c.workTitle}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {PHOTOGRAPHED.map((slug) => (
                  <Image key={slug} source={serviceImage(slug)} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: 82, height: 82 }} />
                ))}
              </View>
            </View>
          </View>
          <View style={{ backgroundColor: "#050B22" }}>
            <View style={[column, { paddingVertical: 22, alignItems: "center" }]}>
              <T variant="bodyS" style={{ color: theme.onPrimaryMuted }}>© {new Date().getFullYear()} {c.rights} {c.pictures}</T>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
