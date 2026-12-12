import {awaitAbortable} from "./awaitAbortable.ts";
import type {SupabaseClient} from "@supabase/supabase-js";
export type ReviewedReelRow={post_id:string;fence:string;source_sha256:string;asset_id:string;decision:"pending"|"approved"|"rejected";revoked:boolean};
export type ReviewMarks={visual?:boolean;audio?:boolean;rights?:boolean};
export type ReelReviewAction="queue"|"approve"|"reject"|"revoke";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const fail=()=>Error("Review not confirmed. Refresh before retrying.");
export function parseReviewedReels(data:unknown):ReviewedReelRow[]{
 if(!Array.isArray(data)||data.length>10)throw fail();
 const seen=new Set<string>();
 return data.map(r=>{
  if(!record(r)||Object.keys(r).length!==6||!uuid(r.post_id)||!uuid(r.fence)||seen.has(r.post_id.toLowerCase())||typeof r.source_sha256!=="string"||!/^[0-9a-f]{64}$/.test(r.source_sha256)||typeof r.asset_id!=="string"||!/^[A-Za-z0-9_-]{8,120}$/.test(r.asset_id)||typeof r.decision!=="string"||!["pending","approved","rejected"].includes(r.decision)||typeof r.revoked!=="boolean"||(r.revoked&&r.decision!=="approved"))throw fail();
  seen.add(r.post_id.toLowerCase());
  return {post_id:r.post_id,fence:r.fence,source_sha256:r.source_sha256,asset_id:r.asset_id,decision:r.decision as ReviewedReelRow["decision"],revoked:r.revoked};
 });
}
const decision=(action:Exclude<ReelReviewAction,"queue">)=>action==="approve"?"approved":action==="reject"?"rejected":"revoked";
export function confirmedReelDecision(action:Exclude<ReelReviewAction,"queue">,row:ReviewedReelRow,ack:unknown,rows:ReviewedReelRow[]){
 if(!record(ack)||Object.keys(ack).length!==2||ack.post_id!==row.post_id||ack.decision!==decision(action))return false;
 const match=rows.find(r=>r.post_id===row.post_id&&r.fence===row.fence&&r.source_sha256===row.source_sha256&&r.asset_id===row.asset_id);
 return !!match&&(action==="revoke"?match.decision==="approved"&&match.revoked:match.decision===decision(action)&&!match.revoked);
}
export function allowedReelReview(action:ReelReviewAction,row?:ReviewedReelRow,marks?:ReviewMarks){
 if(action==="queue")return !row;
 if(!row)return false;
 try{parseReviewedReels([row]);}catch{return false;}
 return action==="revoke"?row.decision==="approved"&&!row.revoked:row.decision==="pending"&&!row.revoked&&(action==="reject"||action==="approve"&&marks?.visual===true&&marks.audio===true&&marks.rights===true);
}
export async function requestReviewedReels(client:SupabaseClient,owner:string,action:ReelReviewAction,signal:AbortSignal,enabled:boolean,row?:ReviewedReelRow,marks?:ReviewMarks){
 if(!enabled||!uuid(owner)||signal.aborted||!allowedReelReview(action,row,marks))throw fail();
 const bounded=<T>(task:()=>PromiseLike<T>)=>awaitAbortable(task,signal,"Review not confirmed. Refresh before retrying.");
 const before=await bounded(()=>client.auth.getSession()),token=before.data.session?.access_token;
 if(before.error||before.data.session?.user.id!==owner||!token||token.length>8192||/\s/.test(token))throw fail();
 const user=await bounded(()=>client.auth.getUser(token));
 if(user.error||user.data.user?.id!==owner||user.data.user.is_anonymous||!user.data.user.email_confirmed_at)throw fail();
 const current=async()=>{
  const s=await bounded(()=>client.auth.getSession());
  if(s.error||s.data.session?.user.id!==owner||s.data.session.access_token!==token||signal.aborted)throw fail();
  const role=await bounded(()=>client.rpc("is_current_user_admin_or_moderator").setHeader("Authorization","Bearer "+token).abortSignal(signal));
  if(role.error||role.data!==true||signal.aborted)throw fail();
 };
 const call=async(a:ReelReviewAction,r?:ReviewedReelRow)=>{
  await current();
  const result=await bounded(()=>client.rpc("review_reel_submission",{p_action:a,p_post:r?.post_id??null,p_fence:r?.fence??null,p_sha:r?.source_sha256??null,p_asset:r?.asset_id??null,p_visual:a==="approve"&&marks?.visual===true,p_audio:a==="approve"&&marks?.audio===true,p_rights:a==="approve"&&marks?.rights===true}).setHeader("Authorization","Bearer "+token).abortSignal(signal));
  await current();if(result.error||signal.aborted)throw fail();return result.data;
 };
 if(action==="queue")return parseReviewedReels(await call("queue"));
 const ack=await call(action,row);const rows=parseReviewedReels(await call("queue"));
 if(!row||!confirmedReelDecision(action,row,ack,rows))throw fail();
 return rows;
}
