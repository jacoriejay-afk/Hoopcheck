import type {SupabaseClient} from "@supabase/supabase-js";
import {awaitAbortable} from "./awaitAbortable.ts";
export const nativeReelSubmissionsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED==="true";
export type ReelSubmission={post_id:string;caption:string;created_at:string;state:"eligible"|"pending_review"|"withdrawn"};
export type ReelSubmissionAction={action:"list"}|{action:"submit";postId:string;consent:true}|{action:"withdraw";postId:string};
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const fail=()=>Error("Reel request not confirmed. Refresh before retrying.");
export function parseReelSubmissions(value:unknown):ReelSubmission[]{
 if(!Array.isArray(value)||value.length>50)throw fail();
 const seen=new Set<string>();
 return value.map(r=>{
  if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).length!==4||!uuid(r.post_id)||seen.has(r.post_id)||typeof r.caption!=="string"||r.caption.length>160||typeof r.created_at!=="string"||!Number.isFinite(Date.parse(r.created_at))||!["eligible","pending_review","withdrawn"].includes(r.state))throw fail();
  seen.add(r.post_id);return {post_id:r.post_id,caption:r.caption,created_at:r.created_at,state:r.state};
 });
}
export async function requestReelSubmissions(client:SupabaseClient,owner:string,op:ReelSubmissionAction,signal:AbortSignal,enabled=nativeReelSubmissionsEnabled):Promise<ReelSubmission[]>{
 if(!enabled||!uuid(owner)||signal.aborted||op.action!=="list"&&!uuid(op.postId)||op.action==="submit"&&op.consent!==true)throw fail();
 const bounded=<T>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,signal,"Reel request not confirmed. Refresh before retrying.");
 const before=await bounded(()=>client.auth.getSession()),token=before.data.session?.access_token;
 if(before.error||before.data.session?.user.id!==owner||!token||token.length>8192||/\s/.test(token))throw fail();
 const verified=await bounded(()=>client.auth.getUser(token));
 if(verified.error||verified.data.user?.id!==owner||verified.data.user.is_anonymous===true)throw fail();
 const current=async()=>{
  const r=await bounded(()=>client.auth.getSession());
  if(r.error||r.data.session?.user.id!==owner||r.data.session.access_token!==token||signal.aborted)throw fail();
 };
 const call=async(a:ReelSubmissionAction)=>{
  await current();
  const r=await bounded(()=>client.rpc("reel_submission_execute",{p_action:a.action,p_post:a.action==="list"?null:a.postId,p_consent:a.action==="submit"}).setHeader("Authorization","Bearer "+token).abortSignal(signal));
  await current();
  if(r.error)throw fail();return r.data;
 };
 if(op.action==="list")return parseReelSubmissions(await call(op));
 const expected=op.action==="submit"?"pending_review":"withdrawn",ack=await call(op);
 if(!ack||ack.post_id!==op.postId||ack.state!==expected)throw fail();
 const list=parseReelSubmissions(await call({action:"list"}));
 if(!list.some(r=>r.post_id===op.postId&&r.state===expected))throw fail();
 return list;
}
