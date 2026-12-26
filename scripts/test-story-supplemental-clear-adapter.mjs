import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {runStorySupplementalClearWorker} from '../lib/hoopfeed/story-supplemental-clear-worker.mjs';
import {decideStoryClearFinish,validateStoryClearTranscript} from '../lib/hoopfeed/story-supplemental-clear-adapter.mjs';
import {createStorySupplementalClearBroker} from '../lib/hoopfeed/story-supplemental-clear-broker.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const video=Buffer.from('synthetic'),thumbnail=Buffer.from([255,216,255,217]);
function transport(flagged=false,throws=false){
 return async(url)=>{
  if(throws)throw Error('provider down');
  const r=new Response(JSON.stringify({results:[{flagged}]}),{status:200,headers:{'Content-Type':'application/json'}});
  Object.defineProperty(r,'url',{value:url});return r;
 };
}
function setup({audio=false,transcript=null,flagged=false,throws=false,frames=4}={}){
 const events=[];
 const claim={state:'claimed',job_id:id(1),scan_id:id(2),fence:id(3),video_id:id(4),thumbnail_id:id(5),source_sha256:'a'.repeat(64),video_sha256:sha(video),thumbnail_sha256:sha(thumbnail),video_version:'v1',thumbnail_version:'v2',audio,duration_ms:1000,expires_at:new Date(5000).toISOString()};
 const approval={scope:'story-supplemental-review',job_id:claim.job_id,scan_id:claim.scan_id,video_sha256:claim.video_sha256,permit_id:id(6),max_requests:20,expires_at:claim.expires_at};
 const broker={begin:async()=>true,assertScanCurrent:async()=>true,readExact:async()=>({video,thumbnail}),readTranscript:async()=>transcript,
  querySupplemental:async()=>({rows:[{accepted:true}]}),stop:async()=>true,
  finishMachineScan:async x=>{events.push(['finish',x.visual,x.audio]);return true;},
  finishMachineScanClear:async x=>{events.push(['finishClear',x.visual,x.audio]);return true;}};
 const opts={claim,approval,broker,apiKey:'mock-only',now:()=>0,inspect:async()=>({state:'verified',sha256:sha(video),audio,duration_ms:1000}),extract:async()=>Array(frames).fill(thumbnail),reviewTransport:transport(flagged,throws)};
 return {opts,events,claim};
}
const fullTranscript=claim=>({state:'verified',video_sha256:claim.video_sha256,scan_id:claim.scan_id,evidence_sha256:'b'.repeat(64),segments:[{start_ms:0,end_ms:1000,text:'Basketball',language_supported:true}]});

