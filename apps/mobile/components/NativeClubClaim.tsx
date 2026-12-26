import { guardNativeFileAccess, guardNativeDeviceAction } from "../src/native/reviewRawEffects";
import { nativeEnvironment } from "../src/lib/runtimeEnvironment";
import {useEffect,useRef,useState} from "react";
import {Platform} from "react-native";
import {AppText as Text} from "./AppText";
import {useRouter} from "expo-router";
import {createClient} from "@supabase/supabase-js";
import {File,Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {Button,GlassCard,Input} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useMfaSession} from "../src/native/mfa";
import {useNetwork} from "../src/native/network";
import {supabase,supabaseConfigurationError} from "../src/lib/supabase";
import {awaitAbortable} from "../src/native/awaitAbortable";
import {officialClaimEmail,nativeClaimEvidence,claimCacheCopy} from "../src/native/nativeClaimEvidence";
import {confirmClaimReceipt,submitVerifiedClaim,type ClaimTarget,type ClaimStatus} from "../../../lib/team-hq/claim-submission";
const ENABLED=process.env.EXPO_PUBLIC_TEAM_HQ_NATIVE_CLAIM_ACCEPTED==="true";
const SCOPED=process.env.EXPO_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED==="true";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Evidence=Awaited<ReturnType<typeof nativeClaimEvidence>>;
export function NativeClubClaim({teamId,directory}:{teamId:string;directory:"men"|"women"}){
 const {account}=useNativeAccount(),security=useMfaSession();
 const [eligibleOwner,setEligibleOwner]=useState<string|null>(null);
 useEffect(()=>{
  if(account&&account.user.id===security.owner&&["coach","manager"].includes(account.user.accountType))setEligibleOwner(account.user.id);
  else if(account||security.owner!==eligibleOwner||security.phase!=="ready")setEligibleOwner(null);
 },[account,security.owner,security.phase,eligibleOwner]);
 const owner=security.owner;
 if(nativeEnvironment().mode!=="ordinary"||!ENABLED||Platform.OS==="web"||supabaseConfigurationError||security.phase!=="ready"||!owner||owner!==eligibleOwner||!uuid.test(teamId)||directory==="women"&&!SCOPED)return null;
 return <ClaimPanel key={owner+":"+directory+":"+teamId} owner={owner} teamId={teamId} directory={directory}/>;
}
function ClaimPanel({owner,teamId,directory}:{owner:string;teamId:string;directory:"men"|"women"}){
 const t=useEntryTheme(),active=useActiveScreen(),{offline}=useNetwork(),router=useRouter();
 const [claimStatus,setClaimStatus]=useState<ClaimStatus|null>(null);
 const canOpenStaff=process.env.EXPO_PUBLIC_TEAM_HQ_STAFF_ACCEPTED==="true"&&(directory==="men"||process.env.EXPO_PUBLIC_TEAM_HQ_SCOPED_STAFF_ACCEPTED==="true");
 const [email,setEmail]=useState(""),[evidence,setEvidence]=useState<Evidence|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[uncertain,setUncertain]=useState(false);
 const alive=useRef(false),locked=useRef(false),pending=useRef<AbortController|null>(null),generation=useRef(0),attempt=useRef<{path:string;email:string}|null>(null);
 const target:ClaimTarget={owner,entityType:"team",entityId:teamId,directory:SCOPED?directory:null,scoped:SCOPED};
 useEffect(()=>{
  alive.current=true;
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="INITIAL_SESSION")return;
   if(session?.user.id!==owner||event==="USER_UPDATED"||event==="SIGNED_OUT"){
    generation.current++;pending.current?.abort();pending.current=null;locked.current=false;setBusy(false);setEvidence(null);setEmail("");setMessage("");setClaimStatus(null);attempt.current=null;setUncertain(false);
   }else if(pending.current)pending.current.abort();
  });
  return()=>{alive.current=false;generation.current++;pending.current?.abort();pending.current=null;data.subscription.unsubscribe();};
 },[owner]);
 useEffect(()=>{if(!active){pending.current?.abort();setClaimStatus(null);}},[active]);
 function statusText(status:ClaimStatus){return status==="approved"?"Claim approved.":status==="rejected"?"Claim rejected. Contact support for clarification.":"Claim pending. HoopCheck staff must verify both pieces of evidence.";}
 async function choose(){
    if(nativeEnvironment().mode!=="ordinary")return;
  if(!active||offline||locked.current||uncertain)return;
  locked.current=true;setBusy(true);setMessage("");setEvidence(null);const epoch=generation.current;
  let copy:File|null=null;
  try{
   const picker=await import("expo-document-picker");
   const result=await guardNativeDeviceAction(()=>picker.getDocumentAsync({type:["application/pdf","image/jpeg","image/png","image/webp"],copyToCacheDirectory:true,multiple:false}));
   if(result.canceled)return;
   const asset=result.assets[0];
   if(claimCacheCopy(asset.uri,Paths.cache.uri))copy=guardNativeFileAccess(()=>new File(asset.uri));
   if(!alive.current||epoch!==generation.current)return;
   if(!/^file:/.test(asset.uri))throw Error("Choose a local document.");
   const file=copy??guardNativeFileAccess(()=>new File(asset.uri));
   if(!file.exists||file.size<12||file.size>10*1024*1024)throw Error("Choose a document up to 10 MB.");
   const size=file.size,bytes=await file.arrayBuffer();
   if(bytes.byteLength!==size)throw Error("Document changed. Choose it again.");
   const selected=await nativeClaimEvidence(bytes,asset.mimeType??"");
   if(alive.current&&epoch===generation.current)setEvidence(selected);
  }catch(e){if(alive.current&&epoch===generation.current)setMessage(e instanceof Error?e.message:"Document unavailable.");}
  finally{try{if(copy?.exists)copy.delete();}catch{/* app-created cache only */}if(epoch===generation.current){locked.current=false;if(alive.current)setBusy(false);}}
 }
 async function run(submit:boolean){
  if(nativeEnvironment().mode!=="ordinary")return;
  if(!active||offline||locked.current||submit&&uncertain)return;
  const normalized=officialClaimEmail(email),chosen=evidence;
  if(submit&&(!normalized||!chosen)){setMessage("Official organization email and a valid supporting document are both required.");return;}
  locked.current=true;setBusy(true);setMessage("");setClaimStatus(null);const c=new AbortController();pending.current=c;
  const timer=setTimeout(()=>c.abort(),30000),bound=<T,>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,c.signal,"Claim could not be confirmed. Check status before retrying.");
  try{
   const before=await bound(()=>supabase.auth.getSession()),session=before.data.session;
   if(before.error||session?.user.id!==owner||!session.access_token||session.access_token.length>8192||/\s/.test(session.access_token))throw Error("Verify your account.");
   const token=session.access_token,verified=await bound(()=>supabase.auth.getUser(token));
   if(verified.error||verified.data.user?.id!==owner)throw Error("Verify your account.");
   const client=createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!.trim(),process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!.trim(),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:"Bearer "+token}}});
   const current=async()=>{if(!alive.current||pending.current!==c||c.signal.aborted)throw Error("Account changed.");const after=await bound(()=>supabase.auth.getSession());if(after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==token)throw Error("Account changed.");};
   const profile=await bound(()=>client.from("profiles").select("account_type,is_adult,moderation_status").eq("id",owner).abortSignal(c.signal).maybeSingle());
   if(profile.error||profile.data?.is_adult!==true||profile.data.moderation_status!=="normal"||!["coach","manager"].includes(profile.data.account_type))throw Error("Only eligible adult organization accounts may claim a club.");
   await current();
   const query=(proof=false)=>{
    const fields="id,entity_type,entity_id,requester_id,status"+(SCOPED?",team_directory":"")+(proof?",proof_document_path,organization_email":"");
    const base=client.from("profile_claim_requests").select(fields).eq("requester_id",owner).eq("entity_type","team").eq("entity_id",teamId);
    return SCOPED?base.eq("team_directory",directory):base;
   };
   if(submit&&normalized&&chosen){
    const proof={path:owner+"/"+randomUUID()+"."+chosen.extension,email:normalized};
    const result=await submitVerifiedClaim({target,proof,current,
     findActive:async()=>{const r=await bound(()=>query().in("status",["pending","approved"]).order("created_at",{ascending:false}).limit(1).abortSignal(c.signal).maybeSingle());if(r.error)throw Error();return r.data;},
     upload:async()=>{attempt.current=proof;setUncertain(true);const r=await bound(()=>client.storage.from("profile-claim-proofs").upload(proof.path,chosen.bytes,{upsert:false,contentType:chosen.mime}));if(r.error)throw Error();},
     insert:async()=>bound(()=>client.from("profile_claim_requests").insert({...(SCOPED?{team_directory:directory}:{}),entity_type:"team",entity_id:teamId,requester_id:owner,organization_email:normalized,verification_method:"document",proof_document_path:proof.path,status:"pending"}).abortSignal(c.signal)),
     readExact:async()=>{const r=await bound(()=>query(true).eq("proof_document_path",proof.path).limit(1).abortSignal(c.signal).maybeSingle());if(r.error)throw Error();return r.data;}
    });
    await current();attempt.current=null;setUncertain(false);setEvidence(null);setEmail("");setClaimStatus(result.status);setMessage(statusText(result.status));
   }else{
    const proof=attempt.current;
    const r=await bound(()=>(proof?query(true).eq("proof_document_path",proof.path).limit(1):query().order("created_at",{ascending:false}).limit(1)).abortSignal(c.signal).maybeSingle());
    await current();if(r.error)throw Error();
    if(r.data){const row=confirmClaimReceipt(r.data,target,proof??undefined);attempt.current=null;setUncertain(false);setClaimStatus(row.status);setMessage(statusText(row.status));}
    else setMessage(proof?"Previous submission is unconfirmed. Do not resend the document; contact support.":"No claim found for this account and club.");
   }
  }catch{if(alive.current&&pending.current===c)setMessage(attempt.current?"Submission could not be confirmed. Check claim status before retrying.":"Claim access could not be verified. Check your connection and eligibility.");}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;locked.current=false;if(alive.current)setBusy(false);}}
 }
 return <GlassCard style={{gap:12}}>
  <Text accessibilityRole="header" style={{color:t.foreground,...t.type.section}}>Claim your {directory==="women"?"women’s":"men’s"} club</Text>
  <Text style={{color:t.muted}}>Authorized organization representatives only. Provide an official email and supporting document for private staff review. Claims do not allow editing or removing player reviews.</Text>
  <Input accessibilityLabel="Official organization email" placeholder="name@club-domain.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" maxLength={254} value={email} onChangeText={setEmail} editable={!busy&&!uncertain}/>
  <Button secondary disabled={busy||offline||!active||uncertain} onPress={()=>void choose()}>Choose supporting document</Button>
  <Text style={{color:t.muted}}>{evidence?"Document verified · "+Math.ceil(evidence.bytes.byteLength/1024)+" KB":"PDF, JPG, PNG or WebP · up to 10 MB"}</Text>
  <Button disabled={busy||offline||!active||uncertain||!evidence||!officialClaimEmail(email)} onPress={()=>void run(true)}>Submit both items for review</Button>
  <Button secondary disabled={busy||offline||!active} onPress={()=>void run(false)}>Check claim status</Button>
  {active&&!offline&&!busy&&canOpenStaff&&claimStatus==="approved"?<Button secondary onPress={()=>router.push("/account/team-hq-staff")}>Open club staff</Button>:null}
  {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
 </GlassCard>;
}
