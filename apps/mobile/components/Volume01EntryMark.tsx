import { StyleSheet, View } from "react-native";
import { AppText as Text } from "./AppText";

/** Season identity only. Rendering it never opens rewards or changes access. */
export function Volume01EntryMark({ ink, accent, centered = false }: {
  ink: string;
  accent: string;
  centered?: boolean;
}) {
  return <View testID="volume01-entry-mark" style={[
    styles.row, centered && styles.centered,
  ]}>
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.stripes}>
      <View style={[styles.stripe, { backgroundColor: accent }]} />
      <View style={[styles.stripe, styles.shortStripe, { backgroundColor: accent }]} />
    </View>
    <Text accessibilityLabel="Volume 01 Tip-Off" style={[styles.label, { color: ink }]}>VOLUME 01 · TIP-OFF</Text>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 8, flexShrink: 1 },
  centered: { alignSelf: "center" },
  stripes: { width: 13, height: 15, flexDirection: "row", alignItems: "center", gap: 3 },
  stripe: { width: 4, height: 14, borderRadius: 1, transform: [{ skewX: "-18deg" }] },
  shortStripe: { height: 9 },
  label: { fontSize: 12, fontWeight: "700", letterSpacing: 1, flexShrink: 1, writingDirection: "ltr" },
});
