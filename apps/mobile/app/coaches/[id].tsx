import {countryFlag} from "../../src/countryFlag";
import { useDetailHeaderInset } from "../../src/native/use-detail-header-inset";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandHeading } from "../../components/BrandHeading";
import { Ionicons } from "@expo/vector-icons";
import { firstPartyJsonFetch } from "../../src/native/firstPartyJsonFetch";
import { NativeWatchButton } from "../../components/NativeWatchButton";
import { useEffect, useRef, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEntryTheme } from "../../src/theme";
import { Button, GlassCard } from "../../src/primitives";
import { supabase } from "../../src/lib/supabase";
import { useNetwork } from "../../src/native/network";
import { Skeleton } from "../../components/Motion";
import { useActiveScreen } from "../../src/native/useActiveScreen";
import { publicRouteSnapshotVisible } from "../../src/native/publicRouteRefresh";
import { readReviewAccess, sameReviewSession, type ReviewAccess } from "../../src/native/reviewAccess";
type Assignment={id:string;team_id:string;role:string|null;season:string|null;start_date:string|null;end_date:string|null};
type History=Assignment & {teamName:string|null};
const apiOrigin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";

type Coach={id:string;name:string;country:string|null;city:string|null;current_team_id:string|null};
type Team={id:string;name:string;basketball_type:string|null;league_name:string|null};
const safeId=/^[A-Za-z0-9_-]{1,100}$/;
export default function CoachProfile(){
  const headerInset = useDetailHeaderInset();
 const params=useLocalSearchParams<{id?:string}>(); const id=typeof params.id==="string"?params.id:"";
 return <CoachDetails key={id} id={id} headerInset={headerInset}/>;
}
function CoachDetails({id,headerInset=0}:{id:string;headerInset?:number}){
 const t=useEntryTheme(),router=useRouter(),{offline,revision}=useNetwork();
 const insets=useSafeAreaInsets();
 const focused=useActiveScreen();
 const [teamLoading,setTeamLoading]=useState(false);
 const routeScope=JSON.stringify([id,revision]);
 const [loadedScope,setLoadedScope]=useState<string|null>(null);
 const loadedScopeRef=useRef<string|null>(null);
 const [verifiedRead,setVerifiedRead]=useState<string|null>(null);
 const [refresh,setRefresh]=useState(0),[loading,setLoading]=useState(true),[coach,setCoach]=useState<Coach|null>(null),[team,setTeam]=useState<Team|null>(null),[error,setError]=useState(""),[teamError,setTeamError]=useState(false);
 const requestScope=JSON.stringify([routeScope,refresh]);
 const coachReady=verifiedRead===requestScope&&focused&&!offline;
 useEffect(()=>{
  let active=true;const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
  setTeamLoading(false);setLoading(true);setError("");setTeamError(false);
  if (!publicRouteSnapshotVisible(routeScope,loadedScopeRef.current,focused,offline,false)){
   loadedScopeRef.current=null;setLoadedScope(null);setVerifiedRead(null);setCoach(null);setTeam(null);
  }
  if(!focused){clearTimeout(timer);return()=>{active=false;ctrl.abort();};}
  async function load(){try{
   if(offline)throw Error("Reconnect to load this coach.");
   if(!safeId.test(id))throw Error("Invalid coach profile.");
   const result=await supabase.from("coaches").select("id,name,country,city,current_team_id").eq("id",id).eq("active",true).abortSignal(ctrl.signal).maybeSingle();
   if(result.error)throw Error("Coach profile could not load.");
   if(!result.data||result.data.id!==id)throw Error("This coach is not currently listed.");
   if(!active)return;if(ctrl.signal.aborted)throw Error("Coach profile could not load.");
   const value=result.data as Coach;
   loadedScopeRef.current=routeScope;setLoadedScope(routeScope);setVerifiedRead(requestScope);
   setTeam(previous=>previous?.id===value.current_team_id?previous:null);
   setTeamLoading(Boolean(value.current_team_id&&safeId.test(value.current_team_id)));
   setCoach(value);setLoading(false);
   if(value.current_team_id&&safeId.test(value.current_team_id)){
    try{const result=await supabase.from("teams").select("id,name,basketball_type,league_name").eq("id",value.current_team_id).eq("active",true).abortSignal(ctrl.signal).maybeSingle();if(active){if(result.error||ctrl.signal.aborted){setTeam(null);setTeamError(true);}else setTeam(result.data?.id===value.current_team_id?result.data as Team:null);}}
    catch{if(active){setTeam(null);setTeamError(true);}}
    finally{if(active)setTeamLoading(false);}
   }
  }catch(e){if(active){loadedScopeRef.current=null;setLoadedScope(null);setVerifiedRead(null);setCoach(null);setTeam(null);setError(e instanceof Error?e.message:"Coach profile unavailable.");}}
  finally{clearTimeout(timer);if(active)setLoading(false);}}
  void load();return()=>{active=false;clearTimeout(timer);ctrl.abort();};
 },[id,focused,offline,routeScope,requestScope]);
 const [history,setHistory]=useState<History[]|null>(null),[historyError,setHistoryError]=useState(false);
 const [reviewAccess,setReviewAccess]=useState<ReviewAccess|null>(null),[reviewError,setReviewError]=useState(false),[authRevision,setAuthRevision]=useState(0);
 const [reviewReceiptScope,setReviewReceiptScope]=useState<string|null>(null);
 const reviewScope=JSON.stringify([requestScope,authRevision]);
 const currentReviewAccess=coachReady&&reviewReceiptScope===reviewScope?reviewAccess:null;
 const currentCoach=publicRouteSnapshotVisible(routeScope,loadedScope,focused,offline,Boolean(error))?coach:null;
 const generation=useRef(0);
 useEffect(()=>{
   const {data}=supabase.auth.onAuthStateChange(()=>{generation.current++;setReviewAccess(null);setAuthRevision(n=>n+1);});
   return ()=>data.subscription.unsubscribe();
 },[]);
 useEffect(()=>{
   let live=true;const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),15000);
   setHistory(null);setHistoryError(false);
   if(!coachReady||!coach||offline){clearTimeout(timeout);return;}
   void (async()=>{try{
     const rows=await supabase.from("coach_team_assignments").select("id,team_id,role,season,start_date,end_date").eq("coach_id",id).eq("active",true).order("season",{ascending:false}).limit(100).abortSignal(ctrl.signal);
     if(rows.error)throw rows.error;
     const assignments=(rows.data??[]) as Assignment[];
     const ids=[...new Set(assignments.map(row=>row.team_id).filter(value=>typeof value==="string"&&safeId.test(value)))];
     const names=ids.length?await supabase.from("teams").select("id,name").in("id",ids).abortSignal(ctrl.signal):{data:[],error:null};
     if(names.error)throw names.error;
     const lookup=new Map((names.data??[]).map(row=>[row.id,row.name]));
     if(live&&!ctrl.signal.aborted)setHistory(assignments.map(row=>({...row,teamName:lookup.get(row.team_id)??null})));
   }catch{if(live)setHistoryError(true);}finally{clearTimeout(timeout);}})();
   return ()=>{live=false;clearTimeout(timeout);ctrl.abort();};
 },[coach,coachReady,id,offline,requestScope]);
 useEffect(()=>{
   let live=true;const current=generation.current,ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),15000);
   setReviewAccess(null);setReviewReceiptScope(null);setReviewError(false);
   if(!coachReady||!coach||offline){clearTimeout(timeout);return;}
   void(async()=>{try{
     const before=await supabase.auth.getSession();
     if(before.error||!before.data.session)throw Error("Sign in required");
     const result=await readReviewAccess(apiOrigin,before.data.session.access_token,id,ctrl.signal,firstPartyJsonFetch,"coach");
     const after=await supabase.auth.getSession();
     if(after.error||!sameReviewSession(before.data.session,after.data.session)||ctrl.signal.aborted)throw Error("Session changed");
     if(live&&current===generation.current){setReviewAccess(result);setReviewReceiptScope(reviewScope);}
   }catch{if(live&&current===generation.current)setReviewError(true);}finally{clearTimeout(timeout);}})();
   return ()=>{live=false;clearTimeout(timeout);ctrl.abort();};
 },[coach,coachReady,id,offline,reviewScope]);
 return <ScrollView contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg,paddingTop:t.spacing.lg+headerInset,gap:t.spacing.lg,paddingBottom: 24,maxWidth:720,width:"100%",alignSelf:"center"}} refreshControl={<RefreshControl refreshing={loading} onRefresh={()=>setRefresh(v=>v+1)}/>}>
  {loading&&!currentCoach?<Skeleton profile/>:error||!currentCoach?<><Text accessibilityRole="alert" style={{color:t.foreground}}>{error||"Coach unavailable."}</Text><Button secondary onPress={()=>setRefresh(v=>v+1)}>Try again</Button></>:<>
   <View testID="coach-sideline-hero" style={{backgroundColor:t.surface,borderRadius:t.radius.card,borderStartWidth:4,borderStartColor:t.accent,overflow:"hidden",minHeight:136,padding:14,gap:9,justifyContent:"center"}}>
    <View accessible={false} pointerEvents="none" style={{position:"absolute",end:-18,top:-26,width:126,height:126,borderRadius:63,borderWidth:1,borderColor:t.border}}/>
    <View style={{flexDirection:"row",alignItems:"center",gap:7}}><Ionicons accessible={false} name="school-outline" size={20} color={t.accentText}/><Text style={{...t.type.caption,color:t.accentText,fontWeight:"800",letterSpacing:1}}>COACH PROFILE</Text></View>
    <BrandHeading accessibilityRole="header" size="hero" tone={t.foreground} accessibilityLabel={currentCoach.name}>{currentCoach.name}</BrandHeading>
    <Text style={{...t.type.metadata,color:t.muted}}>{[currentCoach.city,currentCoach.country?[countryFlag(currentCoach.country),currentCoach.country].filter(Boolean).join(" "):null].filter(Boolean).join(", ")||"Location not listed"}</Text>
   </View>
   <NativeWatchButton targetType="coach" targetId={currentCoach.id}/>
   <GlassCard style={{gap:t.spacing.md,minHeight:currentCoach.current_team_id?136:undefined}}><Text style={{...t.type.section,color:t.foreground}}>Current team</Text>
   {team&&team.id===currentCoach.current_team_id?<><Text style={{color:t.foreground}}>{team.name}</Text>{team.league_name?<Text style={{color:t.muted}}>{team.league_name}</Text>:null}
   {team.basketball_type==="mens"?<Button secondary onPress={()=>router.push({pathname:"/teams/[id]",params:{id:team.id}})}>View team</Button>:null}</>:<Text style={{color:t.muted}}>{!coachReady||teamLoading?"Loading team…":teamError?"Team details unavailable. Refresh to try again.":currentCoach.current_team_id?"Current team details not listed.":"Current team not listed."}</Text>}
   </GlassCard>
   <View style={{gap:t.spacing.sm,borderTopWidth:2,borderTopColor:t.accent,paddingVertical:9}}><BrandHeading accessibilityRole="header">Career history</BrandHeading>
   {offline?<Text style={{color:t.muted}}>Reconnect to load coaching history.</Text>:historyError?<Text accessibilityRole="alert" style={{color:t.muted}}>Career history unavailable. Pull to retry.</Text>:!coachReady||history===null?<Skeleton review/>:history.length?history.map(row=><View key={row.id} style={{gap:4,paddingVertical:8,borderBottomWidth:1,borderBottomColor:t.border,paddingStart:6}}><Text style={{color:t.foreground,fontWeight:"700"}}>{row.teamName||"Team not listed"}</Text><Text style={{color:t.muted}}>{[row.season,row.role].filter(Boolean).join(" · ")||"Season and role not listed"}</Text>{row.start_date||row.end_date?<Text style={{color:t.muted}}>{row.start_date||"Not listed"} — {row.end_date||"Not listed"}</Text>:null}{row.teamName&&safeId.test(row.team_id)?<Button secondary onPress={()=>router.push({pathname:"/teams/[id]",params:{id:row.team_id}})}>View team</Button>:null}</View>):<Text style={{color:t.muted}}>No historical assignments listed.</Text>}
   </View>
   <GlassCard style={{gap:t.spacing.md}}><Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Approved reviews</Text>
   {currentReviewAccess?.canWrite?<Button onPress={()=>router.push({pathname:"/coaches/[id]/review",params:{id:currentCoach.id,coachName:currentCoach.name}})}>Write a coach review</Button>:null}
   {offline?<Text style={{color:t.muted}}>Reconnect to verify review access. Reviews are not available offline.</Text>:reviewError?<Text accessibilityRole="alert" style={{color:t.muted}}>Review access unavailable. Pull to retry.</Text>:currentReviewAccess===null?<Skeleton review/>:!currentReviewAccess.canReadFull?<Text style={{color:t.muted}}>Full reviews require an eligible membership.</Text>:currentReviewAccess.reviews.length?currentReviewAccess.reviews.map(review=><View key={review.id} style={{gap:6,paddingVertical:8}}><Text style={{color:t.accentText}}>{review.overall_rating==null?"Rating not listed":review.overall_rating+"/5 overall"}</Text>{review.title?<Text style={{color:t.foreground,fontWeight:"700"}}>{review.title}</Text>:null}{review.body?<Text style={{color:t.foreground}}>{review.body}</Text>:null}<Text style={{color:t.muted}}>{new Date(review.created_at).toLocaleDateString()}</Text></View>):<Text style={{color:t.muted}}>No approved reviews available.</Text>}
   </GlassCard>
   <Text style={{color:t.muted}}>Directory listings are not endorsements. Confirm employment and contract terms independently.</Text>
  </>}
 </ScrollView>;
}
