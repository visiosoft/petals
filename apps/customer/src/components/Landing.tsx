import { useRef, useState, type ComponentRef } from "react";
import { Image, Linking, Pressable, ScrollView, View } from "react-native";
import { Icon, T, useTheme, type IconName } from "@petals/mobile";
import { useCatalog } from "../hooks/useCatalog";
import { useT } from "../lib/i18n";
import { cleanerHero, logo, serviceImage } from "../lib/images";
import { serviceIcon } from "../lib/serviceIcon";
import { Scallops, ServiceBand, useWide } from "./site";
import { TrustSection } from "./Trust";

const PHONE = "408-883-8003";
const CALL = "tel:+14088838003";
/** The consultation form on the company website. */
const CONSULT = "https://www.petalsre.com/#calendar";

// Wording taken or shortened from petalsre.com. Don't add ratings, counts or prices that aren't real.
const COPY = {
  en: {
    services: "Services",
    plans: "Plans",
    how: "How it works",
    book: "Book now",
    signIn: "Sign in",
    title: "A higher standard of home care",
    lead: "Meticulous, reliable and exceptional cleaning for homes, estates and businesses.",
    explore: "Explore our services",
    servicesTag: "OUR SERVICES",
    servicesTitle: "Care tailored to every space",
    also: "We also do",
    howTag: "HOW IT WORKS",
    howTitle: "Booked in three simple steps",
    steps: [
      ["Choose your service", "Tell us about your home and pick what needs doing."],
      ["Pick your time", "See the free times and the price before you confirm."],
      ["Enjoy your space", "We arrive, do the work and share before and after photos."],
    ],
    plansTag: "RECURRING PLANS",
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
  },
  es: {
    services: "Servicios",
    plans: "Planes",
    how: "Cómo funciona",
    book: "Reservar",
    signIn: "Entrar",
    title: "Un nivel superior de cuidado del hogar",
    lead: "Limpieza meticulosa, confiable y excepcional para hogares, fincas y empresas.",
    explore: "Ver nuestros servicios",
    servicesTag: "NUESTROS SERVICIOS",
    servicesTitle: "Cuidado a la medida de cada espacio",
    also: "También hacemos",
    howTag: "CÓMO FUNCIONA",
    howTitle: "Reserva en tres pasos",
    steps: [
      ["Elige el servicio", "Cuéntanos sobre tu hogar y elige lo que necesitas."],
      ["Elige la hora", "Mira las horas libres y el precio antes de confirmar."],
      ["Disfruta tu espacio", "Llegamos, trabajamos y compartimos fotos de antes y después."],
    ],
    plansTag: "PLANES RECURRENTES",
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
  },
} as const;

const PHOTOGRAPHED = ["home-cleaning", "deep-cleaning", "sofa-carpet", "ac-cleaning", "move-in-out", "office-cleaning"];
const STEP_ICONS: IconName[] = ["sparkles-outline", "calendar-outline", "home-outline"];

