import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Card, Chip, ErrorBanner, Field, T, useAuth, useTheme } from "@petals/mobile";
import { DateStrip, PriceLines, SlotGrid } from "../../components/booking";
import { Banner, Btn, ChipRow, ErrorState, Inline, KV, LinkBtn, LoadingBlock, Option, Page, ProgressBar, Section, Stepper, TextArea, Toggle, colors } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { useQuery } from "../../hooks/useQuery";
import { forgetInvite, savedInvite } from "../../lib/invite";
import { hoursLabel } from "../../lib/dates";
import { serviceImage, surprisedHelper } from "../../lib/images";
import { useT } from "../../lib/i18n";
import { openCheckout } from "../../lib/pay";
import type { Address, Availability, BusinessOverview, CreateBookingResult, Favourite, PropertyType, Quote } from "../../lib/types";

type Frequency = "once" | "weekly" | "biweekly" | "monthly";
type Payment = "card" | "wallet" | "invoice";
const HOME_TYPES: PropertyType[] = ["apartment", "villa", "other"];
const BUSINESS_TYPES: PropertyType[] = ["office", "warehouse", "other"];
const STEPS = 4;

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

  // ── Availability ──
  const zoneId = address?.zoneId;
  const availPath =
    service && step >= 3 && durationMin > 0
      ? `/v1/availability?serviceId=${service.id}&durationMin=${durationMin}&cleaners=${perUnit ? 1 : cleaners}${date ? `&date=${date}` : ""}${zoneId ? `&zoneId=${zoneId}` : ""}`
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
  const quoteKey = JSON.stringify({ s: service?.id, cleaners, durationMin, units, supplies, addonIds, startAt, frequency, promo, quoteNonce });
  useEffect(() => {
    if (!service || !durationMin) return;
    let stale = false;
    const id = setTimeout(async () => {
      try {
        const q = await api.post<Quote>("/v1/quote", {
          serviceId: service.id,
          ...(perUnit ? { units } : { cleaners, durationMin, bringSupplies: supplies }),
          addonIds,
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
        addonIds,
        notes: notes.trim() || null,
        propertyType,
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

  const stepTitles = [t("book.step.address"), t("book.step.property"), t("book.step.when"), t("book.step.review")];
  // Cleaning price incl. any tax, for the amounts on time badges. Other percentage discounts would change them, so then the percentage shows.
  const slotBaseFils = quote && quote.subtotalFils > 0 && frequency === "once" && !promo ? Math.round((quote.lines[0]?.amountFils ?? 0) * (1 + quote.vatFils / quote.subtotalFils)) : null;
  const walletShort = quote && wallet.data ? quote.totalFils - wallet.data.balanceFils : 0;
  const canNext =
    step === 3 ? !!startAt : step === 1 ? !!addressId : step === 4 ? !!quote && !!startAt && !!addressId && !(payment === "wallet" && walletShort > 0) : true;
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
      <View style={{ gap: 10 }}>
        <ProgressBar value={step / STEPS} />
        <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("book.stepOf", { n: step, total: STEPS })}</T>
        <T variant="h1" style={{ fontWeight: "800" }}>{stepTitles[step - 1]}</T>
      </View>

      {step === 2 ? (
        <>
          {serviceImage(service.slug) ? (
            <View style={{ height: 120, borderRadius: 22, overflow: "hidden", backgroundColor: theme.primarySoft, justifyContent: "flex-end" }}>
              <Image source={serviceImage(service.slug)} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: "absolute", width: "100%", height: "100%" }} />
              <LinearGradient colors={["rgba(10,38,34,0)", "rgba(10,38,34,0.7)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 80 }} />
              <T variant="h4" style={{ color: "#fff", padding: 14 }} numberOfLines={1}>{tr.name(service)}</T>
            </View>
          ) : null}
          <Section title={t("book.propertyType")}>
            <ChipRow>
              {propertyTypes.map((pt) => (
                <Chip
                  key={pt}
                  label={t(`property.${pt}`)}
                  selected={propertyType === pt}
                  onPress={() => {
                    touchedProperty.current = true;
                    setPropertyType(pt);
                  }}
                />
              ))}
            </ChipRow>
          </Section>
          {isDwelling ? (
            <Card>
              <Stepper
                label={t("book.bedrooms")}
                sub={t("book.bedroomsHint")}
                value={bedrooms}
                display={bedrooms === 0 ? t("book.studio") : String(bedrooms)}
                min={0}
                max={10}
                onChange={setBedrooms}
              />
            </Card>
          ) : null}
        </>
      ) : null}

      {step === 2 ? (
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

      {step === 2 ? (
        <>
          <T variant="bodyS" muted>{t("book.extrasHint")}</T>
          {service.addons.length ? (
            service.addons.map((a) => {
              const on = addonIds.includes(a.id);
              return (
                <Option
                  key={a.id}
                  kind="check"
                  title={tr.name(a)}
                  sub={a.extraMinutes ? t("book.extraMinutes", { min: a.extraMinutes }) : null}
                  selected={on}
                  onPress={() => setAddonIds(on ? addonIds.filter((x) => x !== a.id) : [...addonIds, a.id])}
                  right={<T style={{ fontWeight: "700" }}>+{tr.money(a.priceFils)}</T>}
                />
              );
            })
          ) : (
            <T muted>{t("book.noExtras")}</T>
          )}
        </>
      ) : null}

      {step === 3 ? (
        <>
          {avail.data ? <DateStrip days={avail.data.days} value={date} onChange={(d) => (setDate(d), setStartAt(null))} /> : null}
          <Section title={t("book.startTime")}>
            {avail.data && avail.data.date === date ? (
              avail.data.slots.some((s) => s.available) ? (
                <SlotGrid slots={avail.data.slots} value={startAt} onChange={(s) => setStartAt(s.startAt)} cleaningFils={slotBaseFils} />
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
            {catalog.timeRules.some((r) => r.pctBps < 0) ? <T variant="bodyS" muted>{t("book.offPeakHint")}</T> : null}
          </Section>
        </>
      ) : null}

      {step === 3 ? (
        <>
          {!isBusiness ? (
            <Section title={t("book.howOften")}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 }}>
                {freqs.map((f) => (
                  <View key={f.v} style={{ width: "50%", padding: 4 }}>
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: frequency === f.v }}
                      onPress={() => setFrequency(f.v)}
                      style={{
                        minHeight: 64,
                        borderRadius: 20,
                        borderWidth: 1.5,
                        padding: 12,
                        justifyContent: "center",
                        gap: 2,
                        borderColor: frequency === f.v ? theme.primary : theme.raised,
                        backgroundColor: frequency === f.v ? theme.primarySoft : theme.surface,
                      }}
                    >
                      <T style={{ fontWeight: "700" }}>{t(`freq.${f.v}`)}</T>
                      {f.bps > 0 ? <T variant="caption" style={{ color: colors.success, fontWeight: "700" }}>{t("book.save", { pct: f.bps / 100 })}</T> : null}
                    </Pressable>
                  </View>
                ))}
              </View>
              {frequency !== "once" ? <T variant="bodyS" muted>{t("book.subscriptionNote")}</T> : null}
            </Section>
          ) : null}
          {!isBusiness ? (
            <Section title={t("book.cleaner")}>
              <Option title={t("book.bestAvailable")} sub={t("book.bestAvailableSub")} selected={!partnerId} onPress={() => setPartnerId(null)} />
              {favs.map((f) => (
                <Option
                  key={f.partnerId}
                  title={f.name}
                  sub={[f.rating ? `${f.rating} ★` : null, t("fav.jobsWithYou", { n: f.jobsWithYou })].filter(Boolean).join(" · ")}
                  selected={partnerId === f.partnerId}
                  onPress={() => setPartnerId(f.partnerId)}
                />
              ))}
              {p.partnerId && !favs.some((f) => f.partnerId === p.partnerId) ? (
                <Option title={t("book.previousCleaner")} sub={t("book.previousCleanerSub")} selected={partnerId === p.partnerId} onPress={() => setPartnerId(p.partnerId!)} />
              ) : null}
              <T variant="bodyS" muted>{t("book.favouriteNote")}</T>
            </Section>
          ) : null}
        </>
      ) : null}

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
          <>
            {addresses.data.map((a) => (
              <Option
                key={a.id}
                title={a.label}
                sub={[`${a.line1}${a.area ? `, ${a.area}` : ""}`, a.accessNotes ? t("address.access", { notes: a.accessNotes }) : null].filter(Boolean).join("\n")}
                selected={addressId === a.id}
                onPress={() => setAddressId(a.id)}
              />
            ))}
            <Btn variant="secondary" label={t("address.addNew")} onPress={() => router.push("/addresses/edit")} />
          </>
        ) : addresses.error ? (
          <ErrorState error={addresses.error} onRetry={() => addresses.reload()} />
        ) : (
          <LoadingBlock />
        )
      ) : null}

      {step === 1 ? (
        <TextArea label={t("book.notes")} placeholder={t("book.notesPlaceholder")} value={notes} onChangeText={setNotes} maxLength={1000} />
      ) : null}

      {step === 4 ? (
        <>
          <Card>
            <T variant="h4">
              {tr.name(service)} · {t(`property.${propertyType}`)}
              {(propertyType === "apartment" || propertyType === "villa") && bedrooms ? ` · ${t("book.bedroomsShort", { n: bedrooms })}` : ""}
            </T>
            <KV label={t("book.when")} value={startAt ? tr.date(startAt) : "—"} />
            <KV label={t("book.where")} value={isBusiness ? site?.name ?? "" : address ? address.line1 : "—"} />
            <KV label={perUnit ? unitLabel : t("book.size")} value={perUnit ? String(units) : t("book.sizeValue", { cleaners, hours: hoursLabel(durationMin) })} />
            <KV label={t("book.howOften")} value={t(`freq.${frequency}`)} />
            {!isBusiness ? <KV label={t("book.cleaner")} value={partnerId ? favs.find((f) => f.partnerId === partnerId)?.name ?? t("book.previousCleaner") : t("book.bestAvailable")} /> : null}
          </Card>
          <Card>
            {quote ? (
              <PriceLines lines={quote.lines} subtotalFils={quote.subtotalFils} vatFils={quote.vatFils} totalFils={quote.totalFils} addons={service.addons} />
            ) : quoteError ? (
              <ErrorState error={quoteError} onRetry={() => setQuoteNonce((n) => n + 1)} />
            ) : (
              <LoadingBlock />
            )}
          </Card>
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

          <Section title={t("book.payWith")}>
            {isBusiness ? (
              <Option title={t("pay.invoice")} sub={t("pay.invoiceSub")} selected={payment === "invoice"} onPress={() => setPayment("invoice")} />
            ) : null}
            <Option title={t("pay.card")} sub={t("pay.cardSub")} selected={payment === "card"} onPress={() => setPayment("card")} />
            {!isBusiness ? (
              <Option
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
    </Page>
  );
}
