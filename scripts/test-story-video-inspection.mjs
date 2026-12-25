import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {inspectVideoBytes,InvalidVideo,runStoryInspection,fetchInspectionBytes,validateVideoProbe} from "./run-story-video-inspection.mjs";
const id="11111111-1111-4111-8111-111111111111",owner="22222222-2222-4222-8222-222222222222",fence="33333333-3333-4333-8333-333333333333";
test("real ffmpeg-generated MP4 with audio is fully decoded and hash bound; corrupt bytes rejected",async()=>{
 const d=await mkdtemp(join(tmpdir(),"hc-video-fixture-"));
 try{
 const file=join(d,"fixture.mp4");
 execFileSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","color=c=black:s=160x90:r=10","-f","lavfi","-i","sine=frequency=440:sample_rate=44100","-t","1","-c:v","libx264","-threads","1","-pix_fmt","yuv420p","-c:a","aac",file],{timeout:15000});
 const bytes=await readFile(file),r=await inspectVideoBytes(bytes,"video/mp4");
 assert.equal(r.state,"verified");assert.equal(r.audio,true);assert.equal(r.width,160);assert.equal(r.height,90);assert.equal(r.duration_ms,1000);assert.match(r.sha256,/^[0-9a-f]{64}$/);
 await assert.rejects(inspectVideoBytes(Buffer.from("not video"),"video/mp4"),InvalidVideo);
 await assert.rejects(inspectVideoBytes(bytes,"video/webm"),InvalidVideo);
 }finally{await rm(d,{recursive:true,force:true});}
});
test("unsupported tracks, excessive dimensions, duration and frame rate fail closed",()=>{
 const stream={codec_type:"video",codec_name:"h264",width:160,height:90,avg_frame_rate:"30/1"};
 const data={streams:[stream],format:{format_name:"mov,mp4",size:"20",duration:"1"}};
 assert.equal(validateVideoProbe(data,"video/mp4",20).duration_ms,1000);
 for(const bad of [{...data,streams:[{...stream,width:3840}]},{...data,streams:[{...stream,avg_frame_rate:"120/1"}]},{...data,streams:[stream,{codec_type:"subtitle"}]},{...data,format:{...data.format,duration:"60.001"}}])assert.throws(()=>validateVideoProbe(bad,"video/mp4",20),InvalidVideo);
});
test("worker uses exact private path, bounded bytes, durable fence, and never calls publication",async()=>{
 const lease={state:"leased",id,owner_id:owner,object_path:"story-quarantine/"+owner+"/"+id+".mp4",content_type:"video/mp4",size_bytes:3,declared_duration_ms:1000,fence,object_id:id,version:"v1"};
 const req=async(url,options)=>{assert.equal(url.pathname,"/storage/v1/object/authenticated/hoopfeed-private-videos/"+lease.object_path);assert.equal(options.redirect,"error");return new Response("abc",{headers:{"content-type":"video/mp4"}});};
 assert.equal((await fetchInspectionBytes("https://fixture.invalid","token",lease,req)).toString(),"abc");
 await assert.rejects(fetchInspectionBytes("https://fixture.invalid","token",lease,async()=>new Response("abcd",{headers:{"content-type":"video/mp4"}})));
 const calls=[],client={async rpc(name,args){calls.push([name,args]);return name==="claim_story_video_inspection"?{data:lease}:{data:true};}};
 const result={state:"verified",sha256:"a".repeat(64),duration_ms:1000,width:160,height:90,audio:true};
 assert.equal(await runStoryInspection(client,async()=>Buffer.from("abc"),async()=>result),"verified");
 assert.deepEqual(calls,[["claim_story_video_inspection",undefined],["finish_story_video_inspection",{p_id:id,p_fence:fence,p_result:result}]]);
 await assert.rejects(runStoryInspection(client,async()=>Buffer.from("abc"),async()=>{throw Error("decoder missing");}),/decoder missing/);
 assert.equal(await runStoryInspection(client,async()=>Buffer.from("abc"),async()=>{throw new InvalidVideo();}),"rejected");
});

import {resolveStoryWorkerTarget,storyWorkerKeyMatches} from "./run-story-video-inspection.mjs";
import {runStoryTranscode} from "./run-story-video-transcode.mjs";
import {storyDecoderEnv} from "../lib/hoopfeed/story-decoder-env.mjs";
const isolated="oibsppyngtbfaitlxlvl",production="ucbdceaieyenljcwlhnj";
const origin=ref=>"https://"+ref+".supabase.co";
// Unsigned offline fixture only; remote Supabase verifies real signatures.
const key=(ref,role="service_role")=>"e30."+Buffer.from(JSON.stringify({ref,role})).toString("base64url")+".fixture";
const iso=resolveStoryWorkerTarget({NEXT_PUBLIC_SUPABASE_URL:origin(isolated),HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL:origin(isolated)});
const prod=resolveStoryWorkerTarget({NEXT_PUBLIC_SUPABASE_URL:origin(production),HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL:origin(production),HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED:"true"});
test("exact key belongs to selected project before any worker requests",()=>{
 assert.equal(storyWorkerKeyMatches(iso,key(isolated)),true);
 assert.equal(storyWorkerKeyMatches(prod,key(production)),true);
 for(const [target,credential] of [[iso,key(production)],[prod,key(isolated)],[prod,key(production,"anon")],[iso,"opaque"],[null,key(isolated)]])
  assert.equal(storyWorkerKeyMatches(target,credential),false);
});
test("production technical path claims through the budget only, never fallback",async()=>{
 for(const state of ["disabled","idle"]){
  const calls=[],client={rpc:async name=>{calls.push(name);return {data:{state}}}},no=()=>{throw Error("no I/O")};
  assert.equal(await runStoryInspection(client,no,undefined,{budgeted:true}),state);
  assert.equal(await runStoryTranscode(client,no,no,undefined,{budgeted:true}),state);
  assert.deepEqual(calls,["claim_story_video_inspection_budgeted","claim_story_video_transcode_budgeted"]);
 }
 const calls=[],client={rpc:async name=>{calls.push(name);return {error:{message:"missing budgeted RPC"}}}},no=()=>{throw Error("no I/O")};
 await assert.rejects(runStoryInspection(client,no,undefined,{budgeted:true}));
 await assert.rejects(runStoryTranscode(client,no,no,undefined,{budgeted:true}));
 assert.deepEqual(calls,["claim_story_video_inspection_budgeted","claim_story_video_transcode_budgeted"]);
});
test("isolated existing acceptance keeps legacy contract, no production fallback",async()=>{
 const calls=[],client={rpc:async name=>{calls.push(name);return {data:{state:"idle"}}}},no=()=>{throw Error("no I/O")};
 await runStoryInspection(client,no);await runStoryTranscode(client,no,no);
 assert.deepEqual(calls,["claim_story_video_inspection","claim_story_video_transcode"]);
});
test("decoder env contains just path and known locale; no credential variables",()=>{
 const env=storyDecoderEnv({PATH:"/usr/bin",SUPABASE_SERVICE_ROLE_KEY:"fixture",HOOK_SECRET:"fixture",HOOPCHECK_STORY_MACHINE_SCAN_DB_URL:"fixture",LANG:"other"});
 assert.deepEqual(env,{PATH:"/usr/bin",LANG:"C",LC_ALL:"C"});
 assert.deepEqual(storyDecoderEnv({}),{PATH:"/usr/bin:/bin",LANG:"C",LC_ALL:"C"});
});
