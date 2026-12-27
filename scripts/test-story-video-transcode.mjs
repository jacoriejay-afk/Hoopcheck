import {test} from "node:test";import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";import {mkdtemp,readFile,rm} from "node:fs/promises";import {tmpdir} from "node:os";import {join} from "node:path";import {createHash} from "node:crypto";
import {transcodeVideo,runStoryTranscode,verifyStoryOutput,verifyStoryTranscodeBucket} from "./run-story-video-transcode.mjs";
const id="11111111-1111-4111-8111-111111111111",owner="22222222-2222-4222-8222-222222222222",fence="33333333-3333-4333-8333-333333333333";
const hash=b=>createHash("sha256").update(b).digest("hex");
function lease(bytes){const prefix="story-processed/"+owner+"/"+id+"/"+fence+"/";return {state:"leased",id,owner_id:owner,fence,object_id:id,version:"v1",object_path:"story-quarantine/"+owner+"/"+id+".mp4",content_type:"video/mp4",size_bytes:bytes.length,declared_duration_ms:1000,duration_ms:1000,audio:true,source_digest:hash(bytes),video_path:prefix+"video.mp4",thumbnail_path:prefix+"thumbnail.jpg"};}
test("real local H264/AAC faststart transcode and JPEG thumbnail; digest mismatch fails",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"hc-transcode-test-"));
 try{
 const src=join(dir,"source.mp4");execFileSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","color=c=blue:s=160x90:r=10","-f","lavfi","-i","sine=frequency=440:sample_rate=44100","-t","1","-c:v","libx264","-threads","1","-pix_fmt","yuv420p","-c:a","aac",src],{timeout:15000});
 const bytes=await readFile(src),j=lease(bytes),out=await transcodeVideo(bytes,j);
 assert.ok(out.encoded.indexOf("moov")<out.encoded.indexOf("mdat"));assert.equal(out.thumbnail[0],255);assert.equal(out.thumbnail[1],216);
 await assert.rejects(transcodeVideo(bytes,{...j,source_digest:"a".repeat(64)}),/digest changed/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test("fenced worker never publishes or approves, requires both uploads and matching receipt",async()=>{
 const bytes=Buffer.from("abc"),j=lease(bytes),calls=[],stored=[];
 const client={async rpc(n,a){calls.push([n,a]);return {data:n==="claim_story_video_transcode_budgeted"?j:true};}};
 const output={encoded:Buffer.from("video"),thumbnail:Buffer.from([255,216,255,217])};
 assert.equal(await runStoryTranscode(client,async()=>bytes,async(...a)=>stored.push(a),async()=>output),"ready");
 assert.deepEqual(stored.map(a=>a[0]),[j.video_path,j.thumbnail_path]);assert.equal(calls[1][0],"finish_story_video_transcode");assert.equal(calls[1][1].p_result.video_sha256,hash(output.encoded));
 calls.length=0;await assert.rejects(runStoryTranscode(client,async()=>bytes,async()=>{throw Error("upload failed")},async()=>output));assert.equal(calls.length,1);
 calls.length=0;await assert.rejects(runStoryTranscode(client,async()=>Buffer.from("bad"),async()=>{},async()=>output));assert.equal(calls.length,1);
});

test("fenced Storage output must read back byte-for-byte before technical acknowledgement",async()=>{
 const bytes=Buffer.from("abc"),j=lease(bytes),out={encoded:Buffer.from("video"),thumbnail:Buffer.from([255,216,255,217])},calls=[];
 const client={async rpc(n){calls.push(n);return {data:n==="claim_story_video_transcode_budgeted"?j:true};}};
 const transport=async(url,opts)=>{assert.equal(url.hostname,"127.0.0.1");assert.equal(opts.redirect,"error");const video=url.pathname.endsWith("video.mp4");return new Response(video?out.encoded:out.thumbnail,{headers:{"content-type":video?"video/mp4":"image/jpeg"}});};
 const verify=(path,b,type)=>verifyStoryOutput("http://127.0.0.1:3000","fixture",path,b,type,transport);
 assert.equal(await runStoryTranscode(client,async()=>bytes,verify,async()=>out),"ready");
 assert.deepEqual(calls,["claim_story_video_transcode_budgeted","finish_story_video_transcode"]);
 calls.length=0;await assert.rejects(runStoryTranscode(client,async()=>bytes,(p,b,t)=>verifyStoryOutput("http://127.0.0.1:3000","fixture",p,b,t,async()=>new Response(Buffer.alloc(b.length),{headers:{"content-type":t}})),async()=>out),/readback mismatch/);
 assert.deepEqual(calls,["claim_story_video_transcode_budgeted"]);
 await assert.rejects(verifyStoryOutput("http://127.0.0.1:3000","fixture",j.video_path,out.encoded,"video/mp4",async()=>new Response(Buffer.alloc(100),{headers:{"content-type":"video/mp4"}})),/length changed/);
 await assert.rejects(verifyStoryOutput("http://127.0.0.1:3000","fixture",j.video_path,out.encoded,"image/jpeg",async()=>{throw Error("should not request");}),/Invalid output verification request/);
});

test("private Story output bucket must accept both MP4 and JPEG before claiming",()=>{
 const config={public:false,allowed_mime_types:["video/mp4","video/webm","video/quicktime","image/jpeg"],file_size_limit:52428800};
 assert.equal(verifyStoryTranscodeBucket(config),true);
 for(const patch of [{public:true},{allowed_mime_types:["video/mp4","video/webm","video/quicktime"]},{allowed_mime_types:["image/jpeg"]},{file_size_limit:52428799},{file_size_limit:null},{allowed_mime_types:null}])assert.throws(()=>verifyStoryTranscodeBucket({...config,...patch}),/Private Story output storage/);
});

test("budgeted transcode refuses unavailable or denied admission without legacy RPC or output writes",async()=>{
 for(const reply of [{data:{state:"disabled"}},{data:{state:"idle"}},{error:{code:"42501"}},{data:{state:"unexpected"}}]){
  const calls=[],client={async rpc(name,args){calls.push([name,args]);return reply;}};
  const never=()=>{throw Error("must not read or write bytes");};
  if(["disabled","idle"].includes(reply.data?.state))assert.equal(await runStoryTranscode(client,never,never,never),reply.data.state);
  else await assert.rejects(runStoryTranscode(client,never,never,never),/claim unavailable|Invalid inspection lease/);
  assert.deepEqual(calls,[["claim_story_video_transcode_budgeted",undefined]]);
 }
});

test("transcode target pin chooses budgeted Test and explicitly approved budgeted production only",async()=>{
 const isolated={NEXT_PUBLIC_SUPABASE_URL:"https://oibsppyngtbfaitlxlvl.supabase.co",HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL:"https://oibsppyngtbfaitlxlvl.supabase.co"};
 const production={NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co",HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL:"https://ucbdceaieyenljcwlhnj.supabase.co",HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED:"true"};
 const calls=[],client={async rpc(name,args){calls.push([name,args]);return {data:{state:"disabled"}};}};
 const never=()=>{throw Error("must not read or write bytes");};
 for(const [target,name] of [[isolated,"claim_story_video_transcode_budgeted"],[production,"claim_story_video_transcode_budgeted"]]){
  calls.length=0;assert.equal(await runStoryTranscode(client,never,never,never,target),"disabled");
  assert.deepEqual(calls,[[name,undefined]]);
 }
 calls.length=0;await assert.rejects(runStoryTranscode(client,never,never,never,{...production,HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED:"false"}),/Unapproved worker project/);
 await assert.rejects(runStoryTranscode(client,never,never,never,{...isolated,NEXT_PUBLIC_SUPABASE_URL:"https://wrong.supabase.co"}),/Unapproved worker project/);
 assert.deepEqual(calls,[]);
});
