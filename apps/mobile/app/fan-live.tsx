import { BrandedRefreshFeedback, refreshMarkTint } from "../components/BrandedRefreshFeedback";
import { GlassSurface } from "../components/GlassSurface";
import { Scoreboard } from "../components/Scoreboard";
import { ContentLoadingPlaceholder } from "../components/ContentLoadingPlaceholder";
import { HoopCheckLoading } from "../components/HoopCheckLoading";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { gamePredictionTransport } from "../src/native/gamePredictionSession";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SectionList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Button } from "../src/primitives";
import { GameChat } from "../components/GameChat";
import { GamePrediction } from "../components/GamePrediction";
import { ArenaAttendance } from "../components/ArenaAttendance";
import { ArenaSelfAttendance } from "../components/ArenaSelfAttendance";
import { nativeArenaSelfEnabled } from "../src/native/arenaSelfCheckIn";
import { NATIVE2_ENABLED } from "../src/lib/native2/contracts";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { requireOnline, useNetwork } from "../src/native/network";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { readBasketballSide, readLinkedLiveGame, readLiveGames, saveBasketballSide } from "../src/native/liveGames";
import { readWithDeadline } from "../src/native/readDeadline";
import { liveScheduleView } from "../src/native/liveScheduleView";
import { gameDisplayState, lastCheckedLabel } from "../src/native/gameFreshness";
import { partitionGameSections, type GameSection } from "../src/native/gameSections";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
type Games = Awaited<ReturnType<typeof readLiveGames>>;
export default function LiveGames() {
  const theme = useEntryTheme();
  const router = useRouter();
  const { gameId, side: requestedSide, section: requestedSection } = useLocalSearchParams<{ gameId?: string; side?: string; section?: string }>();
  const exactId = typeof gameId === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(gameId) ? gameId.toLowerCase() : null;
  const { account, loading: accountLoading, error: accountError, retry, refreshOnFocus } = useNativeAccount();
  const { offline } = useNetwork();
  const active = useActiveScreen();
  useFocusEffect(refreshOnFocus);
  const uid = account?.user.id;
  const [error, setError] = useState("");
  const [scheduleFailure, setScheduleFailure] = useState<string | null>(null);
  const [preferenceFailure, setPreferenceFailure] = useState<string | null>(null);
  const [sideRevision,setSideRevision]=useState(0);
  const [sideChoice, setSideChoice] = useState<{ owner: string; side: "mens" | "womens" } | null>(null);
  const side = sideChoice && sideChoice.owner === uid ? sideChoice.side : "mens";
  const [savingSide, setSavingSide] = useState(false);
  const [panel, setPanel] = useState<"chat" | "predictions">("chat");
  useEffect(() => { if (account?.user.accountType === "player" && !account.features.canUseLiveGameChat) setPanel("predictions"); }, [account?.user.accountType, account?.features.canUseLiveGameChat]);
  const allowed = Boolean(uid && !offline && (account.features.canUseLiveGameHub || account.user.accountType === "player"));
  const scope = `${uid ?? ""}:${side}:${account?.features.canUseLiveGameHub ? "hub" : "predictions"}:${exactId ?? ""}`;
  useEffect(() => {
    if (!allowed || !uid) { setSideChoice(null); setPreferenceFailure(null); return; }
    setPreferenceFailure(null);
    let valid = true;
    void readBasketballSide(supabase, uid).then(value => { if (valid) setSideChoice({ owner: uid, side: account?.features.canSwitchBasketballSide && (requestedSide === "mens" || requestedSide === "womens") ? requestedSide : value }); }).catch(() => { if (valid) setPreferenceFailure(uid); });
    return () => { valid = false; };
  }, [allowed, uid, requestedSide, account?.features.canSwitchBasketballSide, sideRevision]);
  const viewer = useRef({ scope, allowed });
  useLayoutEffect(() => { viewer.current = { scope, allowed }; }, [scope, allowed]);
  const [snapshot, setSnapshot] = useState<{ scope: string; data: Games; checkedAtMs: number } | null>(null);
  const [clockMs, setClockMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshGames = useRef<(() => void) | null>(null);
  const [presence,setPresence]=useState<{scope:string; observedAt:number; counts:Record<string,number>}|null>(null);
  const [countryFocus,setCountryFocus]=useState("");
  const [leagueFocus,setLeagueFocus]=useState("");
  const [allGroups,setAllGroups]=useState(false);
  const [expandedGroups,setExpandedGroups]=useState<string[]>([]);
  useEffect(() => {
    if (!active) return;
    setClockMs(Date.now());
    const ticker = setInterval(() => setClockMs(Date.now()), 30000);
    return () => clearInterval(ticker);
  }, [active]);
  useEffect(() => {
    const canOpenLinkedGame = Boolean(exactId && account?.features.canUseLiveGameHub);
    if (!allowed || !uid) { setSnapshot(null);setPresence(null);return; }
    if (!active || (!canOpenLinkedGame && sideChoice?.owner !== uid)) return;
    let presenceRequest: AbortController | undefined;
    let valid = true, inFlight = false, hasSnapshot = snapshot?.scope === scope;
    const load = async (manual = false) => {
      if (inFlight) return;
      if (manual) setRefreshing(true);
      inFlight = true;
      setLoading(!hasSnapshot);
      setError("");
      try {
        const { data, error: authError } = await readWithDeadline(()=>supabase.auth.getSession(),5000);
        if (authError || data.session?.user.id !== uid) throw new Error("Missing session");
        const games = exactId && account.features.canUseLiveGameHub
          ? await readLinkedLiveGame(supabase, exactId, uid, data.session.access_token)
          : await readLiveGames(supabase, side, account.features.canUseLiveGameHub ? null : { origin, token: data.session.access_token }, new Date(), gamePredictionTransport(firstPartyJsonFetch));
        if (valid && viewer.current.scope === scope && viewer.current.allowed) {
          setSnapshot({ scope, data: games, checkedAtMs: Date.now() });
          setScheduleFailure(current => current === scope ? null : current);
          hasSnapshot = true;
          setClockMs(Date.now());
        }
        // Presence counts are best-effort, never used to decide whether a game is LIVE.
        if (!exactId&&account.features.canUseLiveGameChat && valid && viewer.current.scope === scope && viewer.current.allowed) {
          const observedAt=Date.now();
          const recent = new Date(observedAt - 75_000).toISOString();
          const controller = new AbortController();
          presenceRequest = controller;
          const presenceDeadline = setTimeout(() => controller.abort(), 5000);
          const present = await supabase.from("fan_live_chat_presence")
            .select("game_id",{count:"exact"}).gt("last_seen_at", recent).limit(1500)
            .setHeader("Authorization","Bearer "+data.session.access_token).abortSignal(controller.signal)
            .then(result => result, () => null);
          clearTimeout(presenceDeadline);
          if (valid && viewer.current.scope===scope) {
            const rows=present?.data;
            if(controller.signal.aborted||!present||present.error||!Array.isArray(rows)||rows.length!==present.count){setPresence(null);}
            else {
              const session=await readWithDeadline(()=>supabase.auth.getSession(),5000).catch(()=>null);
              if(!valid||viewer.current.scope!==scope)return;
              if(session?.error||session?.data.session?.user.id!==uid||session.data.session.access_token!==data.session.access_token){setPresence(null);return;}
              const ids=new Set(games.games.map(game=>game.id));
              const counts:Record<string,number>={};
              for (const row of rows) if(ids.has(row.game_id)) counts[row.game_id]=(counts[row.game_id]||0)+1;
              setPresence({scope,observedAt,counts});
            }
          }
        } else if(valid) setPresence(null);
      } catch { if (valid && viewer.current.scope === scope) {
        setSnapshot(current => current?.scope === scope ? current : null);
        setScheduleFailure(scope);
      } }
      finally { inFlight = false; if (valid) { setLoading(false); setRefreshing(false); } }
    };
    refreshGames.current = () => { void load(true); };
    void load();
    const timer = setInterval(() => void load(), 20_000);
    return () => {
      valid = false;
      refreshGames.current = null;
      presenceRequest?.abort();
      clearInterval(timer);
      setRefreshing(false);
    };
  }, [allowed, uid, active, side, sideChoice?.owner, scope, exactId, account?.features.canUseLiveGameHub,account?.features.canUseLiveGameChat]);
  const data = allowed && snapshot?.scope === scope ? snapshot.data : null;
  const game = exactId ? data?.games.find(item => item.id === exactId) : undefined;
  const checkedAtMs = data && snapshot?.scope === scope ? snapshot.checkedAtMs : null;
  const activeLiveCount = data?.games.filter(item => gameDisplayState(item, clockMs, checkedAtMs).isLive).length ?? 0;
  const textStyle = { color: theme.foreground };
  const refresh = () => {
    if (preferenceFailure === uid && !exactId) setSideRevision(value => value + 1);
    else if (refreshGames.current) refreshGames.current();
    else if (sideChoice?.owner !== uid) setSideRevision(value => value + 1);
  };
  async function chooseSide(value: "mens" | "womens") {
    if (!account?.features.canSwitchBasketballSide || !uid || sideChoice?.owner !== uid || savingSide) return;
    setSavingSide(true); setError("");
    try {
      await requireOnline();
      const session = await supabase.auth.getSession();
      if (session.error || session.data.session?.user.id !== uid || !viewer.current.allowed) throw new Error("Session changed");
      await saveBasketballSide(supabase, uid, value);
      if (viewer.current.scope === scope) {setSideChoice({ owner: uid, side: value });setCountryFocus("");setLeagueFocus("");setExpandedGroups([]);setAllGroups(false);}
    } catch { if (viewer.current.scope === scope) setError("Basketball preference could not be saved. Try again."); }
    finally { setSavingSide(false); }
  }
  // Section links select only a known view. Permissions and game reads above stay authoritative.
  const initialSection = requestedSection === "results" && !exactId ? "results" : "current";
  const [gameSection,setGameSection] = useState<GameSection>(initialSection);
  useEffect(() => {
    setGameSection(initialSection); setCountryFocus(""); setLeagueFocus(""); setExpandedGroups([]); setAllGroups(false);
  }, [initialSection]);
  const partitionedGames = useMemo(()=>partitionGameSections(data?.games ?? [],clockMs,checkedAtMs),[data,clockMs,checkedAtMs]);
  const sectionGames = partitionedGames[gameSection];
  const isExactRoomRead = Boolean(exactId && account?.features.canUseLiveGameHub);
  const scheduleView = liveScheduleView({
    hasSnapshot: Boolean(data), linkedRoom: isExactRoomRead, hasLinkedGame: Boolean(game),
    failed: scheduleFailure === scope || (!isExactRoomRead && preferenceFailure === uid),
    loading, visibleCount: sectionGames.length,
  });
  function chooseGameSection(value:GameSection){setGameSection(value);setCountryFocus("");setLeagueFocus("");setExpandedGroups([]);setAllGroups(false);}
  const discovery = useMemo(() => {
    const games = sectionGames;
    const countries = new Map<string,number>();
    const leagues = new Map<string,number>();
    for(const game of games){
      const country=game.country||"Other countries", league=game.league_name||"Other leagues";
      countries.set(country,(countries.get(country)||0)+1);
      leagues.set(league,(leagues.get(league)||0)+1);
    }
    const popular=(map:Map<string,number>)=>[...map].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
    return {countries:popular(countries),leagues:popular(leagues)};
  }, [sectionGames]);
  const presenceFresh=active&&allowed&&account?.features.canUseLiveGameChat&&presence?.scope===scope&&clockMs-presence.observedAt<75_000;
  const { sections, groupCount } = useMemo(() => {
    const leagueGroups = new Map<string, Games["games"]>();
    for (const item of sectionGames) {
      const country = item.country || "Other countries", league = item.league_name || "Other leagues";
      if ((countryFocus && country !== countryFocus) || (leagueFocus && league !== leagueFocus)) continue;
      const key = country + " / " + league;
      const rows = leagueGroups.get(key) ?? [];
      rows.push(item);
      leagueGroups.set(key, rows);
    }
    const rankedGroups = [...leagueGroups].map(([title, rows]) => ({
      title,
      rows,
      chatting: presenceFresh&&presence ? rows.reduce((count, game) => count + (presence.counts[game.id] ?? 0), 0) : 0,
      live: rows.filter(game => gameDisplayState(game, clockMs, checkedAtMs).isLive).length,
    })).sort((a, b) => b.chatting - a.chatting || b.live - a.live || b.rows.length - a.rows.length || a.title.localeCompare(b.title));
    return {
      groupCount: rankedGroups.length,
      sections: (allGroups ? rankedGroups : rankedGroups.slice(0, 4)).map(({ title, rows, chatting }) => ({
        title, total: rows.length, chatting, data: expandedGroups.includes(title) ? rows : rows.slice(0, 3),
      })),
    };
  }, [sectionGames, countryFocus, leagueFocus, presence, presenceFresh, clockMs, checkedAtMs, allGroups, expandedGroups]);
  if (accountLoading) return <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: "center" }}><HoopCheckLoading label="Checking Game Center access…" /></View>;
  if (!allowed || !account) return <View style={{ flex: 1, backgroundColor: theme.background, padding: 24, gap: 16, justifyContent: "center" }}>
    <Text accessibilityRole="header" style={{ color: theme.foreground, fontFamily: "HoopCheckDisplay", fontSize: 26 }}>Game Center</Text>
    <Text style={textStyle}>{offline ? "You’re offline. Reconnect to verify game access." : account ? "Live Games chat is available to eligible Pro and Premium members. Free players retain game predictions." : accountError || "Sign in to verify Game Center access."}</Text>
    {!account || offline ? <Button secondary onPress={retry}>Verify access again</Button> : null}
    <Button secondary onPress={() => router.push("/account")}>Your account</Button>
  </View>;
  const chatEnabled = active && account.features.canUseLiveGameChat && !offline;
  const showDiscovery = Boolean(data && scheduleView !== "missing-link" && !isExactRoomRead);
  const emptySchedule = scheduleView === "checking" ? <ContentLoadingPlaceholder variant="fixtures" label="Checking current fixtures" />
    : <View style={{ gap: 12 }}>
      <Text accessibilityLiveRegion="polite" style={textStyle}>{scheduleView==="error"
        ? preferenceFailure===uid&&!isExactRoomRead ? "Game preferences could not load." : "Game data could not load. No current scores were verified."
        : scheduleView==="missing-link" ? "This game could not be found or isn’t available for your account."
        : exactId ? "This game isn’t in the available schedule."
        : sectionGames.length ? "No games match those country or league filters."
        : gameSection==="current" ? "No live or upcoming games in the current schedule."
        : gameSection==="results" ? "No reported results in the current schedule."
        : "No fixtures needing updates in the current schedule."}</Text>
      {scheduleView!=="missing-link"?<Button secondary disabled={refreshing} onPress={refresh}>{scheduleView==="error"?"Try again":"Refresh games"}</Button>:null}
    </View>;
  return <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={100} style={{ flex: 1, backgroundColor: theme.background }}>
    <View style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
      {!game ? <>
      <GlassSurface navigation branded style={{borderRadius:20,padding:12,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:2,borderBottomColor:theme.accent}}><View style={{flex:1,gap:3}}><Text style={{color:theme.accentSoft,fontWeight:"800",fontSize:10,letterSpacing:1.5}}>COURTSIDE SCOREBOARD</Text><Text style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:23}}>Game day</Text></View><View style={{alignItems:"flex-end"}}><Text style={{color:theme.foreground,fontSize:28,fontWeight:"800",fontVariant:["tabular-nums"]}}>{data?activeLiveCount:"—"}</Text><Text style={{color:theme.muted,fontSize:10}}>Reported live</Text></View></GlassSurface>
      {account.features.canSwitchBasketballSide ? <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 12, padding: 0, borderBottomWidth: 1, borderColor: theme.border }}>{(["mens", "womens"] as const).map(value => <Pressable key={value} accessibilityRole="tab" aria-selected={side === value} accessibilityState={{ selected: side === value }} disabled={savingSide || sideChoice?.owner !== uid} onPress={() => void chooseSide(value)} style={{ flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center", borderBottomWidth: side === value ? 3 : 0, borderColor: theme.accent }}><Text style={{ color: side === value ? theme.accent : theme.foreground, fontWeight: "800" }}>{value === "mens" ? "Men" : "Women"}</Text></Pressable>)}</View> : <Text style={{ color: theme.muted }}>{side === "mens" ? "Men’s basketball" : "Women’s basketball"}</Text>}</> : null}
      {data ? <Text testID="game-data-checked" style={{ color: theme.muted, fontSize: 12 }}>
        {lastCheckedLabel(checkedAtMs!, clockMs)} · {activeLiveCount ? `${activeLiveCount} reported live` : "No games currently reported live"} · Provider scores may lag
      </Text> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: theme.muted }}>{error}</Text> : null}
      {scheduleView==="stale" ? <View style={{ gap: 8 }}><Text accessibilityRole="alert" style={{ color: theme.muted }}>Could not refresh. Previously checked scores may be outdated.</Text><Button secondary disabled={refreshing} onPress={refresh}>Retry game refresh</Button></View> : null}
      {gameId ? <Button secondary onPress={() => router.replace({pathname:"/fan-live",params:{side}})}>All games</Button> : null}
    </View>
    {game ? <View style={{ flex: 1, paddingHorizontal: 12, paddingBottom: 12, gap: 8 }}>
      <GlassSurface solid style={{ padding: 0, borderRadius: theme.radius.hero, borderWidth: 0 }}><Scoreboard game={game} teams={data?.teams || {}} checkedAtMs={checkedAtMs ?? undefined} nowMs={clockMs} featured active={active} /></GlassSurface>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 20 }}>{(["chat", "predictions"] as const).map(value => <Pressable key={value} accessibilityRole="tab" aria-selected={panel === value} accessibilityState={{ selected: panel === value }} onPress={() => setPanel(value)} style={{ flex:1,minHeight: 44, justifyContent: "center",borderBottomWidth:panel===value?3:1,borderColor:panel===value?theme.accent:theme.border }}><Text style={{ color: panel === value ? theme.accent : theme.foreground, fontWeight: "800" }}>{value === "chat" ? "Chat" : "Predictions"}</Text></Pressable>)}</View>
      {nativeArenaSelfEnabled && active && uid && account.features.canUseLiveGameHub ? <ArenaSelfAttendance key={"self:"+uid+":"+game.id} owner={uid} gameId={game.id}/> : null}
      {NATIVE2_ENABLED.arenaCheckIn && active && uid && account.features.canUseLiveGameHub ? <ArenaAttendance key={uid+":"+game.id} owner={uid} gameId={game.id}/> : null}
      {panel === "chat" ? <GameChat key={`${uid}:${game.id}`} gameId={game.id} userId={uid!} enabled={chatEnabled} /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}><GamePrediction key={`${uid}:${game.id}`} game={game} userId={uid!} homeName={data?.teams[game.team_id]?.name || "Home team"} awayName={data?.teams[game.opponent_team_id || ""]?.name || game.opponent_name} active={active} /></ScrollView>}
    </View> : <SectionList sections={sections} stickySectionHeadersEnabled={false} renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={{ fontFamily:"HoopCheckDisplay",fontSize:21,lineHeight:27,color:theme.foreground,paddingVertical:theme.spacing.md,borderTopWidth:1,borderColor:theme.border }}>{section.title}{presenceFresh&&section.chatting>0?` · ${section.chatting} in chat`:""}</Text>}
    renderSectionFooter={({section})=>section.total>3?<Pressable accessibilityRole="button" onPress={()=>setExpandedGroups(current=>current.includes(section.title)?current.filter(item=>item!==section.title):[...current,section.title])}
      style={{minHeight:44,justifyContent:"center",alignItems:"center",borderWidth:1,borderColor:theme.border,borderRadius:14,marginTop:8,backgroundColor:theme.surface}}>
      <Text style={{color:theme.accent,fontWeight:"800"}}>{expandedGroups.includes(section.title)?"Show 3 games":`Show all ${section.total} games`}</Text>
    </Pressable>:null} keyExtractor={item => item.id} contentContainerStyle={{ padding: 12, gap: 4 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={refreshMarkTint} colors={[refreshMarkTint ?? theme.accent]} progressBackgroundColor={refreshMarkTint ?? theme.surface} />} renderItem={({ item }) => <Pressable accessibilityRole="button" style={({ pressed }) => ({ minHeight: 44, opacity: pressed ? .72 : 1, backgroundColor: "transparent", borderBottomWidth: 1, borderColor: theme.border, padding: 8 })} onPress={() => router.push({ pathname: "/fan-live", params: { gameId: item.id, side } })}>
      <Scoreboard game={item} teams={data?.teams || {}} checkedAtMs={checkedAtMs ?? undefined} nowMs={clockMs} />
    </Pressable>} ListHeaderComponent={<View><BrandedRefreshFeedback refreshing={refreshing} label="Refreshing games"/>{showDiscovery?<View style={{gap:10,marginBottom:12}}>
      <View accessibilityRole="tablist" style={{flexDirection:"row",gap:6}}>{(["current","results","delayed"] as const).map(value=><Pressable key={value} accessibilityRole="tab" accessibilityState={{selected:gameSection===value}} onPress={()=>chooseGameSection(value)} style={{flex:1,minHeight:48,alignItems:"center",justifyContent:"center",padding:4,borderRadius:12,borderWidth:1,borderColor:gameSection===value?theme.accent:theme.border,backgroundColor:gameSection===value?theme.accentSurface:theme.surface}}><Text style={{color:theme.foreground,fontWeight:"700",fontSize:12,textAlign:"center"}}>{value==="current"?"Live & upcoming":value==="results"?"Results":"Needs update"}</Text><Text style={{color:theme.muted,fontSize:11}}>{partitionedGames[value].length}</Text></Pressable>)}</View>
      {gameSection==="delayed"?<Text accessibilityRole="alert" style={{color:theme.muted,fontSize:12}}>These fixtures have an unconfirmed status or overdue provider update. Scores are not confirmed results.</Text>:partitionedGames.delayed.length>0?<Pressable accessibilityRole="button" onPress={()=>chooseGameSection("delayed")} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accent,fontSize:12}}>{partitionedGames.delayed.length} fixtures need a provider update. View separately.</Text></Pressable>:null}
      <Text style={{fontSize:24,fontFamily:"HoopCheckDisplay",color:theme.foreground}}>Browse by activity</Text>
        <Text style={{color:theme.foreground,fontWeight:"700"}}>Popular countries</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}>
        {[["","All countries"],...discovery.countries.slice(0,6).map(([name,count])=>[name,`${name} (${count})`])].map(([value,label])=><Pressable key={value||"all"} accessibilityRole="button" accessibilityState={{selected:countryFocus===value}} onPress={()=>{setCountryFocus(value);setLeagueFocus("");setExpandedGroups([]);}} style={{paddingHorizontal:12,minHeight:44,justifyContent:"center",borderRadius:14,borderWidth:1,borderColor:countryFocus===value?theme.accent:theme.border,backgroundColor:countryFocus===value?theme.accentSurface:theme.surface}}><Text style={{color:theme.foreground,fontSize:12,fontWeight:"700"}}>{label}</Text></Pressable>)}
      </ScrollView>
      <Text style={{color:theme.foreground,fontWeight:"700"}}>Popular leagues</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}>
        {[["","All leagues"],...discovery.leagues.slice(0,6).map(([name,count])=>[name,`${name} (${count})`])].map(([value,label])=><Pressable key={value||"all"} accessibilityRole="button" accessibilityState={{selected:leagueFocus===value}} onPress={()=>{setLeagueFocus(value);setExpandedGroups([]);}} style={{paddingHorizontal:12,minHeight:44,justifyContent:"center",borderRadius:14,borderWidth:1,borderColor:leagueFocus===value?theme.accent:theme.border,backgroundColor:leagueFocus===value?theme.accentSurface:theme.surface}}><Text style={{color:theme.foreground,fontSize:12,fontWeight:"700"}}>{label}</Text></Pressable>)}
      </ScrollView>
      {groupCount>4?<Button secondary onPress={()=>setAllGroups(value=>!value)}>{allGroups?"Show compact groups":`Show all ${groupCount} country / league groups`}</Button>:null}
    </View>:null}</View>} ListEmptyComponent={emptySchedule} />}
  </KeyboardAvoidingView>;
}
