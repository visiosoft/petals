import { useEffect, useMemo, useRef, useState } from "react";
import { Image, View, useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Card, ErrorBanner, Field, T, useAuth, useTheme } from "@petals/mobile";
import { PriceLines } from "../../components/booking";
import { Box, Grid, SqftInput, WeekStrip } from "../../components/bookingBoxes";
import { LocationPicker } from "../../components/LocationPicker";
import { SoundButton, StepScene } from "../../components/StepScene";
import { Banner, Btn, ErrorState, Inline, KV, LinkBtn, LoadingBlock, Option, Page, ProgressBar, Section, Stepper, TextArea, Toggle, colors } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { useQuery } from "../../hooks/useQuery";
import { forgetInvite, savedInvite } from "../../lib/invite";
import { clockTime, hoursLabel } from "../../lib/dates";
import { surprisedHelper } from "../../lib/images";
import { useT } from "../../lib/i18n";
import { openCheckout } from "../../lib/pay";
import type { Address, Availability, BusinessOverview, CreateBookingResult, Favourite, PropertyType, Quote } from "../../lib/types";

type Frequency = "once" | "weekly" | "biweekly" | "monthly";
type Payment = "card" | "wallet" | "invoice";
const HOME_TYPES: PropertyType[] = ["apartment", "villa", "other"];
const BUSINESS_TYPES: PropertyType[] = ["office", "warehouse", "other"];
const STEPS = 4;
const MAX_SERVICES = 8;
// Pets, how to get in and parking are asked on the address, so they aren't repeated here.
const QUICK_NOTES = ["office", "bleach"] as const;
const SERVICE_GROUPS: Record<"inside" | "outdoor", string[]> = {
  inside: ["home-cleaning", "deep-cleaning", "kitchen-deep-clean", "bathroom-deep-clean", "sofa-carpet", "mattress-cleaning", "curtain-cleaning", "laundry-ironing"],
  outdoor: ["yard-cleaning", "gardening-lawn", "pool-cleaning", "parking-garage", "pressure-washing", "window-facade", "solar-panel-cleaning", "water-tank-cleaning"],
};
type Extra = { hours: number; units: number; supplies: boolean };

type Params = {
  serviceId: string;
  frequency?: Frequency;
  partnerId?: string;
  businessId?: string;
  siteId?: string;
  cleaners?: string;
  durationMin?: string;
  units?: string;
  supplies?: string;
  propertyType?: string;
  bedrooms?: string;
  addressLine?: string;
  addonIds?: string;
};

/**
 * BookingFlow: 4 steps (the original 7 merged so a booking takes fewer taps), location first —
 * 1 where: address and access notes · 2 your home: property, cleaners × hours (or units), supplies, extras ·
 * 3 when: date & time, how often, cleaner · 4 review, promo, payment.
 * The address comes first because availability and the property defaults depend on the area.
 */
