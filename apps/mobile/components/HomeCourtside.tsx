import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Ellipse, Path } from "react-native-svg";
import { useCallback, useEffect, useMemo, useState } from "react";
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
    <View style={{width:3,height:19,borderRadius:3,backgroundColor:theme.accent}} />
    <Text accessibilityRole="header" style={{flex:1,minWidth:0,color:theme.foreground,
      fontFamily:theme.type.ui.fontFamily,fontSize:21,fontWeight:"700",lineHeight:27,letterSpacing:-.5}}>{title === "LIVE & UPCOMING" ? "Live & Upcoming" : title === "FROM HOOPFEED" ? "From HoopFeed" : title}</Text>
    {cta&&onPress?<Pressable accessibilityRole="link" onPress={onPress} style={{minHeight:44,
      justifyContent:"center",paddingHorizontal:5}}>
      <Text style={{color:theme.accent,fontSize:12,fontWeight:"700"}}>{cta} →</Text>
    </Pressable>:null}
  </View>;
}
export function HomeCourtside() {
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
    void revision; // A user refresh starts a new focused request.
    let active = true; const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 21000);
    // Keep the last verified snapshot while refreshing this same user and tier.
    // The scope check below prevents old account or membership data from leaking.
    async function load() {
      if (!uid || !role) return;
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
      finally { clearTimeout(timeout); }
    }
    void load();
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [uid, role, scope, revision, gameAccess, feedAccess, fullGames]));
  const data=account&&snapshot?.scope===scope?snapshot:null;
  const games = data?.games?.games;
  const previewGames = useMemo(() => selectHomePreviewGames(games ?? [], clockMs), [games, clockMs]);
  if(loading&&!account)return <HoopCheckLoading compact label="Loading your court…" />;
  if(!account)return <View style={{gap:t.spacing.sm}}>
    <Text accessibilityRole="alert" style={{color:t.muted}}>{error||"Verify your account to personalize Home."}</Text>
    <Button secondary onPress={retry}>Retry account verification</Button>
  </View>;
  const tier=account.tier==="premium"?"PREMIUM":account.tier==="pro"?"PRO":"FREE";
  const followTeams=data?.teams??[];
  return <View style={{gap:20,marginBottom:8}}>
    <View style={{gap:10}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
        <View style={{flex:1,minWidth:0,gap:2}}>
          <Text style={{color:t.muted,fontSize:11,fontWeight:"800",letterSpacing:1.8}}>THE GLOBAL BASKETBALL NETWORK</Text>
          <Text accessibilityRole="header" numberOfLines={2} style={{color:t.foreground,fontFamily:t.type.ui.fontFamily,fontSize:27,lineHeight:33,fontWeight:"700",letterSpacing:-.75}}>{account.user.displayName||"Your court"}</Text>
        </View>
        <Pressable accessibilityRole="link" accessibilityLabel="Edit your profile" onPress={()=>router.push("/account/edit")} style={({pressed})=>({minWidth:48,minHeight:48,borderRadius:24,alignItems:"center",justifyContent:"center",backgroundColor:t.elevatedSurface,opacity:pressed?.7:1})}><Ionicons name="person-circle-outline" size={30} color={t.accent}/></Pressable>
      </View>
      <Pressable accessibilityRole="link" accessibilityLabel="Explore basketball on HoopCheck" onPress={()=>router.push("/search")} style={({pressed})=>({minHeight:156,backgroundColor:"#0A0A0A",overflow:"hidden",borderRadius:20,borderWidth:1,borderColor:pressed?t.brand.orange:"#414141",padding:18,justifyContent:"space-between",gap:18,opacity:pressed?.9:1})}>
        <LinearGradient pointerEvents="none" colors={["#0A0A0A","#191919","#322016"]} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/>
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{position:"absolute",right:-33,top:-46,opacity:.28}}>
          <Svg width={200} height={200} viewBox="0 0 200 200"><Circle cx={100} cy={100} r={88} stroke="#FF5A1F" strokeWidth={2} fill="none"/><Ellipse cx={100} cy={100} rx={43} ry={88} stroke="#FF5A1F" strokeWidth={2} fill="none"/><Ellipse cx={100} cy={100} rx={88} ry={38} stroke="#FF5A1F" strokeWidth={2} fill="none"/><Path d="M12 100H188M100 12V188M35 35L165 165" stroke="#FF5A1F" strokeWidth={2} fill="none"/></Svg>
        </View>
        <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}><Text style={{color:"#FF9A63",fontSize:11,fontWeight:"800",letterSpacing:1.4}}>HOOPCHECK / WORLDWIDE</Text><Text accessibilityLabel={`${tier} membership`} style={{color:"#F7F7F5",fontSize:10,fontWeight:"800",backgroundColor:"#262626",paddingHorizontal:9,paddingVertical:5,borderRadius:8}}>{tier}</Text></View>
        <View style={{flexDirection:"row",alignItems:"flex-end",gap:8}}><View style={{flex:1,minWidth:0}}><Text style={{color:"#F7F7F5",fontFamily:"HoopCheckDisplay",fontSize:34,lineHeight:38}}>FIND YOUR NEXT MOVE.</Text><Text style={{color:"#D9D9D9",fontSize:14,lineHeight:20,fontWeight:"600",marginTop:4}}>Explore teams, talent & leagues</Text></View><View style={{width:44,height:44,borderRadius:14,backgroundColor:t.brand.orange,alignItems:"center",justifyContent:"center"}}><Ionicons name="arrow-forward" size={22} color="#0A0A0A"/></View></View>
      </Pressable>
    </View>
    <MyCourtActions key={`${uid}:${role}`} userId={uid!} role={role!} feedEnabled={feedAccess} />
    <View style={{gap:10,borderWidth:1,borderColor:t.border,borderRadius:18,backgroundColor:t.surface,padding:12}}>
      <ArenaHeading title="LIVE & UPCOMING" cta="All games" onPress={()=>router.push("/fan-live")}/>
      {!gameAccess?<Text style={{color:t.muted,fontSize:12}}>Game Center requires an eligible membership.</Text>:
        !data||data.games===undefined?<Skeleton compact rows={1} label="Loading games" />:data.games===null?<Text accessibilityRole="alert" style={{color:t.muted}}>Scores could not load.</Text>:
        !previewGames.length?<Text style={{color:t.muted,fontSize:12}}>No live or upcoming games. See Game Center for past results.</Text>:
        previewGames.map((game, index)=><Pressable accessibilityRole="button" key={game.id} style={({pressed})=>({minHeight:44,paddingVertical:8,borderBottomWidth:1,borderColor:t.border,opacity:pressed?.72:1})} onPress={()=>router.push({pathname:"/fan-live",params:{gameId:game.id}})}>
          <Scoreboard game={game} teams={data.games!.teams} nowMs={clockMs} featured={index === 0} active={active}/>
        </Pressable>)}
    </View>
    <ArenaHeading title="My Teams" cta="Find teams" onPress={()=>router.push("/teams")}/>
    {!data||data.teams===undefined?<Skeleton compact rows={1} label="Loading your teams" />:data.teams===null?<Text accessibilityRole="alert"
      style={{color:t.muted}}>Your teams could not load. Use Refresh Home to try again.</Text>:followTeams.length===0?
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
    {role==="player"&&reviewPromptVisible?<View style={{borderRadius:17,overflow:"hidden",
      borderWidth:1,borderColor:t.dark?"rgba(255,136,66,.65)":t.border,backgroundColor:t.surface}}>
      <LinearGradient colors={t.dark?["#252C46","#1B2C41","#34242B"]:["#FFF6EF","#FAF4FF","#F4F8FD"]}
        start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/>
      <View style={{padding:12,gap:9}}>
        <View style={{flexDirection:"row",gap:10,alignItems:"flex-start"}}>
          <Ionicons name="clipboard-outline" color={t.dark?"#FFA66A":"#C4501C"} size={24}/>
          <View style={{flex:1,minWidth:0,gap:4}}>
            <Text style={{color:t.foreground,fontSize:15,fontFamily:t.type.ui.fontFamily,fontWeight:"700"}}>Played for a team recently?</Text>
            <Text style={{color:t.muted,fontSize:12,lineHeight:18}}>Share your experience to help the next player.</Text>
          </View>
        </View>
        <View style={{flexDirection:"row",gap:10,alignItems:"center"}}>
          <Pressable accessibilityRole="link" onPress={()=>router.push("/teams")}
            style={{flex:1,minHeight:44,backgroundColor:"#F66B25",borderRadius:13,
              justifyContent:"center",alignItems:"center",paddingHorizontal:8}}>
            <Text numberOfLines={1} style={{color:"#FFFFFF",fontWeight:"800",fontSize:12}}>Choose a team to review →</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Dismiss review prompt"
            onPress={()=>setReviewPromptVisible(false)} style={{minHeight:44,paddingHorizontal:7,
              justifyContent:"center"}}>
            <Text style={{color:t.muted,fontSize:12,fontWeight:"700"}}>Dismiss</Text>
          </Pressable>
        </View>
      </View>
    </View>:null}
    {!data?null:<>
      <ArenaHeading title="FROM HOOPFEED" cta="Open" onPress={()=>router.push("/feed")}/>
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
        data.posts.map(post=><Pressable accessibilityRole="button" key={post.id} style={({pressed})=>({minHeight:44,paddingVertical:8,borderBottomWidth:1,borderColor:t.border,opacity:pressed?.72:1,gap:4})} onPress={()=>router.push({pathname:"/feed",params:{post:post.id}})}>
          <Text style={{color:t.muted,...t.type.caption}}>{post.profiles?.display_name||"HoopCheck member"} · {new Date(post.created_at).toLocaleDateString()}</Text>
          <Text numberOfLines={3} style={{color:t.foreground,...t.type.body}}>{post.body||(post.video_url?"Watch a community highlight":"View community media")}</Text>
        </Pressable>)}
      <Button secondary onPress={()=>setRevision(v=>v+1)}>Refresh Home</Button>
    </>}
  </View>;
}
