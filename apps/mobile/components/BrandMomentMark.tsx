import { Image, View } from "react-native";
import { useEntryTheme } from "../src/theme";

// Metro requires these literal asset references to bundle the approved artwork.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const darkMark = require("../assets/hoopcheck-mark.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const lightMark = require("../assets/hoopcheck-mark-light.png");

export type BrandMomentProps = { kind: "empty" | "confirmed"; size?: number; play?: boolean };

export function BrandMomentMark({ size }: { size: number }) {
  const { dark } = useEntryTheme();
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
    <Image accessible={false} alt="" resizeMode="contain" source={dark ? darkMark : lightMark}
      style={{ width: size * 0.62, height: size * 0.62 }} />
  </View>;
}
