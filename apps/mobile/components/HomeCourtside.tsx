import {nativeEnvironment} from "../src/lib/runtimeEnvironment";
import {useReviewHomeTextFeed} from "../src/native/useReviewHomeTextFeed";
import { nativeRawCapabilityAllowed } from "../src/native/reviewRawEffects";
import { gameSchedulePublished } from "../../../lib/game-schedule/release";
import {fixtureScheduleState} from "../../../lib/game-schedule";
import { CourtCardPress } from "./CourtCardPress";
import { canRenderSavedHomeTeams } from "../src/native/homeTeamSnapshot";
import { useMfaSession } from "../src/native/mfa";
import { useNetwork } from "../src/native/network";
import { useHomeCourtCache, useSavedHomeTeams } from "../src/native/HomeCourtCache";
import { Ionicons } from "@expo/vector-icons";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DeviceEventEmitter, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { supabase } from "../src/lib/supabase";
import { visibleConnections, type PublicConnection } from "../src/native/connectionPresentation";
import { readBasketballSide, readLiveGames } from "../src/native/liveGames";
import { selectHomePreviewGames } from "../src/native/homeGamePreview";
import { readHomeFeedPreview, type HomeFeedPreviewPost } from "../src/native/feedClient";
import { scopedReadDeadline } from "../src/native/scopedReadDeadline";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { Skeleton } from "./Motion";
import { GameFixtureCard } from "./Scoreboard";
import { MyCourtActions, MyCourtActionSlots } from "./MyCourtActions";
import { EntityArtwork } from "./EntityArtwork";
import { useEditorialType } from "../src/editorialType";
import { BrandHeading } from "./BrandHeading";
import { nativeDirection } from "../src/native/languageCopy";

const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
type Games = Awaited<ReturnType<typeof readLiveGames>>;
export type HomeData = { scope: string; teams: PublicConnection[] | null | undefined; games: Games | null | undefined; posts: HomeFeedPreviewPost[] | null | undefined;
  logos: Record<string, { url: string | null; bg: string | null }>; };
