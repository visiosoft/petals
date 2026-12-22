import { Image } from "react-native";

/** The before and after slider is for the website. The phone apps show the after photo only. */
export function BeforeAfter({ before: _before, after, height }: { before: number; after: number; height: number; labels: { before: string; after: string } }) {
  return <Image source={after} resizeMode="cover" accessibilityIgnoresInvertColors style={{ width: "100%", height }} />;
}

