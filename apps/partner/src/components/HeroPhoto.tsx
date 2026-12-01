import type { ReactNode } from "react";
import { Image, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hero } from "@petals/mobile";
import { cleanerHero } from "../lib/images";

/** Hero gradient with the cleaner cut-out sitting on its bottom edge, and content above it. */
export function HeroPhoto({ children, height = 260, top = true }: { children?: ReactNode; height?: number; top?: boolean }) {
  return (
    <Hero>
      <SafeAreaView edges={top ? ["top"] : []}>
        <View style={{ minHeight: height, paddingHorizontal: 20, paddingTop: 8 }}>{children}</View>
      </SafeAreaView>
      <Image
        source={cleanerHero}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        accessible={false}
        style={{ position: "absolute", right: -10, bottom: 0, width: height * 0.95, height: height * 0.95 }}
      />
    </Hero>
  );
}
