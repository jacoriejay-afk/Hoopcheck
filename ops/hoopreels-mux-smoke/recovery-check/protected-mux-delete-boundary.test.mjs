import {test} from "node:test";
import assert from "node:assert/strict";
import {deleteExactProtectedMux as del,reconcileProtectedMuxAbsence as probe} from "./protected-mux-delete-boundary.mjs";
function f({commitLost=false,deleteLost=true,secondAbsence=true,extraJob=false}={}){
 const reel="one",asset="asset_123",upload="upload_123",job="rjob_123",playback="playback_123";
 const lease={test_asset:true,project_binding:"imgi34",source_kind:"direct_draft",withdrawn:true,no_new_work:true,
  excluded_from_catalog:true,state:"flagged",reel_id:reel,fence:"work",cleanup_fence:"close",asset_id:asset,upload_id:upload,playback_id:playback,moderation_id:job};
 const terminal={id:job,workflow:"moderate",status:"completed"};
 let w=null,n=0,gone=false,reads=0;const db={verify:async()=>true,
 prepareDeleteOnce:async(_,v)=>{if(w)return false;w={...v,witnessId:"stored"};if(commitLost)throw Error("unknown");return true;},
 readDeleteWitness:async()=>w};
 const provider={projectBinding:"imgi34",testAssetsOnly:true,
 getUpload:async()=>({id:upload,status:"asset_created",asset_id:asset,new_asset_settings:{test:true,passthrough:"hc-reel-direct:"+reel,playback_policies:["signed"]}}),
 listAllAssetJobs:async()=>({asset_id:asset,complete:true,jobs:extraJob?[terminal,terminal]:[terminal]}),
 getModeration:async()=>({...terminal,parameters:{asset_id:asset,sampling_interval:5,max_samples:3,include_transcript:true,
 thresholds:{sexual:.3,violence:.4},on_flagged:{action:"delete_playback_ids"}}}),
 getAsset:async()=>({id:asset,test:true,passthrough:"hc-reel-direct:"+reel,status:"ready",playback_ids:[]}),
 deleteAsset:async()=>{n++;gone=true;if(deleteLost)throw Error("lost DELETE reply");return {id:asset,state:"delete_acknowledged"};},
 observePriorAssetAbsence:async()=>{reads++;return gone&&(reads===1||secondAbsence)?{id:asset,state:"absent_confirmed"}:null}};
 return {lease,db,provider,n:()=>n,reads:()=>reads};
}
test("lost DELETE reply: separate exact read-only proof, never repeat DELETE",async()=>{
 const t=f();await assert.rejects(del(t));assert.equal(t.n(),1);
 const p=await probe({...t,provider:{...t.provider,deleteAsset:null}});assert.equal(p.asset,"absent_confirmed");assert.equal(t.reads(),2);
 await assert.rejects(del(t));assert.equal(t.n(),1);
});
test("unknown witness commit never enables DELETE and asset present remains held",async()=>{
 const t=f({commitLost:true});await assert.rejects(del(t));assert.equal(t.n(),0);assert.equal(await probe(t),null);
 await assert.rejects(del(t));assert.equal(t.n(),0);
});
test("inconsistent read or extra job fail closed",async()=>{
 const t=f({secondAbsence:false});await assert.rejects(del(t));assert.equal(await probe(t),null);assert.equal(t.n(),1);
 const b=f({extraJob:true});await assert.rejects(del(b));assert.equal(await probe(b),null);assert.equal(b.n(),0);
});
