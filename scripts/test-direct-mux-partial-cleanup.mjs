import {test} from "node:test";
import a from "node:assert/strict";
import {cleanupPartialDirectMux as run} from "../lib/hoopreels/direct-mux-partial-cleanup.mjs";
const reel="11111111-1111-4111-8111-111111111111",owner="22222222-2222-4222-8222-222222222222",
 draft="33333333-3333-4333-8333-333333333333",fence="44444444-4444-4444-8444-444444444444";
const env="test-only",u="upload0001",asset="asset00001",tag="hc-reel-direct:"+reel;
const held={state:"held_requires_reconciliation"},done={state:"provider_cleanup_confirmed"};
function sample(state="transferring"){
 let finished=0,writes=0,gone=false;
 const permits=new Set(), upload={id:u,status:state==="creating"?"waiting":"asset_created",
 asset_id:state==="creating"?null:asset,new_asset_settings:{passthrough:tag,test:true,playback_policies:["signed"]}};
 const video={id:asset,upload_id:u,passthrough:tag,test:true,status:"ready",playback_ids:[]};
 const lease={reel_id:reel,owner_id:owner,draft_id:draft,fence,project_binding:env,test_asset:true,
 source_kind:"direct_draft",withdrawn:true,no_new_work:true,excluded_from_catalog:true,operator_quiescent:true,
 state,upload_id:state==="creating"?null:u,asset_id:null,playback_id:null,moderation_id:null};
 const db={partialReadV1:true,partialCleanupV1:true,verify:async()=>true,async reserve(_,action,p){
  if(permits.has(action))return null;permits.add(action);return {action,target:p.assetId??p.uploadId};
 },verifyPermit:async()=>true,finish:async()=>{finished++;return true;}};
 const mux={readOnlyV1:true,isolatedCleanupV1:true,projectBinding:env,
  listTestUploads:async()=>({complete:true,environment:env,matches:[{id:u,passthrough:tag,test:true}]}),
  getUpload:async key=>{a.equal(key,u);return upload;},
  getAsset:async key=>{a.equal(key,asset);return gone?{id:asset,state:"absent_confirmed"}:video;},
  listAllAssetJobs:async key=>({complete:true,asset_id:key,jobs:[]}),
  async cancelUpload(key){a.equal(key,u);writes++;upload.status="cancelled";return {id:u};},
  async deleteAsset(key){a.equal(key,asset);writes++;gone=true;return {id:asset,state:"delete_acknowledged"};}
 };
 return {input:{binding:{reel,environment:env},lease,db,mux},upload,video,db,mux,count:()=>[writes,finished]};
}
test("PUT accepted, response lost: exact linked test asset is deleted once and absence checked",async()=>{
 const x=sample();
 a.deepEqual(await run(x.input),done);
 a.deepEqual(await run(x.input),held);
 a.deepEqual(x.count(),[1,1]);
});
test("create accepted, response lost: cancel the sole exact upload, do not upload",async()=>{
 const x=sample("creating");
 a.deepEqual(await run(x.input),{state:"readback_pending"});
 a.deepEqual(await run(x.input),done);
 a.deepEqual(x.count(),[1,1]);
});
test("interrupted delete: never replay or claim success on an uncorrelated 404",async()=>{
 const x=sample(),del=x.mux.deleteAsset;
 x.mux.deleteAsset=async id=>{await del(id);throw Error("lost reply");};
 a.deepEqual(await run(x.input),held);
 a.deepEqual(await run(x.input),held);
 a.deepEqual(x.count(),[1,0]);
});
test("worker race: one permit and no second provider write",async()=>{
 const x=sample(), res=await Promise.all([run(x.input),run(x.input)]);
 a.equal(res.filter(r=>r.state===done.state).length,1);
 a.deepEqual(x.count(),[1,1]);
});
test("unrelated asset and stale DB permit never delete",async()=>{
 for(const poison of [x=>x.video.upload_id="upload9999",x=>x.db.verifyPermit=async()=>false,
  x=>x.mux.projectBinding="another-test",x=>x.mux.listAllAssetJobs=async()=>({complete:false,asset_id:asset,jobs:[]})]){
  const x=sample();poison(x);a.deepEqual(await run(x.input),held);a.deepEqual(x.count(),[0,0]);
 }
});
test("lost DELETE reply closes by durable witness and two readbacks without a second delete",async()=>{
 const x=sample();
 let witness=null;
 const reserve=x.db.reserve,del=x.mux.deleteAsset;
 x.db.reserve=async(...args)=>{const p=await reserve(...args);if(p)witness=args[2];return p;};
 x.mux.deleteAsset=async id=>{await del(id);throw Error("response lost after acceptance");};
 a.deepEqual(await run(x.input),held);
 x.db.witness=async()=>witness;
 x.db.confirmPriorAbsence=async(_,plan)=>{a.deepEqual(plan,witness);return true;};
 x.mux.observePriorAssetAbsence=x.mux.getAsset;
 a.deepEqual(await run(x.input),done);a.deepEqual(x.count(),[1,0]);
});
test("prior DELETE with generic or false absence, changed upload, or another job is held",async()=>{
 for(const change of [x=>x.mux.observePriorAssetAbsence=async()=>null,
  x=>x.upload.asset_id="asset99999",x=>x.db.witness=async()=>null,
  x=>x.mux.listAllAssetJobs=async()=>({asset_id:asset,complete:true,jobs:[{id:"rjob_0009",workflow:"moderate",status:"pending"}]})]){
  const x=sample(),reserve=x.db.reserve,del=x.mux.deleteAsset;
  let seen=null;
  x.db.reserve=async(...args)=>{const p=await reserve(...args);if(p)seen=args[2];return p;};
  x.mux.deleteAsset=async id=>{await del(id);throw Error("lost");};
  a.deepEqual(await run(x.input),held);
  x.db.witness=async()=>seen;
  x.db.confirmPriorAbsence=async()=>{a.fail("can't confirm false absence");};
  x.mux.observePriorAssetAbsence=x.mux.getAsset;
  change(x);a.deepEqual(await run(x.input),held);a.deepEqual(x.count(),[1,0]);
 }
});
