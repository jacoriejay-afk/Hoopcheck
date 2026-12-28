import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {runReviewedReelUpload,advanceReviewedReelModeration,createReviewedReelProvider} from "../lib/hoopreels/reviewed-media-worker.mjs";
import {run} from "./run-reviewed-reel-worker.mjs";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const postId=id(1),bytes=Buffer.from("fixture"),sha=createHash("sha256").update(bytes).digest("hex");
const lease={state:"claimed",post_id:postId,owner_id:id(2),fence:id(3),source_id:id(4),source_reference:"hoopfeed-private-videos/"+id(2)+"/"+id(5)+".mp4",source_bytes:bytes.length,approved_sha256:sha};
const facts={state:"verified",sha256:sha,duration_ms:1000,width:720,height:1280,audio:true};
function fixture({deny=null,changed=false,lost=false,state="claimed"}={}){
 const calls=[],j={...lease,state,upload_id:"upload_fixture",asset_id:"asset_fixture",moderation_id:"moderation_fixture"};
 const client={async rpc(name,p){calls.push([name,p]);
  if(name==="claim_reviewed_reel_work")return {data:lease};
  if(name==="read_reviewed_reel_work")return {data:j};
  assert.equal(name,"advance_reviewed_reel_work");assert.equal(p.p_fence,lease.fence);
  if(p.p_next===deny||p.p_expected!==j.state)return {data:false};
  j.state=p.p_next;return {data:true};
 }};
 const provider={async create(p){calls.push(["create",p]);if(lost)throw Error("lost");return {uploadId:"upload_fixture",url:"private"};},async transfer(g,b,type){calls.push(["transfer",type]);assert.equal(g.uploadId,"upload_fixture");assert.deepEqual(b,bytes);return true;},async asset(p,u){calls.push(["asset",p,u]);return {assetId:"asset_fixture",playbackId:"playback_fixture"};},async moderate(a){calls.push(["moderate",a]);return "moderation_fixture";},async moderation(a,m){calls.push(["moderation",a,m]);return "human_review";}};
 const options={client,postId,provider,download:async()=>changed?Buffer.from("changed"):Buffer.from(bytes),inspect:async()=>facts};
 return {calls,options,j};
}
test("source digest and technical receipt precede durable provider upload and transfer claims",async()=>{
 const f=fixture();assert.equal(await runReviewedReelUpload(f.options),"transferred");
 assert.deepEqual(f.calls.map(([n,p])=>n==="advance_reviewed_reel_work"?p.p_next:n),["claim_reviewed_reel_work","creating","create","issued","transferring","transfer","transferred"]);
});
test("source changes, revoked authorization and lost provider response fail closed without replay",async()=>{
 const a=fixture({changed:true});await assert.rejects(runReviewedReelUpload(a.options));assert.equal(a.calls.length,1);
 const b=fixture({deny:"transferring"});await assert.rejects(runReviewedReelUpload(b.options));assert.ok(!b.calls.some(x=>x[0]==="transfer"));
 const c=fixture({lost:true});await assert.rejects(runReviewedReelUpload(c.options));assert.equal(c.j.state,"creating");assert.equal(c.calls.filter(x=>x[0]==="create").length,1);
});
test("moderation claims a single provider job and only produces human review, not publication",async()=>{
 const f=fixture({state:"transferred"});
 assert.equal(await advanceReviewedReelModeration(f.options),"moderation_submitted");
 assert.equal(await advanceReviewedReelModeration(f.options),"human_review");
 assert.equal(f.calls.filter(x=>x[0]==="moderate").length,1);
 assert.equal(f.j.state,"human_review");
 const b=fixture({state:"transferred",deny:"moderation_creating"});await assert.rejects(advanceReviewedReelModeration(b.options));assert.ok(!b.calls.some(x=>x[0]==="moderate"));
});
test("provider moderation requests bounded samples and deletion on flag; held host performs no call",async()=>{
 assert.equal(await run({env:{},mode:"upload",postId,createClient:()=>{throw Error("unexpected")}}),"held");
 let calls=0;
 const env={HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",MUX_TOKEN_ID:"fixture",MUX_TOKEN_SECRET:"fixture"};
 const p=createReviewedReelProvider({env,fetcher:async(url,opts)=>{
  assert.equal(opts.headers.Authorization, "Basic " + Buffer.from("fixture:fixture").toString("base64"));
  if (url === "https://api.mux.com/system/v1/whoami") {
   assert.equal(opts.method, "GET");
   assert.equal(opts.redirect, "error");
   return Response.json({data:{organization_id:"fixture-organization"}});
  }
  calls++;assert.equal(url,"https://api.mux.com/robots/v1/jobs/moderate");assert.equal(opts.method,"POST");assert.equal(opts.redirect,"error");
  const {parameters}=JSON.parse(opts.body);
  assert.equal(parameters.asset_id,"asset_fixture");assert.equal(parameters.on_flagged.action,"delete_playback_ids");assert.equal(parameters.max_samples,13);assert.equal(parameters.sampling_interval,5);assert.equal(parameters.include_transcript,true);
  return Response.json({data:{id:"moderation_fixture",workflow:"moderate",status:"pending",parameters}});
 }});
 assert.deepEqual(await p.readWhoami(), {organization_id:"fixture-organization"});
 assert.equal(await p.moderate("asset_fixture"),"moderation_fixture");assert.equal(calls,1);
 env.MUX_TOKEN_SECRET = "rotated";
 await assert.rejects(p.readWhoami());
 assert.equal(calls, 1);
});

test("mismatched moderation request receipt holds, never accepts weaker or higher-sample settings",async()=>{
 const env={HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",MUX_TOKEN_ID:"fixture",MUX_TOKEN_SECRET:"fixture"};
 for(const override of [{max_samples:14},{max_samples:1},{sampling_interval:10},{include_transcript:false}]){
  let calls=0;
  const provider=createReviewedReelProvider({env,fetcher:async(url,init)=>{
   calls++;const {parameters}=JSON.parse(init.body);return Response.json({data:{id:"moderation_fixture",workflow:"moderate",status:"pending",parameters:{...parameters,...override}}});
  }});
  await assert.rejects(provider.moderate("asset_fixture"));
  assert.equal(calls,1);
 }
});

test("explicit resume recovers local download failure with original lease and no extra claim",async()=>{
 const f=fixture();
 await assert.rejects(runReviewedReelUpload({...f.options,download:async()=>{throw Error("local download failed");}}));
 assert.equal(f.j.state,"claimed");
 assert.equal(await runReviewedReelUpload({...f.options,resume:true}),"transferred");
 assert.equal(f.calls.filter(([n])=>n==="claim_reviewed_reel_work").length,1);
 assert.equal(f.calls.filter(([n])=>n==="read_reviewed_reel_work").length,1);
 assert.equal(f.calls.filter(([n])=>n==="create").length,1);
});
test("resume never repeats a reserved provider write or bypasses durable transition",async()=>{
 for(const state of ["creating","issued","transferring","transferred","moderation_creating","moderation_submitted","human_review","flagged"]){
  const f=fixture({state});
  assert.equal(await runReviewedReelUpload({...f.options,resume:true}),"requires_reconciliation");
  assert.deepEqual(f.calls.map(([n])=>n),["read_reviewed_reel_work"]);
 }
 const f=fixture({deny:"creating"});
 await assert.rejects(runReviewedReelUpload({...f.options,resume:true}));
 assert.ok(!f.calls.some(([n])=>n==="create"));
});
test("competing pre-provider resumes authorize only one external create",async()=>{
 const f=fixture();
 const out=await Promise.allSettled([runReviewedReelUpload({...f.options,resume:true}),runReviewedReelUpload({...f.options,resume:true})]);
 assert.equal(out.filter(r=>r.status==="fulfilled").length,1);
 assert.equal(f.calls.filter(([n])=>n==="create").length,1);
 assert.equal(f.calls.filter(([n])=>n==="claim_reviewed_reel_work").length,0);
});

test("withdrawn approval after private download prevents any provider allocation",async()=>{
 const f=fixture();
 let approved=true;
 await assert.rejects(runReviewedReelUpload({...f.options,download:async()=>{approved=false;return bytes;},assertCurrent:()=>{if(!approved)throw Error("held");}}),/held/);
 assert.deepEqual(f.calls.map(([n])=>n),["claim_reviewed_reel_work"]);
});
test("approval withdrawn during provider read cannot start moderation or alter workflow",async()=>{
 const f=fixture({state:"transferred"});
 let approved=true;
 const read=f.options.provider.asset;
 await assert.rejects(advanceReviewedReelModeration({...f.options,provider:{...f.options.provider,asset:async(...args)=>{const out=await read(...args);approved=false;return out;}},assertCurrent:()=>{if(!approved)throw Error("held");}}),/held/);
 assert.deepEqual(f.calls.map(([n])=>n),["read_reviewed_reel_work","asset"]);
 assert.equal(f.j.state,"transferred");
});

test("moderation recovers a lost upload acknowledgement without replaying the provider write",async()=>{
 const f=fixture({deny:"transferred"});
 await assert.rejects(runReviewedReelUpload(f.options));
 assert.equal(f.j.state,"transferring");
 assert.equal(f.calls.filter(([n])=>n==="transfer").length,1);
 // Distinct invocation: positive asset proof records the transfer receipt but
 // no second PUT and no provider moderation POST occurs during reconciliation.
 const reconcile=fixture({state:"transferring"});
 assert.equal(await advanceReviewedReelModeration(reconcile.options),"transferred");
 assert.equal(reconcile.j.state,"transferred");
 assert.deepEqual(reconcile.calls.map(([n])=>n),["read_reviewed_reel_work","asset","advance_reviewed_reel_work"]);
 assert.equal(reconcile.calls[1][1],postId);
 assert.equal(reconcile.calls[1][2],reconcile.j.upload_id);
 assert.equal(await advanceReviewedReelModeration(reconcile.options),"moderation_submitted");
 assert.equal(reconcile.calls.filter(([n])=>n==="moderate").length,1);
 assert.ok(!reconcile.calls.some(([n])=>["create","transfer"].includes(n)));
});
test("inconclusive transfer recovery never changes durable state",async()=>{
 for(const [a,expected] of [[null,"processing"],[{assetId:"bad",playbackId:"playback_fixture"},"error"],[{assetId:"asset_fixture",playbackId:null},"error"]]){
  const f=fixture({state:"transferring"});
  const options={...f.options,provider:{...f.options.provider,asset:async()=>a}};
  if(expected==="error")await assert.rejects(advanceReviewedReelModeration(options));
  else assert.equal(await advanceReviewedReelModeration(options),expected);
  assert.equal(f.j.state,"transferring");
  assert.deepEqual(f.calls.map(([n])=>n),["read_reviewed_reel_work"]);
 }
});
test("lost authorization or a stale database fence cannot record a transfer",async()=>{
 const f=fixture({state:"transferring",deny:"transferred"});
 await assert.rejects(advanceReviewedReelModeration(f.options));
 assert.equal(f.j.state,"transferring");
 let approved=true;
 const other=fixture({state:"transferring"});
 const asset=other.options.provider.asset;
 await assert.rejects(advanceReviewedReelModeration({...other.options,provider:{...other.options.provider,asset:async(...args)=>{approved=false;return await asset(...args);}},assertCurrent:()=>{if(!approved)throw Error("held");}}),/held/);
 assert.deepEqual(other.calls.map(([n])=>n),["read_reviewed_reel_work","asset"]);
});

test("transfer recovery provider proof requires the bound non-test signed asset",async()=>{
 const env={HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",MUX_TOKEN_ID:"fixture",MUX_TOKEN_SECRET:"fixture"};
 const upload={id:"upload_fixture",status:"asset_created",asset_id:"asset_fixture",new_asset_settings:{passthrough:"hc-reel:"+postId,playback_policies:["signed"]}};
 const asset={id:"asset_fixture",passthrough:"hc-reel:"+postId,status:"ready",duration:5,playback_ids:[{id:"playback_fixture",policy:"signed"}]};
 for(const bad of [null,{passthrough:"hc-reel:"+id(9)},{id:"asset_foreign"},{test:true},{playback_ids:[{id:"playback_fixture",policy:"public"}]}]){
  const calls=[];
  const provider=createReviewedReelProvider({env,fetcher:async(url,opts)=>{
   assert.equal(opts.method,"GET");
   assert.equal(opts.redirect,"error");
   calls.push(url);
   return Response.json({data:url.includes("/uploads/")?upload:{...asset,...bad}});
  }});
  const f=fixture({state:"transferring"});
  const op=advanceReviewedReelModeration({...f.options,provider});
  if(bad){await assert.rejects(op);assert.equal(f.j.state,"transferring");}
  else {assert.equal(await op,"transferred");assert.equal(f.j.state,"transferred");}
  assert.deepEqual(calls,["https://api.mux.com/video/v1/uploads/upload_fixture","https://api.mux.com/video/v1/assets/asset_fixture"]);
 }
});


test("auto-approval uses a separate exact-ID RPC and is off by default",async()=>{
 for(const [allowAutomation,state,expected] of [[true,"machine_clean","machine_approved"],[false,"machine_clean",null],[true,"flagged","flagged"]]){
  const f=fixture({state:"moderation_submitted"});
  const calls=[];
  const client={rpc:async(name,args)=>{
   if(name==="finalize_clean_reel_scan"){calls.push(args);return {data:true};}
   return f.options.client.rpc(name,args);
  }};
  const op=advanceReviewedReelModeration({...f.options,client,allowAutomation,provider:{...f.options.provider,moderation:async()=>state}});
  if(expected===null)await assert.rejects(op);
  else assert.equal(await op,expected);
  assert.equal(calls.length,expected==="machine_approved"?1:0);
  if(calls.length)assert.deepEqual(calls[0],{p_post:f.options.postId,p_fence:lease.fence,p_asset:"asset_fixture",p_job:"moderation_fixture"});
 }
});


test("isolated auto-approval does not submit moderation when generated captions are missing",async()=>{
 const f=fixture({state:"transferred"});
 const status=await advanceReviewedReelModeration({...f.options,allowAutomation:true,provider:{...f.options.provider,async asset(post,upload,options){
  assert.equal(post,postId);assert.equal(upload,"upload_fixture");assert.equal(options.requireGeneratedCaptions,true);return null;
 }}});
 assert.equal(status,"processing");
 assert.ok(!f.calls.some(([name])=>name==="advance_reviewed_reel_work"||name==="moderate"));
});
test("isolated provider waits for the exact ready generated track, not embedded captions",async()=>{
 const env={HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",HOOPREELS_ISOLATED_AUTO_PUBLISH:"true",MUX_TOKEN_ID:"test-id",MUX_TOKEN_SECRET:"test-secret"};
 const heldCaption={id:"track_fixture",type:"text",text_type:"subtitles",text_source:"generated_vod",passthrough:"hoopcheck-isolated-reel-scan",status:"preparing"};
 for(const [tracks,ready] of [[[],false],[[{...heldCaption,status:"ready",text_source:"embedded"}],false],[[heldCaption],false],[[{...heldCaption,status:"ready"}],true]]){
  const p=createReviewedReelProvider({env,fetcher:async url=>Response.json({data:url.includes("/uploads/")?
   {id:"upload_fixture",status:"asset_created",asset_id:"asset_fixture",new_asset_settings:{passthrough:"hc-reel:"+postId,playback_policies:["signed"]}}:
   {id:"asset_fixture",status:"ready",passthrough:"hc-reel:"+postId,duration:8,playback_ids:[{id:"playback_fixture",policy:"signed"}],tracks}})});
  assert.equal(Boolean(await p.asset(postId,"upload_fixture",{requireGeneratedCaptions:true})),ready);
 }
});


test("replaced isolated project rejects stale or mismatched worker credentials before any database or provider call",async()=>{
 const ref="oibsppyngtbfaitlxlvl",origin="https://"+ref+".supabase.co",retired="vcprqpjkyubzzcjatdpx",production="ucbdceaieyenljcwlhnj";
 const key=(target,role="service_role")=>"e30."+Buffer.from(JSON.stringify({ref:target,role})).toString("base64url")+".fixture";
 const env={HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:origin,HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:origin,SUPABASE_SERVICE_ROLE_KEY:key(ref),HOOPREELS_ISOLATED_AUTO_PUBLISH:"true"};
 let calls=0;const forbidden=()=>{calls++;throw Error("unexpected network dependency");};
 for (const patch of [{HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF:""},{SUPABASE_SERVICE_ROLE_KEY:key(retired)},{SUPABASE_SERVICE_ROLE_KEY:key(production)},{SUPABASE_SERVICE_ROLE_KEY:key(ref,"authenticated")},{NEXT_PUBLIC_SUPABASE_URL:"https://"+retired+".supabase.co",HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:"https://"+retired+".supabase.co"},{NEXT_PUBLIC_SUPABASE_URL:"https://"+production+".supabase.co",HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:"https://"+production+".supabase.co"}]) await assert.rejects(run({env:{...env,...patch},mode:"upload",postId,createClient:forbidden,providerFactory:forbidden}));
 assert.equal(calls,0);
 const held=await run({env:{...env,HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"false"},mode:"upload",postId,createClient:forbidden,providerFactory:forbidden});assert.equal(held,"held");assert.equal(calls,0);
});
