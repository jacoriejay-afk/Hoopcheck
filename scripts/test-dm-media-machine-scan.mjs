import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import {validateDmMediaScanClaim,buildDmScanEvidence,createOpenAiClassifier,analyzeDmMedia,runDmMediaScan,fetchDmMedia,resolveDmMediaScanTarget,validateDmMediaScanDbUrl} from "./run-dm-media-machine-scan.mjs";
const sha=b=>createHash("sha256").update(b).digest("hex");
const att="11111111-1111-4111-8111-111111111111",conv="22222222-2222-4222-8222-222222222222",sender="33333333-3333-4333-8333-333333333333",scan="44444444-4444-4444-8444-444444444444";
const jpg=Buffer.from([255,216,1,2,3,255,217]);
const future=()=>new Date(Date.now()+240000).toISOString();
function claimFor(kind,over={}){
 return {state:"claimed",attachment_id:att,scan_id:scan,kind,
  storage_path:conv+"/"+sender+"/"+att+"/file.bin",rendition_path:null,
  size_bytes:null,duration_seconds:null,expires_at:future(),...over};
}
const cleanClassify=async b=>({input_sha256:sha(b),flagged:false,categories:{sexual:false,violence:false}});
function fakeTools(over={}){
 return {normalize:async()=>jpg,
  probe:async()=>({duration_ms:1000,width:160,height:90,format:"mov,mp4",video_streams:1,audio_streams:0,has_video:true,has_audio:false}),
  decode:async()=>true,extractFrames:async()=>[jpg],
  signals:async()=>({silence_events:0,silence_seconds:0,mean_volume_db:-20,max_volume_db:-10}),...over};
}
const analyzeWith=(classify,tools)=> (c,m)=>analyzeDmMedia(c,m,{classify,tools});

