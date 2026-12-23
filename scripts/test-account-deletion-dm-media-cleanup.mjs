import assert from "node:assert/strict";
import test from "node:test";
import {removeApprovedDeletionDmMedia} from "../lib/server/account-deletion-dm-media-cleanup.ts";
const id=(n)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const lease={requestId:id(1),ownerId:id(2),fence:id(3),policyVersion:"fixture-v1",completed:[]};
const path=(att,file)=>`${id(10)}/${id(2)}/${att}/${file}`;
const P1=path(id(11),"photo.jpg"),P2=path(id(11),"photo-2048.jpg"),P3=path(id(12),"voice.m4a");
const fixture=(authored=[P1,P2,P3])=>{
 const attachments=new Set(authored),objects=new Set(authored),calls=[],storageCalls=[];
 let ledger=null,providerCalls=0,mismatch=false,failPurge=false,silentKeep=false,failRemove=false;
 const ok=data=>({data,error:null}),deny=()=>({data:null,error:{code:"42501"}});
 return {
  attachments,objects,calls,storageCalls,
  providerCalls:()=>providerCalls,
  setMismatch:()=>{mismatch=true;},setFailPurge:()=>{failPurge=true;},
  setSilentKeep:()=>{silentKeep=true;},setFailRemove:()=>{failRemove=true;},
  admin:{
   rpc:async(name,args)=>{
    assert.equal(name,"deletion_dm_media_cleanup_bridge");
    assert.equal(args.p_request,lease.requestId);assert.equal(args.p_owner,lease.ownerId);
    assert.equal(args.p_fence,lease.fence);assert.equal(args.p_policy,lease.policyVersion);
    calls.push(args.p_action);
    if(args.p_action==="list")return ok([...new Set([...(ledger??[]),...attachments])].sort());
    if(args.p_action==="purge"){
     if(failPurge)return deny();
     if(ledger)return ok([...ledger].sort());
     providerCalls++;
     const purged=[...attachments].sort();
     attachments.clear();
     ledger=mismatch?[...purged,path(id(13),"extra.jpg")]:purged;
     return ok([...ledger].sort());
    }
    assert.equal(args.p_action,"confirm");
    if(attachments.size||[...(ledger??[])].some(p=>objects.has(p)))return deny();
    return ok({confirmed:true,paths:[...(ledger??[])].sort()});
   },
   storage:{from:(bucket)=>{
    assert.equal(bucket,"hoop-dm-media");
    return {
     list:async(folder)=>{
      storageCalls.push("list:"+folder);
      return {data:[...objects].filter(p=>p.startsWith(folder+"/")&&!p.slice(folder.length+1).includes("/"))
       .map(p=>({name:p.slice(folder.length+1)})),error:null};
     },
     remove:async(paths)=>{
      storageCalls.push("remove:"+paths[0]);
      if(failRemove)return {data:null,error:{message:"storage unavailable"}};
      if(!silentKeep)for(const p of paths)objects.delete(p);
      return {data:[],error:null};
     },
    };
   }},
  },
 };
};
test("exact purge receipt drives storage deletion and earns the absence receipt",async()=>{
 const f=fixture();
 assert.deepEqual(await removeApprovedDeletionDmMedia(f.admin,lease,async()=>{}),{confirmed:true,receipt:"approved_dm_media_absent"});
 assert.deepEqual(f.calls,["list","purge","confirm"]);
 assert.equal(f.providerCalls(),1);
 assert.equal(f.objects.size,0);assert.equal(f.attachments.size,0);
});
test("re-entry is idempotent: the provider purges once and the same receipt is re-earned",async()=>{
 const f=fixture();
 await removeApprovedDeletionDmMedia(f.admin,lease,async()=>{});
 assert.deepEqual(await removeApprovedDeletionDmMedia(f.admin,lease,async()=>{}),{confirmed:true,receipt:"approved_dm_media_absent"});
 assert.equal(f.providerCalls(),1);
 assert.deepEqual(f.calls,["list","purge","confirm","list","purge","confirm"]);
});
test("an account with no DM media confirms with an empty set and no storage work",async()=>{
 const f=fixture([]);
 assert.deepEqual(await removeApprovedDeletionDmMedia(f.admin,lease,async()=>{}),{confirmed:true,receipt:"approved_dm_media_absent"});
 assert.deepEqual(f.calls,["list","purge","confirm"]);
 assert.equal(f.storageCalls.length,0);
});
test("a purge receipt that differs from the listed scope touches no storage object",async()=>{
 const f=fixture();f.setMismatch();
 await assert.rejects(removeApprovedDeletionDmMedia(f.admin,lease,async()=>{}),/scope invalid/);
 assert.equal(f.storageCalls.length,0);
 assert.ok(!f.calls.includes("confirm"));
});
test("a bridge refusal on purge holds the run before any storage deletion",async()=>{
 const f=fixture();f.setFailPurge();
 await assert.rejects(removeApprovedDeletionDmMedia(f.admin,lease,async()=>{}),/proof unavailable/);
 assert.equal(f.storageCalls.length,0);
 assert.equal(f.objects.size,3);
});
test("a storage deletion failure holds the run and never confirms",async()=>{
 const f=fixture();f.setFailRemove();
 await assert.rejects(removeApprovedDeletionDmMedia(f.admin,lease,async()=>{}),/proof unavailable/);
 assert.ok(!f.calls.includes("confirm"));
});
test("an object that survives deletion fails confirmation instead of earning the receipt",async()=>{
 const f=fixture();f.setSilentKeep();
 await assert.rejects(removeApprovedDeletionDmMedia(f.admin,lease,async()=>{}),/proof unavailable/);
 assert.ok(!f.calls.includes("confirm")||f.objects.size>0);
});
test("foreign or malformed listed paths never reach the purge",async()=>{
 for(const bad of [[`${id(10)}/${id(9)}/${id(11)}/photo.jpg`],["not-a-path"],[`${id(10)}/${id(2)}/${id(11)}/../photo.jpg`],[P1,P1],[null]]){
  const f=fixture();
  const original=f.admin.rpc;
  f.admin.rpc=async(name,args)=>args.p_action==="list"?{data:bad,error:null}:original(name,args);
  await assert.rejects(removeApprovedDeletionDmMedia(f.admin,lease,async()=>{}),/scope invalid/);
  assert.ok(!f.calls.includes("purge"));
 }
});
