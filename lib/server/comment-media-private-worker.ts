import {createHash} from "node:crypto";
import {verifiedCommentAttachmentBytes,type PreparedCommentAttachment,type CommentAttachmentScope} from "./comment-media-intake.ts";

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha=/^[0-9a-f]{64}$/;
const versionId=/^[A-Za-z0-9._:-]{1,128}$/;
const extensions={"image/jpeg":"jpg","image/png":"png","image/gif":"gif"} as const;
type MediaType=keyof typeof extensions;
type Identity=Readonly<{owner:string;requestId:string;submissionDigest:string;mediaDigest:string;postId:string;parentId:string|null}>;
type Claim=Identity&Readonly<{leaseId:string;objectId:string}>;
type Stored=Readonly<{key:string;version:string;sha256:string}>;
type ReviewedFields=Readonly<Pick<PreparedCommentAttachment,"text"|"kind"|"contentType"|"width"|"height"|"frames">>;
type Result={status:"committed";commentId:string}|{status:"denied"|"conflict"|"pending"|"unavailable"};
type JournalOpen=
 | {status:"claimed";claim:Claim}
 | ({status:"committed";commentId:string}&Identity)
 | {status:"in-progress"|"conflict"|"denied"};

type Worker={
 // Real implementation must verify the bearer and reserve a single immutable
 // path per owner/request under the account-erasure lock and exact scope.
 authorize:(scope:CommentAttachmentScope,signal:AbortSignal)=>Promise<string|null>;
 claim:(identity:Identity,signal:AbortSignal)=>Promise<JournalOpen>;
 // This path names a private, non-signable staging object. No overwrite.
 putPrivate:(file:Readonly<{key:string;contentType:MediaType;bytes:Uint8Array;upsert:false}>,signal:AbortSignal)=>Promise<Stored>;
 // Must atomically validate lease, current caller/target, original/canonical
 // digests and stored identity, then bind comment row and approved media.
 commit:(claim:Claim,comment:ReviewedFields,stored:Stored,signal:AbortSignal)=>Promise<string|null>;
 // Safe ONLY before putPrivate was invoked; no inline deletion on uncertain outcomes.
 closeBeforeUpload:(claim:Claim)=>Promise<void>;
};
function same(a:Identity,b:Identity){
 return a.owner===b.owner&&a.requestId===b.requestId&&a.submissionDigest===b.submissionDigest&&a.mediaDigest===b.mediaDigest
 &&a.postId===b.postId&&a.parentId===b.parentId;
}
function keyFor(owner:string,objectId:string,type:MediaType){
 if(!uuid.test(owner)||!uuid.test(objectId)||!Object.hasOwn(extensions,type))return null;
 return owner+"/comments/"+objectId+"."+extensions[type];
}

/** Disconnected worker orchestration. Until its durable journal, private
 * storage fencing, current-scope read gate, export, and erasure worker exist,
 * it must not have an HTTP/queue entry point. */
export async function commitPreparedCommentAttachment(artifact:PreparedCommentAttachment,worker:Worker,signal:AbortSignal):Promise<Result>{
 const bytes=verifiedCommentAttachmentBytes(artifact);
 if(!bytes||signal.aborted)return {status:"denied"};
 const {owner,scope,mediaDigest,contentType}=artifact;
 const identity=Object.freeze({owner,requestId:scope.requestId,submissionDigest:scope.submissionDigest,mediaDigest,postId:scope.postId,parentId:scope.parentId});
 let claim:Claim|undefined,uploadInvoked=false;
 try{
  if(await worker.authorize(scope,signal)!==owner||signal.aborted)return {status:"denied"};
  const open=await worker.claim(identity,signal);
  if(open.status==="committed"){
   return !signal.aborted&&same(identity,open)&&uuid.test(open.commentId)&&await worker.authorize(scope,signal)===owner&&!signal.aborted
      ?{status:"committed",commentId:open.commentId}:{status:"denied"};
  }
  if(open.status!=="claimed")return {status:open.status==="in-progress"?"pending":open.status};
  if(!same(identity,open.claim)||!uuid.test(open.claim.leaseId))return {status:"conflict"};
  claim=Object.freeze({...open.claim});
  const key=keyFor(owner,claim.objectId,contentType);
  if(!key||signal.aborted||await worker.authorize(scope,signal)!==owner||signal.aborted){
   await worker.closeBeforeUpload(claim);
   return {status:"denied"};
  }
  // Preserve a pending journal after invoking storage, even if transport
  // throws. Retries must reconcile the same claim, never blindly upload again.
  uploadInvoked=true;
  const stored=await worker.putPrivate({key,contentType,bytes,upsert:false},signal);
  if(signal.aborted||stored.key!==key||!versionId.test(stored.version)||stored.sha256!==mediaDigest||
      createHash("sha256").update(bytes).digest("hex")!==mediaDigest)return {status:"pending"};
  if(await worker.authorize(scope,signal)!==owner||signal.aborted)return {status:"pending"};
  const commentId=await worker.commit(claim,Object.freeze({text:artifact.text,kind:artifact.kind,contentType,
    width:artifact.width,height:artifact.height,frames:artifact.frames}),Object.freeze({...stored}),signal);
  return commentId&&uuid.test(commentId)&&!signal.aborted?{status:"committed",commentId}:{status:"pending"};
 }catch{
  // A write might really have landed after a network error. Only the
  // authoritative journal and settled storage fence can decide cleanup.
  if(uploadInvoked)return {status:"pending"};
  if(claim)try{await worker.closeBeforeUpload(claim);}catch{/* Keep receipt for reconciliation. */}
  return {status:"unavailable"};
 }
}

type CleanupLease=Readonly<{owner:string;objectId:string;leaseId:string;contentType:MediaType;expectedVersion:string;expectedDigest:string;settledFence:true}>;
type CleanupBackend={
 /** Must acquire exclusive lease only on non-visible terminal abandoned rows.
  * The transport/provider fence is confirmed closed; no late write can land. */
 take:()=>Promise<CleanupLease|null>;
 removeExact:(key:string,expectedVersion:string,expectedDigest:string)=>Promise<"removed"|"absent"|"mismatch"|"unavailable">;
 settle:(lease:CleanupLease)=>Promise<boolean>;
};
export async function processPrivateCommentAttachmentCleanup(backend:CleanupBackend):Promise<"idle"|"finished"|"deferred">{
 try{
  const lease=await backend.take();
  if(!lease)return "idle";
  const key=keyFor(lease.owner,lease.objectId,lease.contentType);
  if(!key||!uuid.test(lease.leaseId)||!versionId.test(lease.expectedVersion)||!sha.test(lease.expectedDigest)||lease.settledFence!==true)return "deferred";
  const outcome=await backend.removeExact(key,lease.expectedVersion,lease.expectedDigest);
  // Ownership/identity/version mismatches never count as a successful delete.
  return (outcome==="removed"||outcome==="absent")&&await backend.settle(lease)?"finished":"deferred";
 }catch{return "deferred";}
}
