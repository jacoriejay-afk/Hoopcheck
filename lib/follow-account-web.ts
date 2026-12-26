"use client";
import { useEffect, useState, useRef } from "react";
import { supabase } from "./supabase";
import { verifiedAlertSession,withAlertDeadline } from "../apps/mobile/src/native/notifications";
import { followAccountsEnabled,parseAccountMode,parseAccountView,parseRelationship,parseRequests,type Action,type Mode } from "./follow-account-web-contract";
export {followAccountsEnabled};
export const FOLLOW_REQUESTS_CHANGED="hoopcheck:follow-requests-changed";
export const FOLLOW_ACCOUNT_CHANGED="hoopcheck:follow-account-changed";
async function signedRpc(name:string,args:Record<string,unknown>,expectedOwner?:string) {
  if(!followAccountsEnabled)throw Error("Follow accounts held");
  return withAlertDeadline(async signal=>{
    const scope=await verifiedAlertSession(supabase,signal,expectedOwner);
    const result=await supabase.rpc(name,args).setHeader("Authorization",scope.bearer).abortSignal(signal);
    const latest=await verifiedAlertSession(supabase,signal,scope.uid);
    if(result.error||signal.aborted||scope.bearer!==latest.bearer)throw Error("Follow request unavailable");
    return {owner:scope.uid,data:result.data};
  });
}
export async function readMode(owner?:string) {
  const r=await signedRpc("my_follow_account_mode",{},owner);
  return {owner:r.owner,...parseAccountMode(r.data)};
}
export async function setMode(owner:string,mode:Mode,confirmed:boolean) {
  const r=await signedRpc("my_follow_account_mode",{p_mode:mode,p_confirm_auto_approve:confirmed},owner);
  const parsed=parseAccountMode(r.data);
  if(parsed.mode!==mode)throw Error("Mode not confirmed");
  changed();
  return {owner:r.owner,...parsed};
}
export async function changeRelationship(owner:string,target:string|null,action:Action) {
  const r=await signedRpc("change_follow_relationship",{p_target_id:target,p_action:action},owner);
  const result=parseRelationship(r.data,action);
  changed();
  return result;
}
export async function followNotifications(owner:string,target:string,enabled?:boolean) {
  if(!followAccountsEnabled)throw Error("Follow accounts held");
  return withAlertDeadline(async signal=>{
    const scope=await verifiedAlertSession(supabase,signal,owner);
    const view=await supabase.rpc("my_follow_relationship",{p_target_id:target}).setHeader("Authorization",scope.bearer).abortSignal(signal);
    if(view.error||parseRelationship(view.data).relationship!=="following")throw Error("Follow not accepted");
    const current=await supabase.from("follow_relationships").select("target_type,notify_reviews,notify_ratings,notify_updates")
      .eq("follower_id",scope.uid).eq("target_id",target).in("target_type",["player","fan","account"])
      .setHeader("Authorization",scope.bearer).abortSignal(signal).maybeSingle();
    if(current.error||!current.data)throw Error("Follow preference unavailable");
    let result=Boolean(current.data.notify_reviews||current.data.notify_ratings||current.data.notify_updates);
    if(typeof enabled==="boolean"){
      const updated=await supabase.from("follow_relationships").update({notify_reviews:enabled,notify_ratings:enabled,notify_updates:enabled})
        .eq("follower_id",scope.uid).eq("target_id",target).eq("target_type",current.data.target_type)
        .setHeader("Authorization",scope.bearer).abortSignal(signal).select("notify_reviews,notify_ratings,notify_updates").maybeSingle();
      if(updated.error||!updated.data||[updated.data.notify_reviews,updated.data.notify_ratings,updated.data.notify_updates].some(v=>v!==enabled))throw Error("Follow preference unavailable");
      result=enabled;
    }
    const latest=await verifiedAlertSession(supabase,signal,scope.uid);
    if(latest.bearer!==scope.bearer||signal.aborted)throw Error("Follow preference unavailable");
    return result;
  });
}
export async function readRequests(owner?:string,cursor?:{requested_at:string;requester_id:string}) {
  const r=await signedRpc("my_follow_requests",{p_limit:50,p_after:cursor?.requested_at??null,p_after_id:cursor?.requester_id??null},owner);
  return {owner:r.owner,...parseRequests(r.data)};
}
function changed() {window.dispatchEvent(new Event(FOLLOW_REQUESTS_CHANGED));window.dispatchEvent(new Event(FOLLOW_ACCOUNT_CHANGED));}
export async function readAccountView(target:string) {
  if(!followAccountsEnabled)throw Error("Follow accounts held");
  const before=await supabase.auth.getSession();
  if(before.error)throw Error("Follow accounts unavailable");
  if(before.data.session) {
    const r=await signedRpc("public_follow_account_view",{p_target_id:target},before.data.session.user.id);
    return {owner:r.owner,...parseAccountView(r.data,r.owner===target)};
  }
  const r=await withAlertDeadline(async signal=>supabase.rpc("public_follow_account_view",{p_target_id:target}).abortSignal(signal));
  const after=await supabase.auth.getSession();
  if(r.error||after.error||after.data.session)throw Error("Follow account changed");
  return {owner:null,...parseAccountView(r.data,false,true)};
}
export function useAccountView(target:string) {
  const [state,setState]=useState<{target:string;value:Awaited<ReturnType<typeof readAccountView>>|null;loading:boolean}>({target:"",value:null,loading:true});
  useEffect(()=>{
    if(!followAccountsEnabled||!target)return;
    let revision=0,timer:ReturnType<typeof setTimeout>|undefined,live=true;
    const refresh=()=>{
      const rev=++revision;
      setState({target,value:null,loading:true});
      void readAccountView(target).then(value=>{if(live&&rev===revision)setState({target,value,loading:false});}).catch(()=>{if(live&&rev===revision)setState({target,value:null,loading:false});});
    };
    const {data}=supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"||event==="SIGNED_IN"){revision++;setState({target,value:null,loading:true});clearTimeout(timer);timer=setTimeout(refresh,0);}});
    window.addEventListener(FOLLOW_ACCOUNT_CHANGED,refresh);
    refresh();
    return ()=>{live=false;revision++;clearTimeout(timer);data.subscription.unsubscribe();window.removeEventListener(FOLLOW_ACCOUNT_CHANGED,refresh);};
  },[target]);
  return state.target===target?state:{target,value:null,loading:true};
}
// A separate signed pending count, never marked read by the regular Alerts path.
export function useFollowPendingCount(expectedOwner?:string|null) {
  const [result,setResult]=useState<{owner:string;pending_count:number}|null>(null);
  const generation=useRef(0);
  useEffect(()=>{
    if(!followAccountsEnabled||expectedOwner===null){setResult(null);return;}
    let live=true,timer:ReturnType<typeof setTimeout>|undefined;
    const refresh=()=>{const rev=++generation.current;void readMode(expectedOwner??undefined).then(r=>{if(live&&rev===generation.current)setResult(r);}).catch(()=>{if(live&&rev===generation.current)setResult(null);});};
    const {data}=supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"||event==="SIGNED_IN"){generation.current++;setResult(null);clearTimeout(timer);timer=setTimeout(refresh,0);}});
    window.addEventListener(FOLLOW_REQUESTS_CHANGED,refresh);window.addEventListener("focus",refresh);refresh();
    return ()=>{live=false;generation.current++;clearTimeout(timer);window.removeEventListener(FOLLOW_REQUESTS_CHANGED,refresh);window.removeEventListener("focus",refresh);data.subscription.unsubscribe();};
  },[expectedOwner]);
  return expectedOwner!==null&&result&&(!expectedOwner||result.owner===expectedOwner)?result.pending_count:0;
}
