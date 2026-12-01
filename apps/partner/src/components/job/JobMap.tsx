import { View } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { useTheme } from "@petals/mobile";

/** Map with the job's address pin (phones only — see JobMap.web.tsx). */
export function JobMap({ lat, lng, title }: { lat: number; lng: number; title: string }) {
  const theme = useTheme();
  return (
    <View style={{ height: 200, borderRadius: 16, overflow: "hidden", backgroundColor: theme.raised }}>
      <MapView style={{ flex: 1 }} showsUserLocation initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: 0.06, longitudeDelta: 0.06 }}>
        <Marker coordinate={{ latitude: lat, longitude: lng }} title={title} />
      </MapView>
    </View>
  );
}
