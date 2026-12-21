import test from "node:test";
import assert from "node:assert/strict";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {inspectDirectReelDraft} from "../lib/hoopreels/direct-draft-inspection.mjs";
const owner="0f7beccd-4498-4ab8-830a-37ad1e4a2ad5", draft="1f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const foreign="aa7beccd-4498-4ab8-830a-37ad1e4a2ad5", objectId="2f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
function source(size){
 return {state:"staged_private",ownerId:owner,draftId:draft,bucket:"hoopreels-private-drafts",
  path:owner+"/"+draft+".mp4",objectId,version:"version-1",updatedAt:"2026-12-20T15:01:00.000Z",mime:"video/mp4",size};
}
test("local real MP4 bytes are fully decoded and bound to the exact private object, never approved for moderation",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"direct-reel-fixture-"));
 try{
  const name=join(dir,"clip.mp4");
  const fixture=audio=>{
   const input=["-f","lavfi","-i","color=c=black:s=64x64:r=24"];
   if(audio)input.push("-f","lavfi","-i","anullsrc=r=48000:cl=mono");
   execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-y",...input,"-t","0.5","-c:v","libx264","-threads","1","-pix_fmt","yuv420p",...(audio?["-c:a","aac"]:[]),name],{timeout:12000});
  };
  for(const audio of [false,true]){
   fixture(audio);const bytes=await readFile(name),s=source(bytes.length),checks=[];
   const facts=await inspectDirectReelDraft({owner,draft,source:s,
    isStillCurrent:async x=>{checks.push(x.key.version);return true;},
    readExact:async binding=>({bytes,binding}),
   });
   assert.deepEqual(facts,{ownerId:owner,draftId:draft,objectId,version:s.version,updatedAt:s.updatedAt,
    size:s.size,mime:s.mime,sha256:createHash("sha256").update(bytes).digest("hex"),
    durationMs:500,width:64,height:64,audio,result:"decoded_private_source"});
   assert.deepEqual(checks,["version-1","version-1","version-1"]);
  }
  const bytes=await readFile(name);
  let phase=0;
  await assert.rejects(inspectDirectReelDraft({owner,draft,source:source(bytes.length),
   isStillCurrent:async()=>++phase<3,readExact:async binding=>({bytes,binding})}),/source unavailable/);
  const corrupt=bytes.subarray(0,bytes.length-300);
  await assert.rejects(inspectDirectReelDraft({owner,draft,source:source(corrupt.length),
   isStillCurrent:async()=>true,readExact:async binding=>({bytes:corrupt,binding})}),/invalid video/i);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test("a wrong owner, non-Reel bucket, bad timestamp, or stale grant never reads bytes",async()=>{
 const valid=source(1024);
 for(const override of [{bucket:"hoopfeed-private-videos"},{ownerId:foreign},{draftId:foreign},{path:foreign+"/"+draft+".mp4"},{updatedAt:"unknown"},{size:0},{version:""}]){
  await assert.rejects(inspectDirectReelDraft({owner,draft,source:{...valid,...override},readExact:()=>assert.fail("Must not read"),isStillCurrent:async()=>true}),/source unavailable/);
 }
 await assert.rejects(inspectDirectReelDraft({owner,draft,source:valid,readExact:()=>assert.fail("Must not read"),isStillCurrent:async()=>false}),/source unavailable/);
});
test("same path wrong version, metadata and size cannot be interpreted as a confirmed source",async()=>{
 const valid=source(1024);
 for(const [patch,length] of [[{version:"version-2"},1024],[{mime:"video/quicktime"},1024],[{objectId:foreign},1024],[{},512]]){
  await assert.rejects(inspectDirectReelDraft({owner,draft,source:valid,isStillCurrent:async()=>true,
   readExact:async binding=>({bytes:Buffer.alloc(length),binding:{...binding,...patch}}),
  }),/source unavailable/);
 }
});
