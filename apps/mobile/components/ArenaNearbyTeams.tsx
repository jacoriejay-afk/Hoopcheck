import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { useArenaNearbyTeams } from "../../../lib/directory/use-arena-nearby-teams";
import { supabase } from "../src/lib/supabase";
import { Button, Input } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { AppText as Text } from "./AppText";

export function ArenaNearbyTeams() {
  const router = useRouter(), t = useEntryTheme();
  const { country, setCountry, area, setArea, state, search } = useArenaNearbyTeams(supabase);
  const busy = state.status === "loading";
  return <View style={{ gap: 8, padding: 14, borderWidth: 1, borderColor: t.border, borderRadius: t.radius.card, backgroundColor: t.surface }}>
    <Text accessibilityRole="header" style={{ color: t.foreground, fontSize: 17, fontWeight: "800" }}>Find teams near you</Text>
    <Text style={{ color: t.muted }}>Enter a country and an optional city or area. Results are team profiles, not games or check-in venues. No device location is used.</Text>
    <Input accessibilityLabel="Country" placeholder="Country" value={country} onChangeText={setCountry} maxLength={80} />
    <Input accessibilityLabel="City or area (optional)" placeholder="City or area (optional)" value={area} onChangeText={setArea} maxLength={80}
      returnKeyType="search" onSubmitEditing={() => void search()} />
    <Button secondary disabled={busy} onPress={() => void search()}>{busy ? "Finding teams…" : "Find teams"}</Button>
    {state.status === "invalid" && <Text accessibilityLiveRegion="polite" style={{ color: t.muted }}>Enter a country and, if needed, a city or area.</Text>}
    {state.status === "error" && <Text accessibilityLiveRegion="polite" style={{ color: t.muted }}>Could not load teams. Try again.</Text>}
    {state.status === "ready" && <View style={{ gap: 6 }}>
      <Text accessibilityLiveRegion="polite" style={{ color: t.muted }}>{state.teams.length ? `Directory matches for ${[state.filter.area, state.filter.country].filter(Boolean).join(", ")}.` : "No teams match. Try the country alone or browse the directory."}</Text>
      {state.teams.map(team => <Pressable key={`${team.women}:${team.id}`} accessibilityRole="link"
        accessibilityLabel={`Open ${team.name} team profile`}
        onPress={() => router.push(team.women ? { pathname: "/womens/[id]", params: { id: team.id } } : { pathname: "/teams/[id]", params: { id: team.id } })}
        style={{ minHeight: 44, justifyContent: "center", paddingVertical: 6, borderBottomWidth: 1, borderColor: t.border }}>
        <Text style={{ color: t.foreground, fontWeight: "700" }}>{team.name}</Text>
        <Text style={{ color: t.muted }}>{[team.city, team.country].filter(Boolean).join(", ")} · {team.women ? "Women’s" : "Men’s"}</Text>
      </Pressable>)}
    </View>}
    <Button secondary onPress={() => router.push("/teams")}>Browse the full directory</Button>
  </View>;
}
