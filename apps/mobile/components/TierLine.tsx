import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppText as Text } from "./AppText";
import { useEntryTheme } from "../src/theme";

/**
 * The one tier line: badge + tier name as a single designed element.
 * A profile surface renders this exactly once; the tier never appears as
 * loose text and never inside the bio area. The label always reflects the
 * account's actual entitlement (paid tier only when membership is paid).
 */
export function TierLine({ tier, paid }: { tier: string; paid: boolean }) {
  const theme = useEntryTheme();
  const label = paid && tier === "premium" ? "Premium" : paid && tier === "pro" ? "Pro" : "Free";
  return <View accessible accessibilityRole="text" accessibilityLabel={`Current membership: ${label}`}
    style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5,
      paddingHorizontal: 9, paddingVertical: 3, borderRadius: theme.radius.pill,
      backgroundColor: paid ? theme.accentSurface : theme.elevatedSurface,
      borderWidth: StyleSheet.hairlineWidth, borderColor: paid ? theme.accent : theme.border }}>
    <Ionicons accessible={false} name={label === "Premium" ? "diamond" : label === "Pro" ? "flash" : "person"} size={12} color={paid ? theme.accentText : theme.muted} />
    <Text style={{ ...theme.type.caption, fontWeight: "800", color: paid ? theme.accentText : theme.foreground }}>{label}</Text>
  </View>;
}
