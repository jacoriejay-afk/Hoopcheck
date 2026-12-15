import {test} from "node:test";
import assert from "node:assert/strict";
import {createReelCleanupProvider,runReelCleanup} from "../lib/hoopreels/provider-cleanup.mjs";
import {run} from "./run-reel-provider-cleanup.mjs";
const postId="11111111-1111-4111-8111-111111111111",fence="22222222-2222-4222-8222-222222222222";
const j={post_id:postId,fence,upload_id:"upload_fixture",asset_id:"asset_fixture",reason:"withdrawn"};
const env={HOOPREELS_PROVIDER_CLEANUP_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",MUX_TOKEN_ID:"fixture",MUX_TOKEN_SECRET:"fixture"};
const json=data=>Response.json({data});
const upload={id:j.upload_id,status:"asset_created",asset_id:j.asset_id,new_asset_settings:{passthrough:"hc-reel:"+postId}};
const asset={id:j.asset_id,passthrough:"hc-reel:"+postId};
test("disabled host is inert; verified asset deletion is followed by absence readback",async()=>{
 assert.equal(await run({env:{},createClient:()=>{throw Error("unexpected")}}),"held");
 const calls=[],responses=[json(upload),json(asset),new Response(null,{status:204}),new Response(null,{status:404})];
 const p=createReelCleanupProvider({env,fetcher:async(url,opts)=>{calls.push([url,opts.method]);assert.equal(opts.redirect,"error");return responses.shift();}});
 assert.equal(await p.remove(j),true);
 assert.deepEqual(calls.map(x=>x[1]),["GET","GET","DELETE","GET"]);
 assert.equal(calls[2][0],"https://api.mux.com/video/v1/assets/asset_fixture");
});
test("foreign/test/ambiguous media never receives destructive request",async()=>{
 for(const [u,a] of [[{...upload,asset_id:"foreign_asset"},asset],[upload,{...asset,test:true}],[upload,{...asset,passthrough:"foreign"}]]){
  const responses=[json(u),json(a)],calls=[];
  const p=createReelCleanupProvider({env,fetcher:async(_url,opts)=>{calls.push(opts.method);return responses.shift();}});
  await assert.rejects(p.remove(j));assert.ok(calls.every(x=>x==="GET"));
 }
});
test("waiting upload may be cancelled only after matching ownership and receipt",async()=>{
 const u={...upload,status:"waiting",asset_id:null},responses=[json(u),json({...u,status:"cancelled"}),json({...u,status:"cancelled"})],calls=[];
 const p=createReelCleanupProvider({env,fetcher:async(url,opts)=>{calls.push([url,opts.method]);return responses.shift();}});
 assert.equal(await p.remove({...j,asset_id:null}),true);
 assert.deepEqual(calls.map(x=>x[1]),["GET","PUT","GET"]);assert.match(calls[1][0],/\/cancel$/);
});
test("claim is consumed before external work; failed removal never confirms or retries",async()=>{
 for(const success of [true,false]){
  const calls=[],client={rpc:async(name,args)=>{calls.push([name,args]);return {data:name==="claim_reel_provider_cleanup"?j:true};}};
  const p={remove:async()=>{if(!success)throw Error("lost");return true;}};
  if(success)assert.equal(await runReelCleanup({client,postId,provider:p}),"confirmed");else await assert.rejects(runReelCleanup({client,postId,provider:p}));
  assert.equal(calls.length,success?2:1);if(success)assert.equal(calls[1][1].p_fence,fence);
 }
});

test("provider permission removed after the bound asset read prevents the destructive call",async()=>{
 const env={HOOPREELS_PROVIDER_CLEANUP_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",MUX_TOKEN_ID:"fixture",MUX_TOKEN_SECRET:"fixture"};
 const post_id="11111111-1111-4111-8111-111111111111",upload_id="upload_fixture",asset_id="asset_fixture";
 const methods=[];
 const p=createReelCleanupProvider({env,fetcher:async(url,{method})=>{
  methods.push(method);
  const data=url.includes("/uploads/")?{id:upload_id,status:"asset_created",asset_id,new_asset_settings:{passthrough:"hc-reel:"+post_id}}:{id:asset_id,passthrough:"hc-reel:"+post_id};
  if(url.includes("/assets/"))env.HOOPREELS_PROVIDER_CLEANUP_ENABLED="false";
  return new Response(JSON.stringify({data}),{headers:{"Content-Type":"application/json"}});
 }});
 await assert.rejects(p.remove({post_id,upload_id,asset_id}),/reconciliation/);
 assert.deepEqual(methods,["GET","GET"]);
});

test("no provider cleanup receipt is written after the scheduler loses its scope",async()=>{
 const postId="11111111-1111-4111-8111-111111111111",calls=[];
 let allowed=true;
 const client={rpc:async name=>{calls.push(name);return {data:{post_id:postId,fence:"11111111-1111-4111-8111-222222222222",upload_id:"upload_fixture",asset_id:null,reason:"withdrawn"}};}};
 await assert.rejects(runReelCleanup({client,postId,provider:{remove:async()=>{allowed=false;return true;}},assertCurrent:async()=>{if(!allowed)throw Error("scope ended");}}),/scope ended/);
 assert.deepEqual(calls,["claim_reel_provider_cleanup"]);
});


test("a lost delete receipt recovers only through the exact individually bound upload",async()=>{
 const responses=[json(upload),new Response(null,{status:404})],calls=[];
 const provider=createReelCleanupProvider({env,fetcher:async(url,options)=>{calls.push([url,options.method]);return responses.shift();}});
 assert.equal(await provider.remove(j),true);
 assert.deepEqual(calls.map(x=>x[1]),["GET","GET"]);
 const bad=createReelCleanupProvider({env,fetcher:async url=>url.includes("/uploads/")?new Response(null,{status:404}):assert.fail("unbound asset read")});
 await assert.rejects(bad.remove(j),/reconciliation/);
});

test("a cancellation response alone does not prove upload removal",async()=>{
 const u={...upload,status:"waiting",asset_id:null};
 const responses=[json(u),json({...u,status:"cancelled"}),json({...u,status:"asset_created",asset_id:j.asset_id})];
 const provider=createReelCleanupProvider({env,fetcher:async()=>responses.shift()});
 await assert.rejects(provider.remove({...j,asset_id:null}),/reconciliation/);
});

test("rotated Mux credentials stop cleanup before destructive dispatch",async()=>{
 for(const credential of ["MUX_TOKEN_ID","MUX_TOKEN_SECRET"]){
  const scope={...env},calls=[];
  const p=createReelCleanupProvider({env:scope,fetcher:async(url,{method})=>{
   calls.push(method);
   if(url.includes("/assets/"))scope[credential]="rotated";
   return json(url.includes("/uploads/")?upload:asset);
  }});
  await assert.rejects(p.remove(j),/reconciliation/);
  assert.deepEqual(calls,["GET","GET"]);
 }
});
test("rotated database credentials stop cleanup before provider dispatch or acknowledgement",async()=>{
 const origin="https://abcdefghijklmnopqrst.supabase.co",scope={...env,NEXT_PUBLIC_SUPABASE_URL:origin,HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:origin,SUPABASE_SERVICE_ROLE_KEY:"fixture-key"};
 const calls=[];
 await assert.rejects(run({env:scope,postId,createClient:()=>({rpc:async name=>{calls.push(name);scope.SUPABASE_SERVICE_ROLE_KEY="rotated";return {data:j};}}),providerFactory:()=>({remove:async()=>assert.fail("provider dispatch after credential rotation")})}),/authorization no longer current/);
 assert.deepEqual(calls,["claim_reel_provider_cleanup"]);
});
