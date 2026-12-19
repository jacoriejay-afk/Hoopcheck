import {useEffect,useRef,useState} from "react";
import {ScrollView,View} from "react-native";
import {Stack,useLocalSearchParams} from "expo-router";
import {randomUUID} from "expo-crypto";
import {AppText as Text} from "../../components/AppText";
import {Button,Input} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {awaitAbortable} from "../../src/native/awaitAbortable";
import {supabase} from "../../src/lib/supabase";
import {nativeTeamFixtureIntakeEnabled,teamFixtureIntakeRole} from "../../src/native/teamFixtureIntake";
import {fixtureChangePayload,fixtureId,lifecycleKinds,parseUtcTipoff,proposalLabel,readHomeFixtures,readProposalReceipt,type FixtureChangeKind,type HomeFixture} from "../../../../lib/team-hq/fixture-proposals";

type Club={id:string;name:string;league_id:string};
type Proposal={id:string;kind:keyof typeof proposalLabel;scheduled_at:string;status:"pending"|"approved"|"rejected"};
type IntakeKind="schedule"|FixtureChangeKind;
export default function TeamFixtures(){
 const t=useEntryTheme(),{account}=useNativeAccount(),active=useActiveScreen();
 const params=useLocalSearchParams<{teamId?:string}>();
 const owner=account?.user.id??"",eligible=!!owner&&nativeTeamFixtureIntakeEnabled&&teamFixtureIntakeRole(account?.user.accountType);
 const [loadedOwner,setLoadedOwner]=useState(""),[clubs,setClubs]=useState<Club[]|null>(null),[club,setClub]=useState<Club|null>(null);
 const [fixtures,setFixtures]=useState<HomeFixture[]>([]),[opponents,setOpponents]=useState<{id:string;name:string}[]>([]),[history,setHistory]=useState<Proposal[]>([]);
 const [kind,setKind]=useState<IntakeKind>("schedule"),[target,setTarget]=useState(""),[tip,setTip]=useState(""),[evidence,setEvidence]=useState("");
 const [busy,setBusy]=useState(false),[limited,setLimited]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null),epoch=useRef(0),attempt=useRef<{owner:string;key:string;request:string}|null>(null);
 const clear=()=>{setClub(null);setFixtures([]);setOpponents([]);setHistory([]);setTarget("");setTip("");setEvidence("");setLimited(false);setKind("schedule");};
 useEffect(()=>{
  const invalidate=()=>{epoch.current++;pending.current?.abort();pending.current=null;};
  const reset=()=>{invalidate();setLoadedOwner("");setClubs(null);clear();setBusy(false);setMessage("");};
  if(attempt.current?.owner!==owner)attempt.current=null;
  reset();
  const auth=supabase.auth.onAuthStateChange((event,session)=>{if(event==="INITIAL_SESSION")return;
   if(session?.user.id!==owner||event==="USER_UPDATED"||event==="SIGNED_OUT"){attempt.current=null;reset();}
   else if(event==="TOKEN_REFRESHED")pending.current?.abort();});
  return()=>{invalidate();auth.data.subscription.unsubscribe();};
 },[owner,eligible,active]);
 async function readOrSubmit(operation:"clubs"|"club"|"send",selection?:Club){
  if(!eligible||!active||pending.current||(operation!=="clubs"&&(!selection||loadedOwner!==owner||!clubs?.some(c=>c.id===selection.id))))return;
  const ctrl=new AbortController(),revision=epoch.current,timer=setTimeout(()=>ctrl.abort(),15000);
  pending.current=ctrl;setBusy(true);setMessage("");
  const current=()=>pending.current===ctrl&&epoch.current===revision;
  const run=<T,>(task:()=>PromiseLike<T>)=>awaitAbortable(task,ctrl.signal,"Fixture access unavailable.");
  let writeAttempted=false;
  try{
   const initial=await run(()=>supabase.auth.getSession()),token=initial.data.session?.access_token;
   if(initial.error||initial.data.session?.user.id!==owner||!token||!/^\S{1,16384}$/.test(token)||!current())throw Error("Session unavailable.");
   const assertCurrent=async()=>{
    const now=await run(()=>supabase.auth.getSession());
    if(now.error||now.data.session?.user.id!==owner||now.data.session.access_token!==token||!current())throw Error("Session changed.");
   };
   const verified=await run(()=>supabase.auth.getUser(token));
   if(verified.error||verified.data.user?.id!==owner)throw Error("Session unavailable.");
   const queryClaims=supabase.from("profile_claim_requests").select("entity_id,team_directory").eq("requester_id",owner).eq("entity_type","team").eq("team_directory","men").eq("status","approved");
   const [profile,claims]=await Promise.all([
    run(()=>supabase.from("profiles").select("account_type").eq("id",owner).setHeader("Authorization","Bearer "+token).abortSignal(ctrl.signal).maybeSingle()),
    run(()=>(selection?queryClaims.eq("entity_id",selection.id):queryClaims).limit(100).setHeader("Authorization","Bearer "+token).abortSignal(ctrl.signal))
   ]);
   if(profile.error||claims.error||!teamFixtureIntakeRole(profile.data?.account_type))throw Error("Approved club access unavailable.");
   const ids=Array.from(new Set((claims.data??[]).filter(r=>r.team_directory==="men"&&typeof r.entity_id==="string"&&fixtureId.test(r.entity_id)).map(r=>r.entity_id as string)));
   if(selection&&!ids.includes(selection.id))throw Error("Approved club access unavailable.");
   const rows=ids.length?await run(()=>supabase.from("teams").select("id,name,league_id,active,basketball_type").eq("active",true).eq("basketball_type","mens").in("id",ids).order("name").order("id").setHeader("Authorization","Bearer "+token).abortSignal(ctrl.signal)):{data:[],error:null};
   if(rows.error)throw Error("Club directory unavailable.");
   const verifiedClubs:Club[]=(rows.data??[]).filter(r=>ids.includes(r.id)&&r.active===true&&r.basketball_type==="mens"&&typeof r.name==="string"&&typeof r.league_id==="string"&&fixtureId.test(r.league_id))
    .map(r=>({id:r.id,name:r.name.slice(0,160),league_id:r.league_id}));
   await assertCurrent();
   if(operation==="clubs"){
    clear();setLoadedOwner(owner);setClubs(verifiedClubs);
    if(typeof params.teamId==="string"&&verifiedClubs.some(c=>c.id===params.teamId))setMessage("Choose your approved club below.");
    return;
   }
   const exact=verifiedClubs.find(c=>c.id===selection?.id&&c.league_id===selection.league_id);
   if(!exact)throw Error("Approved club access unavailable.");
   const readHistory=()=>run(()=>supabase.from("hoopdata_manager_submissions").select("id,kind,scheduled_at,status").eq("submitted_by",owner).eq("team_id",exact.id).order("submitted_at",{ascending:false}).limit(25).setHeader("Authorization","Bearer "+token).abortSignal(ctrl.signal));
   const applyHistory=(rows:unknown)=>{
    if(!Array.isArray(rows))throw Error("Proposal history unavailable.");
    const checked:Proposal[]=rows.filter(r=>r&&typeof r.id==="string"&&fixtureId.test(r.id)&&Object.hasOwn(proposalLabel,r.kind)&&
     ["pending","approved","rejected"].includes(r.status)&&typeof r.scheduled_at==="string"&&Number.isFinite(Date.parse(r.scheduled_at)));
    if(checked.length!==rows.length)throw Error("Proposal history unavailable.");
    setHistory(checked);
   };
   if(operation==="club"){
    const [home,op,hist]=await Promise.all([
     run(()=>readHomeFixtures(supabase,exact.id,exact.league_id,token,ctrl.signal)),
     run(()=>supabase.from("teams").select("id,name,active,basketball_type,league_id").eq("league_id",exact.league_id).eq("active",true)
      .eq("basketball_type","mens").neq("id",exact.id).order("name").order("id").limit(101).setHeader("Authorization","Bearer "+token).abortSignal(ctrl.signal)),
     readHistory()
    ]);
    await assertCurrent();
    if(op.error||hist.error)throw Error("Fixture intake is unavailable in this environment.");
    clear();applyHistory(hist.data);setFixtures(home.rows);setLimited(home.limited||(op.data??[]).length>100);
    setOpponents((op.data??[]).filter(r=>fixtureId.test(r.id)&&r.id!==exact.id&&r.active===true&&r.basketball_type==="mens"&&r.league_id===exact.league_id&&typeof r.name==="string").slice(0,100).map(r=>({id:r.id,name:r.name.slice(0,160)})));
    setClub(exact);return;
   }
   const proof=evidence.trim();
   if(!proof||proof.length>2000)throw Error("Add a public official reference.");
   let rpc:"hoopdata_submit_manager_game"|"hoopdata_submit_manager_fixture_change";
   let input:Record<string,unknown>;
   if(kind==="schedule"){
    const utc=parseUtcTipoff(tip);
    if(!utc||!opponents.some(o=>o.id===target))throw Error("Select a league opponent and enter a UTC tipoff in YYYY-MM-DDTHH:MM format.");
    rpc="hoopdata_submit_manager_game";input={p_team:exact.id,p_opponent:target,p_league:exact.league_id,p_tipoff:utc,p_kind:kind,p_team_score:null,p_opponent_score:null,p_evidence:proof};
   }else{
    const selected=fixtures.find(f=>f.id===target);
    if(!selected)throw Error("Select one of your existing home fixtures.");
    rpc="hoopdata_submit_manager_fixture_change";input=fixtureChangePayload(kind,selected,tip,proof);
   }
   await assertCurrent();
   const key=JSON.stringify(input);
   if(attempt.current?.key!==key)attempt.current={owner,key,request:randomUUID()};
   const request=attempt.current.request;
   writeAttempted=true;
   const submission=await run(()=>supabase.rpc(rpc,{...input,p_request:request}).setHeader("Authorization","Bearer "+token).abortSignal(ctrl.signal));
   if(submission.error)throw Error("Proposal not confirmed.");
   const receipt=readProposalReceipt(submission.data);
   await assertCurrent();
   attempt.current=null;setEvidence("");setTip("");setTarget("");writeAttempted=false;
   setMessage(receipt.status==="pending"?"Proposal recorded for independent review. The official schedule is unchanged.":"This proposal has already been reviewed.");
   const hist=await readHistory();await assertCurrent();
   if(!hist.error)applyHistory(hist.data);
  }catch(error){if(current())setMessage(writeAttempted?"Proposal could not be confirmed. Retry unchanged to check the same request.":error instanceof Error?error.message:"Fixture access unavailable.");}
  finally{clearTimeout(timer);if(current()){pending.current=null;setBusy(false);}}
 }
 const visible=eligible&&active&&loadedOwner===owner, changing=kind!=="schedule";
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:16,gap:12}}>
  <Stack.Screen options={{title:"Team fixture proposals"}}/>
  <Text accessibilityRole="header" style={{color:t.foreground,fontSize:24,fontWeight:"800"}}>Team fixture proposals</Text>
  <Text style={{color:t.muted}}>For approved men’s-directory clubs. Proposals do not change the official schedule and require independent review.</Text>
  {eligible&&active?<Button secondary disabled={busy} onPress={()=>void readOrSubmit("clubs")}>Load my approved clubs</Button>:<Text style={{color:t.muted}}>Fixture proposals are unavailable for this account.</Text>}
  {visible&&clubs?.map(c=><Button key={c.id} secondary disabled={busy} onPress={()=>void readOrSubmit("club",c)}>{c.name}</Button>)}
  {visible&&clubs?.length===0?<Text style={{color:t.muted}}>No approved clubs found.</Text>:null}
  {visible&&club?<View style={{gap:10}}>
   <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"700"}}>{club.name}</Text>
   {(["schedule",...lifecycleKinds] as const).map(k=><Button key={k} secondary={kind!==k} disabled={busy} onPress={()=>{setKind(k);setTarget("");setTip("");}}>{proposalLabel[k]}</Button>)}
   {limited?<Text style={{color:t.muted}}>Showing first 100 fixtures or opponents.</Text>:null}
   {(changing?fixtures.filter(r=>kind!=="postpone"||r.status!=="postponed"):opponents).map(r=><Button key={r.id} secondary={target!==r.id} disabled={busy} onPress={()=>setTarget(r.id)}>{r.name}{"scheduledAt" in r&&typeof r.scheduledAt==="string"?" · "+new Date(r.scheduledAt).toLocaleString():""}</Button>)}
   {(!changing||kind==="reschedule")?<Input accessibilityLabel="Tipoff in UTC" placeholder="YYYY-MM-DDTHH:MM (UTC)" editable={!busy} autoCapitalize="characters" value={tip} onChangeText={setTip} maxLength={16}/>:null}
   <Input accessibilityLabel="Public official reference" placeholder="Public official league or club reference" editable={!busy} multiline value={evidence} onChangeText={setEvidence} maxLength={2000}/>
   <Button disabled={busy||!target||!evidence.trim()||((!changing||kind==="reschedule")&&!tip)} onPress={()=>void readOrSubmit("send",club)}>Submit for review</Button>
   <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"700"}}>My latest proposals</Text>
   {history.map(r=><Text key={r.id} style={{color:t.foreground}}>{proposalLabel[r.kind]} · {r.status} · {new Date(r.scheduled_at).toLocaleString()}</Text>)}
   {!history.length?<Text style={{color:t.muted}}>No proposals recorded yet.</Text>:null}
  </View>:null}
  {message?<Text accessibilityRole="alert" style={{color:t.foreground}}>{message}</Text>:null}
 </ScrollView>;
}
