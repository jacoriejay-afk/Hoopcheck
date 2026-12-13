import courtsideArena from "../assets/courtside-arena.webp";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path, Defs, RadialGradient, Stop, ClipPath, G } from "react-native-svg";
import { GlassSurface } from "./GlassSurface";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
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
import { HoopCheckLoading } from "./HoopCheckLoading";
import { Skeleton } from "./Motion";
import { Scoreboard } from "./Scoreboard";
import { MyCourtActions } from "./MyCourtActions";
import { EntityArtwork } from "./EntityArtwork";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
type Games = Awaited<ReturnType<typeof readLiveGames>>;
type HomeData = { scope: string; teams: PublicConnection[] | null | undefined; games: Games | null | undefined; posts: FeedPost[] | null | undefined;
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
  const [snapshot,setSnapshot]=useState<HomeData|null>(null);
  const [reviewPromptVisible,setReviewPromptVisible]=useState(true);
  const uid=account?.user.id;
  const role=account?.user.accountType;
  const gameAccess=Boolean(account?.features.canUseLiveGameHub || role==="player");
  const feedAccess=account?.features.canReadHoopFeed===true;
  const fullGames=account?.features.canUseLiveGameHub===true;
  const scope=`${uid}:${role}:${gameAccess}:${feedAccess}:${fullGames}`;
  useFocusEffect(useCallback(() => {
    void revision; void refreshVersion; // A user refresh starts a new focused request.
    let active = true; const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 21000);
    // Keep the last verified snapshot while refreshing this same user and tier.
    // The scope check below prevents old account or membership data from leaking.
    async function load() {
      if (!uid || !role) { clearTimeout(timeout); onRefreshFinished?.(); return; }
      try {
        const before = await withHoopChatDeadline(() => supabase.auth.getSession(), 5000);
        if (before.error || before.data.session?.user.id !== uid) throw Error("Session changed");
        const token = before.data.session.access_token;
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
        const [teams] = await Promise.all([
          loadSection("teams", withHoopChatDeadline(async signal => supabase.rpc("get_public_follow_list", { p_mode: "following", p_target_type: null, p_target_id: null, p_user_id: uid }).abortSignal(signal).then(result => { if (result.error) throw Error("Teams unavailable"); return visibleConnections(result.data, role).filter(row => row.target_type === "team"); }), 7000)),
          loadSection("games", gameAccess ? withHoopChatDeadline(() => readBasketballSide(supabase, uid).then(side => readLiveGames(supabase, side, fullGames ? null : { origin, token })), 9000) : Promise.resolve(null)),
          loadSection("posts", feedAccess ? withHoopChatDeadline(() => readFeedPage(supabase, uid).then(page => page.posts.slice(0, 2)), 7000) : Promise.resolve(null)),
        ]);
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
            setSnapshot(current => current?.scope === scope ? { ...current, logos } : current);
          } catch { /* Optional logo lookup never downgrades verified Home. */ }
        }
      } catch { if (active) setSnapshot({ scope, teams: null, logos: {}, games: null, posts: null }); }
      finally { clearTimeout(timeout); if (active) onRefreshFinished?.(); }
    }
    void load();
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [uid, role, scope, revision, refreshVersion, onRefreshFinished, gameAccess, feedAccess, fullGames]));
  const data=account&&snapshot?.scope===scope?snapshot:null;
  const games = data?.games?.games;
  const previewGames = useMemo(() => selectHomePreviewGames(games ?? [], clockMs), [games, clockMs]);
  if(loading&&!account)return <HoopCheckLoading compact label="Loading your court…" />;
  if(!account)return <View style={{gap:t.spacing.sm}}>
    <Text accessibilityRole="alert" style={{color:t.muted}}>{error||"Verify your account to personalize Home."}</Text>
    <Button secondary onPress={retry}>Retry account verification</Button>
  </View>;
  const followTeams=data?.teams??[];
  return <View style={{gap:16,marginBottom:8}}>
    <View style={{gap:12}}>
      <GlassSurface navigation branded style={{borderRadius:24}}><Pressable accessibilityRole="link" accessibilityLabel="Search basketball directory" onPress={()=>router.push("/search")} style={({pressed})=>({minHeight:46,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:15,opacity:pressed?.7:1})}>
        <Ionicons name="search-outline" size={20} color={t.muted}/><Text style={{color:t.muted,fontSize:14,flex:1}}>Search basketball</Text><Ionicons name="chevron-forward" size={17} color={t.accentText}/>
      </Pressable></GlassSurface>
      <View style={{overflow:"hidden",borderRadius:20,backgroundColor:t.surface}}>
        <Image accessible={false} alt="" source={courtsideArena} resizeMode="cover" style={[StyleSheet.absoluteFill,{width:"100%",height:"100%",opacity:t.dark ? .38 : .13}]}/>
        <LinearGradient pointerEvents="none" colors={t.dark?["#101010","rgba(16,16,16,.9)","rgba(255,90,31,.22)"]:["#FFFFFF","rgba(255,255,255,.9)","rgba(255,90,31,.13)"]} start={{x:0,y:.5}} end={{x:1,y:.5}} style={StyleSheet.absoluteFill}/>
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{position:"absolute",right:-28,top:-22,width:166,height:166,opacity:t.dark ? .56 : .16}}>
          <Svg width="100%" height="100%" viewBox="0 0 160 160">
            <Defs><RadialGradient id="hcBallLight" cx="30%" cy="23%" r="82%"><Stop offset="0" stopColor="#FFAC68"/><Stop offset=".46" stopColor="#DC5B1D"/><Stop offset="1" stopColor="#38170D"/></RadialGradient><ClipPath id="hcBallClip"><Circle cx="80" cy="80" r="76"/></ClipPath></Defs>
            <Circle cx="80" cy="80" r="76" fill="url(#hcBallLight)" stroke="#FF8D47" strokeWidth="1"/>
            <G clipPath="url(#hcBallClip)" fill="none" stroke="#271710" strokeWidth="4"><Path d="M80 1 C32 38 32 115 80 159 M80 1 C128 38 128 115 80 159 M2 80 C44 63 116 63 158 80 M9 40 C65 99 101 99 151 40"/></G>
          </Svg>
        </View>
        <LinearGradient pointerEvents="none" colors={t.dark?["#101010","rgba(16,16,16,.96)","rgba(16,16,16,.30)"]:["#FFFFFF","rgba(255,255,255,.96)","rgba(255,255,255,.30)"]} locations={[0,.52,1]} start={{x:0,y:.5}} end={{x:1,y:.5}} style={StyleSheet.absoluteFill}/>
        <View style={{padding:14,gap:5,minHeight:112,justifyContent:"center"}}>
          <Text style={{color:t.accentText,fontSize:11,fontWeight:"700",letterSpacing:1.1}}>WELCOME BACK</Text>
          <View style={{flexDirection:"row",alignItems:"center",gap:9}}><View pointerEvents="none" style={{width:5,height:34,backgroundColor:t.accent,borderRadius:2,transform:[{skewX:"-15deg"}]}}/><Text accessibilityRole="header" style={{flex:1,minWidth:0,color:t.foreground,fontFamily:/^[A-Za-z0-9 ._'-]+$/.test(account.user.displayName)?t.type.display.fontFamily:t.type.ui.fontFamily,fontSize:29,lineHeight:35}}>{account.user.displayName||"Your court"}</Text></View>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><Text style={{flex:1,color:t.muted,fontSize:12}}>Your global court</Text><Pressable accessibilityRole="link" accessibilityLabel="View membership" onPress={()=>router.push("/membership")} style={{minHeight:44,justifyContent:"center",paddingHorizontal:4}}><Text style={{color:t.accentText,fontWeight:"700",fontSize:12}}>{account.tier==="free"?"Membership":account.tier==="pro"?"Pro":"Premium"}</Text></Pressable></View>
        </View>
      </View>
      <GlassSurface navigation branded style={{borderRadius:16}}><Pressable accessibilityRole="link" onPress={()=>router.push("/account/edit")} style={{minHeight:58,flexDirection:"row",alignItems:"center",paddingHorizontal:12,gap:10}}><Ionicons name="person-circle-outline" size={32} color={t.accentText}/><View style={{flex:1,minWidth:0,gap:3}}><Text style={{color:t.foreground,fontWeight:"700",fontSize:14}}>Your profile</Text><Text style={{color:t.muted,fontSize:12}}>Update your basketball details</Text></View><Ionicons name="chevron-forward" size={18} color={t.accentText}/></Pressable></GlassSurface>
    </View>
    <MyCourtActions key={`${uid}:${role}`} userId={uid!} role={role!} feedEnabled={feedAccess} />
    <View style={{gap:8,paddingVertical:4}}>
      <ArenaHeading title="Game center" cta="All games" onPress={()=>router.push("/fan-live")}/>
      {!gameAccess?<Text style={{color:t.muted,fontSize:12}}>Game Center requires an eligible membership.</Text>:
        !data||data.games===undefined?<Skeleton compact rows={1} label="Loading games" />:data.games===null?<Text accessibilityRole="alert" style={{color:t.muted}}>Scores could not load.</Text>:
        !previewGames.length?<Pressable accessibilityRole="link" onPress={()=>router.push("/fan-live")} style={{minHeight:64,padding:12,flexDirection:"row",alignItems:"center",gap:10,borderRadius:18,borderWidth:1,borderColor:t.border,backgroundColor:t.surface,overflow:"hidden"}}><LinearGradient pointerEvents="none" colors={t.dark?["#333333","#191919","#321D14"]:["#FFFFFF","#F7F7F5","#FFEEE3"]} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/><Ionicons name="basketball-outline" size={28} color={t.accentText}/><View style={{flex:1,gap:3}}><Text style={{color:t.foreground,fontSize:13,fontWeight:"600"}}>Explore live &amp; upcoming games</Text><Text style={{color:t.muted,fontSize:12}}>No upcoming games in your current view</Text></View><Ionicons name="chevron-forward" size={18} color={t.muted}/></Pressable>:
        previewGames.map((game, index)=><Pressable accessibilityRole="button" key={game.id} style={({pressed})=>({minHeight:44,paddingVertical:8,borderBottomWidth:1,borderColor:t.border,opacity:pressed?.72:1})} onPress={()=>router.push({pathname:"/fan-live",params:{gameId:game.id}})}>
          <Scoreboard game={game} teams={data.games!.teams} nowMs={clockMs} featured={index === 0} active={active}/>
        </Pressable>)}
    </View>
    <ArenaHeading title="My Teams" cta="Find teams" onPress={()=>router.push("/teams")}/>
    {!data||data.teams===undefined?<Skeleton compact rows={1} label="Loading your teams" />:data.teams===null?<Text accessibilityRole="alert"
      style={{color:t.muted}}>Your teams could not load. Pull down to refresh.</Text>:followTeams.length===0?
      <Pressable accessibilityRole="link" onPress={()=>router.push("/teams")} style={{minHeight:55,
        borderRadius:16,backgroundColor:t.surface,borderWidth:1,borderColor:t.border,
        padding:12,justifyContent:"center"}}>
        <Text style={{color:t.muted}}>Follow a team to see it here.</Text>
      </Pressable>:
      followTeams.slice(0,2).map(team=><Pressable key={team.target_id}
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
      </Pressable>)}
    {!data?null:<>
      <ArenaHeading title="From HoopFeed" cta="Open HoopFeed" onPress={()=>router.push("/feed")}/>
      {!feedAccess?<Text style={{color:t.muted,fontSize:12}}>Community posts require an eligible membership.</Text>:
        data.posts===undefined?<Skeleton compact rows={1} label="Loading HoopFeed preview" />:data.posts===null?<Text accessibilityRole="alert" style={{color:t.muted}}>HoopFeed preview could not load.</Text>:
        !data.posts.length?<Pressable accessibilityRole="link" accessibilityLabel="Open HoopFeed to start a discussion"
          onPress={()=>router.push("/feed")} style={{minHeight:48,justifyContent:"center",
            borderRadius:12,borderWidth:1,borderColor:t.border,backgroundColor:t.surface,
            paddingHorizontal:12,paddingVertical:8}}>
          <Text style={{color:t.foreground,fontSize:12,fontWeight:"600"}}>
            No community posts yet. Start a discussion in HoopFeed →
          </Text>
        </Pressable>:
        data.posts.map(post=><Pressable accessibilityRole="button" key={post.id} style={({pressed})=>({minHeight:72,padding:12,borderRadius:16,borderWidth:1,borderColor:t.border,backgroundColor:t.surface,opacity:pressed?.72:1,gap:5})} onPress={()=>router.push({pathname:"/feed",params:{post:post.id}})}>
          <LinearGradient pointerEvents="none" colors={t.dark?["#303030","#181818","#261B16"]:["#FFFFFF","#F7F7F5","#FFF3EA"]} start={{x:0,y:0}} end={{x:1,y:1}} style={[StyleSheet.absoluteFill,{borderRadius:16}]}/>
          <Text style={{color:t.muted,...t.type.caption}}>{post.profiles?.display_name||"HoopCheck member"} · {new Date(post.created_at).toLocaleDateString()}</Text>
          <Text numberOfLines={3} style={{color:t.foreground,...t.type.body}}>{post.body||(post.video_url?"Watch a community highlight":"View community media")}</Text>
        </Pressable>)}
      {data.teams===null || (gameAccess && data.games===null) || (feedAccess && data.posts===null) ? <Button secondary onPress={()=>setRevision(v=>v+1)}>Retry unavailable content</Button> : null}
    </>}
    {role==="player"&&reviewPromptVisible?<View style={{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:8,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border}}>
      <Pressable accessibilityRole="link" onPress={()=>router.push("/teams")} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",gap:10}}><Ionicons name="clipboard-outline" color={t.accentText} size={22}/><View style={{flex:1,gap:3}}><Text style={{color:t.foreground,fontSize:13,fontWeight:"600"}}>Share a team review</Text><Text style={{color:t.muted,fontSize:12}}>Help the next player</Text></View></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss review prompt" onPress={()=>setReviewPromptVisible(false)} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={18} color={t.muted}/></Pressable>
    </View>:null}
  </View>;
}
