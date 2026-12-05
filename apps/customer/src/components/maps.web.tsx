import { useState } from "react";
import { TextInput, View } from "react-native";
import { kmToMiles } from "@petals/shared";
import { Icon, T, useTheme, withFont } from "@petals/mobile";
import { useT } from "../lib/i18n";

/** Web stand-in (maps need a phone): same exports as maps.tsx, without the map itself. */
export type LatLng = { latitude: number; longitude: number };
export const DEFAULT_CENTER: LatLng = { latitude: 34.05, longitude: -118.35 };

export function TrackingMap({ home, partner, height = 140 }: { home: LatLng; partner?: LatLng | null; height?: number }) {
  const theme = useTheme();
  const { t } = useT();
  return (
    <View style={{ height, borderRadius: 16, backgroundColor: theme.primarySoft, alignItems: "center", justifyContent: "center", gap: 6, padding: 12 }}>
      <Icon name={partner ? "navigate" : "location"} size={28} color={theme.primary} />
      {partner ? <T style={{ fontWeight: "700", textAlign: "center" }}>{t("track.miles", { miles: milesBetween(home, partner) })}</T> : null}
      <T variant="bodyS" muted style={{ textAlign: "center" }}>{t("track.mapOnPhone")}</T>
    </View>
  );
}

/** Straight-line distance, one decimal. */
function milesBetween(a: LatLng, b: LatLng) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return kmToMiles(2 * 6371 * Math.asin(Math.sqrt(h))).toFixed(1);
}

/** Type the coordinates instead of dragging a pin. */
export function PinPicker({ value, onChange }: { value: LatLng; onChange: (c: LatLng) => void; height?: number }) {
  const theme = useTheme();
  const [lat, setLat] = useState(String(value.latitude));
  const [lng, setLng] = useState(String(value.longitude));
  const push = (a: string, b: string) => {
    const la = Number(a);
    const ln = Number(b);
    if (Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180) onChange({ latitude: la, longitude: ln });
  };
  const box = { flex: 1, minHeight: 44, borderWidth: 1.5, borderColor: theme.border, borderRadius: 12, paddingHorizontal: 12, color: theme.text, backgroundColor: theme.surface } as const;
  return (
    <View style={{ gap: 6 }}>
      <T variant="caption" muted>Latitude, longitude (the map needs a phone)</T>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextInput style={withFont(box)} value={lat} onChangeText={(v) => { setLat(v); push(v, lng); }} keyboardType="numeric" />
        <TextInput style={withFont(box)} value={lng} onChangeText={(v) => { setLng(v); push(lat, v); }} keyboardType="numeric" />
      </View>
    </View>
  );
}
