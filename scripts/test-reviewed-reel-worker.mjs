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
  calls++;assert.equal(url,"https://api.mux.com/robots/v1/jobs/moderate");assert.equal(opts.method,"POST");assert.equal(opts.redirect,"error");
  const {parameters}=JSON.parse(opts.body);
  assert.equal(parameters.asset_id,"asset_fixture");assert.equal(parameters.on_flagged.action,"delete_playback_ids");assert.equal(parameters.max_samples,13);
  return Response.json({data:{id:"moderation_fixture",workflow:"moderate",status:"pending",parameters}});
 }});
 assert.equal(await p.moderate("asset_fixture"),"moderation_fixture");assert.equal(calls,1);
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
