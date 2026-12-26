// Server-only cleanup adapters for a reviewed, immutable deletion plan.
// Never call from a request handler or accept plan paths from a mobile client.
// Activation requires a real write freeze, fenced worker and reviewed provider scope.
import type { SupabaseClient } from "@supabase/supabase-js";
import {deletionSteps,type DeletionLease} from "./account-deletion-orchestrator.ts";

type Lease = DeletionLease;
// Sibling legacy proof adapters still expose a four-field callback shape.
// Cleanup itself requires and preserves the full claim.
type GuardLease = Pick<Lease,"requestId"|"ownerId"|"fence"|"policyVersion">;
type ObjectRecord = { id: string; bucket: string; path: string; ownerId: string; version: string | null };
type ApprovedMediaPlan = { requestId: string; ownerId: string; policyVersion: string; objects: readonly ObjectRecord[] };
type MediaGuards<L extends GuardLease> = {
  assertLease: (lease: GuardLease) => Promise<void>;
  assertFrozen: (lease: GuardLease) => Promise<void>;
  // Read actual catalog metadata, not a client-supplied media URL.
  readObject: (lease: L, bucket: string, path: string) => Promise<ObjectRecord | null>;
  assertNoRemainingMedia: (lease: L) => Promise<void>;
};
type Guards = MediaGuards<Lease> & {
  // Must confirm the exact prior cleanup checkpoints, lawful retention
  // and no unresolved foreign key, storage or external-provider dependencies.
  assertReadyForAuthDeletion: (lease: GuardLease) => Promise<void>;
};
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const userBuckets = new Set(["fan-group-images","feed-images","feed-videos","hoopfeed-private-images","hoopfeed-private-videos","hoopchat-attachments","hoopchat-group-private","hoopfeed-private-comment-media","player-verification-documents","profile-avatars","profile-claim-proofs","profile-private-covers"]);
function validGuardLease(l: GuardLease) {
  if(typeof l.requestId!=="string"||!uuid.test(l.requestId)||typeof l.ownerId!=="string"||!uuid.test(l.ownerId)||typeof l.fence!=="string"||!uuid.test(l.fence)||typeof l.policyVersion!=="string"||!l.policyVersion.trim()||l.policyVersion.length>100)throw Error("Invalid deletion lease.");
}
function validLease(l: Lease) {
  validGuardLease(l);
  if(!Array.isArray(l.completed)||l.completed.length>deletionSteps.length||
     !Array.from(l.completed).every((step,index)=>step===deletionSteps[index]))throw Error("Invalid deletion lease.");
}
function immutableLease(l: Lease): Lease {
  if(!Array.isArray(l?.completed))throw Error("Invalid deletion lease.");
  // Validate the copied prefix, then pass the exact frozen claim to production guards.
  const lease=Object.freeze({requestId:l.requestId,ownerId:l.ownerId,fence:l.fence,policyVersion:l.policyVersion,completed:Object.freeze(Array.from(l.completed))});
  validLease(lease);
  return lease;
}
function validObject(o: ObjectRecord, owner: string) {
  return !!o&&typeof o.id==="string"&&uuid.test(o.id)&&o.ownerId===owner&&userBuckets.has(o.bucket)&&
    (o.version===null||(typeof o.version==="string"&&o.version.length>0&&o.version.length<=1024))&&
    typeof o.path==="string"&&o.path.length>0&&o.path.length<=1024&&
    (o.bucket!=="hoopchat-group-private"||o.path.startsWith(owner+"/"))&&
    (o.bucket!=="hoopfeed-private-comment-media"||o.path.startsWith(owner+"/"))&&
    !o.path.startsWith("/")&&!o.path.includes("\\")&&!/[\x00-\x1f\x7f]/.test(o.path)&&
    o.path.split("/").every(p=>p!==""&&p!=="."&&p!=="..");
}
function sameObject(a: ObjectRecord,b: ObjectRecord){
  return a.id===b.id&&a.bucket===b.bucket&&a.path===b.path&&a.ownerId===b.ownerId&&a.version===b.version;
}
async function boundary(lease: GuardLease,guards: Pick<MediaGuards<GuardLease>,"assertLease"|"assertFrozen">){
  await guards.assertLease(lease);await guards.assertFrozen(lease);
}
// Supabase Storage API only: direct SQL DELETE would leave physical bytes behind.
// A successful API response alone is insufficient: re-read the exact metadata.
// Versioned objects, provider copies, legacy ownerless objects and Mux assets
// require additional approved cleanup; assertNoRemainingMedia must verify those.
export async function removeApprovedAccountMedia(admin: SupabaseClient,lease: Lease,plan: ApprovedMediaPlan,guards: Guards){
  return removeApprovedMedia(admin,immutableLease(lease),plan,guards);
}
// Story reservations are not D5 account-deletion claims and never invent
// D5 checkpoint evidence. Their caller binds these guards to the exact
// reviewed Story job, write fence and independent reserved-object readback.
type StoryCleanupLease = GuardLease & { scope: "story-video-cleanup" };
export async function removeApprovedStoryMedia(admin: SupabaseClient,input: StoryCleanupLease,plan: ApprovedMediaPlan,guards: MediaGuards<StoryCleanupLease>){
  if(!input||input.scope!=="story-video-cleanup"||"completed" in input)throw Error("Invalid Story cleanup scope.");
  const lease=Object.freeze({requestId:input.requestId,ownerId:input.ownerId,fence:input.fence,policyVersion:input.policyVersion,scope:input.scope});
  validGuardLease(lease);
  const source=new RegExp(`^story-quarantine/${lease.ownerId}/${lease.requestId}\\.(?:mp4|mov|webm)$`);
  const output=new RegExp(`^story-processed/${lease.ownerId}/${lease.requestId}/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/(?:video\\.mp4|thumbnail\\.jpg)$`);
  if(!Array.isArray(plan.objects)||plan.objects.length>128)throw Error("Invalid Story cleanup scope.");
  return removeApprovedMedia(admin,lease,plan,guards,o=>o.bucket==="hoopfeed-private-videos"&&!!o.version&&(source.test(o.path)||output.test(o.path)));
}
// Private transport only; no caller can bypass the distinct public
// account-deletion and Story reservation admission functions above.
async function removeApprovedMedia<L extends GuardLease>(admin: SupabaseClient,lease: L,plan: ApprovedMediaPlan,guards: MediaGuards<L>,allowedObject:(o:ObjectRecord)=>boolean=()=>true){
  if(plan.requestId!==lease.requestId||plan.ownerId!==lease.ownerId||plan.policyVersion!==lease.policyVersion||
     !Array.isArray(plan.objects)||plan.objects.length>10000)throw Error("Deletion plan does not match lease.");
  const seen=new Set<string>();
  // Snapshot and validate before the first await; an async proof must not
  // be able to replace the approved object set or mutate a target path.
  const objects: readonly ObjectRecord[]=Object.freeze(Array.from(plan.objects,o=>{
    if(!validObject(o,lease.ownerId)||!allowedObject(o))throw Error("Unapproved media object.");
    return Object.freeze({id:o.id,bucket:o.bucket,path:o.path,ownerId:o.ownerId,version:o.version});
  }));
  for(const o of objects){
    const key=JSON.stringify([o.bucket,o.path]);
    if(seen.has(key))throw Error("Duplicate media object.");
    seen.add(key);
  }
  // Verify the whole batch before any deletion; recheck each immediately before effect.
  await boundary(lease,guards);
  for(const o of objects){
    const actual=await guards.readObject(lease,o.bucket,o.path);
    if(actual&&!sameObject(o,actual))throw Error("Media ownership or version changed.");
  }
  for(const o of objects){
    await boundary(lease,guards);
    const actual=await guards.readObject(lease,o.bucket,o.path);
    if(!actual)continue;
    if(!sameObject(o,actual))throw Error("Media ownership or version changed.");
    // A metadata read can outlast the worker lease; recheck immediately
    // before dispatch. A freeze remains required for provider races.
    await boundary(lease,guards);
    const result=await admin.storage.from(o.bucket).remove([o.path]);
    if(result.error)throw Error("Storage deletion not confirmed.");
    await boundary(lease,guards);
    if(await guards.readObject(lease,o.bucket,o.path))throw Error("Media remains after deletion.");
  }
  await boundary(lease,guards);
  await guards.assertNoRemainingMedia(lease);
  await boundary(lease,guards);
  return {confirmed:true as const,receipt:"media_verified"};
}
function isMissingUser(error: unknown){
  return !!error&&typeof error==="object"&&"status" in error&&"code" in error&&error.status===404&&error.code==="user_not_found";
}
// Actual Auth admin hard-delete call; deliberately unavailable until all
// previously approved cleanup/retention and write-freeze proofs are established.
export async function removeApprovedAuthIdentity(admin: SupabaseClient,lease: Lease,guards: Guards){
  lease=immutableLease(lease);
  await boundary(lease,guards);
  await guards.assertReadyForAuthDeletion(lease);
  const before=await admin.auth.admin.getUserById(lease.ownerId);
  if(before.error&&!isMissingUser(before.error))throw Error("Auth lookup not confirmed.");
  if(!before.error){
    if(before.data.user?.id!==lease.ownerId)throw Error("Auth owner mismatch.");
    await boundary(lease,guards);
    await guards.assertReadyForAuthDeletion(lease);
    await boundary(lease,guards);
    const removed=await admin.auth.admin.deleteUser(lease.ownerId,false);
    if(removed.error&&!isMissingUser(removed.error))throw Error("Auth removal not confirmed.");
  }
  await assertApprovedAuthIdentityAbsent(admin,lease,guards);
  return {confirmed:true as const,receipt:"auth_absence_verified"};
}

