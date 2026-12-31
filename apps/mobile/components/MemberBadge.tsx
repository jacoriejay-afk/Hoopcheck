import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";

const roles = {
  player: { label: "Player", icon: "basketball-outline", ink: "#1769aa", fill: "#e3f1ff" },
  fan: { label: "Fan", icon: "heart-outline", ink: "#9c3d70", fill: "#fce8f3" },
  coach: { label: "Coach", icon: "clipboard-outline", ink: "#6e42a0", fill: "#f1e8ff" },
  agent: { label: "Agent", icon: "briefcase-outline", ink: "#875311", fill: "#fff0d3" },
  scout: { label: "Scout", icon: "eye-outline", ink: "#087369", fill: "#d9f7f0" },
  manager: { label: "Manager", icon: "people-outline", ink: "#435797", fill: "#e7edff" },
  team: { label: "Team", icon: "shield-outline", ink: "#435797", fill: "#e7edff" },
} as const;

/** A role describes the account. Verification is shown only for a confirmed flag. */
export function MemberBadge({ role, verified = false }: { role?: string | null; verified?: boolean }) {
  const key = role?.toLowerCase();
  const item = key && Object.prototype.hasOwnProperty.call(roles, key) ? roles[key as keyof typeof roles] : undefined;
  if (!item && !verified) return null;
  return <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
    {item ? <View accessible accessibilityLabel={item.label} style={{ flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: item.fill, borderRadius: 20, paddingHorizontal: 7, paddingVertical: 3 }}>
      <Ionicons accessible={false} name={item.icon} size={12} color={item.ink} />
      <Text style={{ color: item.ink, fontSize: 11, fontWeight: "700" }}>{item.label}</Text>
    </View> : null}
    {verified ? <View accessible accessibilityLabel="Verified player" style={{ flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "#e3f1ff", borderRadius: 20, paddingHorizontal: 7, paddingVertical: 3 }}>
      <Ionicons accessible={false} name="checkmark-circle" size={12} color="#1769aa" />
      <Text style={{ color: "#1769aa", fontSize: 11, fontWeight: "700" }}>Verified</Text>
    </View> : null}
  </View>;
}