/** The public front page of the website. `onStart` goes to sign-in, which leads into booking. */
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
  const serif = { fontWeight: "800", color: theme.primary, textAlign: "center" } as const;

  const button = (label: string, onPress: () => void, outline?: boolean, light?: boolean) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: 48, justifyContent: "center", alignItems: "center", paddingHorizontal: 26, borderRadius: 999, borderWidth: 1.5, borderColor: outline ? (light ? "#FFFFFF" : theme.primary) : theme.cta, backgroundColor: outline ? "transparent" : theme.cta }}
    >
      <T variant="button" style={{ fontWeight: "700", color: outline ? (light ? "#FFFFFF" : theme.primary) : theme.onCta }}>{label}</T>
    </Pressable>
  );
  const heading = (tag: string, title: string, light?: boolean) => (
    <View style={{ gap: 8, alignItems: "center" }}>
      <T variant="caption" style={{ fontWeight: "800", letterSpacing: 2, color: theme.cta }}>[ {tag} ]</T>
      <T variant="h1" style={[serif, { maxWidth: 560 }, light ? { color: "#FFFFFF" } : null]}>{title}</T>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border }}>
        <View style={[column, { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 72 }]}>
          <Image source={logo} resizeMode="contain" accessibilityLabel="Petals" style={{ width: wide ? 160 : 120, height: 55 }} />
          <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", gap: 28 }}>
            {wide
              ? ([["services", c.services], ["how", c.how], ["plans", c.plans]] as const).map(([key, label]) => (
                  <Pressable key={key} accessibilityRole="link" onPress={() => go(key)} style={{ minHeight: 44, justifyContent: "center" }}>
                    <T style={{ color: theme.primary, fontWeight: "600" }}>{label}</T>
                  </Pressable>
                ))
              : null}
          </View>
          <Pressable accessibilityRole="button" onPress={tr.toggle} style={{ minHeight: 44, justifyContent: "center" }}>
            <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{tr.locale === "es" ? "EN" : "ES"}</T>
          </Pressable>
          {wide ? button(PHONE, call, true) : null}
          {button(wide ? c.book : c.signIn, onStart)}
        </View>
      </View>

      <ScrollView ref={scroll}>
        <View style={{ backgroundColor: theme.heroFrom }}>
          <View style={[column, { flexDirection: wide ? "row" : "column", alignItems: wide ? "flex-end" : "stretch", gap: 20 }]}>
            <View style={{ flex: wide ? 1 : undefined, alignSelf: wide ? "center" : "stretch", gap: 18, paddingVertical: wide ? 56 : 28 }}>
              <T variant="h1" style={{ fontWeight: "800", color: theme.primary, fontSize: wide ? 58 : 36, lineHeight: wide ? 66 : 44 }}>{c.title}</T>
              <T muted style={{ fontSize: 18, lineHeight: 28, maxWidth: 460 }}>{c.lead}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                {button(c.book, onStart)}
                {button(c.explore, () => go("services"), true)}
              </View>
            </View>
            <Image source={cleanerHero} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: wide ? "46%" : "100%", height: wide ? 440 : 260 }} />
          </View>
        </View>

        {services.length ? <ServiceBand names={services.slice(0, 10).map((s) => tr.name(s))} /> : null}

        <View style={[column, { maxWidth: 820, paddingVertical: 48 }]}>
          <TrustSection />
        </View>

        <View onLayout={mark("services")} style={[column, { gap: 28, paddingBottom: 56 }]}>
          {heading(c.servicesTag, c.servicesTitle)}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16, justifyContent: "center" }}>
            {featured.map((s) => (
              <Pressable key={s.id} accessibilityRole="button" onPress={onStart} style={{ width: wide ? "31%" : "100%", borderRadius: 18, overflow: "hidden", backgroundColor: theme.surface }}>
                <Image source={serviceImage(s.slug)} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height: 190 }} />
                <View style={{ padding: 16, gap: 4 }}>
                  <T variant="h3" style={{ fontWeight: "800", color: theme.primary }}>{tr.name(s)}</T>
                  <T variant="bodyS" muted numberOfLines={2}>{tr.pick(s.descriptionEn, s.descriptionEs)}</T>
                </View>
              </Pressable>
            ))}
          </View>
          {others.length ? (
            <View style={{ alignItems: "center", gap: 12 }}>
              <T variant="bodyS" muted>{c.also}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                {others.map((s) => (
                  <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 36, borderRadius: 999, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }}>
                    <Icon name={serviceIcon(s.slug)} size={14} color={theme.primary} />
                    <T variant="bodyS">{tr.name(s)}</T>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </View>

        <View onLayout={mark("how")}>
          <Scallops up />
          <View style={{ backgroundColor: theme.primary, paddingVertical: 48 }}>
            <View style={[column, { gap: 28 }]}>
              {heading(c.howTag, c.howTitle, true)}
              <View style={{ flexDirection: wide ? "row" : "column", gap: 16 }}>
                {c.steps.map(([title, text], i) => (
                  <View key={title} style={{ flex: wide ? 1 : undefined, borderRadius: 18, backgroundColor: theme.bg, padding: 22, gap: 10 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <T variant="h2" style={{ fontWeight: "800", color: theme.cta }}>0{i + 1}</T>
                      <Icon name={STEP_ICONS[i]!} size={28} color={theme.primary} />
                    </View>
                    <T variant="h3" style={{ fontWeight: "800", color: theme.primary }}>{title}</T>
                    <T variant="bodyS" muted>{text}</T>
                  </View>
                ))}
              </View>
            </View>
          </View>
          <Scallops />
        </View>

        <View onLayout={mark("plans")} style={[column, { gap: 28, paddingVertical: 56 }]}>
          {heading(c.plansTag, c.plansTitle)}
          <View style={{ flexDirection: wide ? "row" : "column", gap: 16 }}>
            {c.planList.map((p, i) => {
              const middle = i === 1;
              return (
                <View key={p.name} style={{ flex: wide ? 1 : undefined, borderRadius: 20, padding: 24, gap: 14, backgroundColor: middle ? theme.primary : theme.surface }}>
                  <T variant="h2" style={{ fontWeight: "800", color: middle ? "#FFFFFF" : theme.primary }}>{p.name}</T>
                  <T style={{ color: middle ? theme.onPrimaryMuted : theme.textMuted }}>{p.text}</T>
                  <View style={{ gap: 4, flexGrow: 1 }}>
                    <T variant="caption" style={{ fontWeight: "800", color: theme.cta }}>{c.best}</T>
                    <T variant="bodyS" style={{ color: middle ? "#FFFFFF" : theme.text }}>{p.best}</T>
                  </View>
                  {button(c.consult, () => void Linking.openURL(CONSULT), !middle)}
                </View>
              );
            })}
          </View>
        </View>

        <Scallops up />
        <View style={{ backgroundColor: theme.primary, alignItems: "center", gap: 16, paddingVertical: 48, paddingHorizontal: 20 }}>
          <T variant="h1" style={[serif, { color: "#FFFFFF" }]}>{c.ready}</T>
          <T style={{ color: theme.onPrimaryMuted, textAlign: "center" }}>{c.talk}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
            {button(c.book, onStart)}
            {button(PHONE, call, true, true)}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
