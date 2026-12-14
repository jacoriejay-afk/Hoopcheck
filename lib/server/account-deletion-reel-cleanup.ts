import type {SupabaseClient} from "@supabase/supabase-js";
import {runReelCleanup,type ReelCleanupProvider} from "../hoopreels/provider-cleanup.mjs";
import type {DeletionLease} from "./account-deletion-orchestrator.ts";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function removeApprovedDeletionReels(
 admin:Pick<SupabaseClient,"rpc">,lease:DeletionLease,provider:ReelCleanupProvider,assertCurrent:()=>Promise<void>
) {
 const bindings=Object.freeze({p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence,p_policy:lease.policyVersion});
 if(!uuid.test(bindings.p_request)||!uuid.test(bindings.p_owner)||!uuid.test(bindings.p_fence)||!bindings.p_policy||bindings.p_policy.length>100)
  throw Error("Deletion Reel cleanup scope invalid.");
 async function rpc(action:"list"|"claim"|"confirm",post?:string,fence?:string){
  await assertCurrent();
  const result=await admin.rpc("deletion_reel_cleanup_bridge",{...bindings,p_action:action,p_post:post??null,p_cleanup_fence:fence??null});
  if(result.error)throw Error("Deletion Reel cleanup proof unavailable.");
  await assertCurrent();
  return {data:result.data as unknown,error:null};
 }
 const readPosts=async()=>{
  const {data}=await rpc("list");
  if(!Array.isArray(data)||data.length>5||!data.every((id):id is string=>typeof id==="string"&&uuid.test(id))||
     new Set(data.map(id=>id.toLowerCase())).size!==data.length)
   throw Error("Deletion Reel cleanup scope invalid.");
  return [...data];
 };
 for(const postId of await readPosts()){
  const guardPost=async()=>{
   if(!(await readPosts()).includes(postId))throw Error("Deletion Reel cleanup ownership or approval changed.");
  };
  const result=await runReelCleanup({postId,provider,assertCurrent:guardPost,client:{
   rpc:async(name,args)=>{
    if(args.p_post!==postId)throw Error("Deletion Reel cleanup scope changed.");
    if(name==="claim_reel_provider_cleanup")return rpc("claim",postId);
    if(name==="confirm_reel_provider_cleanup"&&typeof args.p_fence==="string"&&uuid.test(args.p_fence))
     return rpc("confirm",postId,args.p_fence);
    throw Error("Unexpected deletion Reel cleanup operation.");
   },
  }});
  if(result!=="confirmed")throw Error("Deletion Reel cleanup needs manual reconciliation.");
 }
 if((await readPosts()).length)throw Error("Deletion Reel provider media remain.");
 return {confirmed:true as const,receipt:"approved_reel_provider_media_absent"};
}
