import test from "node:test";
import assert from "node:assert/strict";
import {cleanupWithdrawnDirectReelMux} from "../lib/hoopreels/direct-reel-mux-withdrawal.mjs";
const key=c=>c+"0000000-0000-0000-0000-000000000000";
const reel=key("a"),owner=key("b"),draft=key("c"),fence=key("d"),clean=key("e");
const upload="upload_A1",asset="asset_B22",job="rjob_C333",playback="playback_D4";
const lease={source_kind:"direct_draft",reel_id:reel,owner_id:owner,draft_id:draft,fence,cleanup_fence:clean,
 withdrawn:true,no_new_work:true,excluded_from_catalog:true,test_asset:false,state:"moderation_submitted",
 upload_id:upload,asset_id:asset,moderation_id:job,playback_id:playback};
const bind="hc-reel-direct:"+reel;
const uploadRow={id:upload,new_asset_settings:{passthrough:bind,playback_policies:["signed"],test:false},status:"asset_created",asset_id:asset};
const jobRow={id:job,workflow:"moderate",status:"processing",parameters:{asset_id:asset,on_flagged:{action:"delete_playback_ids"}}};
const done={...jobRow,status:"cancelled"};
const assetRow={id:asset,passthrough:bind,test:false,status:"ready",playback_ids:[{id:playback,policy:"signed"}]};
const gone={id:asset,state:"absent_confirmed"};
const inv={asset_id:asset,complete:true,jobs:[done]};
function fixture({row=lease,uploadRows=[uploadRow],robot=[jobRow,done],inventory=inv,assetRows=[assetRow,gone],verify=true,write={}}={}){
 const calls=[];
 const f=(op,impl)=>(...args)=>{calls.push([op,...args]);return impl(...args);};
 const db={withdrawalFenceV1:true,claim:f("claim",()=>row),verify:f("verify",()=>typeof verify==="function"?verify(calls):verify),confirm:f("confirm",()=>true)};
 const mux={exactIdentityV1:true,getUpload:f("upload",()=>uploadRows.shift()),cancelUpload:f("cancelUpload",()=>write.cancelUpload),
  getModeration:f("moderation",()=>robot.shift()),cancelJob:f("cancelJob",()=>write.cancelJob??done),listAllAssetJobs:f("inventory",()=>inventory),
  getAsset:f("asset",()=>assetRows.shift()),deleteAsset:f("delete",()=>write.delete??{id:asset,state:"delete_acknowledged"})};
 return {run:()=>cleanupWithdrawnDirectReelMux({reelId:reel,db,mux}),ops:()=>calls.map(x=>x[0]),calls};
}
test("the exact Robot job is cancelled and proved terminal before exact asset deletion and absence",async()=>{
 const f=fixture();
 assert.deepEqual(await f.run(),{state:"provider_cleanup_confirmed",upload:"asset_created",asset:"absent_confirmed",moderation:"terminal_retained_by_mux",moderation_status:"cancelled"});
 assert.deepEqual(f.ops().filter(x=>x!=="verify"),["claim","upload","moderation","cancelJob","moderation","inventory","asset","delete","asset","confirm"]);
 assert.deepEqual(f.calls.find(x=>x[0]==="cancelJob"),["cancelJob",job]);assert.deepEqual(f.calls.find(x=>x[0]==="delete"),["delete",asset]);
});
test("direct waiting upload cancellation rechecks status with no asset and never touches legacy media",async()=>{
 const waiting={...uploadRow,status:"waiting",asset_id:null},cancelled={...waiting,status:"cancelled"};
 const row={...lease,state:"issued",asset_id:null,playback_id:null,moderation_id:null};
 const f=fixture({row,uploadRows:[waiting,cancelled],write:{cancelUpload:cancelled}});
 assert.equal((await f.run()).upload,"cancelled");
 assert.deepEqual(f.ops().filter(x=>x!=="verify"),["claim","upload","cancelUpload","upload","confirm"]);
 const race=fixture({row,uploadRows:[waiting,uploadRow],write:{cancelUpload:cancelled}});
 assert.equal((await race.run()).state,"held_requires_reconciliation");
 assert.equal(race.ops().includes("delete"),false);assert.equal(race.ops().includes("confirm"),false);
});
test("unbound state, catalog exposure, old prefixes and cross-asset moderation never reach destructive calls",async()=>{
 for(const f of [fixture({row:{...lease,state:"moderation_creating"}}),fixture({row:{...lease,excluded_from_catalog:false}}),
   fixture({uploadRows:[{...uploadRow,new_asset_settings:{...uploadRow.new_asset_settings,passthrough:"hc-reel:"+reel}}]}),
   fixture({robot:[{...jobRow,parameters:{...jobRow.parameters,asset_id:"someoneElse"}}]})]){
  assert.equal((await f.run()).state,"held_requires_reconciliation");
  assert.ok(!f.ops().some(i=>["cancelJob","cancelUpload","delete","confirm"].includes(i)));
 }
});
test("missing or processing jobs and non-complete inventories block deletion",async()=>{
 for(const f of [fixture({robot:[null]}),fixture({robot:[jobRow,jobRow]}),fixture({robot:[done],inventory:{...inv,complete:false}}),
   fixture({robot:[done],inventory:{...inv,jobs:[done,{...jobRow,id:"rjob_other"}]}})]){
  assert.equal((await f.run()).state,"held_requires_reconciliation");
  assert.ok(!f.ops().includes("delete"));
 }
});
test("lost fence, replacement asset or unverified eventual absence never become success",async()=>{
 const stopped=fixture({robot:[done],verify:calls=>!calls.some(c=>c[0]==="asset")});
 const replaced=fixture({robot:[done],assetRows:[{...assetRow,playback_ids:[{id:"otherPlayback",policy:"public"}]}]});
 const stillThere=fixture({robot:[done],assetRows:[assetRow,assetRow]});
 for(const f of [stopped,replaced,stillThere]){
  assert.equal((await f.run()).state,"held_requires_reconciliation");assert.ok(!f.ops().includes("confirm"));
 }
 assert.ok(!stopped.ops().includes("delete"));assert.ok(!replaced.ops().includes("delete"));
});
test("replays verify exact prior absence without delete and do not assert Robot erasure",async()=>{
 const f=fixture({robot:[done],assetRows:[gone]});
 assert.equal((await f.run()).moderation,"terminal_retained_by_mux");
 assert.ok(!f.ops().includes("delete"));
});
