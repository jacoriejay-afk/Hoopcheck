import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GlassCard, Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { playerProfileReadiness } from "../src/native/playerProfileReadiness";
import type { PlayerProfile } from "../src/native/playerProfiles";

/** Parent mounts this only for the currently verified owner account. */
export function PlayerProfileReadiness({ player, onEdit, onVerify }: {
  player: PlayerProfile; onEdit: () => void; onVerify: () => void;
}) {
  const t = useEntryTheme();
  const { items, completed, total } = playerProfileReadiness(player);
  return <GlassCard style={{ padding: 16, gap: 12 }}>
    <Text accessibilityRole="header" style={{ color: t.foreground, fontSize: 19, fontFamily: "HoopCheckDisplay" }}>Build your player profile</Text>
    <Text style={{ color: t.foreground, fontWeight: "700" }}>{completed} of {total} profile details ready</Text>
    <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: completed }} style={{ height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: t.border }}>
      <View style={{ height: 6, width: `${completed / total * 100}%`, backgroundColor: t.accent }} />
    </View>
    {items.map(item => <View key={item.label} accessible accessibilityLabel={item.label + (item.complete ? ", present" : ", not shown")} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
      <Ionicons name={item.complete ? "checkmark-circle" : "ellipse-outline"} size={18} color={item.complete ? t.success : t.muted} />
      <Text style={{ color: t.foreground, flex: 1 }}>{item.label}</Text>
      <Text style={{ color: t.muted, fontSize: 12 }}>{item.complete ? "Ready" : "Not shown"}</Text>
    </View>)}
    <Text style={{ color: t.muted, fontSize: 12 }}>Based on details currently shown on your profile. A photo may still be under review. Current team and location are optional. This is not a verification or Trust Score.</Text>
    {completed < total ? <Button secondary onPress={onEdit}>Update my profile</Button> : null}
    <Text style={{ color: t.foreground, fontWeight: "700" }}>Professional verification: {player.player_verified === true ? "Recorded" : "Not recorded"}</Text>
    <Button secondary onPress={onVerify}>Open Verification Center</Button>
  </GlassCard>;
}
