import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";

/** Turns the clock and battery light while a screen with a teal header is in front. */
export function LightStatusBar() {
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return focused ? <StatusBar style="light" /> : null;
}
