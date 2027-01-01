import {nativeFollowPrivacyEnabled,readFollowAccountMode} from "../src/native/followPrivacyClient";
import Svg, { Path } from "react-native-svg";
import { readWithDeadline } from "../src/native/readDeadline";
import { useCallback, useState } from "react";
import { Pressable, View, StyleSheet } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { BrandHeading } from "../components/BrandHeading";
import { AppText as Text } from "../components/AppText";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { supabase } from "../src/lib/supabase";
import { connectionPath, visibleConnections, visibleFollowers, type PublicConnection } from "../src/native/connectionPresentation";
import { Skeleton } from "../components/Motion";
import { collectionKind, filterCollection } from "../src/native/savedCollection";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";

export default function ConnectionsScreen() {
  const theme = useEntryTheme(); const router = useRouter();
  const { account, loading: accountLoading, error: accountError, retry } = useNativeAccount();
  const uid = account?.user.id; const role = account?.user.accountType;
  const { collection, view } = useLocalSearchParams<{ collection?: string; view?: string }>();
  const kind = collectionKind(collection);
  const peopleEnabled=nativeFollowPrivacyEnabled&&process.env.EXPO_PUBLIC_HOOPCHECK_PEOPLE_DISCOVERY_ENABLED==="true"&&!kind;
  const [selectedMode, setMode] = useState<"following" | "followers">(view === "followers" ? "followers" : "following");
  const mode = kind ? "following" : selectedMode;
  const collectionDenied = kind === "players" && !canBrowsePlayers(role);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ scope: string; rows: PublicConnection[]; failed: boolean } | null>(null);
  const scope = `${uid}:${role}:${mode}:${kind ?? ""}`;
  useFocusEffect(useCallback(() => {
    let alive = true; const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 15000);
    const load = async () => {
      if (!uid || !role || collectionDenied) { clearTimeout(deadline); return; }
      if (!nativeFollowPrivacyEnabled && mode === "followers" && role !== "fan" && role !== "player") { if (alive) setResult({ scope, rows: [], failed: false }); clearTimeout(deadline); return; }
      try {
        if(nativeFollowPrivacyEnabled&&kind!=="teams"){const gate=await readFollowAccountMode(uid,controller.signal);if(gate.status!=="ok"||controller.signal.aborted)throw Error("Connections unavailable");}
        const before = await readWithDeadline(() => supabase.auth.getSession());
        if (before.error || before.data.session?.user.id !== uid) throw new Error("Session changed");
        // Existing website RPC: read-only, no new tables, permissions or mutations.
        const response = await supabase.rpc("get_public_follow_list", { p_mode: mode, p_target_type: mode === "followers" ? role === "fan" ? "fan" : role==="player"?"player":"account" : null, p_target_id: mode === "followers" ? uid : null, p_user_id: mode === "following" ? uid : null }).setHeader("Authorization", `Bearer ${before.data.session.access_token}`).abortSignal(controller.signal);
        const after = await readWithDeadline(() => supabase.auth.getSession());
        if (controller.signal.aborted || response.error || after.error || after.data.session?.user.id !== uid || after.data.session.access_token !== before.data.session.access_token) throw new Error("Connections unavailable");
        const rows = mode === "followers" ? visibleFollowers(response.data, uid, role,nativeFollowPrivacyEnabled) : visibleConnections(response.data, role,nativeFollowPrivacyEnabled&&kind!=="teams");
        if (alive) setResult({ scope, rows, failed: false });
      } catch { if (alive) setResult({ scope, rows: [], failed: true }); }
      finally { clearTimeout(deadline); }
    };
    void load();
    return () => { alive = false; controller.abort(); clearTimeout(deadline); };
  }, [uid, role, mode, scope, collectionDenied, revision, kind]));
  const current = account && result?.scope === scope ? result : null;
  const loading = accountLoading || Boolean(account && !current);
  const shownRows = collectionDenied ? [] : filterCollection(current?.rows || [], kind);
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: theme.background }}>
    <FlashList data={shownRows} keyExtractor={(row, index) => `${row.target_type}:${row.target_id}:${index}`} contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom:theme.spacing.lg }}
      ListHeaderComponent={<View style={{ gap: theme.spacing.xs, marginBottom: theme.spacing.sm }}>
        <BrandHeading accessibilityRole="header" size="navigation">{kind === "teams" ? "Followed teams" : kind === "players" ? "Followed players" : mode === "following" ? "Following" : "Followers"}</BrandHeading>
        <Text style={{ color: theme.muted, ...theme.type.body }}>{kind ? "Your existing visible follows. This is not a separate bookmark list." : peopleEnabled ? "People and teams in your HoopCheck network." : role === "fan" ? "Teams and fans in your HoopCheck network." : "People and teams you follow. Private profiles are not listed."}</Text>
        {!kind ? <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: theme.spacing.sm }}>{(["following", "followers"] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: value === mode }} onPress={() => setMode(value)} style={({ pressed }) => ({ flex: 1, minHeight: theme.touch.standard, justifyContent: "center", paddingHorizontal: theme.spacing.sm, borderBottomWidth: 2, borderBottomColor: mode === value ? theme.accent : theme.border, opacity: pressed ? .7 : 1 })}><Text style={{ color: theme.foreground, fontWeight: "700" }}>{value === "following" ? "Following" : "Followers"}</Text></Pressable>)}</View> : null}
      </View>}
      renderItem={({ item }) => { const path = item.target_type === "fan" && !peopleEnabled ? null : connectionPath(item, role || "",peopleEnabled); const content = <><View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "transparent", alignItems: "center", justifyContent: "center" }}><Svg width={34} height={34} viewBox="0 0 100 100" style={{ position: "absolute" }}><Path d="M25 3H75L97 25V75L75 97H25L3 75V25Z" fill={theme.button} /></Svg><Text style={{ color: theme.onButton, fontWeight: "800" }}>{(item.display_name || "HC").slice(0, 1).toUpperCase()}</Text></View><View style={{ flex: 1, minWidth: 0 }}><Text style={{ color: theme.foreground, fontWeight: "700" }}>{item.display_name || "HoopCheck member"}</Text><Text style={{ color: theme.muted, ...theme.type.caption }}>{item.target_type === "team" ? "Team" : item.target_type === "fan" ? "Fan" : item.target_type==="account" ? item.account_type : "Player"}</Text></View>{path ? <Text style={{ color: theme.accent }}>→</Text> : null}</>;
        const style = { flexDirection: "row" as const, alignItems: "center" as const, gap: theme.spacing.sm, paddingVertical: theme.spacing.xs, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border };
        return path ? <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: item.target_type === "team" ? "/teams/[id]" : path.startsWith("/people/") ? "/people/[id]" : "/players/[id]", params: { id: item.target_type === "team" ? item.target_id : item.id || item.target_id } })} style={({ pressed }) => [style, { opacity: pressed ? .7 : 1 }]}>{content}</Pressable> : <View style={style}>{content}</View>;
      }}
      ListEmptyComponent={collectionDenied && account ? <Text accessibilityRole="alert" style={{color:theme.muted}}>Player profiles are unavailable for your account.</Text> : loading ? <Skeleton /> : !account || current?.failed ? <View style={{ gap: theme.spacing.md }}><Text accessibilityRole="alert" style={{ color: theme.muted }}>{account ? "Connections could not be loaded. Please try again." : accountError || "Reconnect to verify your account."}</Text><Button secondary onPress={() => account ? setRevision(value => value + 1) : retry()}>Try again</Button></View> : <View style={{ gap: theme.spacing.sm }}><Text style={{ color: theme.foreground, ...theme.type.section }}>{kind ? "No visible follows in this collection" : "No public connections yet"}</Text><Text style={{ color: theme.muted }}>Only real, visible follow relationships appear here.</Text></View>}
    />
  </SafeAreaView>;
}

export { RouteErrorBoundary as ErrorBoundary } from "../components/RouteErrorBoundary";