test("claim validation binds the bucket grammar and the rendition prefix to the claimed attachment",()=>{
 const c=claimFor("photo",{rendition_path:conv+"/"+sender+"/"+att+"/rendition.jpg"});
 assert.equal(validateDmMediaScanClaim(c,att).scan_id,scan);
 for(const bad of [
  {...c,storage_path:conv+"/"+sender+"/99999999-9999-4999-8999-999999999999/file.bin"},
  {...c,storage_path:conv+"/"+sender+"/"+att},
  {...c,storage_path:"elsewhere/"+sender+"/"+att+"/file.bin"},
  {...c,rendition_path:conv+"/"+sender+"/99999999-9999-4999-8999-999999999999/r.jpg"},
  {...c,rendition_path:c.storage_path},
  {...c,kind:"document"},{...c,scan_id:"nope"},{...c,size_bytes:-1},{...c,expires_at:"never"}])
  assert.throws(()=>validateDmMediaScanClaim(bad,att),/Invalid DM media scan claim/);
 assert.throws(()=>validateDmMediaScanClaim(claimFor("photo"),conv),/Invalid DM media scan claim/);
});
test("worker target pin: isolated default, production only behind the exact DM approval gate",()=>{
 const iso={NEXT_PUBLIC_SUPABASE_URL:"https://oibsppyngtbfaitlxlvl.supabase.co",HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL:"https://oibsppyngtbfaitlxlvl.supabase.co"};
 assert.equal(resolveDmMediaScanTarget(iso).mode,"isolated");
 const prod={...iso,NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co",HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"};
 assert.throws(()=>resolveDmMediaScanTarget(prod),/Unapproved worker project/);
 // The Story worker's approval flag must NOT unlock the DM worker.
 assert.throws(()=>resolveDmMediaScanTarget({...prod,HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED:"true"}),/Unapproved worker project/);
 assert.equal(resolveDmMediaScanTarget({...prod,HOOPCHECK_DM_MEDIA_SCAN_PRODUCTION_APPROVED:"true"}).mode,"production");
 assert.throws(()=>resolveDmMediaScanTarget({NEXT_PUBLIC_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL:"https://abcdefghijklmnopqrst.supabase.co"}),/Unapproved worker project/);
});
test("legacy database URL validator refuses admin, #1818 login, v2 and production",()=>{
 for(const bad of [
  "postgres://postgres:fixture@db.oibsppyngtbfaitlxlvl.supabase.co:5432/postgres",
  "postgres://hoopcheck_dm_scan_login:fixture@db.oibsppyngtbfaitlxlvl.supabase.co:5432/postgres",
  "postgres://hoopcheck_dm_scan_login:fixture@db.ucbdceaieyenljcwlhnj.supabase.co:5432/postgres",
  "postgres://postgres:fixture@db.ucbdceaieyenljcwlhnj.supabase.co:5432/postgres",
  "postgres://hoopcheck_dm_immutable_scan_login.oibsppyngtbfaitlxlvl:fixture@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres",
  "https://db.oibsppyngtbfaitlxlvl.supabase.co/postgres"])
  assert.throws(()=>validateDmMediaScanDbUrl(bad,"oibsppyngtbfaitlxlvl"),/Unapproved DM media scan database/);
});
test("legacy CLI holds even with both historical flags and #1818-shaped dummy settings",()=>{
 const script=new URL("./run-dm-media-machine-scan.mjs",import.meta.url);
 const output=execFileSync(process.execPath,[script.pathname,att],{env:{
  HOOPCHECK_DM_MEDIA_SCAN_ENABLED:"true",HOOPCHECK_DM_MEDIA_SCAN_PRODUCTION_APPROVED:"true",
  NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co",
  HOOPCHECK_DM_MEDIA_SCAN_DB_URL:"postgres://hoopcheck_dm_scan_login:fixture@db.ucbdceaieyenljcwlhnj.supabase.co:5432/postgres",
  SUPABASE_SERVICE_ROLE_KEY:"synthetic",OPENAI_API_KEY:"synthetic"
 },encoding:"utf8",timeout:3000});
 assert.equal(output.trim(),"dm_media_scan: held (legacy path-only provider prototype; immutable-v2 approval required)");
});
test("evidence digest is canonical, stable and decision-sensitive",()=>{
 const c=claimFor("photo"),a={decision:"clean",reason:null,content_sha256:sha(Buffer.from("x")),content_bytes:1,rendition_sha256:null,probe:null,signals:null,units:[],coverage:{provider:"omni-moderation-latest"}};
 const e1=buildDmScanEvidence(c,a),e2=buildDmScanEvidence(c,a);
 assert.equal(e1.evidence_sha256,e2.evidence_sha256);assert.match(e1.evidence_sha256,/^[a-f0-9]{64}$/);
 assert.notEqual(buildDmScanEvidence(c,{...a,decision:"held",reason:"provider_unavailable"}).evidence_sha256,e1.evidence_sha256);
 assert.equal(e1.doc.analyzer,"hoopcheck-dm-media-scan/1");
});
function providerResponse(payload,{status=200}={}){
 const text=typeof payload==="string"?payload:JSON.stringify(payload);
 return {status,redirected:false,url:"https://api.openai.com/v1/moderations",
  headers:new Headers({"content-type":"application/json"}),
  body:new Response(text).body};
}
test("classifier: exact house response discipline, categories filtered to booleans",async()=>{
 const ok=createOpenAiClassifier({apiKey:"sk-test",request:async(url,opts)=>{
  assert.equal(url,"https://api.openai.com/v1/moderations");
  const body=JSON.parse(opts.body);assert.equal(body.model,"omni-moderation-latest");
  assert.equal(body.input[0].type,"image_url");assert.ok(body.input[0].image_url.url.startsWith("data:image/jpeg;base64,"));
  return providerResponse({results:[{flagged:false,categories:{sexual:false,violence:true,"self-harm":false},category_scores:{sexual:0.1}}]});
 }});
 const r=await ok(jpg);
 assert.equal(r.flagged,false);assert.deepEqual(r.categories,{sexual:false,violence:true,"self-harm":false});
 assert.equal(r.input_sha256,sha(jpg));
 const flagged=createOpenAiClassifier({apiKey:"sk-test",request:async()=>providerResponse({results:[{flagged:true,categories:{sexual:true}}]})});
 assert.equal((await flagged(jpg)).flagged,true);
 for(const bad of [providerResponse({results:[]}),providerResponse({results:[{flagged:"yes",categories:{}}]}),providerResponse({results:[{flagged:false}]}),providerResponse({results:[{flagged:false,categories:{}}]},{status:500}),providerResponse("not json")])
  await assert.rejects(()=>createOpenAiClassifier({apiKey:"sk-test",request:async()=>bad})(jpg));
 await assert.rejects(()=>createOpenAiClassifier({apiKey:"sk-test",request:async()=>providerResponse({results:[{flagged:false,categories:{}}]})})(Buffer.from("not a jpeg")));
 assert.throws(()=>createOpenAiClassifier({apiKey:"has space"}),/Invalid moderation classifier/);
});
async function runCase(claim,media,{classify=cleanClassify,tools=fakeTools(),finishResult=true}={}){
 const calls=[];
 const transport={claim:async()=>claim,finish:async a=>{calls.push(a);return finishResult;}};
 const status=await runDmMediaScan(att,{transport,download:async()=>media,analyze:analyzeWith(classify,tools)});
 return {status,calls};
}
test("photo: original and rendition classified, unflagged finishes clean exactly once",async()=>{
 const primary=Buffer.from("photo-bytes"),rend=Buffer.from("rendition-bytes");
 const claim=claimFor("photo",{size_bytes:primary.length,rendition_path:conv+"/"+sender+"/"+att+"/rendition.jpg"});
 const {status,calls}=await runCase(claim,{primary,rendition:rend});
 assert.equal(status,"clean");assert.equal(calls.length,1);
 assert.equal(calls[0].decision,"clean");assert.equal(calls[0].scan_id,scan);assert.match(calls[0].evidence_sha256,/^[a-f0-9]{64}$/);
});
test("photo: a provider flag on either deliverable finishes rejected",async()=>{
 const flagRendition=async b=>({input_sha256:sha(b),flagged:b.equals(jpg)&&flagNext(),categories:{sexual:true}});
 let n=0;const flagNext=()=>++n===2; // first unit (photo) clean, second (rendition) flagged
 const claim=claimFor("photo",{rendition_path:conv+"/"+sender+"/"+att+"/rendition.jpg"});
 const {status,calls}=await runCase(claim,{primary:Buffer.from("p"),rendition:Buffer.from("r")},{classify:flagRendition});
 assert.equal(status,"rejected");assert.equal(calls[0].decision,"rejected");
 const flagPhoto=async()=>({input_sha256:sha(jpg),flagged:true,categories:{violence:true}});
 const again=await runCase(claimFor("photo"),{primary:Buffer.from("p"),rendition:null},{classify:flagPhoto});
 assert.equal(again.status,"rejected");
});
test("video without audio: all sampled frames unflagged finishes clean",async()=>{
 const claim=claimFor("video");
 const {status,calls}=await runCase(claim,{primary:Buffer.from("v"),rendition:null},{tools:fakeTools({extractFrames:async()=>[jpg,jpg,jpg]})});
 assert.equal(status,"clean");assert.equal(calls[0].decision,"clean");
});
test("video with audio: visual classification completes, then held — audio is never covered",async()=>{
 let classified=0;const counting=async b=>{classified++;return cleanClassify(b);};
 const claim=claimFor("video");
 const {status,calls}=await runCase(claim,{primary:Buffer.from("v"),rendition:null},{classify:counting,
  tools:fakeTools({probe:async()=>({duration_ms:1000,width:160,height:90,format:"mov,mp4",video_streams:1,audio_streams:1,has_video:true,has_audio:true}),extractFrames:async()=>[jpg,jpg]})});
 assert.equal(status,"held");assert.equal(calls[0].decision,"held");assert.equal(classified,2);
});
test("video: a flagged frame finishes rejected even when an audio track is present",async()=>{
 const flagSecond=async b=>({input_sha256:sha(b),flagged:flagSecond.calls++===1,categories:{sexual:true}});flagSecond.calls=0;
 const {status}=await runCase(claimFor("video"),{primary:Buffer.from("v"),rendition:null},{classify:flagSecond,
  tools:fakeTools({probe:async()=>({duration_ms:1000,width:160,height:90,format:"mov,mp4",video_streams:1,audio_streams:1,has_video:true,has_audio:true}),extractFrames:async()=>[jpg,jpg,jpg]})});
 assert.equal(status,"rejected");
});
test("voice: decode-verified and measured, always held, provider never called",async()=>{
 let classified=0;const counting=async b=>{classified++;return cleanClassify(b);};
 const {status,calls}=await runCase(claimFor("voice"),{primary:Buffer.from("a"),rendition:null},{classify:counting,
  tools:fakeTools({probe:async()=>({duration_ms:2000,width:null,height:null,format:"mp4",video_streams:0,audio_streams:1,has_video:false,has_audio:true})})});
 assert.equal(status,"held");assert.equal(calls[0].decision,"held");assert.equal(classified,0);
});
test("failures finish held with the reason bound in evidence; nothing is left claimed-and-silent",async()=>{
 // Provider outage mid-video.
 const outage=async()=>{throw Error("down");};
 const v=await runCase(claimFor("video"),{primary:Buffer.from("v"),rendition:null},{classify:outage});
 assert.equal(v.status,"held");assert.equal(v.calls[0].decision,"held");
 // Declared size does not match the downloaded object.
 const s=await runCase(claimFor("photo",{size_bytes:999}),{primary:Buffer.from("p"),rendition:null});
 assert.equal(s.status,"held");
 // Undecodable photo.
 const d=await runCase(claimFor("photo"),{primary:Buffer.from("p"),rendition:null},{tools:fakeTools({normalize:async()=>null})});
 assert.equal(d.status,"held");
 // Rendition attached to a video claim.
 const r=await runCase(claimFor("video",{rendition_path:conv+"/"+sender+"/"+att+"/r.jpg"}),{primary:Buffer.from("v"),rendition:Buffer.from("x")});
 assert.equal(r.status,"held");
 // Over-scope video duration.
 const o=await runCase(claimFor("video"),{primary:Buffer.from("v"),rendition:null},
  {tools:fakeTools({probe:async()=>({duration_ms:300001,width:160,height:90,format:"mov,mp4",video_streams:1,audio_streams:0,has_video:true,has_audio:false})})});
 assert.equal(o.status,"held");
});
test("download failure still finishes held; claim states pass through untouched",async()=>{
 const calls=[];
 const transport={claim:async()=>claimFor("photo"),finish:async a=>{calls.push(a);return true;}};
 const status=await runDmMediaScan(att,{transport,download:async()=>{throw Error("gone");},analyze:analyzeWith(cleanClassify,fakeTools())});
 assert.equal(status,"held");assert.equal(calls.length,1);assert.equal(calls[0].decision,"held");
 for(const [raw,expected] of [[null,"unavailable"],[{state:"disabled"},"disabled"],[{state:"held"},"already_claimed"]]){
  let finished=0,downloaded=0;
  const t={claim:async()=>raw,finish:async()=>{finished++;return true;}};
  const s=await runDmMediaScan(att,{transport:t,download:async()=>{downloaded++;return {};},analyze:analyzeWith(cleanClassify,fakeTools())});
  assert.equal(s,expected);assert.equal(finished,0);assert.equal(downloaded,0);
 }
});
test("an expired claim window ends the run without a finish call; an unconfirmed finish throws",async()=>{
 const expired=claimFor("photo",{expires_at:new Date(Date.now()-1000).toISOString()});
 let finished=0;
 const t={claim:async()=>expired,finish:async()=>{finished++;return true;}};
 const s=await runDmMediaScan(att,{transport:t,download:async()=>({primary:Buffer.from("p"),rendition:null}),analyze:analyzeWith(cleanClassify,fakeTools())});
 assert.equal(s,"expired");assert.equal(finished,0);
 const bad=await runCase(claimFor("photo"),{primary:Buffer.from("p"),rendition:null},{finishResult:false}).catch(e=>e);
 assert.ok(bad instanceof Error&&/finish not confirmed/.test(bad.message));
});
test("media download uses the exact claimed paths in the private DM bucket, bounded and typed",async()=>{
 const claim=claimFor("photo",{rendition_path:conv+"/"+sender+"/"+att+"/rendition.jpg"});
 const seen=[],request=async(url,options)=>{
  seen.push(url.pathname);assert.equal(options.redirect,"error");
  const isRend=url.pathname.endsWith("rendition.jpg");
  return new Response(isRend?Buffer.from("r"):Buffer.from("p"),{headers:{"content-type":"image/jpeg","content-length":"1"}});
 };
 const got=await fetchDmMedia("https://fixture.invalid","token",claim,request);
 assert.deepEqual(got.primary,Buffer.from("p"));assert.deepEqual(got.rendition,Buffer.from("r"));
 assert.deepEqual(seen,["/storage/v1/object/authenticated/hoop-dm-media/"+claim.storage_path,"/storage/v1/object/authenticated/hoop-dm-media/"+claim.rendition_path]);
 const wrongType=async()=>new Response(Buffer.from("x"),{headers:{"content-type":"video/mp4"}});
 await assert.rejects(()=>fetchDmMedia("https://fixture.invalid","token",claimFor("photo"),wrongType),/Private media object unavailable/);
});
// --- Real local toolchain fixtures (skipped when ffmpeg is unavailable) ---
const ffmpegOk=(()=>{try{execFileSync("ffmpeg",["-version"],{stdio:"pipe"});execFileSync("ffprobe",["-version"],{stdio:"pipe"});return true;}catch{return false;}})();
async function fixture(kind){
 const d=await mkdtemp(join(tmpdir(),"hc-dm-fixture-"));
 let file,args;
 if(kind==="photo"){file=join(d,"photo.jpg");args=["-nostdin","-v","error","-f","lavfi","-i","color=c=blue:s=320x240","-frames:v","1","-q:v","3",file];}
 if(kind==="video-silent"){file=join(d,"v.mp4");args=["-nostdin","-v","error","-f","lavfi","-i","color=c=red:s=160x90:r=10","-t","1","-c:v","libx264","-threads","1","-pix_fmt","yuv420p",file];}
 if(kind==="video-long"){file=join(d,"v.mp4");args=["-nostdin","-v","error","-f","lavfi","-i","color=c=red:s=160x90:r=10","-t","12","-c:v","libx264","-threads","1","-pix_fmt","yuv420p",file];}
 if(kind==="video-audio"){file=join(d,"v.mp4");args=["-nostdin","-v","error","-f","lavfi","-i","color=c=red:s=160x90:r=10","-f","lavfi","-i","sine=frequency=440:sample_rate=44100","-t","1","-c:v","libx264","-threads","1","-pix_fmt","yuv420p","-c:a","aac",file];}
 if(kind==="voice"){file=join(d,"a.m4a");args=["-nostdin","-v","error","-f","lavfi","-i","sine=frequency=440:sample_rate=44100","-t","1","-c:a","aac",file];}
 execFileSync("ffmpeg",args,{timeout:30000});
 const bytes=await readFile(file);
 await rm(d,{recursive:true,force:true});
 return bytes;
}
test("real photo: decode-verified, classified, clean",{skip:!ffmpegOk&&"ffmpeg unavailable"},async()=>{
 const bytes=await fixture("photo");
 const a=await analyzeDmMedia(claimFor("photo",{size_bytes:bytes.length}),{primary:bytes,rendition:null},{classify:cleanClassify});
 assert.equal(a.decision,"clean");assert.equal(a.units.length,1);assert.equal(a.units[0].unit,"photo");
});
test("real silent videos: 1s finishes clean with 1 frame; 12s with 3 frames at the contract density",{skip:!ffmpegOk&&"ffmpeg unavailable"},async()=>{
 const one=await fixture("video-silent");
 const a1=await analyzeDmMedia(claimFor("video",{size_bytes:one.length}),{primary:one,rendition:null},{classify:cleanClassify});
 assert.equal(a1.decision,"clean");assert.equal(a1.units.length,1);assert.equal(a1.probe.audio,false);
 const twelve=await fixture("video-long");
 const a2=await analyzeDmMedia(claimFor("video",{size_bytes:twelve.length}),{primary:twelve,rendition:null},{classify:cleanClassify});
 assert.equal(a2.decision,"clean");assert.equal(a2.units.length,3);
});
test("real video with an audio track finishes held after visual classification",{skip:!ffmpegOk&&"ffmpeg unavailable"},async()=>{
 const bytes=await fixture("video-audio");
 const a=await analyzeDmMedia(claimFor("video",{size_bytes:bytes.length}),{primary:bytes,rendition:null},{classify:cleanClassify});
 assert.equal(a.decision,"held");assert.equal(a.reason,"audio_not_classifiable");assert.equal(a.units.length,1);assert.equal(a.probe.audio,true);
});
test("real voice note finishes held with acoustic signals recorded",{skip:!ffmpegOk&&"ffmpeg unavailable"},async()=>{
 const bytes=await fixture("voice");
 const a=await analyzeDmMedia(claimFor("voice",{size_bytes:bytes.length}),{primary:bytes,rendition:null},{classify:cleanClassify});
 assert.equal(a.decision,"held");assert.equal(a.reason,"audio_not_classifiable");
 assert.equal(typeof a.signals.mean_volume_db,"number");
});
test("real corrupt bytes finish held as undecodable",{skip:!ffmpegOk&&"ffmpeg unavailable"},async()=>{
 const a=await analyzeDmMedia(claimFor("video"),{primary:Buffer.from("this is not a video at all"),rendition:null},{classify:cleanClassify});
 assert.equal(a.decision,"held");assert.equal(a.reason,"decode_failed");
});

test("legacy fixtures cannot accept an immutable v2 claim or default to live I/O",async()=>{
 const c=claimFor("photo",{evidence_contract:"immutable-dm-v2",source_id:att,source_version:"v1"});
 assert.throws(()=>validateDmMediaScanClaim(c,att),/Invalid DM media scan claim/);
 assert.throws(()=>createOpenAiClassifier({apiKey:"sk-fixture"}),/Invalid moderation classifier/);
 await assert.rejects(fetchDmMedia("https://fixture.invalid","token",claimFor("photo")),/Legacy private media transport held/);
});
