import { gameSchedulePublished } from "../../../lib/game-schedule/release";
import {fanBriefingCopy,followedTeamBriefing} from "../../../lib/game-schedule/fan-briefing";
import {followsFixture,scheduleFacetCounts,scheduleLabels} from "../../../lib/game-schedule/browse";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeDirection} from "../src/native/languageCopy";
import {fixtureScheduleState,scheduleRefreshMs} from "../../../lib/game-schedule";
import { BrandedRefreshFeedback, refreshMarkTint } from "../components/BrandedRefreshFeedback";
import { GlassSurface } from "../components/GlassSurface";
import { GameFixtureCard } from "../components/Scoreboard";
import { ContentLoadingPlaceholder } from "../components/ContentLoadingPlaceholder";
import { HoopCheckLoading } from "../components/HoopCheckLoading";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { gamePredictionTransport } from "../src/native/gamePredictionSession";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SectionList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from "react-native";
import { AppText as Text } from "../components/AppText";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Button } from "../src/primitives";
import { GameChat } from "../components/GameChat";
import { GameReminder } from "../components/GameReminder";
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
import { liveScheduleView, nativeScheduleParams, nativeScheduleSection } from "../src/native/liveScheduleView";
import { lastCheckedLabel } from "../src/native/gameFreshness";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
type Games = Awaited<ReturnType<typeof readLiveGames>>;
export default function LiveGames(){
  return gameSchedulePublished?<PublishedLiveGames/>:<Redirect href="/" />;
}
function PublishedLiveGames() {
  const theme = useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const displayCount=(value:number)=>new Intl.NumberFormat(language).format(value);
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
  const [panel, setPanel] = useState<"chat" | "predictions" | "attendance">("chat");
  const {height,width,fontScale}=useWindowDimensions();
  useEffect(() => { if (account?.user.accountType === "player" && !account.features.canUseLiveGameChat) setPanel("predictions"); }, [account?.user.accountType, account?.features.canUseLiveGameChat]);
  const allowed = Boolean(uid && !offline && (account.features.canUseLiveGameHub || account.user.accountType === "player"));
  const requestedTab=nativeScheduleSection(requestedSection);
  const section=requestedTab==="my-teams"&&!account?.features.canUseLiveGameHub?"upcoming":requestedTab;
  const past=section==="past",myTeams=section==="my-teams";
  const [follows,setFollows]=useState<{scope:string; ids:Set<string>|null}|null>(null);
  const [followRetry,setFollowRetry]=useState(0);
  const scope = `${uid ?? ""}:${side}:${account?.features.canUseLiveGameHub ? "hub" : "predictions"}:${exactId ?? ""}:${past?"past":"upcoming"}`;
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
  useEffect(()=>{
    if(!active||!allowed||!uid||!myTeams||exactId||!account?.features.canUseLiveGameHub)return;
    const controller=new AbortController();
    const deadline=setTimeout(()=>controller.abort(),7000);
    let valid=true;
    setFollows(null);
    const loadFollowed=async()=>{
      try {
        const before=await readWithDeadline(()=>supabase.auth.getSession(),5000),session=before.data.session;
        if(before.error||session?.user.id!==uid||controller.signal.aborted)throw Error("Session unavailable");
        const result=await supabase.from("follow_relationships").select("target_id",{count:"exact"})
          .eq("follower_id",uid).eq("target_type","team").limit(500)
          .setHeader("Authorization","Bearer "+session.access_token).abortSignal(controller.signal);
        const after=await readWithDeadline(()=>supabase.auth.getSession(),5000);
        if(controller.signal.aborted||result.error||!result.data||result.count!==result.data.length
          ||after.error||after.data.session?.user.id!==uid||after.data.session.access_token!==session.access_token)throw Error("Followed teams unavailable");
        if(valid&&viewer.current.scope===scope)setFollows({scope,ids:new Set(result.data.map(row=>row.target_id))});
      }catch {if(valid&&viewer.current.scope===scope)setFollows({scope,ids:null});}
      finally {clearTimeout(deadline);}
    };
    void loadFollowed();
    return()=>{valid=false;controller.abort();clearTimeout(deadline);};
  },[active,allowed,uid,myTeams,scope,exactId,account?.features.canUseLiveGameHub,followRetry]);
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
          : await readLiveGames(supabase, side, account.features.canUseLiveGameHub ? null : { origin, token: data.session.access_token }, new Date(), gamePredictionTransport(firstPartyJsonFetch),undefined,past?"past":true);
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
    const timer = setInterval(() => void load(), exactId ? 20_000 : scheduleRefreshMs);
    return () => {
      valid = false;
      refreshGames.current = null;
      presenceRequest?.abort();
      clearInterval(timer);
      setRefreshing(false);
    };
  }, [allowed, uid, active, side, sideChoice?.owner, scope, exactId, account?.features.canUseLiveGameHub,account?.features.canUseLiveGameChat,past]);
  const data = allowed && snapshot?.scope === scope ? snapshot.data : null;
  const game = exactId ? data?.games.find(item => item.id === exactId) : undefined;
  const checkedAtMs = data && snapshot?.scope === scope ? snapshot.checkedAtMs : null;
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
  const privateFollowFilter=myTeams&&!past&&Boolean(account?.features.canUseLiveGameHub)&&!exactId;
  const followedState=privateFollowFilter&&follows?.scope===scope?follows:null;
  const sectionGames = useMemo(()=>(data?.games??[])
    .filter(item=>past?Date.parse(item.scheduled_at||"")<clockMs:fixtureScheduleState(item,clockMs).upcoming)
    .filter(item=>!privateFollowFilter||Boolean(followedState?.ids&&followsFixture(item,followedState.ids))),[data,clockMs,past,privateFollowFilter,followedState]);
  const isExactRoomRead = Boolean(exactId && account?.features.canUseLiveGameHub);
  const scheduleView = liveScheduleView({
    hasSnapshot: Boolean(data), linkedRoom: isExactRoomRead, hasLinkedGame: Boolean(game),
    failed: scheduleFailure === scope || (!isExactRoomRead && preferenceFailure === uid),
    loading, visibleCount: sectionGames.length,
  });
  const briefing=useMemo(()=>{
    if(process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_FAN_BRIEFING!=="true"||!active||account?.user.accountType!=="fan"||account.tier!=="premium"||!privateFollowFilter||!followedState?.ids||!data||data.games.length>=500||scheduleFailure===scope||preferenceFailure===uid)return null;
    return followedTeamBriefing(data.games,followedState.ids,clockMs,language);
  },[account,active,clockMs,data,followedState,language,preferenceFailure,privateFollowFilter,scheduleFailure,scope,uid]);
  const [briefingTitle,briefingNote,briefingEmpty]=fanBriefingCopy(language);
  const discovery=useMemo(()=>scheduleFacetCounts(sectionGames.map(item=>scheduleLabels(item)),countryFocus,language),[sectionGames,countryFocus,language]);
  const presenceFresh=active&&allowed&&account?.features.canUseLiveGameChat&&presence?.scope===scope&&clockMs-presence.observedAt<75_000;
  const { sections, groupCount } = useMemo(() => {
    const leagueGroups = new Map<string, Games["games"]>();
    for (const item of sectionGames) {
      const {country,league}=scheduleLabels(item);
      if ((countryFocus && country !== countryFocus) || (leagueFocus && league !== leagueFocus)) continue;
      const key = (country||"Other countries") + " / " + (league||"Other leagues");
      const rows = leagueGroups.get(key) ?? [];
      rows.push(item);
      leagueGroups.set(key, rows);
    }
    const rankedGroups = [...leagueGroups].map(([title, rows]) => ({
      title,
      rows,
      chatting: presenceFresh&&presence ? rows.reduce((count, game) => count + (presence.counts[game.id] ?? 0), 0) : 0,

    })).sort((a, b) => b.chatting - a.chatting || b.rows.length - a.rows.length || a.title.localeCompare(b.title));
    return {
      groupCount: rankedGroups.length,
      sections: (allGroups ? rankedGroups : rankedGroups.slice(0, 4)).map(({ title, rows, chatting }) => ({
        title, total: rows.length, chatting, data: expandedGroups.includes(title) ? rows : rows.slice(0, 3),
      })),
    };
  }, [sectionGames, countryFocus, leagueFocus, presence, presenceFresh, clockMs, checkedAtMs, allGroups, expandedGroups]);
  if (accountLoading) return <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: "center" }}><HoopCheckLoading label="Checking Game Schedule access…" /></View>;
  if (!allowed || !account) return <ScrollView style={{flex:1,backgroundColor:theme.background}} contentContainerStyle={{flexGrow:1,width:"100%",maxWidth:640,alignSelf:"center",padding:24,gap:16,justifyContent:"center"}}>
    <Text accessibilityRole="header" style={{ color: theme.foreground, fontFamily: "HoopCheckDisplay", fontSize: 26 }}>Game Schedule</Text>
    <Text style={textStyle}>{offline ? "You’re offline. Reconnect to verify game access." : account ? "Game chat is available to eligible Pro and Premium members. Free players retain game predictions." : accountError || "Sign in to verify Game Schedule access."}</Text>
    {!account || offline ? <Button secondary onPress={retry}>Verify access again</Button> : null}
    <Button secondary onPress={() => router.push("/account")}>Your account</Button>
  </ScrollView>;
  const selfAttendance=nativeArenaSelfEnabled && !!uid && account.features.canUseLiveGameHub &&
    (Platform.OS==="ios"||Platform.OS==="android") && (account.user.accountType==="player"||account.user.accountType==="fan");
  const venueAttendance=NATIVE2_ENABLED.arenaCheckIn && !!uid && account.features.canUseLiveGameHub;
  const hasAttendance=selfAttendance||venueAttendance;
  const currentPanel=panel==="attendance"&&!hasAttendance?"chat":panel;
  const compactRoom=height<680||fontScale>=1.35;
  const chatEnabled = active && account.features.canUseLiveGameChat && !offline;
  const showDiscovery = Boolean(data && scheduleView !== "missing-link" && !isExactRoomRead);
  const emptySchedule = privateFollowFilter&&!followedState
    ? <ContentLoadingPlaceholder variant="fixtures" label="Checking followed teams" />
    : privateFollowFilter&&!followedState?.ids
      ? <View style={{gap:8}}><Text accessibilityRole="alert" style={textStyle}>Could not confirm followed teams.</Text><Button secondary onPress={()=>setFollowRetry(value=>value+1)}>Try again</Button></View>
    : scheduleView === "checking" ? <ContentLoadingPlaceholder variant="fixtures" label="Checking current fixtures" />
    : <View style={{ gap: 12 }}>
      <Text accessibilityLiveRegion="polite" style={textStyle}>{scheduleView==="error"
        ? preferenceFailure===uid&&!isExactRoomRead ? "Game preferences could not load." : "The game schedule could not load. That does not mean there are no games."
        : scheduleView==="missing-link" ? "This game could not be found or isn’t available for your account."
        : exactId ? "This game isn’t in the available schedule."
        : sectionGames.length ? "No games match those country or league filters."
        : privateFollowFilter?"No upcoming games for your followed teams.":past?"No past fixtures in this window.":"No upcoming games in the current schedule."}</Text>
      {scheduleView!=="missing-link"?<Button secondary disabled={refreshing} onPress={refresh}>{scheduleView==="error"?"Try again":"Refresh games"}</Button>:null}
    </View>;
  return <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={100} style={{ flex: 1, direction, backgroundColor: theme.background }}>
    <View style={{ padding: theme.spacing.md, gap: theme.spacing.sm }}>
      {!game ? <>
      <GlassSurface navigation branded style={{borderRadius:16,padding:12}}><Text accessibilityRole="header" style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:23}}>{past?"Past fixtures":privateFollowFilter?"My Teams":"Upcoming fixtures"}</Text><Text style={{color:theme.muted}}>{data?displayCount(sectionGames.length)+" fixtures · ":""}Times shown in your local time</Text></GlassSurface>
      <View accessibilityRole="tablist" style={{flexDirection:"row",flexWrap:"wrap",gap:12}}>
        {(["upcoming",...(account.features.canUseLiveGameHub?["my-teams"] as const:[]),"past"] as const).map(value=>{
          const selected=value===section;
          return <Pressable key={value} accessibilityRole="tab" aria-selected={selected} accessibilityState={{selected}} onPress={()=>{
            if(selected)return;
            router.setParams({section:value});setFollows(null);setCountryFocus("");setLeagueFocus("");setExpandedGroups([]);setAllGroups(false);
          }} style={{minHeight:44,maxWidth:"100%",justifyContent:"center",paddingHorizontal:8,borderBottomWidth:2,borderColor:selected?theme.accent:theme.border}}>
            <Text style={{color:theme.foreground,fontWeight:"700"}}>{value==="past"?"Past fixtures":value==="my-teams"?"My Teams":"Upcoming"}</Text>
          </Pressable>;
        })}

      </View>
      {account.features.canSwitchBasketballSide ? <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 12, padding: 0, borderBottomWidth: 1, borderColor: theme.border }}>{(["mens", "womens"] as const).map(value => <Pressable key={value} accessibilityRole="tab" aria-selected={side === value} accessibilityState={{ selected: side === value }} disabled={savingSide || sideChoice?.owner !== uid} onPress={() => void chooseSide(value)} style={{ flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center", borderBottomWidth: side === value ? 3 : 0, borderColor: theme.accent }}><Text style={{ color: side === value ? theme.accent : theme.foreground, fontWeight: "800" }}>{value === "mens" ? "Men" : "Women"}</Text></Pressable>)}</View> : <Text style={{ color: theme.muted }}>{side === "mens" ? "Men’s basketball" : "Women’s basketball"}</Text>}</> : null}
      {data && (!game||!compactRoom) ? <Text testID="game-data-checked" style={{ color: theme.muted, fontSize: 12 }}>
        {lastCheckedLabel(checkedAtMs!, clockMs)}
      </Text> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: theme.muted }}>{error}</Text> : null}
      {scheduleView==="stale" ? <View style={{ gap: 8 }}><Text accessibilityRole="alert" style={{ color: theme.muted }}>Could not refresh. Previously loaded fixtures may have changed.</Text><Button secondary disabled={refreshing} onPress={refresh}>Retry game refresh</Button></View> : null}
      {gameId ? <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:6}}>
        <Button secondary style={compactRoom?{minHeight:44,alignSelf:"flex-start",paddingVertical:6}:undefined} onPress={() => router.replace({pathname:"/fan-live",params:nativeScheduleParams(side,section)})}>{myTeams?"Back to My Teams":"All games"}</Button>
        {data&&game&&compactRoom?<Text testID="game-data-checked" style={{color:theme.muted,fontSize:12,flexShrink:1}}>{lastCheckedLabel(checkedAtMs!,clockMs)}</Text>:null}
      </View> : null}
    </View>
    {game ? <View style={{ flex: 1, paddingHorizontal: 12, paddingBottom: 12, gap: 8 }}>
      <ScrollView style={{flexGrow:0,maxHeight:compactRoom?Math.max(95,height*.28):undefined}} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={compactRoom}>
        <GlassSurface solid style={{ padding: 0, borderRadius: theme.radius.hero, borderWidth: 0 }}><GameFixtureCard game={game} teams={data?.teams || {}} checkedAtMs={checkedAtMs ?? undefined} nowMs={clockMs} featured active={active} compact={compactRoom} /></GlassSurface>
      {active&&uid&&account.features.canUseLiveGameHub&&game.status==="scheduled"&&game.scheduled_at&&fixtureScheduleState(game,clockMs).upcoming
        ?<GameReminder key={uid+":"+game.id} owner={uid} gameId={game.id} scheduledAt={game.scheduled_at}/>:null}
      </ScrollView>
      <View accessibilityRole="tablist" style={{flexDirection:"row",flexWrap:"wrap",columnGap:10,rowGap:4}}>
        {(["chat","predictions",...(hasAttendance?["attendance"] as const:[])] as const).map(value=><Pressable key={value} accessibilityRole="tab" aria-selected={currentPanel===value} accessibilityState={{selected:currentPanel===value}} onPress={()=>setPanel(value)} style={{flexGrow:1,flexBasis:width<290||fontScale>=1.4?"42%":"24%",minWidth:0,minHeight:44,justifyContent:"center",borderBottomWidth:currentPanel===value?3:1,borderColor:currentPanel===value?theme.accent:theme.border}}><Text style={{color:currentPanel===value?theme.accentText:theme.foreground,fontWeight:"800",textAlign:"center"}}>{value==="chat"?"Chat":value==="predictions"?"Predictions":"Check-in"}</Text></Pressable>)}
      </View>
      {currentPanel==="attendance" ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingBottom:32,gap:12}}>
        {selfAttendance&&active&&uid?<ArenaSelfAttendance key={"self:"+uid+":"+game.id} owner={uid} gameId={game.id}/>:null}
        {venueAttendance&&active&&uid?<ArenaAttendance key={uid+":"+game.id} owner={uid} gameId={game.id}/>:null}
      </ScrollView> : currentPanel === "chat" ? <GameChat key={`${uid}:${game.id}`} gameId={game.id} userId={uid!} enabled={chatEnabled} /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}><GamePrediction key={`${uid}:${game.id}`} game={game} userId={uid!} homeName={data?.teams[game.team_id]?.name || "Home team"} awayName={data?.teams[game.opponent_team_id || ""]?.name || game.opponent_name} active={active} /></ScrollView>}
    </View> : <SectionList sections={sections} stickySectionHeadersEnabled={false} renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={{ fontFamily:"HoopCheckDisplay",fontSize:21,lineHeight:27,color:theme.foreground,paddingVertical:theme.spacing.md,borderTopWidth:1,borderColor:theme.border }}>{section.title}{presenceFresh&&section.chatting>0?` · ${section.chatting} in chat`:""}</Text>}
    renderSectionFooter={({section})=>section.total>3?<Pressable accessibilityRole="button" onPress={()=>setExpandedGroups(current=>current.includes(section.title)?current.filter(item=>item!==section.title):[...current,section.title])}
      style={{minHeight:44,justifyContent:"center",alignItems:"center",borderBottomWidth: 1,borderColor:theme.border,borderRadius: 0,marginTop:8,backgroundColor: "transparent"}}>
      <Text style={{color:theme.accent,fontWeight:"800"}}>{expandedGroups.includes(section.title)?"Show 3 games":`Show all ${section.total} games`}</Text>
    </Pressable>:null} keyExtractor={item => item.id} contentContainerStyle={{ padding: 12, gap: 4 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={refreshMarkTint} colors={[refreshMarkTint ?? theme.accent]} progressBackgroundColor={refreshMarkTint ?? theme.surface} />} renderItem={({ item }) => <Pressable accessibilityRole="button" style={({ pressed }) => ({ minHeight: 44, opacity: pressed ? .72 : 1, backgroundColor: "transparent", borderBottomWidth: 1, borderColor: theme.border, padding: 8 })} onPress={() => router.push({ pathname: "/fan-live", params: nativeScheduleParams(side,section,item.id) })}>
      <GameFixtureCard game={item} teams={data?.teams || {}} checkedAtMs={checkedAtMs ?? undefined} nowMs={clockMs} />
    </Pressable>} ListHeaderComponent={<View><BrandedRefreshFeedback refreshing={refreshing} label="Refreshing games"/>{briefing ? <GlassSurface style={{padding:12,gap:4,borderRadius:16,marginBottom:12}}>
        <Text accessibilityRole="header" style={{color:theme.foreground,fontWeight:"800"}}>{briefingTitle}</Text>
        <Text style={{color:theme.muted}}>{briefingNote}</Text>
        {briefing.length ? briefing.map(day=><Text key={day.key} style={{color:theme.foreground}}>{day.label} · {displayCount(day.count)} · {[data?.teams[day.first.team_id]?.name,data?.teams[day.first.opponent_team_id ?? ""]?.name || day.first.opponent_name].filter(Boolean).join(" / ")}</Text>) : <Text style={{color:theme.muted}}>{briefingEmpty}</Text>}
      </GlassSurface> : null}{showDiscovery?<View style={{gap:10,marginBottom:12}}>
      <Text style={{fontSize:24,fontFamily:"HoopCheckDisplay",color:theme.foreground}}>Browse the schedule</Text>
        <Text style={{color:theme.foreground,fontWeight:"700"}}>Countries</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}>
        {[["","All countries"],...discovery.countries.map(([name,count])=>[name,`${name} (${displayCount(count)})`])].map(([value,label])=><Pressable key={value||"all"} accessibilityRole="button" accessibilityState={{selected:countryFocus===value}} onPress={()=>{setCountryFocus(value);setLeagueFocus("");setExpandedGroups([]);}} style={{paddingHorizontal:12,minHeight:44,justifyContent:"center",borderRadius:14,borderWidth:1,borderColor:countryFocus===value?theme.accent:theme.border,backgroundColor:countryFocus===value?theme.accentSurface:theme.surface}}><Text style={{color:theme.foreground,fontSize:12,fontWeight:"700"}}>{label}</Text></Pressable>)}
      </ScrollView>
      <Text style={{color:theme.foreground,fontWeight:"700"}}>Leagues</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}>
        {[["","All leagues"],...discovery.leagues.map(([name,count])=>[name,`${name} (${displayCount(count)})`])].map(([value,label])=><Pressable key={value||"all"} accessibilityRole="button" accessibilityState={{selected:leagueFocus===value}} onPress={()=>{setLeagueFocus(value);setExpandedGroups([]);}} style={{paddingHorizontal:12,minHeight:44,justifyContent:"center",borderRadius:14,borderWidth:1,borderColor:leagueFocus===value?theme.accent:theme.border,backgroundColor:leagueFocus===value?theme.accentSurface:theme.surface}}><Text style={{color:theme.foreground,fontSize:12,fontWeight:"700"}}>{label}</Text></Pressable>)}
      </ScrollView>
      {groupCount>4?<Button secondary onPress={()=>setAllGroups(value=>!value)}>{allGroups?"Show compact groups":`Show all ${groupCount} country / league groups`}</Button>:null}
    </View>:null}</View>} ListEmptyComponent={emptySchedule} />}
  </KeyboardAvoidingView>;
}
