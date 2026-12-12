import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {runScopedGroupVideoUpload,reconcileScopedGroupVideo} from "../lib/server/scoped-group-video-worker.mjs";
const mediaId="11111111-1111-4111-8111-111111111111",submissionId="22222222-2222-4222-8222-222222222222",groupId="33333333-3333-4333-8333-333333333333",authorId="44444444-4444-4444-8444-444444444444";
const bytes=Buffer.alloc(20),sha256=createHash("sha256").update(bytes).digest("hex"),env={HOOPCHECK_SCOPED_VIDEO_WORKER_ENABLED:"true",HOOPCHECK_SCOPED_VIDEO_PROVIDER_ACCEPTED:"true"};
const v={mediaId,submissionId,groupId,authorId,directory:"women",byteCount:bytes.length,sha256,state:"reserved",uploadId:null,assetId:null,playbackId:null,moderationId:null};
const inspect=async()=>({state:"verified",sha256,duration_ms:1000,width:640,height:360,audio:true});
function setup(state=v,deny=null){
 const calls=[];const client={rpc:async(name,args)=>{if(name==="fan_group_scoped_video_work")return {data:state,error:null};assert.equal(args.p_sha,sha256);assert.equal(args.p_media,mediaId);calls.push(args.p_next);return {data:args.p_next!==deny,error:null};}};
 const provider={create:async id=>{assert.equal(id,mediaId);calls.push("create");return {uploadId:"upload_123"};},transfer:async()=>{calls.push("transfer");return true;},asset:async()=>({assetId:"asset_123",playbackId:"playback_123"}),moderate:async()=>{calls.push("moderate");return "moderation_123";},moderation:async()=>"human_review"};
 return {calls,input:{client,mediaId,bytes,env,provider,inspect}};
}
test("upload consumes durable states before provider operations",async()=>{const f=setup();assert.equal(await runScopedGroupVideoUpload(f.input),"transferred");assert.deepEqual(f.calls,["creating","create","issued","transferring","transfer","transferred"]);});
test("invalid bytes, disabled flags, lost fence and nonreserved state prevent provider work",async()=>{const f=setup();await assert.rejects(runScopedGroupVideoUpload({...f.input,bytes:Buffer.alloc(20,1)}));await assert.rejects(runScopedGroupVideoUpload({...f.input,env:{}}));assert.deepEqual(f.calls,[]);const g=setup(v,"creating");await assert.rejects(runScopedGroupVideoUpload(g.input));assert.deepEqual(g.calls,["creating"]);const h=setup({...v,state:"creating"});assert.equal(await runScopedGroupVideoUpload(h.input),"held");assert.deepEqual(h.calls,[]);});
test("moderation only advances to human review, never publication",async()=>{const f=setup({...v,state:"transferred",uploadId:"upload_123"});assert.equal(await reconcileScopedGroupVideo(f.input),"moderation_submitted");assert.deepEqual(f.calls,["moderation_creating","moderate","moderation_submitted"]);const g=setup({...v,state:"moderation_submitted",uploadId:"upload_123",assetId:"asset_123",playbackId:"playback_123",moderationId:"moderation_123"});assert.equal(await reconcileScopedGroupVideo(g.input),"human_review");assert.deepEqual(g.calls,["human_review"]);});

test("a lost transfer receipt reconciles only through a verified asset and never uploads again",async()=>{
 const initial={...v,state:"transferring",uploadId:"upload_123"};
 const ready=setup(initial);
 assert.equal(await reconcileScopedGroupVideo(ready.input),"moderation_submitted");
 assert.deepEqual(ready.calls,["transferred","moderation_creating","moderate","moderation_submitted"]);
 const waiting=setup(initial);
 waiting.input.provider.asset=async()=>null;
 assert.equal(await reconcileScopedGroupVideo(waiting.input),"processing");
 assert.deepEqual(waiting.calls,[]);
 const stale=setup(initial,"transferred");
 await assert.rejects(reconcileScopedGroupVideo(stale.input));
 assert.deepEqual(stale.calls,["transferred"]);
});

test("source worker requires issued ticket and rechecks after private download",async()=>{
 const {processScopedGroupVideoSource}=await import("../lib/server/scoped-group-video-worker.mjs");
 const f=setup(),rpc=f.input.client.rpc;let proofs=0,reads=0;
 f.input.client.rpc=async(name,args)=>name==="fan_group_scoped_video_source_ready"?{data:++proofs===1,error:null}:rpc(name,args);
 const input={...f.input,env:{...env,HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED:"true"},download:async()=>{reads++;return bytes;}};
 assert.equal(await processScopedGroupVideoSource(input),"held");assert.equal(reads,1);assert.deepEqual(f.calls,[]);
});
test("bounded private download binds path, length and digest",async()=>{
 const {downloadScopedGroupVideo}=await import("../lib/server/scoped-group-video-worker.mjs");
 const origin="https://abcdefghijklmnopqrst.supabase.co",config={...env,HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED:"true",SUPABASE_URL:origin,HOOPCHECK_APPROVED_GROUP_VIDEO_PROJECT_URL:origin,SUPABASE_SERVICE_ROLE_KEY:"fixture"};
 const request=async(url,options)=>{assert.equal(url,origin+"/storage/v1/object/authenticated/fan-group-scoped-videos/women/"+groupId+"/"+authorId+"/"+submissionId+"/"+mediaId+".mp4");assert.equal(options.redirect,"error");return new Response(bytes,{headers:{"content-type":"video/mp4","content-length":String(bytes.length)}});};
 assert.deepEqual(await downloadScopedGroupVideo(v,config,request),bytes);
 await assert.rejects(downloadScopedGroupVideo({...v,sha256:"b".repeat(64)},config,request));
});
