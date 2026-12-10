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
