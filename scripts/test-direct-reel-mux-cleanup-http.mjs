import assert from "node:assert/strict";
import test from "node:test";
import { cleanupIsolatedDirectReelMuxHttp as cleanup, verifyIsolatedDirectMuxIdentity } from "../lib/hoopreels/direct-reel-mux-cleanup-http.mjs";

const reel="11111111-1111-1111-1111-111111111111", rid="rjob_abcdef", aid="asset1234", uid="upload123", pid="playback1";
const env="fixture-test-environment";
const verifyPath="/system/v1/whoami", inventory="/robots/v1/jobs?asset_id="+aid+"&limit=25&page=";
const lease={reel_id:reel,owner_id:reel,draft_id:reel,fence:reel,cleanup_fence:reel,source_kind:"direct_draft",
 withdrawn:true,no_new_work:true,excluded_from_catalog:true,state:"moderation_submitted",
 test_asset:true,project_binding:env,upload_id:uid,asset_id:aid,playback_id:pid,moderation_id:rid};
const baseAsset={id:aid,status:"ready",passthrough:"hc-reel-direct:"+reel,test:true,playback_ids:[{id:pid,policy:"signed"}]};
const upload={id:uid,status:"asset_created",asset_id:aid,new_asset_settings:{passthrough:baseAsset.passthrough,test:true,playback_policies:["signed"]}};
const job={id:rid,workflow:"moderate",status:"completed",parameters:{asset_id:aid,on_flagged:{action:"delete_playback_ids"}}};
const identity={organization_name:"HoopCheck",environment_name:"HoopCheck Test",environment_type:"development",environment_id:env,permissions:["video:read","video:write"]};
const absent={error:{type:"not_found",messages:["Asset not found"]}};
const held={state:"held_requires_reconciliation"};
function fixture(options={}) {
 const calls=[], confirmations=[];
 let deleted=false, cancelled=false;
 return {calls,confirmations, run:()=>cleanup({reelId:reel,authorizedEnvironmentId:env,authorization:"Basic AAAA",
   db:{withdrawalFenceV1:true,claim:async()=>({...lease,...options.lease}),verify:async()=>!options.rejectFence,confirm:async(j,p)=>{confirmations.push(p);return true;}},
   request:async(url,opts)=>{
     const path=url.replace("https://api.mux.com","");
     calls.push(opts.method+" "+path);
     assert.equal(opts.redirect,"error");
     assert.ok(opts.signal);
     const response=(obj,status=200)=>{
      const r=new Response(obj===null?null:JSON.stringify(obj),{status,headers:{"content-type":"application/json"}});
      Object.defineProperty(r,"url",{value:url});
      return r;
     };
     if (path===verifyPath) return response({data:{...identity,...options.identity}});
     if (path==="/video/v1/uploads/"+uid) return response({data:options.upload??upload});
     if (path==="/video/v1/uploads/"+uid+"/cancel") return response({data:options.cancelUpload});
     if (path==="/robots/v1/jobs/moderate/"+rid) return response({data:{...job,status:options.active&&!cancelled?"processing":"completed"}});
     if (path==="/robots/v1/jobs/"+rid+"/cancel"){cancelled=true;return response({data:{...job,status:"cancelled"}});}
     if (path.startsWith(inventory)) return response({data:options.pages?.[path.at(-1)]??(path.endsWith("1")?[job]:[])});
     if (path==="/video/v1/assets/"+aid) {
      if (opts.method==="DELETE") {deleted=true;return response(null,options.deleteStatus??204);}
      if (options.tooLarge) return response({data:"x".repeat(300000)});
      if (deleted||options.initial404) return response(options.absence??absent,404);
      return response({data:{...baseAsset,...options.asset}});
     }
     throw Error("unexpected endpoint");
   }})};
}
const requests = f => f.calls.filter(c=>!c.startsWith("GET"));
test("exact test asset requires complete inventory, a 204 and separate structured absence",async()=>{
 const f=fixture();
 const r=await f.run();
 assert.equal(r.state,"provider_cleanup_confirmed");
 assert.deepEqual(requests(f),["DELETE /video/v1/assets/"+aid]);
 assert.ok(f.calls.includes("GET "+inventory+"2"));
 assert.equal(f.calls.at(-1),"GET /video/v1/assets/"+aid);
 assert.equal(r.moderation,"terminal_retained_by_mux");
});
test("wrong production, wrong environment or no permission denies before any media operation",async()=>{
 for (const i of [{environment_type:"production"},{environment_id:"other"},{permissions:["video:read"]}]) {
  const f=fixture({identity:i});
  assert.deepEqual(await f.run(),held);
  assert.deepEqual(f.calls,["GET "+verifyPath]);
 }
});
test("non-test lease or lost fence never makes a provider media request",async()=>{
 for (const options of [{lease:{test_asset:false}},{lease:{project_binding:env.toUpperCase()}},{lease:{project_binding:undefined}},{rejectFence:true}]) {
  const f=fixture(options);assert.deepEqual(await f.run(),held); assert.deepEqual(f.calls,["GET "+verifyPath]);
 }
});
test("unowned, public, preparing, or oversized response never permits deletion",async()=>{
 for (const p of [{asset:{test:false}},{asset:{passthrough:"legacy"}},{asset:{status:"preparing"}},
                  {asset:{playback_ids:[{id:pid,policy:"public"}]}},{tooLarge:true}]) {
  const f=fixture(p); assert.deepEqual(await f.run(),held);assert.deepEqual(requests(f),[]);
 }
});
test("structured missing asset without an exact same-run delete and generic 404 never confirm",async()=>{
 for (const x of [{initial404:true},{absence:{}},{absence:{error:{type:"different",messages:["Not found"]}}},{deleteStatus:404}]) {
  const f=fixture(x); assert.deepEqual(await f.run(),held);assert.equal(f.confirmations.length,0);
 }
});
test("unexpected, duplicated, or unterminated asset-scoped jobs hold the asset",async()=>{
 for (const pages of [{2:[{...job,id:"rjob_another",status:"pending"}]}, {2:[job]},
                       {2:[{...job,id:"rjob_a222"}],3:[{...job,id:"rjob_a333"}],4:[{...job,id:"rjob_a444"}]}]) {
  const f=fixture({pages}); assert.deepEqual(await f.run(),held);assert.deepEqual(requests(f),[]);
 }
});
test("pending Robot job is cancelled at the exact v1 route and rechecked before asset delete",async()=>{
 const f=fixture({active:true}); assert.equal((await f.run()).state,"provider_cleanup_confirmed");
 assert.deepEqual(requests(f),["POST /robots/v1/jobs/"+rid+"/cancel","DELETE /video/v1/assets/"+aid]);
 assert.equal(f.calls.filter(x=>x==="GET /robots/v1/jobs/moderate/"+rid).length,2);
});

test("read-only identity export returns only the exact verified ID",async()=>{
 const r=await verifyIsolatedDirectMuxIdentity({authorizedEnvironmentId:env,authorization:"Basic AAAA",request:async(url,opts)=>{
  assert.equal(url,"https://api.mux.com"+verifyPath);
  assert.equal(opts.method,"GET");
  const res=new Response(JSON.stringify({data:identity}),{headers:{"content-type":"application/json"}});
  Object.defineProperty(res,"url",{value:url});
  return res;
 }});
 assert.equal(r,env);
});
