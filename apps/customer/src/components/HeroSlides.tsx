import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, View } from "react-native";
import { T } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { heroExamples } from "../lib/beforeAfter";
import { BeforeAfter } from "./BeforeAfter";

/** How long each hero picture stays before the next one. */
const SLIDE_MS = 2000;

/**
 * The hero's picture area: the main photo, then each before and after pair, changing on a timer.
 * The timer waits while the pointer is over it, so a visitor can drag the before and after line.
 */
export function HeroSlides({ photo }: { photo: ReactNode }) {
  const tr = useT();
  const count = 1 + heroExamples.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [height, setHeight] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  const example = heroExamples[index - 1];

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, paused, count]);

  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 600, useNativeDriver: false }).start();
  }, [index, fade]);

  return (
    <View onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={{ flex: 1, overflow: "hidden" }}>
      <Animated.View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, opacity: fade }}>
        {example ? (
          <BeforeAfter key={index} before={example.before} after={example.after} height={height} labels={{ before: tr.pick("Before", "Antes"), after: tr.pick("After", "Después") }} />
        ) : (
          photo
        )}
      </Animated.View>
      <View style={{ position: "absolute", right: 12, bottom: 12, alignItems: "flex-end", gap: 6 }}>
        <View style={{ flexDirection: "row", paddingHorizontal: 4, borderRadius: 999, backgroundColor: "rgba(7,16,46,0.55)" }}>
          {Array.from({ length: count }, (_, i) => (
            <Pressable key={i} accessibilityRole="button" accessibilityLabel={tr.pick(`Picture ${i + 1} of ${count}`, `Foto ${i + 1} de ${count}`)} accessibilityState={{ selected: i === index }} onPress={() => setIndex(i)} style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}>
              <View style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: i === index ? "#C9892B" : "#FFFFFF" }} />
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