function ArenaHeading({title,cta,onPress}: {title:string;cta?:string;onPress?:()=>void}) {
  const theme=useEntryTheme();
  return <View style={{ flexDirection:"row",alignItems:"center",gap:8,minHeight:32 }}>
    <BrandHeading size="section" accessibilityRole="header" style={{flex:1,minWidth:0}}>{title}</BrandHeading>
    {cta&&onPress?<Pressable accessibilityRole="link" onPress={onPress} style={{minHeight:44,
      justifyContent:"center",paddingHorizontal:5}}>
      <Text style={{color:theme.accentText,fontSize:13,fontWeight:"700"}}>{cta} →</Text>
    </Pressable>:null}
  </View>;
}
function HomePanelMessage({icon,title,detail,alert=false}:{
  icon:keyof typeof Ionicons.glyphMap;title:string;detail?:string;alert?:boolean;
}) {
  const theme=useEntryTheme();
  return <View accessibilityRole={alert?"alert":undefined} style={{
    flexDirection:"row",alignItems:"center",gap:theme.spacing.sm,minHeight:64,
    padding:theme.spacing.sm,borderRadius:theme.radius.card,
    borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border,backgroundColor:theme.surface,
  }}>
    <View accessible={false} style={{width:32,height:32,borderRadius:16,alignItems:"center",justifyContent:"center",backgroundColor:theme.accentSurface}}>
      <Ionicons accessible={false} name={icon} size={17} color={theme.accentText}/>
    </View>
    <View style={{minWidth:0,flex:1,gap:2}}>
      <Text style={{...theme.type.body,fontWeight:"600",color:theme.foreground}}>{title}</Text>
      {detail?<Text style={{...theme.type.caption,color:theme.muted}}>{detail}</Text>:null}
    </View>
  </View>;
}
type HomeCourtsideProps={refreshVersion?:number;onRefreshFinished?:()=>void;afterFixtures?:ReactNode};
export function HomeCourtside(props:HomeCourtsideProps) {
 return nativeEnvironment().mode==="apple-review"?<ReviewHomeCourtside {...props}/>:<OrdinaryHomeCourtside {...props}/>;
}
function OrdinaryHomeCourtside({refreshVersion=0,onRefreshFinished,afterFixtures}:HomeCourtsideProps) {
  const t=useEntryTheme();const router=useRouter();
  const {language}=useNativeLanguage();
  const material={panel:t.surface,line:t.border,frame:t.accentSurface};
  const type=useEditorialType();
  const direction=nativeDirection(language);
  const {width,fontScale}=useWindowDimensions();
  const cardWidth=Math.min(604,Math.max(220,Math.floor((width-36)*(fontScale>1.25?.93:.83))));
  const copy=(key:string)=>nativeFeatureText(language,key);
  const { account, loading, error, retry }=useNativeAccount();
  const [revision,setRevision]=useState(0);
  const active = useActiveScreen();
  const [clockMs, setClockMs] = useState(() => Date.now());
  const cache=useHomeCourtCache();
  const {teams:savedTeams,remember:rememberTeams}=useSavedHomeTeams();
  const {offline}=useNetwork();
  const {phase}=useMfaSession();
  // A manual refresh invalidates the cache once, not for every subsequent focus.
  const completedRefresh=useRef({revision:0,refreshVersion:0});
  const [snapshot,setSnapshot]=useState<HomeData|null>(null);
  const [reviewPromptVisible,setReviewPromptVisible]=useState(true);
  const uid=account?.user.id;
  const role=account?.user.accountType;
  useEffect(()=>{if(!uid)setSnapshot(null);},[uid]);
  const gameAccess=nativeRawCapabilityAllowed("first-party-api")&&gameSchedulePublished&&Boolean(account?.features.canUseLiveGameHub || role==="player");
  useEffect(() => {
    if (!active || !gameAccess) return;
    setClockMs(Date.now());
    const ticker = setInterval(() => setClockMs(Date.now()), 30_000);
    return () => clearInterval(ticker);
  }, [active, gameAccess]);
  const screenActive=active;
  const feedAccess=account?.features.canReadHoopFeed===true;
  const fullGames=account?.features.canUseLiveGameHub===true;
  const scope=`${uid}:${role}:${gameAccess}:${feedAccess}:${fullGames}`;
  useEffect(()=>{
    const listener=DeviceEventEmitter.addListener("hoopcheck:foreground-return",(result:{owner:string;window:string;returnedAt:number})=>{
      if(!uid||result.owner!==uid||(result.window!=="medium"&&result.window!=="long"))return;
      if(gameAccess)setClockMs(result.returnedAt);
      setRevision(v=>v+1);
    });
    return ()=>listener.remove();
  },[uid,gameAccess]);
  const safeTeams=canRenderSavedHomeTeams(phase,offline,!!account,error)?savedTeams:null;
  useFocusEffect(useCallback(() => {
    if (offline) { onRefreshFinished?.(); return; }
    if (!screenActive) return;
    let active = true; const controller = new AbortController();
    const readHome = <T,>(task:(signal:AbortSignal)=>PromiseLike<T>, ms:number) => scopedReadDeadline(task,controller.signal,ms);
    let refreshFinished=false;
    function finishRefresh(){if(active&&!refreshFinished){refreshFinished=true;onRefreshFinished?.();}}
    const timeout = setTimeout(() => controller.abort(), 21000);
    // Keep the last verified snapshot while refreshing this same user and tier.
    // The scope check below prevents old account or membership data from leaking.
    async function load() {
      if (!uid || !role) { clearTimeout(timeout); finishRefresh(); return; }
      const verifiedOwner=uid;
      try {
        const before = await readHome(() => supabase.auth.getSession(), 5000);
        if (before.error || before.data.session?.user.id !== uid) {
          if(active)setSnapshot(null);
          return;
        }
        const token = before.data.session.access_token;
        if(!active||controller.signal.aborted)return;
        const refreshRequested=completedRefresh.current.revision!==revision||completedRefresh.current.refreshVersion!==refreshVersion;
        const recent=!refreshRequested?cache.read(uid,scope,token,Date.now()):null;
        if(recent){setSnapshot(recent);return;}
        const empty: HomeData = {scope,teams:undefined,games:undefined,posts:undefined,logos:{}};
        if (!active || controller.signal.aborted) return;
        setSnapshot(current => current?.scope === scope ? current : empty);
        async function loadSection<K extends "teams" | "games" | "posts">(key: K, job: Promise<HomeData[K]>): Promise<HomeData[K]> {
          try { return await job; }
          catch { console.warn("[home] Section refresh unavailable",key); return null; }
        }
        // Start all reads together and present a single owner-verified content snapshot.
        // Keep the last verified view during refresh; optional artwork never blocks content.
        const teamsRead=loadSection("teams", readHome(async signal => supabase.rpc("get_public_follow_list", { p_mode: "following", p_target_type: null, p_target_id: null, p_user_id: uid }).setHeader("Authorization",`Bearer ${token}`).abortSignal(signal).then(result => { if (result.error) throw Error("Teams unavailable"); return visibleConnections(result.data, role).filter(row => row.target_type === "team"); }), 7000));
        // A crest lookup depends only on teams, not the feed or fixture result.
        // Start it immediately but never make it a prerequisite of content.
        let earlyLogos:HomeData["logos"]|undefined;
        const artworkRead=teamsRead.then(async teams=>{
          const ids=teams?.slice(0,4).map(item=>item.target_id)??[];
          if(!ids.length||!active||controller.signal.aborted)return {};
          const [men,women]=await readHome(signal=>Promise.all([
            supabase.from("teams").select("id,logo_url,logo_bg").in("id",ids).setHeader("Authorization",`Bearer ${token}`).abortSignal(signal),
            supabase.from("womens_teams").select("id,logo_url,logo_bg").in("id",ids).setHeader("Authorization",`Bearer ${token}`).abortSignal(signal),
          ]),7000);
          const logos:HomeData["logos"]={};
          for(const response of [men,women])if(!response.error)for(const team of response.data??[])if(ids.includes(team.id)){
            logos[team.id]={url:team.logo_url,bg:team.logo_bg};
          }
          return logos;
        }).catch(()=>({})).then(logos=>{earlyLogos=logos;return logos;});
        const [teams,gameData,postData] = await Promise.all([
          teamsRead,
          loadSection("games", gameAccess ? readHome(signal => readBasketballSide(supabase, uid, signal).then(side => readLiveGames(supabase, side, fullGames ? null : { origin, token },undefined,undefined,undefined,true,signal)), 9000) : Promise.resolve(null)),
          loadSection("posts", feedAccess ? readHome(signal=>readHomeFeedPreview(supabase,verifiedOwner,new Date(),signal),7000) : Promise.resolve(null)),
        ]);
        if (!active) return;
        if (controller.signal.aborted) throw Error("Home request timed out");
        const after = await readHome(() => supabase.auth.getSession(), 5000);
        if (!active) return;
        if (controller.signal.aborted) throw Error("Home request timed out");
        if (after.error || after.data.session?.user.id !== uid || after.data.session?.access_token !== token) {
          setSnapshot(null);
          controller.abort();
          throw Error("Home could not be verified");
        }
        if(Array.isArray(teams))rememberTeams(verifiedOwner,token,teams);
        const committedLogos=earlyLogos;
        setSnapshot(current => {
          const base = current?.scope === scope ? current : empty;
          return {...base,teams:teams===null&&base.teams!=null?base.teams:teams,games:gameData,posts:postData,logos:{...base.logos,...committedLogos}};
        });
        const verified=active&&!controller.signal.aborted&&teams&&(gameData!==null||!gameAccess)&&(postData!==null||!feedAccess);
        if(verified){
          cache.write(uid,scope,token,{scope,teams,games:gameData,posts:postData,logos:committedLogos??{}},Date.now());
          completedRefresh.current={revision,refreshVersion};
        }
        // Optional artwork must not keep the pull-to-refresh indicator spinning.
        finishRefresh();
        // If the crests already arrived they were covered by the final
        // session check above. Late crests need their own exact session fence.
        if(committedLogos===undefined)try{
          const logos=await artworkRead;
          if(!active||controller.signal.aborted||!Object.keys(logos).length)return;
          const artworkSession=await readHome(()=>supabase.auth.getSession(),5000);
          if(!active||controller.signal.aborted||artworkSession.error||artworkSession.data.session?.user.id!==uid||artworkSession.data.session?.access_token!==token)return;
          if(verified)cache.write(uid,scope,token,{scope,teams,games:gameData,posts:postData,logos},Date.now());
          setSnapshot(current=>current?.scope===scope?{...current,logos:{...current.logos,...logos}}:current);
        }catch{if(active&&!controller.signal.aborted)console.warn("[home] Artwork refresh unavailable");}
      } catch {
        if(active&&!controller.signal.aborted)console.warn("[home] Refresh unavailable");
        if(active)setSnapshot(current=>current?.scope===scope?{...current,teams:current.teams??null,games:null,posts:null}:null);
      }
      finally { clearTimeout(timeout); finishRefresh(); }
    }
    void load();
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [screenActive, uid, role, scope, revision, refreshVersion, onRefreshFinished, gameAccess, feedAccess, fullGames, cache, offline, rememberTeams]));
  const data=account&&snapshot?.scope===scope?snapshot:null;
  const games = data?.games?.games;
  const teams = data?.teams;
  const previewGames = useMemo(() => {
    const followed=new Set((teams??[]).map(team=>team.target_id));
    return selectHomePreviewGames((games??[]).filter(game=>
      (followed.has(game.team_id)||(game.opponent_team_id!==null&&followed.has(game.opponent_team_id)))&&
      fixtureScheduleState(game,clockMs).upcoming), clockMs);
  }, [games, teams, clockMs]);
  const followTeams=data?.teams??safeTeams??[];
  const teamCards=followTeams.slice(0,4).map(team=>{
    const next=selectHomePreviewGames((games??[]).filter(game=>
      (game.team_id===team.target_id||game.opponent_team_id===team.target_id)&&
      fixtureScheduleState(game,clockMs).upcoming),clockMs,1)[0];
    const tip=next?.scheduled_at?new Date(next.scheduled_at):null;
    return <CourtCardPress key={team.target_id} accessibilityRole="link" accessibilityLabel={team.display_name||"View team"}
      onPress={()=>router.push({pathname:"/teams/[id]",params:{id:team.target_id}})}
      style={({pressed})=>({width:followTeams.length===1?"100%":cardWidth,minHeight:79,opacity:pressed?.8:1,borderRadius:t.radius.card,overflow:"hidden",borderWidth:StyleSheet.hairlineWidth,
        borderColor:material.line,backgroundColor:material.panel,flexDirection:"row",alignItems:"center",gap:t.spacing.sm,padding:t.spacing.sm})}>
      <View style={{width:38,height:38,alignItems:"center",justifyContent:"center",borderRadius:10,overflow:"hidden",backgroundColor:material.frame}}><EntityArtwork name={team.display_name||"Team"} kind="teams" size={34} logoUrl={data?.logos[team.target_id]?.url} logoBg={data?.logos[team.target_id]?.bg}/></View>
      <View style={{flex:1,minWidth:0}}>
        <Text style={{...type("name",team.display_name||"Team"),fontSize:15,lineHeight:20,color:t.foreground}}>{team.display_name||"Team"}</Text>
        {tip?<Text style={{color:t.muted,...t.type.caption}}>{tip.toLocaleString(language,{weekday:"short",hour:"numeric",minute:"2-digit"})}</Text>:null}
      </View>
      <Ionicons name={direction==="rtl"?"chevron-back":"chevron-forward"} color={t.accentText} size={16}/>
    </CourtCardPress>;
  });
  const teamsLoading=data?.teams===undefined&&safeTeams===null;
  const teamsRail=<View style={{gap:8}} testID="home-my-teams">
    <ArenaHeading title={copy("My Teams")}/>
    {teamsLoading?<View style={{minHeight:79}}><Skeleton compact rows={1} label="Loading your teams" /></View>:data?.teams===null&&safeTeams===null?<HomePanelMessage icon="shirt-outline" title="Your teams couldn’t load" detail="Pull down to refresh." alert/>:followTeams.length===0?
      <CourtCardPress feedbackRadius={16} accessibilityRole="link" accessibilityLabel="Find teams" accessibilityHint="Follow teams to see them here." onPress={()=>router.push("/teams")}
        style={({pressed})=>({borderRadius:t.radius.card,opacity:pressed?.78:1})}>
        <HomePanelMessage icon="shirt-outline" title="Find teams" detail="Follow teams to see them here."/>
      </CourtCardPress>:
      followTeams.length===1?teamCards:
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{direction}} decelerationRate="fast"
        snapToInterval={cardWidth+t.spacing.sm} contentContainerStyle={{gap:t.spacing.sm}} testID="home-my-teams-rail">{teamCards}</ScrollView>}
    </View>;
  const offlineNote=offline?<Text accessibilityRole="text" testID="home-offline-indicator" style={{color:t.muted,...t.type.caption}}>{copy("Offline")}</Text>:null;
  // The public, session-bound team label cache can appear immediately, but the
  // account bootstrap must not insert entire sections above it on completion.
  // Reserve the actual Home layout with static, noninteractive placeholders.
  if(loading&&!account&&!offline)return <View testID="home-court-placeholder" style={{gap:12,marginBottom:8}}>
    {gameSchedulePublished&&<View style={{gap:8,paddingVertical:4}}><ArenaHeading title="The Brief"/><View style={{minHeight:64}}><Skeleton compact rows={1} label="Loading games" /></View></View>}
    {afterFixtures}
    <View style={{gap:t.spacing.sm}}>
      <ArenaHeading title="From HoopFeed"/><View style={{minHeight:64}}><Skeleton compact rows={1} label="Loading HoopFeed preview" /></View>
    </View>
    {teamsRail}
    <View style={{gap:6}} accessibilityRole="progressbar" accessibilityState={{busy:true}} accessibilityLabel={copy("Loading your court…")}>
      <View style={{minHeight:44,justifyContent:"center"}}><Text style={{...t.type.section,color:t.foreground}}>My Court</Text></View>
      <MyCourtActionSlots fontScale={fontScale}/>
    </View>
  </View>;
  if(!account&&safeTeams!==null)return <View style={{gap:12}}>{offlineNote}{teamsRail}</View>;
  if(offline&&!account)return <View style={{gap:12}}>{offlineNote}</View>;
  if(!account)return <View style={{gap:t.spacing.sm}}>
    <Text accessibilityRole="alert" style={{color:t.muted}}>{error||"Verify your account to personalize Home."}</Text>
    <Button secondary onPress={retry}>Retry account verification</Button>
  </View>;
  return <View style={{gap:12,marginBottom:8}}>
    {offlineNote}
    {gameSchedulePublished&&<View style={{gap:8,paddingVertical:4}}>
      <ArenaHeading title="The Brief"/>
      {!gameAccess?<HomePanelMessage icon="calendar-outline" title="Game schedule" detail="Requires an eligible membership."/>:
        !data||data.games===undefined?<Skeleton compact rows={1} label="Loading games" />:data.games===null?<HomePanelMessage icon="calendar-outline" title="The game schedule couldn’t load" alert/>:
        !previewGames.length?<HomePanelMessage icon="calendar-outline" title="No upcoming fixtures" detail="Games from teams you follow will show here."/>:
        previewGames.map((game, index)=><CourtCardPress accessibilityRole="button" key={game.id} style={({pressed})=>({minHeight:48,padding:2,borderWidth:1,borderRadius:t.radius.card,borderColor:material.line,backgroundColor:material.panel,opacity:pressed?.72:1})} onPress={()=>router.push({pathname:"/fan-live",params:{gameId:game.id}})}>
          <GameFixtureCard game={game} teams={data.games!.teams} nowMs={clockMs} featured={index === 0} active={active} asphalt/>
        </CourtCardPress>)}
    </View>}

    {afterFixtures}
    <View testID="home-feed-preview" style={{gap:t.spacing.sm}}>
      <ArenaHeading title="From HoopFeed" cta={feedAccess?"Open HoopFeed":undefined} onPress={()=>router.push("/feed")}/>
      {!feedAccess?<HomePanelMessage icon="chatbubble-outline" title="HoopFeed" detail="Community posts require an eligible membership."/>:
        data?.posts===undefined?<View style={{minHeight:64}}><Skeleton compact rows={1} label="Loading HoopFeed preview" /></View>:data.posts===null?<HomePanelMessage icon="chatbubble-outline" title="HoopFeed preview couldn’t load" alert/>:
        !data.posts.length?<HomePanelMessage icon="chatbubble-outline" title="No community posts yet" detail="New posts will show up here."/>:
        data.posts.map(post=><CourtCardPress feedbackRadius={16} accessibilityRole="button" key={post.id} style={({pressed})=>({
          minHeight:72,padding:t.spacing.sm,borderRadius:t.radius.card,borderWidth:StyleSheet.hairlineWidth,
          borderColor:t.border,backgroundColor:t.surface,opacity:pressed?.78:1,gap:5,
        })} onPress={()=>router.push({pathname:"/feed",params:{post:post.id}})}>

          <Text style={{color:t.muted,...t.type.caption}}>{post.profiles?.display_name||"HoopCheck member"} · {new Date(post.created_at).toLocaleDateString(language)}</Text>
          <Text numberOfLines={3} style={{color:t.foreground,...t.type.body}}>{post.body||(post.hasVideo?"Watch a community highlight":"View community media")}</Text>
        </CourtCardPress>)}
      {data?.teams===null || (gameAccess && data?.games===null) || (feedAccess && data?.posts===null) ? <Button secondary onPress={()=>setRevision(v=>v+1)}>Retry unavailable content</Button> : null}
    </View>
    {teamsRail}
    <MyCourtActions key={`${uid}:${role}`} userId={uid!} role={role!} feedEnabled={feedAccess} />
    {role==="player"&&reviewPromptVisible?<View style={{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:8,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:t.border}}>
      <Pressable accessibilityRole="link" onPress={()=>router.push("/teams")} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",gap:10}}><Ionicons name="clipboard-outline" color={t.accentText} size={22}/><View style={{flex:1,gap:3}}><Text style={{color:t.foreground,fontSize:13,fontWeight:"600"}}>Share a team review</Text><Text style={{color:t.muted,fontSize:12}}>Help the next player</Text></View></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss review prompt" onPress={()=>setReviewPromptVisible(false)} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="close" size={18} color={t.muted}/></Pressable>
    </View>:null}
  </View>;
}