// Verification does not depend on an active session or a surviving Auth row.
// A merely empty/failed lookup is not the supported not-found acknowledgement.
export async function assertApprovedAuthIdentityAbsent(admin:Pick<SupabaseClient,"auth">,lease:Lease,guards:Pick<Guards,"assertLease">){
  lease=immutableLease(lease);
  await guards.assertLease(lease);
  const after=await admin.auth.admin.getUserById(lease.ownerId);
  if(!isMissingUser(after.error))throw Error("Auth identity absence not confirmed.");
  await guards.assertLease(lease);
}

// Use supported Auth Admin endpoints. Never mint, retrieve, persist, or log
// a user's bearer for deletion processing. A fresh token may be supplied only
// in memory by the same verified user at an immediate processing handoff.
// Scheduled jobs without a bearer must stop if sessions still exist.
export async function blockAndRevokeApprovedSessions(
 admin:SupabaseClient,lease:Lease,guards:Pick<Guards,"assertLease"|"assertFrozen">,
 ownerBearer?:string,
 options:Readonly<{allowReviewedCatalogRevocation?:boolean}>={},
){
 lease=immutableLease(lease);
 const catalogAllowed=options.allowReviewedCatalogRevocation===true;
 const args={p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence};
 async function proof(name:string){
  const result=await admin.rpc(name,args);
  if(result.error)throw Error("Deletion session state could not be verified.");
  return result.data===true;
 }
 async function guard(){
  await guards.assertLease(lease);await guards.assertFrozen(lease);
  if(!await proof("assert_deletion_frozen_session_step"))throw Error("Frozen session step not approved.");
 }
 await guard();
 if(ownerBearer){
  const verified=await admin.auth.getUser(ownerBearer);
  if(verified.error||verified.data.user?.id!==lease.ownerId)throw Error("Deletion session owner mismatch.");
 }
 if(!await proof("verify_deletion_auth_login_block")){
  await guard();
  const blocked=await admin.auth.admin.updateUserById(lease.ownerId,{ban_duration:"8760h"});
  if(blocked.error||blocked.data.user?.id!==lease.ownerId)throw Error("Auth login block not confirmed.");
 }
 await guard();
 if(!await proof("verify_deletion_auth_login_block"))throw Error("Auth login block not confirmed.");
 if(!await proof("verify_deletion_session_absence")){
  if(ownerBearer){
   await guard();
   const revoked=await admin.auth.admin.signOut(ownerBearer,"global");
   if(revoked.error)throw Error("Auth global sign-out not confirmed.");
  }
  // The optional version-pinned catalog RPC requires a separate disabled-by-
  // default server flag AND the database's independent policy switch. It also
  // covers legacy refresh tokens not removed by a supported global sign-out.
  if(!await proof("verify_deletion_session_absence")){
   if(!catalogAllowed||process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED!=="true")throw Error(ownerBearer?"Auth sessions or login block not verified.":"Existing sessions require verified Auth revocation.");
   await guard();
   if(process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED!=="true")throw Error("Auth revocation disabled.");
   if(!await proof("revoke_approved_deletion_auth_sessions"))throw Error("Auth session revocation not confirmed.");
  }
 }
 await guard();
 if(!await proof("verify_deletion_auth_login_block")||!await proof("verify_deletion_session_absence"))throw Error("Auth sessions or login block not verified.");
 return {confirmed:true as const,receipt:"auth_sessions_absent_and_login_blocked"};
}