export default function BookFlow() {
  const p = useLocalSearchParams<Params>();
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const { catalog, service: findService, error: catalogError, reload: reloadCatalog } = useCatalog();
  const service = findService(p.serviceId);
  // More services in the same visit. The one the customer came from stays first.
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [extraCfg, setExtraCfg] = useState<Record<string, Extra>>({});
  const extras = extraIds.map((id) => findService(id)).filter((x): x is NonNullable<typeof x> => !!x);
  const cfgOf = (id: string): Extra => extraCfg[id] ?? { hours: findService(id)?.minHours ?? 1, units: 1, supplies: false };
  const setCfg = (id: string, patch: Partial<Extra>) => setExtraCfg((c) => ({ ...c, [id]: { ...cfgOf(id), ...patch } }));
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const isBusiness = !!p.businessId;
  const perUnit = service?.pricingModel === "per_unit";

  const addresses = useQuery<Address[]>(isBusiness ? null : "/v1/me/addresses");
  const business = useQuery<BusinessOverview>(isBusiness ? `/v1/business/${p.businessId}` : null);
  const favourites = useQuery<Favourite[]>(isBusiness ? null : "/v1/me/favourites");
  const wallet = useQuery<{ balanceFils: number }>("/v1/me/wallet");
  const site = business.data?.sites.find((s) => s.id === p.siteId) ?? business.data?.sites[0];

  // ── Choices ──
  const [step, setStep] = useState(1);
  const [propertyType, setPropertyType] = useState<PropertyType>((p.propertyType as PropertyType) || (isBusiness ? "office" : "apartment"));
  const [bedrooms, setBedrooms] = useState(p.bedrooms ? Number(p.bedrooms) : 2);
  const [cleaners, setCleaners] = useState(p.cleaners ? Number(p.cleaners) : 1);
  const [hours, setHours] = useState(p.durationMin ? Number(p.durationMin) / 60 : 0);
  const [units, setUnits] = useState(p.units ? Number(p.units) : 1);
  const [supplies, setSupplies] = useState(p.supplies === "1");
  const [addonIds, setAddonIds] = useState<string[]>(p.addonIds ? p.addonIds.split(",") : []);
  const [date, setDate] = useState<string | null>(null);
  const [startAt, setStartAt] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<Frequency>(isBusiness ? "once" : p.frequency ?? "once");
  const [partnerId, setPartnerId] = useState<string | null>(p.partnerId ?? null);
  const [notes, setNotes] = useState("");
  const [bathrooms, setBathrooms] = useState(1);
  const [sqft, setSqft] = useState<number | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  /** The code that came from an invite link, while it is the one applied. */
  const invited = useRef<string | null>(null);
  useEffect(() => {
    if (isBusiness) return;
    void savedInvite().then((code) => {
      if (!code) return;
      invited.current = code;
      setPromo((current) => current ?? code);
    });
  }, [isBusiness]);
  const [payment, setPayment] = useState<Payment>(isBusiness ? "invoice" : "card");
  const touchedHours = useRef(!!p.durationMin);
  const touchedProperty = useRef(!!p.propertyType);

  // Defaults once the service is known. Until the customer picks the hours, they follow the suggestion.
  const isDwelling = propertyType === "apartment" || propertyType === "villa";
  const suggestedHours = service && !perUnit ? Math.min(service.maxHours, Math.max(service.minHours, bedrooms + 1)) : 0;
  useEffect(() => {
    if (!service || perUnit) return;
    setHours((h) => {
      if (!touchedHours.current) return isDwelling ? suggestedHours : service.minHours;
      return h >= service.minHours && h <= service.maxHours ? h : service.minHours;
    });
    setCleaners((c) => Math.min(Math.max(1, c), service.maxCleaners));
  }, [service, perUnit, isDwelling, suggestedHours]);

  useEffect(() => {
    if (service?.category === "business" && !touchedProperty.current) setPropertyType("office");
  }, [service]);

  // Pick an address: the one from "Book again", else the default.
  useEffect(() => {
    if (isBusiness) {
      if (site) setAddressId(site.address.id);
      return;
    }
    const list = addresses.data;
    if (!list?.length) return;
    if (addressId && list.some((a) => a.id === addressId)) return;
    const pick = list.find((a) => p.addressLine && a.line1 === p.addressLine) ?? list.find((a) => a.isDefault) ?? list[0]!;
    setAddressId(pick.id);
    if (!touchedProperty.current && pick.propertyType && service?.category !== "business") {
      setPropertyType(pick.propertyType);
      if (pick.bedrooms != null) setBedrooms(pick.bedrooms);
    }
  }, [addresses.data, isBusiness, site, addressId, p.addressLine, service?.category]);

  const address = addresses.data?.find((a) => a.id === addressId);
  const fitting = isBusiness || service?.category === "business" ? BUSINESS_TYPES : HOME_TYPES;
  // A saved address may carry another type; keep it visible rather than silently changing it.
  const propertyTypes = fitting.includes(propertyType) ? fitting : [propertyType, ...fitting];
  const durationMin = service ? (perUnit ? Math.max(60, units * (service.minutesPerUnit ?? 60)) : Math.round(hours * 60)) : 0;
  const addonsOf = (x: { addons: { id: string }[] }) => addonIds.filter((id) => x.addons.some((a) => a.id === id));
  const extraServices = extras.map((x) => {
    const c = cfgOf(x.id);
    return x.pricingModel === "per_unit"
      ? { serviceId: x.id, units: c.units, addonIds: addonsOf(x) }
      : { serviceId: x.id, cleaners: Math.min(cleaners, x.maxCleaners), durationMin: Math.round(c.hours * 60), bringSupplies: c.supplies, addonIds: addonsOf(x) };
  });
  const visitMin = durationMin + extras.reduce((sum, x) => sum + (x.pricingModel === "per_unit" ? Math.max(60, cfgOf(x.id).units * (x.minutesPerUnit ?? 60)) : Math.round(cfgOf(x.id).hours * 60)), 0);
  const multi = extras.length > 0;
  useEffect(() => {
    if (multi) setFrequency("once");
  }, [multi]);

  // ── Availability ──
  const zoneId = address?.zoneId;
  const availPath =
    service && step >= 2 && visitMin > 0
      ? `/v1/availability?freeDays=1&serviceId=${service.id}&durationMin=${visitMin}&cleaners=${perUnit ? 1 : cleaners}${date ? `&date=${date}` : ""}${zoneId ? `&zoneId=${zoneId}` : ""}${multi ? `&extraServiceIds=${extraIds.join(",")}` : ""}`
      : null;
  const avail = useQuery<Availability>(availPath);
  useEffect(() => {
    if (!date && avail.data) setDate(avail.data.date);
  }, [avail.data, date]);
  useEffect(() => {
    // A chosen time that is no longer offered (size changed) is dropped.
    if (startAt && avail.data && avail.data.date === date && !avail.data.slots.some((s) => s.startAt === startAt && s.available)) setStartAt(null);
  }, [avail.data, startAt, date]);

  // ── Live price ──
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<unknown>(null);
  const [quoteNonce, setQuoteNonce] = useState(0);
  // Sent with every price request so the total shown matches the total booked.
  const homeSize = { bathrooms: isDwelling ? bathrooms : null, sqft: sqft !== null && sqft >= 100 && sqft <= 50000 ? sqft : null };
  const quoteKey = JSON.stringify({ s: service?.id, extraServices, cleaners, durationMin, units, supplies, addonIds, startAt, frequency, promo, quoteNonce, homeSize });
  useEffect(() => {
    if (!service || !durationMin) return;
    let stale = false;
    const id = setTimeout(async () => {
      try {
        const q = await api.post<Quote>("/v1/quote", {
          serviceId: service.id,
          ...(perUnit ? { units } : { cleaners, durationMin, bringSupplies: supplies }),
          addonIds: addonsOf(service),
          extraServices,
          ...homeSize,
          ...(startAt ? { startAt } : {}),
          frequency,
          promoCode: promo,
        });
        if (stale) return;
        setQuote(q);
        setQuoteError(null);
      } catch (e) {
        if (stale) return;
        const code = (e as { code?: string }).code ?? "";
        if (promo && code.startsWith("promo")) {
          // A code the customer didn't type is dropped quietly; one that can never work for them is forgotten.
          if (promo === invited.current) {
            invited.current = null;
            if (code !== "promo_not_for_service") void forgetInvite();
          } else setPromoError(tr.err(e));
          setPromo(null);
        } else setQuoteError(e);
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey]);

  // Price of each frequency, shown on its card.
  const [freqPrices, setFreqPrices] = useState<Partial<Record<Frequency, number>>>({});
  useEffect(() => {
    if (step !== 3 || !service || !durationMin || multi || isBusiness) return;
    let stale = false;
    setFreqPrices({});
    for (const f of ["once", "weekly", "biweekly", "monthly"] as const) {
      void api
        .post<Quote>("/v1/quote", { serviceId: service.id, ...(perUnit ? { units } : { cleaners, durationMin, bringSupplies: supplies }), addonIds: addonsOf(service), ...homeSize, ...(startAt ? { startAt } : {}), frequency: f, promoCode: promo })
        .then((q) => !stale && setFreqPrices((all) => ({ ...all, [f]: q.totalFils })))
        .catch(() => {});
    }
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, quoteKey]);

  // ── Submit ──
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  async function submit() {
    if (!service || !startAt || !addressId) return;
    setBusy(true);
    setSubmitError(null);
    try {
      const res = await api.post<CreateBookingResult>("/v1/bookings", {
        serviceId: service.id,
        addressId,
        startAt,
        ...(perUnit ? { units } : { cleaners, durationMin, bringSupplies: supplies }),
        addonIds: addonsOf(service),
        extraServices,
        notes: notes.trim() || null,
        propertyType,
        bathrooms: isDwelling ? bathrooms : null,
        sqft: sqft !== null && sqft >= 100 && sqft <= 50000 ? sqft : null,
        bedrooms: propertyType === "apartment" || propertyType === "villa" ? bedrooms : null,
        promoCode: promo,
        preferredPartnerId: partnerId,
        frequency,
        payment,
        businessId: p.businessId ?? null,
        siteId: isBusiness ? site?.id ?? null : null,
      });
      if (promo && promo === invited.current) await forgetInvite();
      if (res.checkoutUrl) await openCheckout(res.checkoutUrl);
      router.replace({ pathname: "/book/result", params: { id: res.booking.id } });
    } catch (e) {
      setSubmitError(tr.err(e));
    } finally {
      setBusy(false);
    }
  }

  if (!catalog || !service) {
    return (
      <Page onBack title={t("book.title")}>
        {catalogError ? <ErrorState error={catalogError} onRetry={reloadCatalog} /> : catalog ? <T>{t("service.notFound")}</T> : <LoadingBlock />}
      </Page>
    );
  }

  const onInk = (on: boolean) => (on ? { color: theme.onPrimary } : undefined);
  const inCategory = catalog.services.filter((x) => x.category === service.category);
  const grouped = [...SERVICE_GROUPS.inside, ...SERVICE_GROUPS.outdoor];
  const serviceGroups = [
    { key: "inside", list: inCategory.filter((x) => SERVICE_GROUPS.inside.includes(x.slug)) },
    { key: "outdoor", list: inCategory.filter((x) => SERVICE_GROUPS.outdoor.includes(x.slug)) },
    { key: "specialist", list: inCategory.filter((x) => !grouped.includes(x.slug)) },
  ].filter((g) => g.list.length) as { key: "inside" | "outdoor" | "specialist"; list: typeof inCategory }[];

  const stepTitles = [t("book.step.home"), t("book.step.when"), t("book.step.often"), t("book.step.review")];
  // Cleaning price incl. any tax, for the amounts on time badges. Other percentage discounts would change them, so then the percentage shows.
  const slotBaseFils = quote && quote.subtotalFils > 0 && frequency === "once" && !promo ? Math.round((quote.lines[0]?.amountFils ?? 0) * (1 + quote.vatFils / quote.subtotalFils)) : null;
  const walletShort = quote && wallet.data ? quote.totalFils - wallet.data.balanceFils : 0;
  const canNext =
    step === 2 ? !!startAt : step === 1 ? !!addressId : step === 4 ? !!quote && !!startAt && !!addressId && !(payment === "wallet" && walletShort > 0) : true;
  const back = () => (step > 1 ? setStep(step - 1) : router.back());
  const next = () => (step < STEPS ? setStep(step + 1) : void submit());
  const unitLabel = tr.pick(service.unitLabelEn, service.unitLabelEs) || t("service.unit");
  const favs = (favourites.data ?? []).filter((f) => !f.skills.length || f.skills.includes(service.slug));
  const plans = catalog.plans;
  const freqs: { v: Frequency; bps: number }[] = [
    { v: "once", bps: 0 },
    { v: "weekly", bps: plans.weeklyBps },
    { v: "biweekly", bps: plans.biweeklyBps },
    { v: "monthly", bps: plans.monthlyBps },
  ];
  const noTimes = (slots: Availability["slots"]) =>
    slots.every((s) => s.tooSoon) ? { title: t("book.dayOver"), body: t("book.dayOverBody") } : { title: t("book.fullyBooked"), body: t("book.fullyBookedBody") };
  const policy = catalog.cancellation;
  // Booking this close to the visit means cancelling already costs the fee. Invoiced bookings aren't paid up front, so they cancel free.
  const lateNow = !!startAt && payment !== "invoice" && policy.lateFeeFils > 0 && new Date(startAt).getTime() - Date.now() < policy.freeHoursBefore * 3600_000;

  return (
    <Page
      maxWidth={1160}
      scene={<StepScene step={step} />}
      right={step === 2 ? <SoundButton /> : undefined}
      onBack={back}
      title={service ? tr.name(service) : t("book.title")}
      footer={
        <>
          <ErrorBanner message={submitError} />
          <Inline gap={16}>
            <View style={{ minWidth: 96 }}>
              <T variant="caption" muted>{t(startAt ? "book.totalDue" : "book.estimate")}</T>
              <T variant="h3" style={{ color: theme.primary }}>{quote ? tr.money(quote.totalFils) : "—"}</T>
            </View>
            <Btn
              flex
              label={step < STEPS ? t("common.continue") : payment === "card" ? t("book.pay", { amount: quote ? tr.money(quote.totalFils) : "" }) : t("book.confirm")}
              disabled={!canNext}
              loading={busy}
              onPress={next}
            />
          </Inline>
        </>
      }
    >
      <View style={{ width: "100%", maxWidth: 1120, alignSelf: "center", flexDirection: wide ? "row" : "column", alignItems: wide ? "flex-start" : "stretch", gap: 20 }}>
      <View style={{ flex: wide ? 1 : undefined, gap: 16 }}>
      <View style={{ gap: 10 }}>
        <ProgressBar value={step / STEPS} />
        <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("book.stepOf", { n: step, total: STEPS })}</T>
        <T variant="h1" style={{ fontWeight: "800" }}>{stepTitles[step - 1]}</T>
      </View>

      {step === 1 ? (
        isBusiness ? (
          site ? (
            <Card>
              <T variant="h4">{site.name}</T>
              <T muted>{[site.address.line1, site.address.area].filter(Boolean).join(", ")}</T>
              {site.address.accessNotes ? <T variant="bodyS" muted>{t("address.access", { notes: site.address.accessNotes })}</T> : null}
            </Card>
          ) : (
            <LoadingBlock />
          )
        ) : addresses.data ? (
          <LocationPicker addresses={addresses.data} selectedId={addressId} onSelect={(id) => (setAddressId(id), void addresses.reload(true))} />
        ) : addresses.error ? (
          <ErrorState error={addresses.error} onRetry={() => addresses.reload()} />
        ) : (
          <LoadingBlock />
        )
      ) : null}

      {step === 1 ? (
        <>
          <Section big title={t("book.services")}>
            {serviceGroups.map((group) => (
              <View key={group.key} style={{ gap: 4 }}>
                {serviceGroups.length > 1 ? <T variant="h4">{t(`book.group.${group.key}`)}</T> : null}
                <Grid cols={wide ? 4 : 2}>
                  {group.list.map((x) => {
                    const on = x.id === service.id || extraIds.includes(x.id);
                    return (
                      <Box
                        key={x.id}
                        solid
                        role="checkbox"
                        on={on}
                        onPress={() => {
                          if (x.id === service.id) return;
                          setStartAt(null);
                          setExtraIds((ids) => (ids.includes(x.id) ? ids.filter((id) => id !== x.id) : ids.length < MAX_SERVICES - 1 ? [...ids, x.id] : ids));
                        }}
                        style={{ minHeight: 64, justifyContent: "center" }}
                      >
                        <T style={[{ fontWeight: "700" }, onInk(on)]}>{tr.name(x)}</T>
                      </Box>
                    );
                  })}
                </Grid>
              </View>
            ))}
          </Section>
          <Section big title={t("book.propertyType")}>
            <Grid cols={wide ? 4 : 2}>
              {propertyTypes.map((pt) => (
                <Box
                  key={pt}
                  solid
                  role="radio"
                  on={propertyType === pt}
                  onPress={() => {
                    touchedProperty.current = true;
                    setPropertyType(pt);
                  }}
                  style={{ minHeight: 52, alignItems: "center", justifyContent: "center" }}
                >
                  <T style={[{ fontWeight: "600" }, onInk(propertyType === pt)]}>{t(`property.${pt}`)}</T>
                </Box>
              ))}
            </Grid>
          </Section>
          <Card style={{ gap: 16 }}>
            {isDwelling ? (
              <>
                <Stepper label={t("book.bedrooms")} sub={t("book.bedroomsHint")} value={bedrooms} display={bedrooms === 0 ? t("book.studio") : String(bedrooms)} min={0} max={10} onChange={setBedrooms} />
                <Stepper label={t("book.bathrooms")} value={bathrooms} min={0} max={10} onChange={setBathrooms} />
              </>
            ) : null}
            <SqftInput label={t("book.sqft")} value={sqft} onChange={setSqft} />
          </Card>
        </>
      ) : null}

      {step === 1 ? (
        perUnit ? (
          <Card>
            <Stepper label={unitLabel} sub={t("book.perUnit", { price: tr.money(service.rateFils) })} value={units} min={1} max={50} onChange={setUnits} />
            <T variant="bodyS" muted>{t("book.takesAbout", { hours: hoursLabel(durationMin) })}</T>
          </Card>
        ) : (
          <>
            <Card style={{ gap: 16 }}>
              <Stepper label={t("book.cleaners")} sub={t("book.perCleanerHour", { price: tr.money(service.rateFils) })} value={cleaners} min={1} max={service.maxCleaners} onChange={setCleaners} />
              <Stepper
                label={t("book.hours")}
                sub={propertyType === "apartment" || propertyType === "villa" ? t("book.suggested", { hours: suggestedHours }) : t("book.hoursRange", { min: service.minHours, max: service.maxHours })}
                value={hours}
                display={hoursLabel(hours * 60)}
                min={service.minHours}
                max={service.maxHours}
                step={0.5}
                onChange={(v) => {
                  touchedHours.current = true;
                  setHours(v);
                }}
              />
            </Card>
            {service.suppliesPerHourFils > 0 ? (
              <Card>
                <Toggle label={t("book.supplies")} sub={t("book.suppliesSub", { price: tr.money(service.suppliesPerHourFils) })} value={supplies} onChange={setSupplies} />
              </Card>
            ) : null}
          </>
        )
      ) : null}

      {step === 1
        ? extras.map((x) => (
            <Card key={x.id} style={{ gap: 12 }}>
              <T variant="h4">{tr.name(x)}</T>
              {x.pricingModel === "per_unit" ? (
                <Stepper label={tr.pick(x.unitLabelEn, x.unitLabelEs) || t("service.unit")} sub={t("book.perUnit", { price: tr.money(x.rateFils) })} value={cfgOf(x.id).units} min={1} max={50} onChange={(v) => setCfg(x.id, { units: v })} />
              ) : (
                <Stepper label={t("book.hours")} sub={t("book.perCleanerHour", { price: tr.money(x.rateFils) })} value={cfgOf(x.id).hours} display={hoursLabel(cfgOf(x.id).hours * 60)} min={x.minHours} max={x.maxHours} step={0.5} onChange={(v) => setCfg(x.id, { hours: v })} />
              )}
              {x.pricingModel !== "per_unit" && x.suppliesPerHourFils > 0 ? (
                <Toggle label={t("book.supplies")} sub={t("book.suppliesSub", { price: tr.money(x.suppliesPerHourFils) })} value={cfgOf(x.id).supplies} onChange={(v) => setCfg(x.id, { supplies: v })} />
              ) : null}
            </Card>
          ))
        : null}

      {step === 1 ? (
        <>
          <T variant="h3">{t("book.step.extras")}</T>
          {[service, ...extras].some((x) => x.addons.length) ? (
            <Grid cols={wide ? 2 : 1}>
              {[service, ...extras].flatMap((x) => x.addons).map((a) => {
                const on = addonIds.includes(a.id);
                return (
                  <Box key={a.id} solid role="checkbox" on={on} onPress={() => setAddonIds(on ? addonIds.filter((id) => id !== a.id) : [...addonIds, a.id])}>
                    <Inline style={{ justifyContent: "space-between" }}>
                      <T style={[{ fontWeight: "700", flex: 1 }, onInk(on)]}>{on ? "☑ " : "☐ "}{tr.name(a)}</T>
                      <T style={[{ fontWeight: "700" }, onInk(on)]}>+{tr.money(a.priceFils)}</T>
                    </Inline>
                    {a.extraMinutes ? <T variant="caption" muted style={onInk(on)}>{t("book.extraMinutes", { min: a.extraMinutes })}</T> : null}
                  </Box>
                );
              })}
            </Grid>
          ) : (
            <T muted>{t("book.noExtras")}</T>
          )}
        </>
      ) : null}

      {step === 2 ? (
        <>
          {avail.data ? (
            <WeekStrip days={avail.data.days} free={avail.data.dayFree} value={date} onChange={(d) => (setDate(d), setStartAt(null))} locale={tr.locale} freeLabel={(n) => t("book.dayFree", { n })} fullLabel={t("book.dayFull")} />
          ) : null}
          <Section big title={t("book.startTime")}>
            {avail.data && avail.data.date === date ? (
              avail.data.slots.some((s) => s.available) ? (
                <Grid cols={wide ? 4 : 2}>
                  {avail.data.slots
                    .filter((x) => !x.tooSoon)
                    .map((x) => (
                      <Box key={x.startAt} solid on={startAt === x.startAt} disabled={!x.available} onPress={() => setStartAt(x.startAt)} style={{ alignItems: "center" }}>
                        <T style={[{ fontWeight: "700" }, onInk(startAt === x.startAt)]}>{clockTime(x.time, tr.locale)}{x.hint ? ` · ${x.hint}` : ""}</T>
                        <T variant="caption" muted style={onInk(startAt === x.startAt)}>{!x.available ? t("slot.full") : x.free > 1 ? t("book.cleanersFree", { n: x.free }) : x.free === 1 ? t("book.cleanerFree") : " "}</T>
                      </Box>
                    ))}
                </Grid>
              ) : (
                <View style={{ gap: 8, alignItems: "center" }}>
                <Image source={surprisedHelper} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 150, height: 150 }} />
                <Banner tone="warning" {...noTimes(avail.data.slots)}>
                  {(() => {
                    const i = avail.data.days.indexOf(date ?? "");
                    const nextDay = avail.data.days[i + 1];
                    return nextDay ? <LinkBtn label={t("book.tryNextDay")} onPress={() => (setDate(nextDay), setStartAt(null))} /> : null;
                  })()}
                </Banner>
                </View>
              )
            ) : avail.error ? (
              <ErrorState error={avail.error} onRetry={() => avail.reload()} />
            ) : (
              <LoadingBlock />
            )}
          </Section>
        </>
      ) : null}

      {step === 3 ? (
        <>
          {!isBusiness ? (
            <Section big title={t("book.howOften")}>
              <View style={{ gap: 8 }}>
                {freqs.map((f) => (
                  <Box key={f.v} solid role="radio" on={frequency === f.v} disabled={multi && f.v !== "once"} onPress={() => setFrequency(f.v)}>
                    <Inline style={{ justifyContent: "space-between" }} gap={12}>
                      <T style={[{ fontWeight: "700", flex: 1 }, onInk(frequency === f.v)]}>{t(`freq.${f.v}`)}</T>
                      {f.bps > 0 ? <T variant="caption" style={[{ color: colors.success, fontWeight: "700" }, onInk(frequency === f.v)]}>{t("book.save", { pct: f.bps / 100 })}</T> : null}
                      {!multi && freqPrices[f.v] !== undefined ? <T style={[{ fontWeight: "700" }, onInk(frequency === f.v)]}>{tr.money(freqPrices[f.v]!)}</T> : null}
                    </Inline>
                  </Box>
                ))}
              </View>
              {multi ? <T variant="bodyS" muted>{t("book.oneServiceOnly")}</T> : null}
              {frequency !== "once" ? <T variant="bodyS" muted>{t("book.subscriptionNote")}</T> : null}
            </Section>
          ) : null}
          {!isBusiness ? (
            <Section big title={t("book.cleaner")}>
              <Option solid title={t("book.bestAvailable")} sub={t("book.bestAvailableSub")} selected={!partnerId} onPress={() => setPartnerId(null)} />
              {favs.map((f) => (
                <Option
                  solid
                  key={f.partnerId}
                  title={f.name}
                  sub={[f.rating ? `${f.rating} ★` : null, t("fav.jobsWithYou", { n: f.jobsWithYou })].filter(Boolean).join(" · ")}
                  selected={partnerId === f.partnerId}
                  onPress={() => setPartnerId(f.partnerId)}
                />
              ))}
              {p.partnerId && !favs.some((f) => f.partnerId === p.partnerId) ? (
                <Option solid title={t("book.previousCleaner")} sub={t("book.previousCleanerSub")} selected={partnerId === p.partnerId} onPress={() => setPartnerId(p.partnerId!)} />
              ) : null}
              <T variant="bodyS" muted>{t("book.favouriteNote")}</T>
            </Section>
          ) : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <TextArea label={t("book.notes")} placeholder={t("book.notesPlaceholder")} value={notes} onChangeText={setNotes} maxLength={1000} />
          <Section big title={t("book.quickNotes")}>
            <Grid cols={2}>
              {QUICK_NOTES.map((k) => {
                const text = t(`book.note.${k}`);
                const on = notes.includes(text);
                return (
                  <Box key={k} solid role="checkbox" on={on} style={{ minHeight: 52, alignItems: "center", justifyContent: "center" }} onPress={() => setNotes(on ? notes.split("\n").filter((l) => l !== text).join("\n") : [notes.trim(), text].filter(Boolean).join("\n").slice(0, 1000))}>
                    <T style={[{ fontWeight: "600" }, onInk(on)]}>{text}</T>
                  </Box>
                );
              })}
            </Grid>
          </Section>
        </>
      ) : null}

      {step === 4 ? (
        <>
          <Card style={{ gap: 14 }}>
            {(
              [
                [t("book.when"), startAt ? tr.date(startAt) : "—", 2],
                [t("book.where"), isBusiness ? site?.name ?? "" : address ? address.line1 : "—", 1],
                [t("book.step.home"), [t(`property.${propertyType}`), isDwelling ? `${t("book.bedroomsShort", { n: bedrooms })} · ${t("book.bathroomsShort", { n: bathrooms })}` : "", sqft ? `${sqft.toLocaleString()} sq ft` : ""].filter(Boolean).join(" · "), 1],
                [t("book.services.short"), [service, ...extras].map((x) => tr.name(x)).concat([service, ...extras].flatMap((x) => x.addons).filter((a) => addonIds.includes(a.id)).map((a) => tr.name(a))).join(", "), 1],
                [t("book.howOften"), t(`freq.${frequency}`), 3],
                [t("book.notes"), notes.trim() || "—", 3],
              ] as [string, string, number][]
            ).map(([label, value, to]) => (
              <Inline key={label} gap={12} style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <View style={{ flex: 1 }}>
                  <T variant="caption" muted>{label}</T>
                  <T>{value}</T>
                </View>
                <LinkBtn label={t("book.edit")} onPress={() => setStep(to)} />
              </Inline>
            ))}
          </Card>
          {quoteError ? <ErrorState error={quoteError} onRetry={() => setQuoteNonce((n) => n + 1)} /> : null}
          <Banner tone="success" body={t("book.finalNote")} />
          {lateNow ? (
            <Banner tone="warning" body={t("book.lateNow", { hours: policy.freeHoursBefore, fee: tr.money(Math.min(policy.lateFeeFils, quote?.totalFils ?? policy.lateFeeFils)) })} />
          ) : (
            <T variant="bodyS" muted>{t("book.cancelNote", { hours: policy.freeHoursBefore, fee: tr.money(policy.lateFeeFils) })}</T>
          )}

          {!isBusiness ? (
            <Section title={t("book.promo")}>
              <Inline>
                <View style={{ flex: 1 }}>
                  <Field
                    label=""
                    value={promo ?? promoInput}
                    editable={!promo}
                    onChangeText={(v) => {
                      setPromoInput(v.toUpperCase());
                      setPromoError(null);
                    }}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    error={promoError}
                  />
                </View>
                {promo ? (
                  <Btn small variant="ghost" label={t("book.promoRemove")} onPress={() => (setPromo(null), setPromoInput(""))} />
                ) : (
                  <Btn small variant="secondary" label={t("book.promoApply")} disabled={promoInput.trim().length < 3} onPress={() => (setPromoError(null), setPromo(promoInput.trim()))} />
                )}
              </Inline>
              {promoError ? <T variant="bodyS" style={{ color: theme.errorText }}>{promoError}</T> : promo && quote ? <T variant="bodyS" style={{ color: colors.success, fontWeight: "700" }}>{t("book.promoApplied")}</T> : null}
            </Section>
          ) : null}

          <Section big title={t("book.payWith")}>
            {isBusiness ? (
              <Option solid title={t("pay.invoice")} sub={t("pay.invoiceSub")} selected={payment === "invoice"} onPress={() => setPayment("invoice")} />
            ) : null}
            <Option solid title={t("pay.card")} sub={t("pay.cardSub")} selected={payment === "card"} onPress={() => setPayment("card")} />
            {!isBusiness ? (
              <Option
                solid
                title={t("pay.wallet")}
                sub={
                  wallet.data
                    ? walletShort > 0
                      ? t("pay.walletShort", { balance: tr.money(wallet.data.balanceFils), short: tr.money(walletShort) })
                      : t("pay.walletAvailable", { balance: tr.money(wallet.data.balanceFils) })
                    : null
                }
                selected={payment === "wallet"}
                disabled={!wallet.data || walletShort > 0}
                onPress={() => setPayment("wallet")}
              />
            ) : null}
          </Section>
        </>
      ) : null}
      </View>
      <View style={{ width: wide ? 320 : undefined, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface }}>
        <View style={{ backgroundColor: theme.primary, padding: 16, gap: 4 }}>
          <T variant="caption" style={{ color: theme.onPrimary }}>{t("book.yourVisit").toUpperCase()}</T>
          <T variant="h4" style={{ color: theme.onPrimary }}>{startAt ? tr.date(startAt) : t("book.noTime")}</T>
          <T variant="bodyS" style={{ color: theme.onPrimary }}>{[service, ...extras].map((x) => tr.name(x)).join(" + ")}</T>
        </View>
        <View style={{ padding: 16, gap: 8 }}>
          <T variant="bodyS" muted>{[perUnit ? null : t("book.sizeValue", { cleaners, hours: hoursLabel(visitMin) }), address?.line1].filter(Boolean).join(" · ")}</T>
          {quote ? <PriceLines lines={quote.lines} subtotalFils={quote.subtotalFils} vatFils={quote.vatFils} totalFils={quote.totalFils} addons={[service, ...extras].flatMap((x) => x.addons)} /> : <T muted>—</T>}
        </View>
      </View>
      </View>
    </Page>
  );
}
