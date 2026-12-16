import {fixtureScheduleState} from "../../../lib/game-schedule";
import { CourtCardPress } from "./CourtCardPress";
import { useHomeCourtCache } from "../src/native/HomeCourtCache";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { supabase } from "../src/lib/supabase";
import { visibleConnections, type PublicConnection } from "../src/native/connectionPresentation";
import { readBasketballSide, readLiveGames } from "../src/native/liveGames";
import { selectHomePreviewGames } from "../src/native/homeGamePreview";
import { readFeedPage, type FeedPost } from "../src/native/feedClient";
import { withHoopChatDeadline } from "../src/native/hoopChatLoad";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { Skeleton } from "./Motion";
import { GameFixtureCard } from "./Scoreboard";
import { MyCourtActions } from "./MyCourtActions";
import { EntityArtwork } from "./EntityArtwork";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
type Games = Awaited<ReturnType<typeof readLiveGames>>;
export type HomeData = { scope: string; teams: PublicConnection[] | null | undefined; games: Games | null | undefined; posts: FeedPost[] | null | undefined;
  logos: Record<string, { url: string | null; bg: string | null }>; };
function ArenaHeading({title,cta,onPress}: {title:string;cta?:string;onPress?:()=>void}) {
  const theme=useEntryTheme();
  return <View style={{ flexDirection:"row",alignItems:"center",gap:8,minHeight:32 }}>
    <View pointerEvents="none" style={{width:4,height:21,borderRadius:2,backgroundColor:theme.accent,transform:[{skewX:"-15deg"}]}}/><Text accessibilityRole="header" style={{flex:1,minWidth:0,color:theme.foreground,
      fontFamily:theme.type.display.fontFamily,fontSize:21,lineHeight:26}}>{title === "LIVE & UPCOMING" ? "Live & Upcoming" : title === "FROM HOOPFEED" ? "From HoopFeed" : title}</Text>
    {cta&&onPress?<Pressable accessibilityRole="link" onPress={onPress} style={{minHeight:44,
      justifyContent:"center",paddingHorizontal:5}}>
      <Text style={{color:theme.accent,fontSize:12,fontWeight:"700"}}>{cta} →</Text>
    </Pressable>:null}
  </View>;
}
export function HomeCourtside({refreshVersion=0,onRefreshFinished}: {refreshVersion?:number;onRefreshFinished?:()=>void}) {
  const t=useEntryTheme();const router=useRouter();
  const {language}=useNativeLanguage();
  const copy=(key:string)=>nativeFeatureText(language,key);
  const { account, loading, error, retry }=useNativeAccount();
  const [revision,setRevision]=useState(0);
  const active = useActiveScreen();
  const [clockMs, setClockMs] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setClockMs(Date.now());
    const ticker = setInterval(() => setClockMs(Date.now()), 30_000);
    return () => clearInterval(ticker);
  }, [active]);
  const cache=useHomeCourtCache();
  // A manual refresh invalidates the cache once, not for every subsequent focus.
  const completedRefresh=useRef({revision:0,refreshVersion:0});
  const [snapshot,setSnapshot]=useState<HomeData|null>(null);
  const [reviewPromptVisible,setReviewPromptVisible]=useState(true);
  const uid=account?.user.id;
  const role=account?.user.accountType;
  const gameAccess=Boolean(account?.features.canUseLiveGameHub || role==="player");
  const feedAccess=account?.features.canReadHoopFeed===true;
  const fullGames=account?.features.canUseLiveGameHub===true;
  const scope=`${uid}:${role}:${gameAccess}:${feedAccess}:${fullGames}`;
  useFocusEffect(useCallback(() => {
    let active = true; const controller = new AbortController();
    let refreshFinished=false;
    function finishRefresh(){if(active&&!refreshFinished){refreshFinished=true;onRefreshFinished?.();}}
    const timeout = setTimeout(() => controller.abort(), 21000);
    // Keep the last verified snapshot while refreshing this same user and tier.
    // The scope check below prevents old account or membership data from leaking.
    async function load() {
      if (!uid || !role) { clearTimeout(timeout); finishRefresh(); return; }
      try {
        const before = await withHoopChatDeadline(() => supabase.auth.getSession(), 5000);
        if (before.error || before.data.session?.user.id !== uid) throw Error("Session changed");
        const token = before.data.session.access_token;
        if(!active||controller.signal.aborted)return;
        const refreshRequested=completedRefresh.current.revision!==revision||completedRefresh.current.refreshVersion!==refreshVersion;
        const recent=!refreshRequested?cache.read(uid,scope,token,Date.now()):null;
        if(recent){setSnapshot(recent);return;}
        const empty: HomeData = {scope,teams:undefined,games:undefined,posts:undefined,logos:{}};
        if (!active || controller.signal.aborted) return;
        setSnapshot(current => current?.scope === scope ? current : empty);
        async function loadSection<K extends "teams" | "games" | "posts">(key: K, job: Promise<HomeData[K]>): Promise<HomeData[K]> {
          let value: HomeData[K];
          try { value = await job; } catch { value = null; }
          if (!active) return null;
          if (controller.signal.aborted) throw Error("Home request timed out");
          const after = await withHoopChatDeadline(() => supabase.auth.getSession(), 5000);
          if (!active) return null;
          if (controller.signal.aborted) throw Error("Home request timed out");
          if (after.error || after.data.session?.user.id !== uid || after.data.session?.access_token !== token) {
            controller.abort();
            throw Error("Home could not be verified");
          }
          setSnapshot(current => {
            const base = current?.scope === scope ? current : empty;
            return {...base,[key]:value};
          });
          return value;
        }
        // Each verified section becomes visible independently; artwork never blocks content.
        const [teams,gameData,postData] = await Promise.all([
          loadSection("teams", withHoopChatDeadline(async signal => supabase.rpc("get_public_follow_list", { p_mode: "following", p_target_type: null, p_target_id: null, p_user_id: uid }).abortSignal(signal).then(result => { if (result.error) throw Error("Teams unavailable"); return visibleConnections(result.data, role).filter(row => row.target_type === "team"); }), 7000)),
          loadSection("games", gameAccess ? withHoopChatDeadline(() => readBasketballSide(supabase, uid).then(side => readLiveGames(supabase, side, fullGames ? null : { origin, token },undefined,undefined,undefined,true)), 9000) : Promise.resolve(null)),
          loadSection("posts", feedAccess ? withHoopChatDeadline(() => readFeedPage(supabase, uid).then(page => page.posts.slice(0, 2)), 7000) : Promise.resolve(null)),
        ]);
        const verified=active&&!controller.signal.aborted&&teams&&(gameData!==null||!gameAccess)&&(postData!==null||!feedAccess);
        if(verified){
          cache.write(uid,scope,token,{scope,teams,games:gameData,posts:postData,logos:{}},Date.now());
          completedRefresh.current={revision,refreshVersion};
        }
        // Optional artwork must not keep the pull-to-refresh indicator spinning.
        finishRefresh();
        const ids = teams?.slice(0, 2).map(item => item.target_id) ?? [];
        if (ids.length) {
          try {
            const [men, women] = await Promise.all([
              supabase.from("teams").select("id,logo_url,logo_bg").in("id", ids).abortSignal(controller.signal),
              supabase.from("womens_teams").select("id,logo_url,logo_bg").in("id", ids).abortSignal(controller.signal),
            ]);
            if (!active || controller.signal.aborted) return;
            const logos: HomeData["logos"] = {};
            for (const response of [men, women]) if (!response.error) {
              for (const team of response.data ?? []) if (ids.includes(team.id)) {
                logos[team.id] = { url: team.logo_url, bg: team.logo_bg };
              }
            }
            if(verified)cache.write(uid,scope,token,{scope,teams,games:gameData,posts:postData,logos},Date.now());
            setSnapshot(current => current?.scope === scope ? { ...current, logos } : current);
          } catch { /* Optional logo lookup never downgrades verified Home. */ }
        }
      } catch { if (active) setSnapshot({ scope, teams: null, logos: {}, games: null, posts: null }); }
      finally { clearTimeout(timeout); finishRefresh(); }
    }
    void load();
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [uid, role, scope, revision, refreshVersion, onRefreshFinished, gameAccess, feedAccess, fullGames, cache]));
  const data=account&&snapshot?.scope===scope?snapshot:null;
  const games = data?.games?.games;
  const previewGames = useMemo(() => selectHomePreviewGames((games??[]).filter(game=>fixtureScheduleState(game,clockMs).upcoming), clockMs), [games, clockMs]);
  if(loading&&!account)return <View testID="home-court-placeholder" style={{gap:8}}>
    <Text style={{...t.type.section,color:t.foreground}}>My Court</Text>
    <Skeleton compact rows={3} label={copy("Loading your court…")} />
  </View>;
  if(!account)return <View style={{gap:t.spacing.sm}}>
    <Text accessibilityRole="alert" style={{color:t.muted}}>{error||"Verify your account to personalize Home."}</Text>
    <Button secondary onPress={retry}>Retry account verification</Button>
  </View>;
  const followTeams=data?.teams??[];
  return <View style={{gap:12,marginBottom:8}}>
    <View style={{flexDirection:"row",gap:8}}>
      <CourtCardPress accessibilityRole="link" accessibilityLabel="HoopFeed" onPress={()=>router.push("/feed")} style={{flex:1,minWidth:0,minHeight:54,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border,flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:8}}><Ionicons name="chatbubbles-outline" size={22} color={t.accentText}/><Text style={{flex:1,color:t.foreground,fontWeight:"700"}}>HoopFeed</Text></CourtCardPress>
      <CourtCardPress accessibilityRole="link" accessibilityLabel="HoopReels" onPress={()=>router.push("/reels")} style={{flex:1,minWidth:0,minHeight:54,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border,flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:8}}><Ionicons name="play-circle-outline" size={22} color={t.accentText}/><Text style={{flex:1,color:t.foreground,fontWeight:"700"}}>HoopReels</Text></CourtCardPress>
    </View>
    {!data?null:<>
      <ArenaHeading title="From HoopFeed" cta="Open HoopFeed" onPress={()=>router.push("/feed")}/>
      {!feedAccess?<Text style={{color:t.muted,fontSize:12}}>Community posts require an eligible membership.</Text>:
        data.posts===undefined?<Skeleton compact rows={1} label="Loading HoopFeed preview" />:data.posts===null?<Text accessibilityRole="alert" style={{color:t.muted}}>HoopFeed preview could not load.</Text>:
        !data.posts.length?<CourtCardPress feedbackRadius={12} accessibilityRole="link" accessibilityLabel="Open HoopFeed to start a discussion"
          onPress={()=>router.push("/feed")} style={{minHeight:48,justifyContent:"center",
            borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border,
            paddingHorizontal:12,paddingVertical:8}}>
          <Text style={{color:t.foreground,fontSize:12,fontWeight:"600"}}>
            No community posts yet. Start a discussion in HoopFeed →
          </Text>
        </CourtCardPress>:
        data.posts.map(post=><CourtCardPress feedbackRadius={16} accessibilityRole="button" key={post.id} style={({pressed})=>({minHeight:72,padding:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border,opacity:pressed?.72:1,gap:5})} onPress={()=>router.push({pathname:"/feed",params:{post:post.id}})}>

          <Text style={{color:t.muted,...t.type.caption}}>{post.profiles?.display_name||"HoopCheck member"} · {new Date(post.created_at).toLocaleDateString(language)}</Text>
          <Text numberOfLines={3} style={{color:t.foreground,...t.type.body}}>{post.body||(post.video_url?"Watch a community highlight":"View community media")}</Text>
        </CourtCardPress>)}
      {data.teams===null || (gameAccess && data.games===null) || (feedAccess && data.posts===null) ? <Button secondary onPress={()=>setRevision(v=>v+1)}>Retry unavailable content</Button> : null}
    </>}
    <MyCourtActions key={`${uid}:${role}`} userId={uid!} role={role!} feedEnabled={feedAccess} />
    <View style={{gap:8,paddingVertical:4}}>
      <ArenaHeading title={copy("Game center")} cta={gameAccess ? copy("All games") : undefined} onPress={()=>router.push("/fan-live")}/>
      {!gameAccess?<Text style={{color:t.muted,fontSize:12}}>Game Center requires an eligible membership.</Text>:
        !data||data.games===undefined?<Skeleton compact rows={1} label="Loading games" />:data.games===null?<Text accessibilityRole="alert" style={{color:t.muted}}>The game schedule could not load.</Text>:
        !previewGames.length?<CourtCardPress feedbackRadius={18} accessibilityRole="link" accessibilityLabel={"Browse schedule"} onPress={()=>router.push("/fan-live")} style={{minHeight:64,padding:12,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border,overflow:"hidden"}}><Ionicons name="basketball-outline" size={28} color={t.accentText}/><View style={{flex:1,gap:3}}><Text style={{color:t.foreground,fontSize:13,fontWeight:"600"}}>{"Browse schedule"}</Text><Text style={{color:t.muted,fontSize:12}}>{"No upcoming games right now."}</Text></View><Ionicons name="chevron-forward" size={18} color={t.muted}/></CourtCardPress>:
        previewGames.map((game, index)=><CourtCardPress accessibilityRole="button" key={game.id} style={({pressed})=>({minHeight:44,paddingVertical:8,borderBottomWidth:1,borderColor:t.border,opacity:pressed?.72:1})} onPress={()=>router.push({pathname:"/fan-live",params:{gameId:game.id}})}>
          <GameFixtureCard game={game} teams={data.games!.teams} nowMs={clockMs} featured={index === 0} active={active}/>
        </CourtCardPress>)}
    </View>
    <ArenaHeading title="My Teams" cta="Find teams" onPress={()=>router.push("/teams")}/>
    {!data||data.teams===undefined?<Skeleton compact rows={1} label="Loading your teams" />:data.teams===null?<Text accessibilityRole="alert"
      style={{color:t.muted}}>Your teams could not load. Pull down to refresh.</Text>:followTeams.length===0?
      <CourtCardPress feedbackRadius={16} accessibilityRole="link" onPress={()=>router.push("/teams")} style={{minHeight:55,
        borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border,
        padding:12,justifyContent:"center"}}>
        <Text style={{color:t.muted}}>Follow a team to see it here.</Text>
      </CourtCardPress>:
      followTeams.slice(0,2).map(team=><CourtCardPress key={team.target_id}
        accessibilityRole="link" accessibilityLabel={team.display_name||"View team"}
        onPress={()=>router.push({pathname:"/teams/[id]",params:{id:team.target_id}})}
        style={({pressed})=>({opacity:pressed?.8:1,borderRadius:0,overflow:"hidden",borderBottomWidth:1,
          borderColor:t.border,backgroundColor:"transparent"})}>
        <View style={{flexDirection:"row",alignItems:"center",gap:8,padding:6,minHeight:55}}>
          <EntityArtwork name={team.display_name||"Team"} kind="teams" size={46} logoUrl={data.logos[team.target_id]?.url} logoBg={data.logos[team.target_id]?.bg}/>
          <View style={{flex:1,minWidth:0}}>
            <Text numberOfLines={1} style={{fontFamily:t.type.ui.fontFamily,color:t.foreground,
              fontSize:15,fontWeight:"700"}}>{team.display_name||"Team"}</Text>
            <Text style={{color:t.muted,fontSize:12}}>Following</Text>
          </View>
          <Ionicons name="chevron-forward" color={t.accent} size={20}/>
        </View>
      </CourtCardPress>)}

    {role==="player"&&reviewPromptVisible?<View style={{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:8,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border}}>
      <Pressable accessibilityRole="link" onPress={()=>router.push("/teams")} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",gap:10}}><Ionicons name="clipboard-outline" color={t.accentText} size={22}/><View style={{flex:1,gap:3}}><Text style={{color:t.foreground,fontSize:13,fontWeight:"600"}}>Share a team review</Text><Text style={{color:t.muted,fontSize:12}}>Help the next player</Text></View></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss review prompt" onPress={()=>setReviewPromptVisible(false)} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={18} color={t.muted}/></Pressable>
    </View>:null}
  </View>;
}
