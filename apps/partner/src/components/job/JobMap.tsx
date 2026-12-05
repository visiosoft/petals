import { View } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { Icon, T, useTheme } from "@petals/mobile";
import { useT } from "../../lib/i18n";
import { mapProvider, mapsAvailable } from "../../lib/mapProvider";

/** Map with the job's address pin (phones only — see JobMap.web.tsx). */
export function JobMap({ lat, lng, title }: { lat: number; lng: number; title: string }) {
  const theme = useTheme();
  const { t } = useT();
  if (!mapsAvailable) {
    return (
      <View style={{ height: 200, borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 8, padding: 16, backgroundColor: theme.raised }}>
        <Icon name="map-outline" size={32} color={theme.primary} />
        <T variant="bodyM" style={{ fontWeight: "700", textAlign: "center" }}>{title}</T>
        <T variant="caption" muted style={{ textAlign: "center" }}>{t("map.unavailable")}</T>
      </View>
    );
  }
  return (
    <View style={{ height: 200, borderRadius: 16, overflow: "hidden", backgroundColor: theme.raised }}>
      <MapView provider={mapProvider} style={{ flex: 1 }} showsUserLocation initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: 0.06, longitudeDelta: 0.06 }}>
        <Marker coordinate={{ latitude: lat, longitude: lng }} title={title} />
      </MapView>
    </View>
  );
}
