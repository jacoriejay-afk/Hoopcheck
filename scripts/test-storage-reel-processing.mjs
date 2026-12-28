import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {prepareStorageReel,reviewStorageReel} from "../lib/hoopreels/storage-reel-processing.mjs";
const ids=Array.from({length:8},(_,i)=>String(i+1).repeat(8)+"-"+String(i+1).repeat(4)+"-4"+String(i+1).repeat(3)+"-8"+String(i+1).repeat(3)+"-"+String(i+1).repeat(12));
const [post,owner,fence,source,scan,videoId,thumbId]=ids;
const sha=b=>createHash("sha256").update(b).digest("hex");
const json=v=>sha(Buffer.from(JSON.stringify(v)));
const current=async()=>true;
const lease=bytes=>({state:"claimed",post_id:post,owner_id:owner,fence,source_id:source,
 source_bytes:bytes.length,approved_sha256:sha(bytes),source_reference:"hoopfeed-private-videos/"+owner+"/"+source+".mp4"});
const clip=async audio=>{
 const dir=await mkdtemp(join(tmpdir(),"hc-storage-reel-fixture-"));
 try{
  const f=join(dir,"fixture.mp4");
  execFileSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","color=c=blue:s=160x90:r=30",...(audio?["-f","lavfi","-i","anullsrc=r=44100:cl=mono"]:[]),"-t","1","-c:v","libx264","-threads","1","-pix_fmt","yuv420p",...(audio?["-c:a","aac"]:[]),f],{timeout:15000});
  return await readFile(f);
 }finally{await rm(dir,{recursive:true,force:true});}
};
const receipt=prepared=>{
 const e=prepared.evidence;
 return {state:"claimed",kind:"reel-storage-scan/1",post_id:post,owner_id:owner,source_id:source,fence,scan_id:scan,
 source_sha256:e.source_sha256,video_sha256:e.video_sha256,thumbnail_sha256:e.thumbnail_sha256,
 video_bytes:e.video_bytes,thumbnail_bytes:e.thumbnail_bytes,transcode_evidence_sha256:prepared.evidence_sha256,
 video_id:videoId,thumbnail_id:thumbId,video_version:"version-video",thumbnail_version:"version-thumb",
 audio:e.audio,duration_ms:e.duration_ms,expires_at:new Date(Date.now()+60000).toISOString()};
};
const review=(state="no_signal")=>async(input,scope)=>({state,input_sha256:input.input_sha256,
 scope_sha256:json(scope),receipt_sha256:json({...scope,state})});
test("real Mux-free local conversion and receipt-bound silent visual review",async()=>{
 const bytes=await clip(false),j=lease(bytes),out=await prepareStorageReel({postId:post,lease:j,bytes,assertCurrent:current});
 assert.equal(out.state,"prepared");assert.equal(out.publication_authorized,false);
 assert.equal(out.evidence.audio,false);assert.equal(out.evidence.video_sha256,sha(out.encoded));
 assert.equal(out.evidence.thumbnail_sha256,sha(out.thumbnail));
 assert.ok(out.encoded.indexOf("moov")<out.encoded.indexOf("mdat"));
 const r=receipt(out),calls=[];
 const result=await reviewStorageReel({receipt:r,video:out.encoded,thumbnail:out.thumbnail,assertCurrent:current,review:async(input,scope)=>{
  assert.equal(scope.post_id,post);assert.equal(scope.video_version,"version-video");
  assert.equal(input.model,"omni-moderation-latest");assert.equal(input.input.type,"image_url");calls.push(scope.sequence);
  return review()(input,scope);
 }});
 assert.equal(result.state,"clear_candidate");assert.equal(result.publication_authorized,false);
 assert.equal(calls.length,Math.ceil(out.evidence.duration_ms*4/1000)+1);
 assert.deepEqual(calls,Array.from({length:calls.length},(_,i)=>i+1));
 assert.match(result.evidence_sha256,/^[a-f0-9]{64}$/);
});
test("real audio track is retained and an unclassified track cannot clear",async()=>{
 const bytes=await clip(true),out=await prepareStorageReel({postId:post,lease:lease(bytes),bytes,assertCurrent:current});
 assert.equal(out.state,"prepared");assert.equal(out.evidence.audio,true);
 const r=receipt(out);
 const result=await reviewStorageReel({receipt:r,video:out.encoded,thumbnail:out.thumbnail,assertCurrent:current,review:review()});
 assert.equal(result.state,"held");assert.equal(result.publication_authorized,false);
});
test("exact-source, claim revocation and output mismatch hold without transfer",async()=>{
 const bytes=await clip(false);let calls=0;
 const bad=await prepareStorageReel({postId:post,lease:{...lease(bytes),approved_sha256:"a".repeat(64)},bytes,assertCurrent:current,transcode:async()=>{calls++;}});
 assert.equal(bad.state,"held");assert.equal(calls,0);
 const revoked=await prepareStorageReel({postId:post,lease:lease(bytes),bytes,assertCurrent:async()=>false,inspect:async()=>{calls++;}});
 assert.equal(revoked.state,"held");assert.equal(calls,0);
});
test("flagged, foreign receipt, stale and changed immutable bytes never publish",async()=>{
 const bytes=await clip(false),out=await prepareStorageReel({postId:post,lease:lease(bytes),bytes,assertCurrent:current});
 const r=receipt(out),base={receipt:r,video:out.encoded,thumbnail:out.thumbnail,assertCurrent:current};
 assert.equal((await reviewStorageReel({...base,review:review("review")})).state,"flagged");
 assert.equal((await reviewStorageReel({...base,review:review("uncertain")})).state,"held");
 let calls=0;
 assert.equal((await reviewStorageReel({...base,receipt:{...r,expires_at:"2000-01-01T00:00:00Z"},review:async()=>{calls++;}})).state,"held");
 assert.equal((await reviewStorageReel({...base,video:Buffer.alloc(out.encoded.length),review:async()=>{calls++;}})).state,"held");
 assert.equal(calls,0);
 assert.equal((await reviewStorageReel({...base,review:async(input,scope)=>({...await review()(input,scope),scope_sha256:"a".repeat(64)})})).state,"held");
 assert.equal((await reviewStorageReel({...base,review:async(input,scope)=>({...await review()(input,scope),receipt_sha256:"b".repeat(64)})})).state,"held");
});
