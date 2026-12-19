import type {SupabaseClient} from "@supabase/supabase-js";
import {awaitAbortable} from "./awaitAbortable.ts";
export const nativeReelCoversEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_REEL_CUSTOM_COVERS_ENABLED==="true";
export const nativeReelSubmissionsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED==="true";
import {parseReelSubmissions,parseExactReelSource,confirmReelSubmissionReceipt,reelMutationAcknowledgement,ReelMutationTransportUncertain,reelSubmissionId as uuid,type ReelSubmission,type ReelSubmissionAction} from "./reelSubmissionReceipts.ts";
export {parseReelSubmissions,type ReelSubmission,type ReelSubmissionAction} from "./reelSubmissionReceipts.ts";
const fail=()=>Error("Reel request not confirmed. Refresh before retrying.");
export async function requestReelSubmissions(client:SupabaseClient,owner:string,op:ReelSubmissionAction,signal:AbortSignal,enabled=nativeReelSubmissionsEnabled,pilot=false):Promise<ReelSubmission[]>{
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
 // A mounted pilot workspace is not a durable grant. Verify it with the
 // exact current bearer before each read or mutation; the database also
 // independently enforces the owner-only submission cap.
 if(pilot){
  await current();
  const permission=await bounded(()=>client.rpc("my_reel_pilot_enabled").setHeader("Authorization","Bearer "+token).abortSignal(signal));
  await current();
  if(permission.error||permission.data!==true)throw fail();
 }
 const call=async(a:ReelSubmissionAction)=>{
  await current();
  const custom=a.action==="submit"&&a.coverMs!==undefined;
  if(custom&&(!nativeReelCoversEnabled||!Number.isSafeInteger(a.coverMs)||a.coverMs!<0||a.coverMs!>=60000))throw fail();
  let r;
  const mutation=a.action==="submit"||a.action==="withdraw";
  try{r=await bounded(()=>client.rpc(custom?"submit_reel_with_cover":"reel_submission_execute",custom?{p_post:a.postId,p_cover_ms:a.coverMs,p_consent:a.action==="submit"&&a.consent===true}:{p_action:a.action,p_post:a.action==="list"?null:a.postId,p_consent:a.action==="submit"}).setHeader("Authorization","Bearer "+token).abortSignal(signal));}
  catch(error){await current();if(mutation&&error instanceof TypeError)throw new ReelMutationTransportUncertain();throw error;}
  await current();
  if(r.error){if(mutation&&r.status===0)throw new ReelMutationTransportUncertain();throw fail();}return r.data;
 };
 if(op.action==="list")return parseReelSubmissions(await call(op));
 if(op.action==="get")return parseExactReelSource(await call(op),op.postId);
 const expected=op.action==="submit"?"pending_review":"withdrawn";
 const {uncertain,ack}=await reelMutationAcknowledgement(()=>call(op));
 if(!uncertain&&!confirmReelSubmissionReceipt(ack,op.postId,expected))throw fail();
 const list=op.targeted?parseExactReelSource(await call({action:"get",postId:op.postId}),op.postId):parseReelSubmissions(await call({action:"list"}));
 if(!list.some(r=>r.post_id===op.postId&&r.state===expected))throw fail();
 return list;
}
