import { guardNativeFileAccess, guardNativeDeviceAction } from "../src/native/reviewRawEffects";
import { nativeEnvironment } from "../src/lib/runtimeEnvironment";
import {useCallback,useEffect,useRef,useState} from "react";
import {View} from "react-native";
import {File,Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {createClient} from "@supabase/supabase-js";
import {AppText as Text} from "./AppText";
import {Button,GlassCard,Input} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase,supabaseConfigurationError} from "../src/lib/supabase";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useNetwork} from "../src/native/network";
import {awaitAbortable} from "../src/native/awaitAbortable";
import {readStableMfaSession} from "../../../lib/auth/mfa-core";
import {MAX_EVIDENCE_BYTES} from "../../../lib/security/evidence-file";
import {claimCacheCopy,nativeClaimEvidence} from "../src/native/nativeClaimEvidence";
import {cleanTeamSearch,teamDirectoryQuery} from "../src/native/teamDirectory";
import {professionalSubmission,readProfessionalDecision,verificationDocumentsBucket,type ProfessionalEvidence,type VerificationDecision,type VerificationTeam} from "../src/native/professionalVerification";

const terminal = (value:VerificationDecision|"none"|null) => value==="pending" || value==="approved";
const decisionLabel = {none:"No request yet",pending:"Under review",approved:"Approved",rejected:"Not approved"};

