import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import * as Location from "expo-location";
import { Icon, SearchBar, T, useAuth, useTheme } from "@petals/mobile";
import { useT } from "../lib/i18n";
import type { Address } from "../lib/types";
import { Banner, Btn, Option, Sheet } from "./ui";

const text = (a: Address) => `${a.line1}${a.area ? `, ${a.area}` : ""}`;

/**
 * "Where is the visit?" as a dropdown: a chip showing the chosen address that opens a sheet with
 * a search box, "Use current location" and the saved addresses (no map on this screen).
 * "Use current location" reads the device position, looks up the street, saves it as an address and selects it.
 * If the street can't be looked up (some browsers), the address form opens centred on the position instead.
 */
export function LocationPicker({ addresses, selectedId, onSelect }: { addresses: Address[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const selected = addresses.find((a) => a.id === selectedId);
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => (q ? addresses.filter((a) => `${a.label} ${a.line1} ${a.area}`.toLowerCase().includes(q)) : addresses), [addresses, q]);

  const close = () => {
    setOpen(false);
    setQuery("");
    setMessage(null);
  };

  async function useCurrent() {
    setLocating(true);
    setMessage(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setMessage(t("loc.denied"));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      let line1 = "";
      let area = "";
      try {
        const [g] = await Location.reverseGeocodeAsync({ latitude, longitude });
        if (g) {
          line1 = [g.streetNumber, g.street].filter(Boolean).join(" ") || (g.name ?? "");
          area = g.district ?? g.city ?? "";
        }
      } catch {
        /* no street lookup here; the form below asks for it */
      }
      if (line1.trim().length < 3) {
        close();
        router.push({ pathname: "/addresses/edit", params: { lat: String(latitude), lng: String(longitude) } });
        return;
      }
      const saved = await api.post<Address>("/v1/me/addresses", { label: t("loc.currentLabel"), line1: line1.trim(), area: area.trim(), lat: latitude, lng: longitude });
      onSelect(saved.id);
      if (saved.inServiceArea === false) {
        setMessage(t("address.outsideBody"));
        return;
      }
      close();
    } catch (e) {
      setMessage(e && typeof e === "object" && "code" in e ? tr.err(e) : t("address.locateFailed"));
    } finally {
      setLocating(false);
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("loc.choose")}
        onPress={() => setOpen(true)}
        style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1.5, borderColor: selected ? theme.primary : theme.border, borderRadius: 16, paddingHorizontal: 14, backgroundColor: theme.surface }}
      >
        <Icon name="location" size={20} color={theme.primary} />
        <View style={{ flex: 1 }}>
          {selected ? <T variant="caption" muted>{selected.label}</T> : null}
          <T style={{ fontWeight: "600" }} numberOfLines={1}>{selected ? text(selected) : t("loc.choose")}</T>
        </View>
        <Icon name="chevron-down" size={20} color={theme.textMuted} />
      </Pressable>

      <Sheet visible={open} onClose={close} title={t("loc.title")}>
        <SearchBar value={query} onChangeText={setQuery} placeholder={t("loc.search")} />
        <Pressable accessibilityRole="button" onPress={useCurrent} disabled={locating} style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="locate" size={22} color={theme.primary} />
          <T style={{ color: theme.primary, fontWeight: "700" }}>{locating ? t("loc.locating") : t("loc.useCurrent")}</T>
        </Pressable>
        {message ? <Banner tone="warning" body={message} /> : null}
        {shown.length ? (
          <View style={{ gap: 10 }}>
            <T variant="caption" muted>{t("loc.saved")}</T>
            {shown.map((a) => (
              <Option
                key={a.id}
                title={a.label}
                sub={text(a)}
                selected={a.id === selectedId}
                onPress={() => {
                  onSelect(a.id);
                  close();
                }}
              />
            ))}
          </View>
        ) : q ? (
          <T muted>{t("loc.noMatch")}</T>
        ) : null}
        <Btn
          variant="secondary"
          label={t("loc.addManual")}
          onPress={() => {
            close();
            router.push("/addresses/edit");
          }}
        />
      </Sheet>
    </>
  );
}
