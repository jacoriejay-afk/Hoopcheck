import { nativeRawCapabilityAllowed, guardNativeRawHttp } from "../../src/native/reviewRawEffects";
import {useEffect,useRef,useState} from "react";
import { ScrollView, TextInput, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {useRouter} from "expo-router";
import {Button,GlassCard} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeDirection} from "../../src/native/languageCopy";
import {supabase} from "../../src/lib/supabase";
import {readWithDeadline} from "../../src/native/readDeadline";
import {coachFollowUpText,placementMilestoneDate} from "../../../../lib/coach-placement/follow-up";
import {requestNativeAccount} from "../../src/native/accountClient";
import {CoachPlacementFollowUp} from "../../components/CoachPlacementFollowUp";

const roles=["Head Coach","Assistant Coach","Associate Head Coach","Player Development Coach","Strength & Conditioning Coach","Other"];
type Team={id:string;name:string;country:string|null;league_name:string|null};
type Placement={id:string;team_id:string;status:string;requested_role:string|null;reviewer_note:string|null;created_at?:string;reviewed_at?:string|null};
export default function CoachPlacement(){
 const t=useEntryTheme(),router=useRouter(),{account,loading,retry}=useNativeAccount();
 if(!account)return <View style={{padding:16,gap:12}}><Text style={{color:t.foreground}}>{loading?"Checking account…":"Account access unavailable."}</Text><Button secondary onPress={retry}>Retry</Button></View>;
 if(account.user.accountType!=="coach")return <View style={{padding:16,gap:12}}><Text style={{color:t.foreground}}>This area is for coach accounts.</Text><Button secondary onPress={()=>router.replace("/account")}>Back to account</Button></View>;
 return <PlacementContent key={account.user.id+":"+account.tier} owner={account.user.id} premium={account.hasPaidMembership&&account.tier==="premium"} eligible={account.hasPaidMembership&&(account.tier==="pro"||account.tier==="premium")}/>;
}
function PlacementContent({owner,eligible,premium}:{owner:string;eligible:boolean;premium:boolean}){
 const tracker=premium&&process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_COACH_TRACKER==="true";
 const t=useEntryTheme(),router=useRouter(),{language}=useNativeLanguage();
 const [verified,setVerified]=useState<boolean|null>(null),[history,setHistory]=useState<Placement[]|null>(null),[clubs,setClubs]=useState<Team[]>([]);
 const [query,setQuery]=useState(""),[results,setResults]=useState<Team[]>([]),[selected,setSelected]=useState<Team|null>(null),[role,setRole]=useState(roles[0]),[note,setNote]=useState("");
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[invalid,setInvalid]=useState(false),[uncertain,setUncertain]=useState(false);
 const mounted=useRef(false),pending=useRef<AbortController|null>(null);
 const active=(signal:AbortSignal)=>mounted.current&&!signal.aborted;
 async function identity(signal:AbortSignal,expected?:string){
  const initial=await readWithDeadline(()=>supabase.auth.getSession());
  const token=initial.data.session?.access_token;
  if(!active(signal)||initial.error||initial.data.session?.user.id!==owner||!token||(expected&&token!==expected))throw Error("Account changed");
  const user=await readWithDeadline(()=>supabase.auth.getUser(token));
  const current=await readWithDeadline(()=>supabase.auth.getSession());
  if(!active(signal)||user.error||user.data.user?.id!==owner||current.error||current.data.session?.user.id!==owner||current.data.session.access_token!==token)throw Error("Account changed");
  return token;
 }
 async function profile(token:string,signal:AbortSignal){
  const result=await supabase.from("profiles").select("account_type,coach_verified").eq("id",owner).setHeader("Authorization","Bearer "+token).abortSignal(signal).maybeSingle();
  if(result.error||result.data?.account_type!=="coach")throw Error("Coach access unavailable");
  return result.data.coach_verified===true;
 }
 async function readHistory(token:string,signal:AbortSignal){
  const historyQuery=tracker
    ? supabase.from("coach_team_requests").select("id,team_id,status,requested_role,reviewer_note,created_at,reviewed_at")
    : supabase.from("coach_team_requests").select("id,team_id,status,requested_role,reviewer_note");
  const result=await historyQuery.eq("user_id",owner).setHeader("Authorization","Bearer "+token).order("created_at",{ascending:false}).limit(20).abortSignal(signal);
  if(result.error||!result.data)throw Error("History unavailable");
  const rows=result.data as Placement[],ids=[...new Set(rows.map(row=>row.team_id).filter(Boolean))];
  let teams:Team[]=[];
  if(ids.length){
   const lookup=await supabase.from("teams").select("id,name,country,league_name").in("id",ids).setHeader("Authorization","Bearer "+token).abortSignal(signal);
   if(lookup.error||!lookup.data)throw Error("History unavailable");
   teams=lookup.data as Team[];
  }
  await identity(signal,token);
  if(active(signal)){setHistory(rows);setClubs(teams);setUncertain(false);}
 }
 async function run(action:(signal:AbortSignal)=>Promise<void>,failure:string){
  if(!mounted.current||pending.current)return;
  const controller=new AbortController();pending.current=controller;setBusy(true);setMessage("");
  const timeout=setTimeout(()=>controller.abort(),18000);
  try{await action(controller.signal);}catch{if(mounted.current&&pending.current===controller)setMessage(failure);}
  finally{clearTimeout(timeout);if(pending.current===controller){pending.current=null;if(mounted.current)setBusy(false);}}
 }
 function refresh(){void run(async signal=>{
  setHistory(null);setClubs([]);setVerified(null);setResults([]);setSelected(null);
  const token=await identity(signal);
  const approved=await profile(token,signal);
  await readHistory(token,signal);
  if(active(signal))setVerified(approved);
 },"Could not load coach placement. Refresh to try again.")}
 useEffect(()=>{
  mounted.current=true;refresh();
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||session?.user.id!==owner||event==="USER_UPDATED"){
    mounted.current=false;pending.current?.abort();pending.current=null;setInvalid(true);setHistory(null);setClubs([]);setResults([]);setSelected(null);setQuery("");setNote("");setMessage("");setBusy(false);
   }
  });
  return()=>{mounted.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner]);
 function search(){const term=query.trim();if(term.length<2||!verified||!eligible)return;setSelected(null);setResults([]);void run(async signal=>{
  const token=await identity(signal);
  if(!await profile(token,signal))throw Error("Coach verification required");
  const pattern="%"+term.replace(/[\\%_]/g,c=>"\\"+c)+"%";
  const response=await supabase.from("teams").select("id,name,country,league_name").eq("active",true).or("basketball_type.eq.mens,source.eq.womens_teams_mirror").ilike("name",pattern).order("name").limit(30).setHeader("Authorization","Bearer "+token).abortSignal(signal);
  if(response.error||!response.data)throw Error("Team search unavailable");
  await identity(signal,token);
  if(active(signal)){setResults(response.data as Team[]);if(!response.data.length)setMessage("No matching teams.");}
 },"Team search unavailable. Try again.")}
 function submit(){
  if(!eligible||!verified||!selected||uncertain||!history||busy)return;
  const team=selected;
  void run(async signal=>{
   const token=await identity(signal);
   if(!await profile(token,signal))throw Error("Coach verification required");
   await identity(signal,token);
   setUncertain(true);
   const response=await supabase.from("coach_team_requests").insert({user_id:owner,team_id:team.id,requested_role:role,note:note.trim()||null,status:"pending"}).setHeader("Authorization","Bearer "+token).abortSignal(signal);
   if(response.error)throw response.error;
   await readHistory(token,signal);
   if(active(signal)){setNote("");setSelected(null);setResults([]);setMessage("Request submitted for admin review.");}
  },"Request could not be confirmed. Refresh your requests before trying again.");
 }
 async function mayExportFollowUp(signal:AbortSignal){
  if(!nativeRawCapabilityAllowed("data-export")||!tracker||!verified||invalid)return false;
  const token=await identity(signal);
  const [account,coachProfile]=await Promise.all([
   readWithDeadline(()=>guardNativeRawHttp(()=>requestNativeAccount(process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online",token,signal))),
   supabase.from("profiles").select("account_type,coach_verified,moderation_status").eq("id",owner).setHeader("Authorization","Bearer "+token).abortSignal(signal).maybeSingle(),
  ]);
  await identity(signal,token);
  return active(signal)&&!coachProfile.error&&coachProfile.data?.account_type==="coach"&&coachProfile.data.coach_verified===true&&coachProfile.data.moderation_status==="normal"&&account.user.id===owner&&account.user.accountType==="coach"&&account.hasPaidMembership&&account.tier==="premium";
 }
 const text={color:t.foreground};
 if(invalid)return <Text accessibilityRole="alert" style={{...text,padding:16}}>Your session changed. Reopen coach placement.</Text>;
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:16,gap:12,paddingBottom:110,direction:nativeDirection(language)}} keyboardShouldPersistTaps="handled">
  <Text accessibilityRole="header" style={{...t.type.title,...text}}>Coach Placement</Text>
  <Text style={{color:t.muted}}>Request a coaching assignment with a professional team. All requests require admin review.</Text>
  <Button secondary disabled={busy} onPress={refresh}>Refresh requests</Button>
  {verified===false?<GlassCard><Text style={text}>Verify your coach identity first.</Text><Button secondary onPress={()=>router.push("/account/verification")}>Verification Center</Button></GlassCard>:verified===true&&!eligible?<GlassCard><Text style={text}>An active Pro or Premium membership is required.</Text><Button secondary onPress={()=>router.push("/membership")}>View membership</Button></GlassCard>:verified&&eligible&&history?<GlassCard style={{gap:10}}>
   <Text style={{...t.type.section,...text}}>Request team placement</Text>
   <TextInput accessibilityLabel="Search teams" value={query} onChangeText={value=>{setQuery(value);setSelected(null);setResults([]);}} editable={!busy} maxLength={100} placeholder="Search team name" placeholderTextColor={t.muted} style={{...text,borderColor:t.border,borderWidth:1,padding:12,borderRadius:12}}/>
   <Button disabled={busy||query.trim().length<2} onPress={search}>Search teams</Button>
   {results.map(team=><Button key={team.id} secondary disabled={busy} accessibilityState={{selected:selected?.id===team.id}} onPress={()=>setSelected(team)}>{[team.name,team.country,team.league_name].filter(Boolean).join(" · ")}</Button>)}
   {selected?<Text style={text}>Selected: {selected.name}</Text>:null}
   <Text style={text}>Requested role</Text>
   {roles.map(value=><Button key={value} secondary disabled={busy} accessibilityState={{selected:role===value}} onPress={()=>setRole(value)}>{value}</Button>)}
   <TextInput accessibilityLabel="Additional note (optional)" value={note} onChangeText={setNote} editable={!busy} multiline maxLength={1000} placeholder="Additional note (optional)" placeholderTextColor={t.muted} style={{...text,borderColor:t.border,borderWidth:1,padding:12,borderRadius:12,minHeight:90}}/>
   <Button disabled={busy||!selected||uncertain} onPress={submit}>Request team placement</Button>
  </GlassCard>:null}
  {message?<Text accessibilityRole="alert" style={text}>{message}</Text>:null}
  {tracker&&verified&&history?<CoachPlacementFollowUp canExport={mayExportFollowUp}/>:null}
  {history?<GlassCard style={{gap:8}}><Text accessibilityRole="header" style={{...t.type.section,...text}}>Your requests</Text>{history.length?history.map(row=><View key={row.id}><Text style={text}>{clubs.find(team=>team.id===row.team_id)?.name??"Team"} · {row.requested_role??"Coach"} · {row.status}</Text>{tracker&&placementMilestoneDate(row.created_at,language)?<Text style={{color:t.muted}}>{coachFollowUpText(language,"submitted")} {placementMilestoneDate(row.created_at,language)}</Text>:null}{tracker&&placementMilestoneDate(row.reviewed_at,language)?<Text style={{color:t.muted}}>{coachFollowUpText(language,"reviewed")} {placementMilestoneDate(row.reviewed_at,language)}</Text>:null}{row.reviewer_note?<Text style={{color:t.muted}}>{row.reviewer_note}</Text>:null}</View>):<Text style={{color:t.muted}}>No requests yet.</Text>}</GlassCard>:null}
 </ScrollView>;
}
