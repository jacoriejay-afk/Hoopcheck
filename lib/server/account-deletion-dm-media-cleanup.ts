import type {SupabaseClient} from "@supabase/supabase-js";
import type {DeletionLease} from "./account-deletion-orchestrator.ts";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DM_MEDIA_BUCKET="hoop-dm-media";

// Step-7 sub-effect: purge the exact DM media the account authored, through
// the lease-bound database bridge (public.deletion_dm_media_cleanup_bridge,
// migration 20261223130000), then delete the returned storage objects and let
// the bridge confirm both sides are gone. Mirrors the Reel cleanup bridge
// consumption in account-deletion-reel-cleanup.ts: the bridge is the only
// caller of hoop_dm_private.deletion_media_cleanup, the purge runs at most
// once per request (the bridge ledger makes re-entry return the same exact
// path set), and any failure throws so the orchestrator holds the run at
// step 7 without a checkpoint or completion.
export async function removeApprovedDeletionDmMedia(
 admin:Pick<SupabaseClient,"rpc"|"storage">,lease:DeletionLease,assertCurrent:()=>Promise<void>
) {
 const bindings=Object.freeze({p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence,p_policy:lease.policyVersion});
 if(!uuid.test(bindings.p_request)||!uuid.test(bindings.p_owner)||!uuid.test(bindings.p_fence)||!bindings.p_policy||bindings.p_policy.length>100)
  throw Error("Deletion DM media cleanup scope invalid.");
 async function rpc(action:"list"|"purge"|"confirm"){
  await assertCurrent();
  const result=await admin.rpc("deletion_dm_media_cleanup_bridge",{...bindings,p_action:action});
  if(result.error)throw Error("Deletion DM media cleanup proof unavailable.");
  await assertCurrent();
  return result.data as unknown;
 }
 // The bridge path grammar is fixed by the DM media transport:
 // <conversation_id>/<sender_id>/<attachment_id>/<file>. A path that does not
 // name this exact owner as sender is foreign scope and must never reach the
 // provider purge or the Storage API.
 function parsePaths(value:unknown):string[]{
  if(!Array.isArray(value)||value.length>10000)throw Error("Deletion DM media cleanup scope invalid.");
  const seen=new Set<string>();
  for(const path of value){
   if(typeof path!=="string"||path.length===0||path.length>1024||path.includes("\\")||/[\x00-\x1f\x7f]/.test(path))
    throw Error("Deletion DM media cleanup scope invalid.");
   const segments=path.split("/");
   if(segments.length!==4||segments.some(s=>s===""||s==="."||s==="..")||
      !uuid.test(segments[0])||segments[1].toLowerCase()!==lease.ownerId.toLowerCase()||!uuid.test(segments[2]))
    throw Error("Deletion DM media cleanup scope invalid.");
   if(seen.has(path))throw Error("Deletion DM media cleanup scope invalid.");
   seen.add(path);
  }
  return [...value as string[]];
 }
 const sameSet=(a:string[],b:string[])=>a.length===b.length&&[...a].sort().every((path,i)=>path===[...b].sort()[i]);
 const listed=parsePaths(await rpc("list"));
 const purged=parsePaths(await rpc("purge"));
 // The purge receipt must be exactly the listed scope: a path the bridge
 // purged but never listed, or a listed path it did not purge, means the
 // exact receipt cannot be trusted and no storage object is touched.
 if(!sameSet(listed,purged))throw Error("Deletion DM media cleanup scope invalid.");
 for(const path of purged){
  await assertCurrent();
  const cut=path.lastIndexOf("/");
  const folder=path.slice(0,cut),file=path.slice(cut+1);
  const before=await admin.storage.from(DM_MEDIA_BUCKET).list(folder,{limit:100});
  if(before.error)throw Error("Deletion DM media cleanup proof unavailable.");
  if((before.data??[]).some(entry=>entry.name===file)){
   const removed=await admin.storage.from(DM_MEDIA_BUCKET).remove([path]);
   if(removed.error)throw Error("Deletion DM media cleanup proof unavailable.");
   await assertCurrent();
   const after=await admin.storage.from(DM_MEDIA_BUCKET).list(folder,{limit:100});
   if(after.error||(after.data??[]).some(entry=>entry.name===file))
    throw Error("Deletion DM media cleanup proof unavailable.");
  }
 }
 const confirmation=await rpc("confirm");
 if(!confirmation||typeof confirmation!=="object"||Array.isArray(confirmation)||
    (confirmation as Record<string,unknown>).confirmed!==true||
    !sameSet(parsePaths((confirmation as Record<string,unknown>).paths),purged))
  throw Error("Deletion DM media cleanup proof unavailable.");
 return {confirmed:true as const,receipt:"approved_dm_media_absent"};
}