test('(a) complete coverage + unflagged silent story clears via the clear finish only',async()=>{
 const {opts,events}=setup();
 const r=await runStorySupplementalClearWorker(opts);
 assert.equal(r.state,'stopped_clear');assert.equal(r.publication_authorized,false);
 assert.deepEqual(events,[['finishClear','clear','no_audio']]);
});
test('(b) audio-bearing story with NO transcript is held, never cleared',async()=>{
 const {opts,events}=setup({audio:true,transcript:null});
 const r=await runStorySupplementalClearWorker(opts);
 assert.equal(r.state,'stopped_held');
 assert.deepEqual(events,[['finish','incomplete','incomplete']]);
});
test('(b) audio-bearing story with an INCOMPLETE transcript is held, never cleared',async()=>{
 const {opts,events,claim}=setup({audio:true});
 const partial={...fullTranscript(claim),segments:[{start_ms:0,end_ms:500,text:'Basketball',language_supported:true}]};
 opts.broker.readTranscript=async()=>partial;
 const r=await runStorySupplementalClearWorker(opts);
 assert.equal(r.state,'stopped_held');
 assert.deepEqual(events,[['finish','incomplete','incomplete']]);
});
test('(b) missing frame coverage is held, never cleared, and never finished without evidence',async()=>{
 // A coverage failure before any provider proof exists produces no
 // evidence digest, so — exactly as in the capped composition — the
 // worker makes NO finish call at all: it must not attest evidence it
 // does not have. The claim is left to expire on the held side.
 const {opts,events}=setup({frames:3});
 const r=await runStorySupplementalClearWorker(opts);
 assert.equal(r.state,'stopped_held');
 assert.deepEqual(events,[]);
});
test('(c) flagged provider verdict lands in the flagged lane via the capped finish',async()=>{
 const {opts,events}=setup({flagged:true});
 const r=await runStorySupplementalClearWorker(opts);
 assert.equal(r.state,'stopped_flagged');
 assert.deepEqual(events,[['finish','flagged','no_audio']]);
});
test('(d) provider error is held, never cleared',async()=>{
 const {opts,events}=setup({throws:true});
 const r=await runStorySupplementalClearWorker(opts);
 assert.equal(r.state,'stopped_held');
 assert.deepEqual(events,[['finish','incomplete','no_audio']]);
});
test('(e) audio-bearing story with a complete unflagged transcript clears both axes',async()=>{
 const {opts,events,claim}=setup({audio:true});
 opts.broker.readTranscript=async()=>fullTranscript(claim);
 const r=await runStorySupplementalClearWorker(opts);
 assert.equal(r.state,'stopped_clear');assert.equal(r.publication_authorized,false);
 assert.deepEqual(events,[['finishClear','clear','clear']]);
});
test('(e) flagged transcript segment flags the audio axis, never clears',async()=>{
 const {opts,events,claim}=setup({audio:true});
 opts.broker.readTranscript=async()=>fullTranscript(claim);
 let n=0;opts.reviewTransport=async(url)=>{n++;const r=new Response(JSON.stringify({results:[{flagged:n>5}]}),{status:200,headers:{'Content-Type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r;};
 const r=await runStorySupplementalClearWorker(opts);
 assert.equal(r.state,'stopped_flagged');
 assert.deepEqual(events,[['finish','incomplete','flagged']]);
});
test('decision: any coverage shortfall refuses clear even on a clear-shaped verdict',()=>{
 const claim={audio:false};
 const good={state:'clear_candidate',visual:'clear',audio:'no_audio',evidence_sha256:'c'.repeat(64),publication_authorized:false,coverage:{provider:'omni-moderation-latest',frames_expected:4,frames_classified:4,thumbnail_classified:true,transcript_required:false,transcript_complete:null,transcript_segments_expected:0,transcript_segments_classified:0}};
 assert.equal(decideStoryClearFinish(good,claim).clear,true);
 assert.equal(decideStoryClearFinish({...good,coverage:{...good.coverage,frames_classified:3}},claim).clear,false);
 assert.equal(decideStoryClearFinish({...good,coverage:{...good.coverage,thumbnail_classified:false}},claim).clear,false);
 assert.equal(decideStoryClearFinish({...good,publication_authorized:true},claim).clear,false);
 const audioClaim={audio:true};
 const audioGood={...good,audio:'clear',coverage:{...good.coverage,transcript_required:true,transcript_complete:true,transcript_segments_expected:2,transcript_segments_classified:2}};
 assert.equal(decideStoryClearFinish(audioGood,audioClaim).clear,true);
 assert.equal(decideStoryClearFinish({...audioGood,coverage:{...audioGood.coverage,transcript_complete:false}},audioClaim).clear,false);
 assert.equal(decideStoryClearFinish({...audioGood,coverage:{...audioGood.coverage,transcript_segments_classified:1}},audioClaim).clear,false);
});
test('transcript validator: partial coverage and gaps are not complete',()=>{
 const claim={video_sha256:'a'.repeat(64),scan_id:id(2),duration_ms:1000};
 const t={state:'verified',video_sha256:claim.video_sha256,scan_id:claim.scan_id,evidence_sha256:'b'.repeat(64),segments:[{start_ms:0,end_ms:1000,text:'Hi',language_supported:true}]};
 assert.equal(validateStoryClearTranscript(t,claim).complete,true);
 assert.equal(validateStoryClearTranscript({...t,segments:[{start_ms:0,end_ms:400,text:'Hi',language_supported:true}]},claim).complete,false);
 assert.equal(validateStoryClearTranscript({...t,segments:[{start_ms:0,end_ms:1000,text:'Hi',language_supported:false}]},claim),null);
 assert.equal(validateStoryClearTranscript(null,claim),null);
});
test('broker: clear finish is pair-bound, identity-bound, and the capped finish still rejects clear',async()=>{
 const identity={permit_id:id(6),job_id:id(1),scan_id:id(2),fence:id(3),video_sha256:'a'.repeat(64),thumbnail_sha256:'d'.repeat(64),source_sha256:'e'.repeat(64)};
 const calls=[];
 const q=tag=>async(statement,params)=>{calls.push([tag,params]);return {rows:[{accepted:true}]};};
 const broker=createStorySupplementalClearBroker({identity,executorQuery:q('executor'),stopperQuery:q('stopper'),machineQuery:q('machine'),readExact:async()=>null,readTranscript:async()=>null,assertRoleBinding:async()=>true});
 const receipt={...identity,evidence_sha256:'c'.repeat(64),visual:'clear',audio:'no_audio'};
 assert.equal(await broker.finishMachineScanClear(receipt),true);
 assert.deepEqual(calls.at(-1)[1].slice(-2),['clear','no_audio']);
 assert.equal(await broker.finishMachineScanClear({...receipt,audio:'incomplete'}),false);
 assert.equal(await broker.finishMachineScanClear({...receipt,visual:'flagged',audio:'flagged'}),false);
 assert.equal(await broker.finishMachineScanClear({...receipt,job_id:id(9)}),false);
 assert.equal(await broker.finishMachineScan(receipt),false);
 assert.equal(calls.filter(([t])=>t==='machine').length,1);
});

import {readExistingStoryClearAdmission,STORY_CLEAR_ADMISSION_SQL} from "../lib/hoopfeed/story-supplemental-clear-admission.mjs";
test("existing claim/permit admission separates expiry from native identity and never claims",async()=>{
 const {claim}=setup();const owner=id(9),prefix="story-processed/"+owner+"/"+claim.job_id+"/"+claim.fence+"/", permit=id(6);
 const raw={permit_id:permit,permit_expires_at:new Date(4000).toISOString(),max_requests:20,claim:{...claim,video_path:prefix+"video.mp4",thumbnail_path:prefix+"thumbnail.jpg"}};
 const seen=[];const query=async(sql,params)=>{seen.push([sql,params]);return {rows:[{admission:raw}]};};
 const admission=await readExistingStoryClearAdmission({job:claim.job_id,permitId:permit,now:()=>0,query});
 assert.ok(admission);assert.equal(Object.hasOwn(admission.identity,"expires_at"),false);assert.equal(admission.pin.expires_at,raw.permit_expires_at);
 assert.equal(admission.approval.expires_at,raw.permit_expires_at);assert.equal(admission.approval.max_requests,raw.max_requests);assert.deepEqual(seen,[[STORY_CLEAR_ADMISSION_SQL,[claim.job_id,permit]]]);
 assert.equal(await readExistingStoryClearAdmission({job:claim.job_id,permitId:id(8),now:()=>0,query}),null);
 assert.equal(await readExistingStoryClearAdmission({job:claim.job_id,permitId:permit,requested:21,now:()=>0,query}),null);
});

import {STORY_SUPPLEMENTAL_NATIVE_SQL as nativeSql} from "../lib/hoopfeed/story-supplemental-native-broker.mjs";
import {X509Certificate} from "node:crypto";
import {bindStoryClearRoleStatement,validateStoryClearDbUrl,storyClearConnectionOptions,STORY_CLEAR_DB_LOGIN} from "./run-story-supplemental-clear-scan.mjs";
test("dedicated isolated session pooler and TLS identity are pinned",()=>{
 const ref="oibsppyngtbfaitlxlvl",host="aws-1-ap-northeast-2.pooler.supabase.com",user=STORY_CLEAR_DB_LOGIN+"."+ref;
 const base="postgresql://"+user+":fixture%40only@"+host+":5432/postgres";
 assert.equal(validateStoryClearDbUrl(base,ref).username,user);
 const opts=storyClearConnectionOptions(base,ref);
 assert.equal(opts.user,user); assert.equal(opts.password,"fixture@only");
 assert.equal(opts.port,5432);assert.equal(opts.host,host);
 assert.equal(opts.ssl.servername,host);assert.equal(opts.ssl.rejectUnauthorized,true);
 assert.equal(new X509Certificate(opts.ssl.ca).fingerprint256,"80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA");
 for(const bad of [base.replace(user,"postgres."+ref),base.replace(user,STORY_CLEAR_DB_LOGIN),base.replace(user,STORY_CLEAR_DB_LOGIN+".ucbdceaieyenljcwlhnj"),
  base.replace(host,"other.invalid"),base.replace(host,"aws-0-ap-northeast-2.pooler.supabase.com"),base.replace(host,"db."+ref+".supabase.co"),
  base.replace(":5432",":6543"),base.replace(":5432",""),base.replace(":fixture%40only",""),base.replace("%40","%zz"),
  base+"?sslmode=disable",base+"#fragment",base.replace("postgresql:","https:")]){
  assert.throws(()=>validateStoryClearDbUrl(bad,ref),/Unapproved dedicated Story clear database/);
 }
 assert.throws(()=>validateStoryClearDbUrl(base,"ucbdceaieyenljcwlhnj"));
 assert.throws(()=>validateStoryClearDbUrl("not-a-url",ref),/Unapproved dedicated Story clear database/);
});
test("clear routing cannot reach legacy claims/caption or unbound finish",()=>{
 const pin={permit_id:id(777),source_sha256:"d".repeat(64)},role="hoopcheck_story_supplemental_executor",fin="hoopcheck_story_machine_moderator";
 assert.equal(bindStoryClearRoleStatement(role,nativeSql.caption,[],pin),null);
 assert.equal(bindStoryClearRoleStatement(fin,nativeSql.finish,Array(8).fill("fixture"),null),null);
 assert.equal(bindStoryClearRoleStatement(role,"select claim_machine_story_scan($1)",[id(1)],pin),null);
 const begin=bindStoryClearRoleStatement(role,nativeSql.begin,Array(4).fill("fixture"),pin);
 assert.match(begin.statement,/begin_clear_scan_budgeted/);
 const finish=bindStoryClearRoleStatement(fin,nativeSql.finish,Array(8).fill("fixture"),pin);
 assert.match(finish.statement,/finish_clear_scan_receipt/);
 assert.deepEqual(finish.params.slice(-2),[pin.permit_id,pin.source_sha256]);
});

import {validateMachineScanDbUrl} from './run-story-video-machine-scan.mjs';
import {readFileSync} from 'node:fs';
test('merged legacy scanner login cannot cross into the dedicated clear lane',()=>{
 const ref='oibsppyngtbfaitlxlvl',legacy=`postgresql://hoopcheck_story_scan_login:fixture-only@db.${ref}.supabase.co:5432/postgres`,dedicated=`postgresql://${STORY_CLEAR_DB_LOGIN}.${ref}:fixture-only@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres`;
 assert.equal(validateMachineScanDbUrl(legacy,ref).username,'hoopcheck_story_scan_login');
 assert.throws(()=>validateStoryClearDbUrl(legacy,ref));
 assert.throws(()=>validateStoryClearDbUrl(dedicated.replace(STORY_CLEAR_DB_LOGIN,'hoopcheck_story_scan_login'),ref));
 assert.throws(()=>validateMachineScanDbUrl(dedicated,ref));
});
test('hosted clear workflow has only the default-dark isolated gate and exact protected secret path',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/story-supplemental-clear-scan-worker.yml',import.meta.url),'utf8');
 assert.match(workflow,/workflow_dispatch:/);
 assert.match(workflow,/github\.ref == 'refs\/heads\/main'/);
 assert.match(workflow,/vars\.HOOPCHECK_STORY_CLEAR_SCAN_ISOLATED_RUN_ENABLED == 'true'/);
 assert.match(workflow,/environment: hoopcheck-story-clear-isolated/);
 assert.match(workflow,/NEXT_PUBLIC_SUPABASE_URL: 'https:\/\/oibsppyngtbfaitlxlvl\.supabase\.co'/);
 assert.match(workflow,/HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED: 'false'/);
 assert.match(workflow,/HOOPCHECK_STORY_CLEAR_SCAN_DB_URL: \$\{\{ secrets\.STORY_CLEAR_SCAN_DB_URL \}\}/);
 assert.doesNotMatch(workflow,/inputs\.target|ucbdceaieyenljcwlhnj|hoopcheck-story-clear-production|schedule:|PRODUCTION_RUN_ENABLED/);
});

// Execute the real entry point in a clean child environment. Every supplied
// value is synthetic; the deliberately invalid DSN ensures that even a
// regressed runner cannot open a DB connection or reach a media provider.
const clearRunner=fileURLToPath(new URL('./run-story-supplemental-clear-scan.mjs',import.meta.url));
function clearRunnerResult(env, args=[id(1),id(6),'10']){
 const r=spawnSync(process.execPath,[clearRunner,...args],{encoding:'utf8',timeout:10000,env:{
  HOOPCHECK_STORY_CLEAR_SCAN_ENABLED:'true',
  HOOPCHECK_STORY_CLEAR_SCAN_DB_URL:'invalid-fixture-only',
  OPENAI_API_KEY:'fixture-only',SUPABASE_SERVICE_ROLE_KEY:'fixture-only',
  ...env
 }});
 assert.equal(r.error,undefined);return {status:r.status,stdout:r.stdout.trim(),stderr:r.stderr.trim()};
}
const prodClearEnv={NEXT_PUBLIC_SUPABASE_URL:'https://ucbdceaieyenljcwlhnj.supabase.co',HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL:'https://ucbdceaieyenljcwlhnj.supabase.co',HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED:'true',HOOPCHECK_STORY_CLEAR_SCAN_PRODUCTION_RUN_ENABLED:'true'};
const isolatedClearEnv={NEXT_PUBLIC_SUPABASE_URL:'https://oibsppyngtbfaitlxlvl.supabase.co',HOOPCHECK_APPROVED_ISOLATED_MEDIA_PROJECT_URL:'https://oibsppyngtbfaitlxlvl.supabase.co'};
test('runner: even exact approved production pin hard-refuses before reading credentials or validating a job',()=>{
 const held={status:0,stdout:'story_clear_scan: held (isolated only)',stderr:''};
 assert.deepEqual(clearRunnerResult(prodClearEnv),held);
 assert.deepEqual(clearRunnerResult({...prodClearEnv,OPENAI_API_KEY:'',SUPABASE_SERVICE_ROLE_KEY:'',HOOPCHECK_STORY_CLEAR_SCAN_DB_URL:''},[]),held);
});
test('runner: disabled, mismatched target, and isolated invalid-input behavior stay fail-closed',()=>{
 const unavailable={status:1,stdout:'',stderr:'story_clear_scan: unavailable'};
 assert.deepEqual(clearRunnerResult({...prodClearEnv,HOOPCHECK_STORY_CLEAR_SCAN_ENABLED:'false'}),{status:0,stdout:'story_clear_scan: disabled',stderr:''});
 assert.deepEqual(clearRunnerResult({...prodClearEnv,HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED:'false'}),unavailable);
 assert.deepEqual(clearRunnerResult({...prodClearEnv,HOOPCHECK_APPROVED_PRODUCTION_MEDIA_PROJECT_URL:isolatedClearEnv.NEXT_PUBLIC_SUPABASE_URL}),unavailable);
 assert.deepEqual(clearRunnerResult(isolatedClearEnv),unavailable);
});

import {storyDecoderEnv} from "../lib/hoopfeed/story-decoder-env.mjs";
test("clear runner does not stop or perform provider/read work after a refused or unknown begin",async()=>{
 for(const begin of [async()=>false,async()=>{throw Error("unknown");}]){
  const {opts,events}=setup();
  opts.broker.begin=begin;
  opts.broker.stop=async()=>{events.push("stop");return true;};
  opts.broker.readExact=async()=>{events.push("read");throw Error("unexpected read");};
  opts.reviewTransport=async()=>{events.push("provider");throw Error("unexpected provider");};
  assert.deepEqual(await runStorySupplementalClearWorker(opts),{state:"not_admitted",publication_authorized:false});
  assert.deepEqual(events,[]);
 }
});
test("clear workflow uses actual permit cap when optional ceiling is omitted; decoder env excludes credentials",()=>{
 const workflow=readFileSync(new URL("../.github/workflows/story-supplemental-clear-scan-worker.yml",import.meta.url),"utf8");
 const runner=readFileSync(new URL("./run-story-supplemental-clear-scan.mjs",import.meta.url),"utf8");
 assert.match(workflow,/max_requests:\s*\n[^]*?default: ''/);
 assert.ok(runner.includes('maxRaw===undefined||maxRaw===""?undefined:Number(maxRaw)'));
 assert.deepEqual(storyDecoderEnv({PATH:"/usr/bin",SUPABASE_SERVICE_ROLE_KEY:"fixture",OPENAI_API_KEY:"fixture",HOOPCHECK_STORY_CLEAR_SCAN_DB_URL:"fixture"}),{PATH:"/usr/bin",LANG:"C",LC_ALL:"C"});
});
