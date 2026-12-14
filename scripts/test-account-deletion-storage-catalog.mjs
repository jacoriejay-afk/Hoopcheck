import test from "node:test";
import assert from "node:assert/strict";
import {createDeletionStorageCatalog} from "../lib/server/account-deletion-storage-catalog.ts";
const requestId="11111111-1111-4111-8111-111111111111", ownerId="22222222-2222-4222-8222-222222222222";
const lease={requestId,ownerId,fence:"33333333-3333-4333-8333-333333333333",policyVersion:"fixture",completed:[]};
function catalogWith(result) {
 const calls=[];
 return {calls,catalog:createDeletionStorageCatalog({rpc:(name,args)=>{
   calls.push([name,args]);return {abortSignal: async signal=>{assert.equal(signal.aborted,false);return result;}};
 }})};
}
test("Storage plan is limited to the currently leased owner and review revision",async()=>{
 const good={requestId,ownerId,policyVersion:lease.policyVersion,objects:[]};
 const data=catalogWith({data:good});
 assert.deepEqual(await data.catalog.storagePlan(lease),good);
 assert.deepEqual(data.calls,[["read_approved_deletion_storage",{p_request:requestId,p_owner:ownerId,p_fence:lease.fence,p_action:"plan",p_bucket:null,p_path:null}]]);
 for(const bad of [null,{}, {...good,ownerId:requestId},{...good,policyVersion:"other"}])
  await assert.rejects(catalogWith({data:bad}).catalog.storagePlan(lease),/not confirmed/);
});
test("object and absence reads fail closed on scope changes and backend errors",async()=>{
 const object={id:requestId,ownerId,bucket:"feed-images",path:"approved.png",version:"v1"};
 const correct=catalogWith({data:object});
 assert.deepEqual(await correct.catalog.readObject(lease,object.bucket,object.path),object);
 await assert.rejects(correct.catalog.readObject(lease,object.bucket,"replacement.png"),/not confirmed/);
 await assert.rejects(catalogWith({error:true,data:null}).catalog.readObject(lease,object.bucket,object.path),/not confirmed/);
 assert.equal(await catalogWith({data:null}).catalog.readObject(lease,object.bucket,object.path),null);
 await assert.rejects(catalogWith({data:{absent:false}}).catalog.assertNoRemainingMedia(lease),/not confirmed/);
 const proof={requestId,ownerId,policyVersion:lease.policyVersion,action:"absent",absent:true};
 await catalogWith({data:proof}).catalog.assertNoRemainingMedia(lease);
 await assert.rejects(catalogWith({data:proof}).catalog.assertFinalStorageAbsence(lease),/not confirmed/);
 await assert.rejects(catalogWith({data:{...proof,action:"final_absent",ownerId:requestId}}).catalog.assertFinalStorageAbsence(lease),/not confirmed/);
 const final=catalogWith({data:{...proof,action:"final_absent"}});
 await final.catalog.assertFinalStorageAbsence(lease);
 assert.equal(final.calls[0][1].p_action,"final_absent");
});