export function NativeProfessionalVerification({owner,role,otherBusy=false}:{owner:string;role:"player"|"coach";otherBusy?:boolean}){
  const theme=useEntryTheme(),active=useActiveScreen(),{offline}=useNetwork();
  const [status,setStatus]=useState<VerificationDecision|"none"|null>(null),[message,setMessage]=useState("");
  const [busy,setBusy]=useState(false), [uncertain,setUncertain]=useState(false);
  const [formOpen,setFormOpen]=useState(false);
  const [directory,setDirectory]=useState<VerificationTeam["directory"]>("mens"), [query,setQuery]=useState("");
  const [teams,setTeams]=useState<VerificationTeam[]>([]), [teamsMessage,setTeamsMessage]=useState(""), [team,setTeam]=useState<VerificationTeam|null>(null);
  const [link,setLink]=useState(""), [note,setNote]=useState(""), [document,setDocument]=useState<ProfessionalEvidence|null>(null);
  const [kind,setKind]=useState<"basketball_license"|"other">("basketball_license");
  const mounted=useRef(false),generation=useRef(0),pending=useRef<AbortController|null>(null),picking=useRef(false),receipt=useRef<string|null>(null);
  useEffect(()=>{
    mounted.current=true;
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="INITIAL_SESSION" || (session?.user.id===owner && event!=="USER_UPDATED"))return;
      generation.current++; pending.current?.abort(); pending.current=null; picking.current=false; receipt.current=null;
      setBusy(false);setStatus(null);setMessage("");setUncertain(false);setFormOpen(false);setDocument(null);
      setTeam(null);setTeams([]);setTeamsMessage("");setQuery("");setLink("");setNote("");setKind("basketball_license");
    });
    return ()=>{mounted.current=false;generation.current++;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
  },[owner]);
  useEffect(()=>{if(!active)pending.current?.abort();},[active]);

  useEffect(()=>{
    setTeams([]);setTeamsMessage("");
    if(role!=="player"||!active||offline||team||cleanTeamSearch(query).length<2)return;
    const ctrl=new AbortController(), epoch=generation.current;
    const timer=setTimeout(()=>{void (async()=>{
      try{
        const result=await teamDirectoryQuery(supabase,directory==="womens",query,0).limit(8).abortSignal(ctrl.signal);
        if(ctrl.signal.aborted||epoch!==generation.current)return;
        if(result.error)throw Error("Unavailable");
        const rows=(result.data??[]).slice(0,8).map(row=>({...row,directory}));
        setTeams(rows);
        if(!rows.length)setTeamsMessage("No matching team. You can still submit a link or document.");
      }catch{if(!ctrl.signal.aborted&&epoch===generation.current)setTeamsMessage("Could not search teams. Try again.");}
    })();},250);
    return ()=>{clearTimeout(timer);ctrl.abort();};
  },[active,offline,role,directory,query,team]);

  const run=useCallback(async (submission?:ReturnType<typeof professionalSubmission>, evidence?:ProfessionalEvidence|null)=>{
    if(nativeEnvironment().mode!=="ordinary"||!active||offline||otherBusy||pending.current||picking.current)return;
    if(supabaseConfigurationError){setMessage("Verification service is not available.");return;}
    const ctrl=new AbortController(),epoch=generation.current;
    pending.current=ctrl;setBusy(true);setMessage("");
    const deadline=setTimeout(()=>ctrl.abort(),30000);
    const bound=<T,>(work:()=>PromiseLike<T>)=>awaitAbortable(work,ctrl.signal,"Verification confirmation timed out.");
    const current=()=>mounted.current&&pending.current===ctrl&&epoch===generation.current&&!ctrl.signal.aborted;
    let insertRejected=false;
    try{
      const initial=await bound(()=>readStableMfaSession(supabase,owner));
      if(initial.assurance.required)throw Error("Complete account security first.");
      const client=createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!.trim(),process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!.trim(),{
        auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:"Bearer "+initial.token}},
      });
      const check=async()=>{
        if(!current())throw Error("Verification interrupted.");
        const after=await bound(()=>supabase.auth.getSession());
        if(!current()||after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==initial.token)throw Error("Account session changed.");
      };
      const profile=await bound(()=>client.from("profiles").select("account_type,coach_verified").eq("id",owner).abortSignal(ctrl.signal).maybeSingle());
      await check();
      if(profile.error||profile.data?.account_type!==role)throw Error("Verification access could not be confirmed.");
      if(role==="coach"){
        setStatus(profile.data.coach_verified===true?"approved":"none");
        return;
      }
      const rows=()=>client.from("player_verification_requests").select("id,user_id,status").eq("user_id",owner);
      const activeRequest=await bound(()=>rows().in("status",["pending","approved"]).order("status",{ascending:true}).limit(1).abortSignal(ctrl.signal).maybeSingle());
      if(activeRequest.error)throw Error("Unable to read verification status.");
      await check();
      if(activeRequest.data && !receipt.current){
        setStatus(readProfessionalDecision(activeRequest.data,owner));setUncertain(false);setDocument(null);setLink("");setNote("");
        return;
      }
      if(submission&&!receipt.current){
        if(submission.team_id || submission.womens_team_id){
          let teamRow=client.from(submission.womens_team_id?"womens_teams":"teams").select("id,name,country,league_name").eq("active",true)
            .eq("id",submission.womens_team_id??submission.team_id!);
          if(submission.team_id)teamRow=teamRow.eq("basketball_type","mens");
          const verifiedTeam=await bound(()=>teamRow.abortSignal(ctrl.signal).maybeSingle());
          if(verifiedTeam.error||!verifiedTeam.data)throw Error("Select an active team from the directory.");
          submission={...submission,current_team:verifiedTeam.data.name?.slice(0,120)||null,current_country:verifiedTeam.data.country?.slice(0,80)||null,league:verifiedTeam.data.league_name?.slice(0,120)||null};
          await check();
        }
        if(submission.document_path&&evidence){
          // The copy is private, caller-scoped, and never overwritten. Do not
          // delete it on an ambiguous write; it may already be under review.
          const path=submission.document_path;
          const upload=await bound(()=>client.storage.from(verificationDocumentsBucket).upload(path,evidence.bytes,{upsert:false,contentType:evidence.mime}));
          if(upload.error)throw Error("Unable to upload your evidence. Try again.");
          await check();
        }
        await check();
        const exact=submission;
        receipt.current=exact.id;setUncertain(true);
        const result=await bound(()=>client.from("player_verification_requests").insert(exact).abortSignal(ctrl.signal));
        // Only an explicit Postgres rejection makes a known failed write safe
        // to retry. Gateway/timeout outcomes remain uncertain.
        insertRejected=!!result.error && /^(?:22|23|42)[0-9A-Z]{3}$/.test(result.error.code??"");

        await check();
      }
      const exactId=receipt.current;
      const result=await bound(()=>(exactId ? rows().eq("id",exactId):rows().order("created_at",{ascending:false}).order("id",{ascending:false}).limit(1))
        .abortSignal(ctrl.signal).maybeSingle());
      await check();
      if(result.error)throw Error("Unable to read verification status.");
      if(!result.data&&exactId){
        const latest=await bound(()=>rows().in("status",["pending","approved"]).order("status",{ascending:true}).limit(1).abortSignal(ctrl.signal).maybeSingle());
        await check();
        if(latest.error)throw Error("Unable to read verification status.");
        if(latest.data){
          setStatus(readProfessionalDecision(latest.data,owner));
          receipt.current=null;setUncertain(false);setDocument(null);
          setMessage("You already have a verification request. Check its saved status here.");
        }else if(insertRejected){
          receipt.current=null;setUncertain(false);
          setMessage("The request wasn’t saved. Check your evidence and try again.");
        }else setMessage("Submission hasn’t been confirmed. Check again before sending anything else.");
        return;
      }
      const decision=result.data?readProfessionalDecision(result.data,owner,exactId??undefined):"none";
      setStatus(decision);
      if(terminal(decision))setFormOpen(false);
      if(exactId){
        receipt.current=null;setUncertain(false);setDocument(null);setLink("");setNote("");setTeam(null);setQuery("");
        setMessage("Your saved request was confirmed.");
      }
    }catch{
      if(mounted.current&&pending.current===ctrl&&generation.current===epoch)setMessage(receipt.current?
        "Submission couldn’t be confirmed. Check the saved status before retrying.":
        "Professional verification is unavailable right now. Check your connection and try again.");
    }finally{
      clearTimeout(deadline);
      if(pending.current===ctrl){pending.current=null;if(mounted.current)setBusy(false);}
    }
  },[active,offline,otherBusy,owner,role]);
  useEffect(()=>{if(active&&!offline&&!otherBusy)void run();},[active,offline,otherBusy,run]);

  async function chooseDocument(){
    if(nativeEnvironment().mode!=="ordinary")return;
    if(!active||offline||otherBusy||pending.current||picking.current||uncertain)return;
    picking.current=true;setBusy(true);setMessage("");const epoch=generation.current;
    let copy:File|null=null;
    try{
      const picker=await import("expo-document-picker");
      const selected=await guardNativeDeviceAction(()=>picker.getDocumentAsync({type:["application/pdf","image/jpeg","image/png","image/webp"],copyToCacheDirectory:true,multiple:false}));
      if(selected.canceled)return;
      const asset=selected.assets[0];
      if(!claimCacheCopy(asset.uri,Paths.cache.uri))throw Error("Unable to open this file. Try another local document.");
      copy=guardNativeFileAccess(()=>new File(asset.uri));
      if(!mounted.current||generation.current!==epoch)return;
      if(!copy.exists||copy.size<12||copy.size>MAX_EVIDENCE_BYTES)throw Error("Choose a PDF or image up to 10 MB.");
      const validated=await nativeClaimEvidence(await copy.arrayBuffer(),asset.mimeType??"");
      if(mounted.current&&generation.current===epoch)setDocument(validated);
    }catch(error){
      if(mounted.current&&generation.current===epoch)setMessage(error instanceof Error?error.message:"Document could not be opened.");
    }finally{
      try{if(copy?.exists)copy.delete();}catch{/* app-owned temporary file only */}
      if(generation.current===epoch){picking.current=false;if(mounted.current)setBusy(false);}
    }
  }
  function submit(){
    try{const data=professionalSubmission({owner,id:randomUUID(),team,link,note,evidence:document,kind});void run(data,document);}
    catch(error){setMessage(error instanceof Error?error.message:"Check your evidence.");}
  }
  const disabled=!active||offline||busy||otherBusy, edit=!disabled&&!uncertain;
  return <GlassCard style={{gap:theme.spacing.sm}}>
    <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>2. Basketball credentials</Text>
    <Text style={{color:theme.muted}}>{role==="coach"?
      "Coach verification follows the existing secure identity check above. There is no separate coach evidence form.":
      "Ask HoopCheck to verify your basketball credentials. Select a team, add a public proof link, or attach a basketball document for private review. Use the identity check above for government ID and selfies."}</Text>
    {role==="player"&&!terminal(status)&&status!==null ? <Button secondary disabled={disabled||uncertain} onPress={()=>setFormOpen(value=>!value)}>{formOpen?"Hide evidence form":status==="rejected"?"Update evidence":"Add basketball evidence"}</Button>:null}
    {role==="player"&&!terminal(status)&&formOpen ? <View style={{gap:theme.spacing.sm}}>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:theme.spacing.sm}}>
        {(["mens","womens"] as const).map(value=><Button key={value} secondary={directory!==value} disabled={!edit} onPress={()=>{setDirectory(value);setTeam(null);setQuery("");}}>{value==="mens"?"Men’s basketball":"Women’s basketball"}</Button>)}
      </View>
      {team ? <Button secondary disabled={!edit} onPress={()=>{setTeam(null);setQuery("");}}>Change team: {team.name}</Button> :
        <Input accessibilityLabel="Search current team" placeholder="Search team directory" value={query} editable={edit} maxLength={120} onChangeText={setQuery}/>}
      {!team ? teams.map(row=><Button secondary key={row.id} disabled={!edit} onPress={()=>setTeam(row)}>{[row.name,row.country,row.league_name].filter(Boolean).join(" · ")}</Button>):null}
      {!!teamsMessage&&!team?<Text style={{color:theme.muted}}>{teamsMessage}</Text>:null}
      <Input accessibilityLabel="Public basketball evidence link" placeholder="https://team or league profile" keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={500} editable={edit} value={link} onChangeText={setLink}/>
      <Button secondary disabled={!edit} onPress={()=>void chooseDocument()}>{document?"Replace supporting document":"Attach supporting document"}</Button>
      {document?<View style={{gap:theme.spacing.sm}}>
        <Text style={{color:theme.muted}}>Document ready · {Math.ceil(document.bytes.byteLength/1024)} KB</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:theme.spacing.sm}}>
          <Button secondary={kind!=="basketball_license"} disabled={!edit} onPress={()=>setKind("basketball_license")}>Basketball license</Button>
          <Button secondary={kind!=="other"} disabled={!edit} onPress={()=>setKind("other")}>Other basketball evidence</Button>
          <Button secondary disabled={!edit} onPress={()=>setDocument(null)}>Remove document</Button>
        </View>
      </View>:null}
      <Input accessibilityLabel="Private note for the reviewer" placeholder="Note for the reviewer (optional)" multiline maxLength={1000} editable={edit} value={note} onChangeText={setNote}/>
      <Button disabled={!edit||status===null||(!team&&!link.trim()&&!document)} onPress={submit}>Submit for review</Button>
    </View>:null}
    <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>3. Verification result</Text>
    <Text accessibilityLiveRegion="polite" style={{color:theme.foreground,fontWeight:"700"}}>{status ? decisionLabel[status] : busy ? "Checking saved status…" : "Status not checked"}</Text>
    <Text style={{color:theme.muted}}>{status==="pending"?"Your evidence is under review. No further submission is needed.":status==="approved"?"Your professional verification is approved.":status==="rejected"?"Review your evidence and submit again if needed.":"Your saved result will appear here."}</Text>
    <Button secondary disabled={disabled} onPress={()=>void run()}>Refresh result</Button>
    {!!message?<Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>{message}</Text>:null}
  </GlassCard>;
}
