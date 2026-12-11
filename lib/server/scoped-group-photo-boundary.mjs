// Server-side only. The HTTP caller must be independently authenticated.
// No client-provided provider identifiers, storage paths or worker credentials.
import {createHash} from "node:crypto";
import {stageScopedPhoto,scopedPhotoPath} from "./scoped-group-photo-provider.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const fail=()=>Error("Photo upload unavailable or requires reconciliation");
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export async function submitScopedPhoto({caller,admin,actorId,scope,requestId,caption,mime,bytes,signal,env=process.env,stage=stageScopedPhoto}){
 if(env.HOOPCHECK_SCOPED_PHOTO_UPLOAD_ACCEPTED!=="true"||env.HOOPCHECK_SCOPED_PHOTO_PROVIDER_ACCEPTED!=="true"||signal?.aborted||!scope||!["men","women"].includes(scope.directory)||![actorId,scope.clubId,scope.groupId,requestId].every(x=>typeof x==="string"&&uuid.test(x))||typeof caption!=="string"||caption.length>2000||!caption.trim()||/[\u0000-\u001f\u007f-\u009f]/.test(caption)||!["image/jpeg","image/png","image/webp"].includes(mime)||!Buffer.isBuffer(bytes)||bytes.length<12||bytes.length>4194304)throw fail();
 const input=Buffer.from(bytes),sha256=createHash("sha256").update(input).digest("hex"),{directory,clubId,groupId}=scope;
 const base=Object.freeze({p_directory:directory,p_club:clubId,p_group:groupId});
 const result=await caller.rpc("fan_group_scoped_submit_photo",{...base,p_request:requestId,p_caption:caption,p_mime:mime,p_bytes:input.length,p_sha:sha256});
 const v=result?.data;
 if(signal?.aborted||result?.error||!exact(v,["directory","clubId","groupId","userId","submissionId","mediaId","status","requestId","mime","byteCount","sha256","attemptState"])||v.directory!==directory||v.clubId!==clubId||v.groupId!==groupId||v.userId!==actorId||v.requestId!==requestId||v.mime!==mime||v.byteCount!==input.length||v.sha256!==sha256||v.status!=="reserved"||v.attemptState!=="reserved"||!uuid.test(v.mediaId??"")||!uuid.test(v.submissionId??""))throw fail();
 const reservation=Object.freeze({directory,groupId,authorId:actorId,submissionId:v.submissionId,mediaId:v.mediaId,mime,byteCount:input.length});
 const expectedPath=scopedPhotoPath(reservation);
 function matches(proof){return proof.directory===directory&&proof.groupId===groupId&&proof.authorId===actorId&&proof.submissionId===reservation.submissionId&&proof.mediaId===reservation.mediaId&&proof.mime===mime&&proof.byteCount===input.length&&proof.sha256===sha256&&proof.bucket==="fan-group-scoped-media"&&proof.path===expectedPath;}
 async function callerProof(proof,state){
  if(signal?.aborted||!matches(proof))return false;
  const r=await caller.rpc("fan_group_scoped_assert_photo_upload",{...base,p_submission:reservation.submissionId,p_media:reservation.mediaId,p_sha:sha256,p_state:state});
  return !signal?.aborted&&!r.error&&r.data===true;
 }
 async function worker(proof,action){
  if(signal?.aborted||!matches(proof))return false;
  const r=await admin.rpc("fan_group_scoped_photo_worker",{p_media:reservation.mediaId,p_group:groupId,p_author:actorId,p_submission:reservation.submissionId,p_sha:sha256,p_action:action});
  return !signal?.aborted&&!r.error&&r.data===true;
 }
 const guards={
  assertPending:proof=>callerProof(proof,"reserved"),
  beginAttempt:async proof=>await callerProof(proof,"reserved")&&await worker(proof,"begin"),
  assertAttempt:async proof=>await callerProof(proof,"staging")&&await worker(proof,"assert"),
  recordStaged:async proof=>await callerProof(proof,"staging")&&await worker(proof,"staged")
 };
 const staged=await stage({admin,reservation,bytes:input,guards,env});
 if(signal?.aborted||staged?.status!=="staged_verified"||staged.mediaId!==reservation.mediaId||staged.sha256!==sha256)throw fail();
 return {directory,clubId,groupId,userId:actorId,requestId,submissionId:reservation.submissionId,mediaId:reservation.mediaId,status:"staged_verified",published:false};
}
