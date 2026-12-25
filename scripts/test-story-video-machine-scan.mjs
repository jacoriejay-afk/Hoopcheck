import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import {validateMachineScanClaim,machineScanVerdicts,buildScanEvidence,analyzeStoryMedia,fetchScanMedia,runStoryMachineScan,resolveStoryWorkerTarget,validateMachineScanDbUrl} from "./run-story-video-machine-scan.mjs";
const sha=b=>createHash("sha256").update(b).digest("hex");
const job="11111111-1111-4111-8111-111111111111",scan="22222222-2222-4222-8222-222222222222",fence="33333333-3333-4333-8333-333333333333",owner="44444444-4444-4444-8444-444444444444",other="55555555-5555-4555-8555-555555555555";
function claimFor(video,thumbnail,{audio=true}={}){
 return {state:"claimed",job_id:job,scan_id:scan,fence,source_id:other,source_version:"sv1",source_sha256:"a".repeat(64),
  video_id:other,video_version:"vv1",video_sha256:sha(video),thumbnail_id:other,thumbnail_version:"tv1",thumbnail_sha256:sha(thumbnail),
  video_path:"story-processed/"+owner+"/"+job+"/"+fence+"/video.mp4",thumbnail_path:"story-processed/"+owner+"/"+job+"/"+fence+"/thumbnail.jpg",
  audio,duration_ms:1000,expires_at:new Date(Date.now()+240000).toISOString()};
}
async function fixture(withAudio){
 const d=await mkdtemp(join(tmpdir(),"hc-scan-fixture-"));
 const file=join(d,"fixture.mp4"),thumb=join(d,"thumb.jpg");
 const args=["-nostdin","-v","error","-f","lavfi","-i","color=c=red:s=160x90:r=10"];
 if(withAudio)args.push("-f","lavfi","-i","sine=frequency=440:sample_rate=44100");
 args.push("-t","1","-c:v","libx264","-threads","1","-pix_fmt","yuv420p",...(withAudio?["-c:a","aac"]:[]),file);
 execFileSync("ffmpeg",args,{timeout:15000});
 execFileSync("ffmpeg",["-nostdin","-v","error","-i",file,"-frames:v","1","-q:v","3",thumb],{timeout:15000});
 const out={video:await readFile(file),thumbnail:await readFile(thumb)};
 await rm(d,{recursive:true,force:true});
 return out;
}
test("claim validation binds paths, digests and versions; tampering fails closed",()=>{
 const {video,thumbnail}= {video:Buffer.from("v"),thumbnail:Buffer.from([255,216,0,0,255,217])};
 const c=claimFor(video,thumbnail);
 assert.equal(validateMachineScanClaim(c).job_id,job);
 for(const bad of [{...c,video_path:"story-processed/"+owner+"/"+job+"/"+other+"/video.mp4"},{...c,thumbnail_path:c.video_path},{...c,video_sha256:"zz"},{...c,audio:"yes"},{...c,duration_ms:61000},{...c,expires_at:"never"}])assert.throws(()=>validateMachineScanClaim(bad),/Invalid machine scan claim/);
});
test("local verdicts never assert clear or flagged; no_audio only as a verified fact",()=>{
 assert.deepEqual(machineScanVerdicts({audio:true}),{visual:"incomplete",audio:"incomplete"});
 assert.deepEqual(machineScanVerdicts({audio:false}),{visual:"incomplete",audio:"no_audio"});
});
test("evidence digest is canonical, stable and signal-sensitive",()=>{
 const {video,thumbnail}={video:Buffer.from("v"),thumbnail:Buffer.from([255,216,0,0,255,217])};
 const c=claimFor(video,thumbnail),a={ok:true,reason:null,signals:{frames:4,black_segments:0}};
 const e1=buildScanEvidence(c,a),e2=buildScanEvidence(c,a);
 assert.equal(e1.evidence_sha256,e2.evidence_sha256);assert.match(e1.evidence_sha256,/^[a-f0-9]{64}$/);
 assert.notEqual(buildScanEvidence(c,{...a,signals:{frames:5}}).evidence_sha256,e1.evidence_sha256);
 assert.equal(e1.doc.coverage.visual_classification,"not_produced_locally");
});
test("worker target pin: isolated default, production only behind the exact approval gate",()=>{
 const iso={NEXT_PUBLIC_SUPABASE_URL:"https://oibsppyngtbfaitlxlvl.supabase.co",HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL:"https://oibsppyngtbfaitlxlvl.supabase.co"};
 assert.equal(resolveStoryWorkerTarget(iso).mode,"isolated");
 const prod={...iso,NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co",HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"};
 assert.throws(()=>resolveStoryWorkerTarget(prod),/Unapproved worker project/);
 assert.equal(resolveStoryWorkerTarget({...prod,HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED:"true"}).mode,"production");
 assert.equal(resolveStoryWorkerTarget({...prod,HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED:"true",NEXT_PUBLIC_SUPABASE_URL:"https://oibsppyngtbfaitlxlvl.supabase.co",HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL:"https://oibsppyngtbfaitlxlvl.supabase.co"}).mode,"isolated");
 assert.throws(()=>resolveStoryWorkerTarget({NEXT_PUBLIC_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL:"https://abcdefghijklmnopqrst.supabase.co",HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL:"https://abcdefghijklmnopqrst.supabase.co",HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED:"true"}),/Unapproved worker project/);
 assert.throws(()=>resolveStoryWorkerTarget({NEXT_PUBLIC_SUPABASE_URL:"https://example.supabase.co",HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL:"https://example.supabase.co"}),/Unapproved worker project/);
});
test("machine database URL is pinned to the target project host like the ops broker",()=>{
 assert.equal(validateMachineScanDbUrl("postgres://hoopcheck_story_scan_login:secret@db.ucbdceaieyenljcwlhnj.supabase.co:5432/postgres","ucbdceaieyenljcwlhnj").hostname,"db.ucbdceaieyenljcwlhnj.supabase.co");
 for(const bad of ["postgres://postgres:secret@db.oibsppyngtbfaitlxlvl.supabase.co:5432/postgres","postgres://postgres:secret@db.ucbdceaieyenljcwlhnj.supabase.co:5432/postgres","postgres://admin:secret@db.ucbdceaieyenljcwlhnj.supabase.co:5432/postgres","postgres://postgres:secret@db.ucbdceaieyenljcwlhnj.supabase.co:5432/other","https://db.ucbdceaieyenljcwlhnj.supabase.co/postgres"])assert.throws(()=>validateMachineScanDbUrl(bad,"ucbdceaieyenljcwlhnj"),/Unapproved machine scan database/);
});
test("real local analysis of a generated clip produces signals and finishes held with bound evidence",async()=>{
 const {video,thumbnail}=await fixture(true),claim=claimFor(video,thumbnail);
 const analysis=await analyzeStoryMedia(video,thumbnail,claim);
 assert.equal(analysis.ok,true);assert.equal(analysis.signals.frames,4);assert.equal(typeof analysis.signals.mean_volume_db,"number");
 const calls=[],transport={claim:async()=>claim,finish:async a=>{calls.push(a);return true;}};
 const status=await runStoryMachineScan(job,{transport,download:async()=>({video,thumbnail})});
 assert.equal(status,"held");assert.equal(calls.length,1);
 assert.equal(calls[0].video_sha256,claim.video_sha256);assert.equal(calls[0].thumbnail_sha256,claim.thumbnail_sha256);
 assert.equal(calls[0].visual,"incomplete");assert.equal(calls[0].audio,"incomplete");assert.match(calls[0].evidence_sha256,/^[a-f0-9]{64}$/);
});
test("no-audio clip finishes with the verified no_audio fact",async()=>{
 const {video,thumbnail}=await fixture(false),claim=claimFor(video,thumbnail,{audio:false});
 const calls=[],transport={claim:async()=>claim,finish:async a=>{calls.push(a);return true;}};
 assert.equal(await runStoryMachineScan(job,{transport,download:async()=>({video,thumbnail})}),"held");
 assert.equal(calls[0].audio,"no_audio");assert.equal(calls[0].visual,"incomplete");
});
test("digest mismatch aborts without a finish call; disabled and held claims pass through",async()=>{
 const {video,thumbnail}=await fixture(true),claim=claimFor(video,thumbnail);
 let finished=0;
 const transport={claim:async()=>claim,finish:async()=>{finished++;return true;}};
 assert.equal(await runStoryMachineScan(job,{transport,download:async()=>({video:Buffer.from("tampered"),thumbnail})}),"digest_mismatch");
 assert.equal(finished,0);
 assert.equal(await runStoryMachineScan(job,{transport:{claim:async()=>({state:"disabled"}),finish:async()=>true},download:async()=>({})}),"disabled");
 assert.equal(await runStoryMachineScan(job,{transport:{claim:async()=>({state:"held"}),finish:async()=>true},download:async()=>({})}),"held");
 assert.equal(await runStoryMachineScan(job,{transport:{claim:async()=>null,finish:async()=>true},download:async()=>({})}),"unavailable");
});
test("media download uses the exact private processed paths and bounded typed reads",async()=>{
 const {video,thumbnail}=await fixture(true),claim=claimFor(video,thumbnail);
 const seen=[],request=async(url,options)=>{
  seen.push(url.pathname);assert.equal(options.redirect,"error");
  return url.pathname.endsWith("video.mp4")?new Response(video,{headers:{"content-type":"video/mp4","content-length":String(video.length)}}):new Response(thumbnail,{headers:{"content-type":"image/jpeg","content-length":String(thumbnail.length)}});
 };
 const got=await fetchScanMedia("https://fixture.invalid","token",claim,request);
 assert.deepEqual(got.video,video);assert.deepEqual(got.thumbnail,thumbnail);
 assert.deepEqual(seen,["/storage/v1/object/authenticated/hoopfeed-private-videos/"+claim.video_path,"/storage/v1/object/authenticated/hoopfeed-private-videos/"+claim.thumbnail_path]);
});
