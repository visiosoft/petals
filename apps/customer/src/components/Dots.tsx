import { Image, View } from "react-native";
import { dotsGlobe, dotsWave } from "../lib/images";
import { useWide } from "./site";

/** The dotted wave and globe behind every navy band. Put it first inside the band. */
export function Dots() {
  const wide = useWide();
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" }}>
      <Image source={dotsWave} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: "absolute", top: 0, left: 0, width: wide ? 300 : 140, height: "100%", opacity: 0.6 }} />
      <Image source={dotsGlobe} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: "absolute", top: 0, right: 0, width: wide ? 520 : 220, height: "100%" }} />
    </View>
  );
}