// Review uses the same Home section headings, genuine signed scalar and existing
// club destination. Never mount ordinary cache, logos, game or My Court reads.
function ReviewHomeCourtside({refreshVersion=0,onRefreshFinished}:HomeCourtsideProps){
 const t=useEntryTheme(),router=useRouter();
 const {data,loading,error}=useReviewHomeTextFeed(refreshVersion,onRefreshFinished);
 return <View testID="home-review-court" style={{gap:12,marginBottom:8}}>
  <View style={{gap:t.spacing.sm}}>
   <ArenaHeading title="From HoopFeed" cta={data?"Open HoopFeed":undefined} onPress={()=>router.push("/feed")}/>
   {loading?<Skeleton compact rows={1} label="Loading HoopFeed preview"/>:error||!data?<HomePanelMessage icon="alert-circle-outline" title="HoopFeed preview unavailable" detail="Pull down to refresh." alert/>:data.post?
    <View style={{gap:4,padding:t.spacing.sm,borderRadius:t.radius.card,borderWidth:StyleSheet.hairlineWidth,borderColor:t.border,backgroundColor:t.surface}}>
     {data.post.display_name?<Text style={{...t.type.caption,color:t.muted}}>{data.post.display_name}</Text>:null}
     <Text style={{...t.type.body,color:t.foreground}} numberOfLines={3}>{data.post.body}</Text>
    </View>:<HomePanelMessage icon="chatbubble-outline" title="No eligible text posts" />}
  </View>
  <View style={{gap:8}}>
   <ArenaHeading title="My Teams"/>
   {loading?<Skeleton compact rows={1} label="Loading your teams"/>:error||!data?<HomePanelMessage icon="shirt-outline" title="Your teams couldn’t load" alert/>:data.club?
   <CourtCardPress accessibilityRole="link" accessibilityLabel={data.club.name} onPress={()=>router.push({pathname:"/teams/[id]",params:{id:data.club!.id}})}
    style={({pressed})=>({minHeight:79,opacity:pressed?.8:1,borderRadius:t.radius.card,borderWidth:StyleSheet.hairlineWidth,borderColor:t.border,backgroundColor:t.surface,flexDirection:"row",alignItems:"center",gap:t.spacing.sm,padding:t.spacing.sm})}>
    <EntityArtwork name={data.club.name} kind="teams" size={34}/>
    <Text style={{...t.type.body,flex:1,color:t.foreground}}>{data.club.name}</Text><Ionicons name="chevron-forward" color={t.accentText} size={16}/>
   </CourtCardPress>:<HomePanelMessage icon="shirt-outline" title="No followed teams"/>}
  </View>
 </View>;
}
