import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Location from "expo-location";
import type { LatLng } from "../../components/maps";
import { Chip, ErrorBanner, Field, Hero, Icon, T, useAuth, useTheme } from "@petals/mobile";
import { DEFAULT_CENTER, PinPicker } from "../../components/maps";
import { Btn, Card, ChipRow, LoadingBlock, Page, Section, Stepper, TextArea, Toggle, colors } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import type { Address, PropertyType } from "../../lib/types";
import { SQFT_PER_M2 } from "../../lib/units";
import { ask } from "../../lib/alert";

const LABELS = ["Home", "Work", "Other"] as const;
const PROPERTY_TYPES: PropertyType[] = ["apartment", "villa", "office", "warehouse", "other"];

/**
 * Add or edit an address with a draggable map pin (design CustOnboarding 6 asks for location first).
 * With `businessId` it adds a business site instead (owners only).
 */
export default function EditAddress() {
  const { id, businessId, lat, lng } = useLocalSearchParams<{ id?: string; businessId?: string; lat?: string; lng?: string }>();
  /** A position handed in by "Use current location" when the street could not be looked up. */
  const given = !id && lat && lng && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) ? { latitude: Number(lat), longitude: Number(lng) } : null;
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const existing = useQuery<Address[]>(id ? "/v1/me/addresses" : null);
  const [stage, setStage] = useState<"ask" | "form" | null>(id || given ? "form" : null);
  const [coord, setCoord] = useState<LatLng>(given ?? DEFAULT_CENTER);
  const [locating, setLocating] = useState(false);
  const [label, setLabel] = useState<string>("Home");
  const [line1, setLine1] = useState("");
  const [area, setArea] = useState("");
  const [notes, setNotes] = useState("");
  const [propertyType, setPropertyType] = useState<PropertyType>(businessId ? "office" : "apartment");
  const [bedrooms, setBedrooms] = useState(2);
  const [isDefault, setIsDefault] = useState(false);
  const [siteName, setSiteName] = useState("");
  const [areaSqft, setAreaSqft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ask nicely before the system prompt, only when we haven't asked yet.
  useEffect(() => {
    if (id || given) return;
    void Location.getForegroundPermissionsAsync()
      .then((p) => {
        if (p.granted) {
          setStage("form");
          void locate();
        } else setStage(p.canAskAgain ? "ask" : "form");
      })
      .catch(() => setStage("form"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const a = existing.data?.find((x) => x.id === id);
    if (!a) return;
    setCoord({ latitude: a.lat, longitude: a.lng });
    setLabel(a.label);
    setLine1(a.line1);
    setArea(a.area);
    setNotes(a.accessNotes ?? "");
    if (a.propertyType) setPropertyType(a.propertyType);
    if (a.bedrooms != null) setBedrooms(a.bedrooms);
    setIsDefault(a.isDefault);
  }, [existing.data, id]);

  async function fillFrom(c: LatLng) {
    try {
      const [g] = await Location.reverseGeocodeAsync(c);
      if (!g) return;
      // US order: house number then street ("2450 Main St").
      if (!line1) setLine1([g.streetNumber, g.street].filter(Boolean).join(" ") || (g.name ?? ""));
      if (!area) setArea(g.district ?? g.city ?? "");
    } catch {
      /* geocoding isn't available everywhere; the person types it */
    }
  }

  async function locate() {
    setLocating(true);
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const c = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setCoord(c);
      void fillFrom(c);
    } catch {
      setError(t("address.locateFailed"));
    } finally {
      setLocating(false);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    const address = {
      label: businessId ? siteName.trim() : label,
      line1: line1.trim(),
      area: area.trim(),
      lat: coord.latitude,
      lng: coord.longitude,
      propertyType,
      bedrooms: propertyType === "apartment" || propertyType === "villa" ? bedrooms : null,
      accessNotes: notes.trim() || null,
      ...(businessId ? {} : { isDefault }),
    };
    try {
      if (businessId) {
        await api.post(`/v1/business/${businessId}/sites`, { name: siteName.trim(), address, ...(Number(areaSqft) > 0 ? { areaM2: Math.max(1, Math.round(Number(areaSqft) / SQFT_PER_M2)) } : {}) });
        router.back();
        return;
      }
      const saved = id ? await api.put<Address>(`/v1/me/addresses/${id}`, address) : await api.post<Address>("/v1/me/addresses", address);
      if (saved.inServiceArea === false) {
        ask(t("address.outsideTitle"), t("address.outsideBody"), [{ text: t("common.ok"), onPress: () => router.back() }]);
      } else router.back();
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setBusy(false);
    }
  }

  if (stage === null || (id && !existing.data)) return <Page onBack title=""><LoadingBlock /></Page>;

  if (stage === "ask") {
    return (
      <Page
        onBack
        title=""
        footer={
          <>
            <Btn
              label={t("location.allow")}
              loading={locating}
              onPress={async () => {
                await locate();
                setStage("form");
              }}
            />
            <Btn variant="ghost" label={t("location.manual")} onPress={() => setStage("form")} />
          </>
        }
      >
        <Hero style={{ height: 200, borderRadius: 32, alignItems: "center", justifyContent: "center", marginTop: 16 }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" }}>
            <Icon name="locate" size={48} color={theme.primary} />
          </View>
        </Hero>
        <T variant="h2">{t("location.title")}</T>
        <T muted>{t("location.body")}</T>
      </Page>
    );
  }

  const valid = line1.trim().length >= 3 && (!businessId || siteName.trim().length > 0);
  return (
    <Page
      onBack
      title={businessId ? t("biz.addSite") : id ? t("address.editTitle") : t("address.newTitle")}
      footer={
        <>
          <ErrorBanner message={error} />
          <Btn label={t("common.save")} disabled={!valid} loading={busy} onPress={save} />
        </>
      }
    >
      <PinPicker
        value={coord}
        onChange={(c) => {
          setCoord(c);
          void fillFrom(c);
        }}
      />
      <Btn small variant="secondary" label={t("address.useMyLocation")} loading={locating} onPress={locate} />
      {businessId ? (
        <>
          <Field hideLabel label={t("biz.siteName")} placeholder={t("biz.siteName")} value={siteName} onChangeText={setSiteName} />
          <Field hideLabel label={t("biz.areaSqft")} placeholder={t("biz.areaSqft")} value={areaSqft} onChangeText={(v) => setAreaSqft(v.replace(/\D/g, ""))} keyboardType="number-pad" />
        </>
      ) : (
        <Section title={t("address.label")}>
          <ChipRow>
            {LABELS.map((l) => (
              <Chip key={l} label={t(`address.label.${l}`)} selected={label === l} onPress={() => setLabel(l)} />
            ))}
          </ChipRow>
        </Section>
      )}
      <Field hideLabel label={t("address.line1")} placeholder={t("address.line1Placeholder")} value={line1} onChangeText={setLine1} />
      <Field hideLabel label={t("address.area")} placeholder={t("address.areaPlaceholder")} value={area} onChangeText={setArea} />
      <TextArea hideLabel label={t("address.accessNotes")} placeholder={t("address.accessPlaceholder")} value={notes} onChangeText={setNotes} maxLength={500} />
      <Section title={t("book.propertyType")}>
        <ChipRow>
          {PROPERTY_TYPES.map((p) => (
            <Chip key={p} label={t(`property.${p}`)} selected={propertyType === p} onPress={() => setPropertyType(p)} />
          ))}
        </ChipRow>
      </Section>
      {propertyType === "apartment" || propertyType === "villa" ? (
        <Card>
          <Stepper label={t("book.bedrooms")} value={bedrooms} display={bedrooms === 0 ? t("book.studio") : String(bedrooms)} min={0} max={10} onChange={setBedrooms} />
        </Card>
      ) : null}
      {!businessId ? (
        <Card>
          <Toggle label={t("address.setDefault")} value={isDefault} onChange={setIsDefault} />
        </Card>
      ) : null}
    </Page>
  );
}
