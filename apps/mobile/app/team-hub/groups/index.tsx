import { GroupMasthead, GroupSwitchLink } from "../../../components/GroupCourtside";
import { Skeleton } from "../../../components/Motion";
import { EntityArtwork } from "../../../components/EntityArtwork";
import { useEffect, useState } from "react";
import { FlatList, Pressable, TextInput, View } from "react-native";
import { AppText as Text } from "../../../components/AppText";
import { useFocusEffect, useRouter } from "expo-router";
import { Button, PressableCard } from "../../../src/primitives";
import { useEntryTheme } from "../../../src/theme";
import { useNativeAccount } from "../../../src/native/useNativeAccount";
import { useNetwork } from "../../../src/native/network";
import { supabase } from "../../../src/lib/supabase";
import { readClubGroups, readJoinedClubGroups, type ClubGroupSide } from "../../../src/native/clubGroups";
export default function ClubGroups() {
  const theme = useEntryTheme();
  const router = useRouter();
  const { account, loading: accountLoading, error: accountError, retry, refreshOnFocus } = useNativeAccount();
  const { offline } = useNetwork();
  const [mode, setMode] = useState<"discover" | "joined">("discover");
  const [side, setSide] = useState<ClubGroupSide>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const uid = account?.user.id;
  const scope = `${uid ?? ""}:${query}:${page}:${mode}:${side}`;
  const [result, setResult] = useState<{ scope: string; data: Awaited<ReturnType<typeof readClubGroups>> } | null>(null);
  const [error, setError] = useState("");
  const [logos,setLogos] = useState<{scope:string;items:Record<string,{url:string|null;bg:string|null}>}>({scope:"",items:{}});
  useFocusEffect(refreshOnFocus);
  useEffect(() => {
    if (!uid || offline) { setResult(null); return; }
    let valid = true;
    setResult(previous=>previous?.scope===scope?previous:null); setError("");
    const timer = setTimeout(() => { void (mode === "joined" ? readJoinedClubGroups(supabase, uid, query, page, side) : readClubGroups(supabase, query, page, side)).then(data => { if (valid) setResult({ scope, data }); }).catch(() => { if (valid) setError("Club groups could not load. Try again."); }); }, query ? 250 : 0);
    return () => { valid = false; clearTimeout(timer); };
  }, [uid, query, page, mode, side, scope, offline, revision]);
  const current = !offline && result?.scope === scope ? result.data : null;
  useEffect(()=>{
    const groups=current?.groups ?? [];
    const ids=[...new Set(groups.map(item=>item.team_id))].slice(0,50);
    if(!uid || offline || !ids.length){setLogos({scope:"",items:{}});return;}
    let active=true;
    const controller=new AbortController();
    void Promise.all([
      supabase.from("teams").select("id,logo_url,logo_bg").in("id",ids).abortSignal(controller.signal),
      supabase.from("womens_teams").select("id,logo_url,logo_bg").in("id",ids).abortSignal(controller.signal),
    ]).then(results=>{
      if(!active)return;
      const items:Record<string,{url:string|null;bg:string|null}>={};
      for(const response of results)if(!response.error)for(const item of response.data??[])if(ids.includes(item.id))
        items[item.id]={url:item.logo_url,bg:item.logo_bg};
      setLogos({scope,items});
    }).catch(()=>{if(active)setLogos({scope,items:{}});});
    return()=>{active=false;controller.abort();};
  },[uid,offline,current?.groups,scope]);
  const header = <View style={{ gap: theme.spacing.sm }}><GroupMasthead eyebrow="TEAM FAN GROUPS" title="Find your club" description="Follow the conversation with supporters of your team." />
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 6, padding: 4, borderRadius: 15, borderCurve: "continuous", borderWidth: 1, borderColor: theme.glassBorder, backgroundColor: theme.elevatedSurface }}>{(["discover", "joined"] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: mode === value }} onPress={() => { setMode(value); setPage(0); }} style={({ pressed }) => ({ minHeight: 44, flex: 1, justifyContent: "center", alignItems: "center", borderRadius: 11, backgroundColor: mode === value ? theme.accentSurface : "transparent", opacity: pressed ? .7 : 1 })}><Text style={{ color: mode === value ? theme.accent : theme.foreground, fontFamily: theme.type.ui.fontFamily, fontWeight: "700", fontSize: 13 }}>{value === "discover" ? "Discover" : "Joined groups"}</Text></Pressable>)}</View>
      <View accessibilityRole="tablist" accessibilityLabel="Basketball division" style={{ flexDirection: "row", gap: 6 }}>{([{value:"all",label:"All clubs"},{value:"mens",label:"Men’s"},{value:"womens",label:"Women’s"}] as const).map(option => <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{selected:side===option.value}} onPress={()=>{setSide(option.value);setPage(0);}} style={({pressed})=>({flex:1,minHeight:44,alignItems:"center",justifyContent:"center",borderRadius:11,borderWidth:1,borderColor:side===option.value?theme.accent:theme.glassBorder,backgroundColor:side===option.value?theme.accentSurface:theme.glassFill,opacity:pressed ? .7 : 1})}><Text style={{color:side===option.value?theme.accent:theme.foreground,fontFamily:theme.type.ui.fontFamily,fontWeight:"700",fontSize:13}}>{option.label}</Text></Pressable>)}</View>
      <GroupSwitchLink label="Independent HoopGroups communities" detail="Find groups by basketball interest, not club." onPress={() => router.push("/hoopgroups")} />
      <TextInput accessibilityLabel="Search club groups" placeholder="Search club groups" placeholderTextColor={theme.muted} maxLength={120} value={query} onChangeText={value => { setQuery(value); setPage(0); }} style={{ minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, color: theme.foreground, backgroundColor: theme.glassFill, borderColor: theme.glassBorder, borderWidth: 1, borderRadius: 13 }} />
      {accountError || error || offline ? <Text accessibilityRole="alert" style={{ color: theme.muted }}>{offline ? "Reconnect to browse club groups." : error || accountError}</Text> : null}
      {!account && !accountLoading ? <Button secondary onPress={retry}>Verify account again</Button> : null}
    </View>;
  return <View style={{ flex: 1, backgroundColor: theme.background }}>
    <FlatList style={{ flex: 1 }} ListHeaderComponent={header} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" data={current?.groups ?? []} keyExtractor={group => group.team_id} contentContainerStyle={{ padding: 16, paddingBottom: 28, gap: 10, alignSelf: "center", maxWidth: 700, width: "100%" }} renderItem={({ item }) => <PressableCard accessibilityRole="button" accessibilityLabel={`Open club group: ${item.group_name}`} onPress={() => router.push({ pathname: "/team-hub/groups/[teamId]", params: { teamId: item.team_id } })}><View style={{ flexDirection: "row", gap: theme.spacing.sm, alignItems: "center" }}><EntityArtwork name={item.group_name} kind="teams" size={40} logoUrl={logos.scope===scope?logos.items[item.team_id]?.url:null} logoBg={logos.scope===scope?logos.items[item.team_id]?.bg:null} /><View style={{flex:1,minWidth:0,gap:3}}><Text numberOfLines={2} style={{ ...theme.type.section, fontFamily: theme.type.ui.fontFamily, color: theme.foreground }}>{item.group_name}</Text><Text style={{ color: theme.muted, fontSize: 12 }}>{mode === "joined" ? "Joined club group" : side === "womens" ? "Women’s club fan group" : side === "mens" ? "Men’s club fan group" : "Club fan group"}</Text></View><Text accessible={false} style={{ color: theme.accentText, fontSize: 20 }}>›</Text></View></PressableCard>} ListEmptyComponent={accountLoading || (!current && uid && !offline && !error) ? <Skeleton /> : <View style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}><Text accessibilityRole="header" style={{ ...theme.type.title, color: theme.foreground }}>Team Fan Groups</Text><Text style={{ color: theme.muted }}>{accountLoading || (!current && uid && !offline && !error) ? "Loading club groups…" : current ? query.trim() ? "No club groups match this search." : mode === "joined" ? "You haven’t joined any club groups yet." : "No club groups are listed yet." : "Club groups are unavailable."}</Text>{error ? <Button secondary onPress={() => setRevision(value => value + 1)}>Retry club groups</Button> : null}</View>} ListFooterComponent={page > 0 || current?.more ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.md }}><Button secondary disabled={page === 0} onPress={() => setPage(value => value - 1)}>Previous</Button><Button secondary disabled={!current?.more} onPress={() => setPage(value => value + 1)}>Next</Button></View> : null} />
  </View>;
}
