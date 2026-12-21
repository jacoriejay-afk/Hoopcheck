
import {test} from "node:test";
import a from "node:assert/strict";
import {partialPlan} from "../lib/hoopreels/direct-mux-partial-plan.mjs";
const hold=()=>({state:"held_requires_reconciliation"});
const reel="11111111-1111-4111-8111-111111111111",owner="22222222-2222-4222-8222-222222222222",draft="33333333-3333-4333-8333-333333333333",fence="44444444-4444-4444-8444-444444444444",cleanup="55555555-5555-4555-8555-555555555555";
const environment="test-env-1",uploadId="upload0001",assetId="asset00001",playbackId="playback0001",jobId="rjob_0001",ref="hc-reel-direct:"+reel;
function fixture(state="transferred"){
 const calls=[],assets=state==="moderation_creating",creating=state==="creating";
 const lease={reel_id:reel,owner_id:owner,draft_id:draft,fence,project_binding:environment,
  state,test_asset:true,source_kind:"direct_draft",withdrawn:true,no_new_work:true,excluded_from_catalog:true,operator_quiescent:true,
  upload_id:creating?null:uploadId,asset_id:assets?assetId:null,playback_id:assets?playbackId:null,moderation_id:null};
 const uploads={environment,complete:true,matches:[{id:uploadId,passthrough:ref,test:true}]};
 const upload={id:uploadId,status:creating?"waiting":"asset_created",asset_id:creating?null:assetId,
  new_asset_settings:{test:true,passthrough:ref,playback_policies:["signed"]}};
 const asset={id:assetId,test:true,passthrough:ref,status:"ready",upload_id:uploadId,playback_ids:[{id:playbackId,policy:"signed"}]};
 const job={id:jobId,workflow:"moderate",status:"completed",parameters:{asset_id:assetId,sampling_interval:5,max_samples:3,include_transcript:true,thresholds:{sexual:0.3,violence:0.4},on_flagged:{action:"delete_playback_ids"}}};
 const inventory={asset_id:assetId,complete:true,jobs:assets?[{id:jobId,workflow:"moderate",status:"completed"}]:[]};
 let checks=0;
 const op=(name,input,arg,max)=>{if(arg!==input)throw Error("wrong selector");calls.push(name);if(max)throw Error("bad call");};
 const input={lease,binding:{reel,environment},db:{partialReadV1:true,verify:async l=>Object.isFrozen(l)&&++checks>0},
 mux:{readOnlyV1:true,projectBinding:environment,listTestUploads:async key=>{op("GET test uploads",ref,key);return uploads;},
  getUpload:async key=>{op("GET upload",uploadId,key);return upload;},
  getAsset:async key=>{op("GET asset",assetId,key);return asset;},
  listAllAssetJobs:async key=>{op("GET asset jobs",assetId,key);return inventory;},
  getModeration:async key=>{op("GET job",jobId,key);return job;},
  cancelUpload:()=>{throw Error("no mutations")},deleteAsset:()=>{throw Error("no mutations")},create:()=>{throw Error("forbidden replay")},transfer:()=>{throw Error("forbidden replay")},moderate:()=>{throw Error("forbidden replay")}}};
 return {input,uploads,upload,asset,inventory,job,calls,run:()=>partialPlan(input)};
}
test("lost create ack: discover unique stable exact ownership, with no write or replay",async()=>{
 const f=fixture("creating");
 a.deepEqual(await f.run(),{state:"cancel_exact_upload_then_recheck",uploadId,status:"waiting"});
 a.deepEqual(f.calls,["GET test uploads","GET test uploads","GET upload"]);
});
test("lost create: empty, duplicate, truncated and cross-Test inventories never certify absence",async()=>{
 for(const mutate of [f=>f.uploads.matches=[],f=>f.uploads.matches.push({...f.uploads.matches[0]}),
   f=>f.uploads.complete=false,f=>f.uploads.environment="another-test",f=>f.uploads.matches[0].passthrough="hc-reel:"+reel]){
   const f=fixture("creating");mutate(f);a.deepEqual(await f.run(),hold());a.ok(!f.calls.includes("GET upload"));
 }
});
test("lost create: reject inconsistent positive reads",async()=>{
 const f=fixture("creating");let x=0;f.input.mux.listTestUploads=()=>({...f.uploads,matches:[{...f.uploads.matches[0],id:x++?"upload0002":uploadId}]});
 a.deepEqual(await f.run(),hold());
});
test("lost transfer: exact two-way upload/asset linkage and complete zero-job inventory",async()=>{
 const f=fixture("transferring");
 a.deepEqual(await f.run(),{state:"delete_exact_asset_after_recheck",uploadId,assetId,jobId:null});
 a.deepEqual(f.calls,["GET upload","GET asset","GET asset jobs"]);
});
test("transferred status never triggers another upload or moderation",async()=>{
 const f=fixture("transferred");a.equal((await f.run()).state,"delete_exact_asset_after_recheck");a.ok(!f.calls.includes("GET job"));
});
test("hold wrong reverse linkage, production assets, public IDs or incomplete job lists",async()=>{
 for(const m of [f=>f.asset.upload_id="upload0002",f=>delete f.asset.upload_id,f=>f.asset.test=false,f=>f.asset.playback_ids[0].policy="public",
  f=>f.inventory.complete=false,f=>f.inventory.asset_id="asset00002",f=>f.inventory.jobs=[{id:jobId,workflow:"moderate",status:"completed"}]]){
  const f=fixture();m(f);a.deepEqual(await f.run(),hold());
 }
});
test("lost moderation ack: require positive exact job proof before asset delete plan",async()=>{
 const f=fixture("moderation_creating");
 a.deepEqual(await f.run(),{state:"delete_exact_asset_after_recheck",uploadId,assetId,jobId,jobStatus:"completed"});
 a.deepEqual(f.calls,["GET upload","GET asset","GET asset jobs","GET job","GET asset jobs"]);
});
test("lost moderation ack: active exact job allows only an exact conditional cancellation plan",async()=>{
 const f=fixture("moderation_creating");f.job.status="processing";f.inventory.jobs[0].status="processing";
 a.deepEqual(await f.run(),{state:"cancel_exact_job_then_recheck",uploadId,assetId,jobId,jobStatus:"processing"});
});
test("lost moderation ack: zero, unexpected workflows, wrong asset, sampling or multiple jobs hold",async()=>{
 for(const m of [f=>f.inventory.jobs=[],f=>f.inventory.jobs[0].workflow="summarize",f=>f.job.parameters.asset_id="asset00002",
  f=>f.job.parameters.max_samples=4,f=>f.job.parameters.include_transcript=false,
  f=>f.inventory.jobs.push({id:"rjob_0002",workflow:"moderate",status:"pending"})]){
  const f=fixture("moderation_creating");m(f);a.deepEqual(await f.run(),hold());
 }
});
test("failed DB fence before/after GET aborts; wrong scope never reads provider",async()=>{
 const raced=fixture();let t=0;raced.input.db.verify=async()=>++t===1;
 a.deepEqual(await raced.run(),hold());a.deepEqual(raced.calls,["GET upload"]);
 for(const m of [f=>f.input.lease.operator_quiescent=false,f=>f.input.lease.excluded_from_catalog=false,f=>f.input.mux.projectBinding="prod",f=>f.input.lease.test_asset=false]){
  const f=fixture();m(f);a.deepEqual(await f.run(),hold());a.deepEqual(f.calls,[]);
 }
});
test("terminal upload read is only an observation, and unexpected 404 after linked read holds",async()=>{
 const f=fixture("transferring");f.upload.asset_id=null;f.upload.status="cancelled";
 a.deepEqual(await f.run(),{state:"verify_no_linked_asset",uploadId,status:"cancelled"});
 const g=fixture();g.input.mux.getAsset=async()=>({state:"absent_confirmed",id:assetId});
 a.deepEqual(await g.run(),hold());
});