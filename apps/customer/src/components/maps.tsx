import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { MapMarker, type LatLng } from "react-native-maps";
export type { LatLng };
import { T, useTheme } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { mapProvider, mapsAvailable } from "../lib/mapProvider";

/** Central Los Angeles — where the map opens when we know nothing better. */
export const DEFAULT_CENTER: LatLng = { latitude: 34.05, longitude: -118.35 };

/** Home pin + the cleaner's live position; keeps both in view. */
export function TrackingMap({ home, partner, height = 260 }: { home: LatLng; partner?: LatLng | null; height?: number }) {
  const ref = useRef<MapView>(null);
  const { t } = useT();
  useEffect(() => {
    if (!partner) return;
    ref.current?.fitToCoordinates([home, partner], { edgePadding: { top: 60, right: 60, bottom: 60, left: 60 }, animated: true });
    // The objects are rebuilt on every render; re-fit only when a position changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home.latitude, home.longitude, partner?.latitude, partner?.longitude]);
  if (!mapsAvailable) return <NoMap height={height} />;
  return (
    <View style={[styles.wrap, { height }]}>
      <MapView
        provider={mapProvider}
        ref={ref}
        style={StyleSheet.absoluteFill}
        initialRegion={{ ...home, latitudeDelta: 0.04, longitudeDelta: 0.04 }}
        toolbarEnabled={false}
        accessibilityLabel={t("track.mapLabel")}
      >
        <MapMarker coordinate={home} title={t("track.home")} pinColor="#0F766E" />
        {partner ? <MapMarker coordinate={partner} title={t("track.cleaner")} pinColor="#E0A100" /> : null}
      </MapView>
    </View>
  );
}

/** Map with a draggable pin; tap anywhere to move it. */
export function PinPicker({ value, onChange, height = 240 }: { value: LatLng; onChange: (c: LatLng) => void; height?: number }) {
  const ref = useRef<MapView>(null);
  const theme = useTheme();
  const { t } = useT();
  const last = useRef(value);
  useEffect(() => {
    // Re-centre when the value jumps (e.g. "use my location"), not on every drag.
    const moved = Math.abs(last.current.latitude - value.latitude) + Math.abs(last.current.longitude - value.longitude);
    if (moved > 0.01) ref.current?.animateToRegion({ ...value, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 400);
    last.current = value;
  }, [value]);
  if (!mapsAvailable) return <NoMap height={height} />;
  return (
    <View style={{ gap: 6 }}>
      <View style={[styles.wrap, { height }]}>
        <MapView
          provider={mapProvider}
          ref={ref}
          style={StyleSheet.absoluteFill}
          initialRegion={{ ...value, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
          onPress={(e) => onChange(e.nativeEvent.coordinate)}
          toolbarEnabled={false}
          accessibilityLabel={t("address.mapLabel")}
        >
          <MapMarker coordinate={value} draggable onDragEnd={(e) => onChange(e.nativeEvent.coordinate)} pinColor={theme.primary} />
        </MapView>
      </View>
      <T variant="caption" muted>{t("address.dragHint")}</T>
    </View>
  );
}

/** Stands in for a map in a build that can't show one. */
function NoMap({ height }: { height: number }) {
  const { t } = useT();
  return (
    <View style={[styles.wrap, { height: Math.min(height, 120), alignItems: "center", justifyContent: "center", padding: 16 }]}>
      <T variant="bodyS" muted style={{ textAlign: "center" }}>{t("map.unavailable")}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 16, overflow: "hidden", backgroundColor: "#ECEFEE" },
});
