// Disposable exact committed DB contracts + real broker/worker wiring.
// Metadata/fixture bytes only; no provider, live project, upload or approval.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {readExistingStoryClearAdmission,STORY_CLEAR_ADMISSION_SQL,STORY_CLEAR_BUDGET_BEGIN_SQL} from "../../../lib/hoopfeed/story-supplemental-clear-admission.mjs";
import {createStorySupplementalClearBroker} from "../../../lib/hoopfeed/story-supplemental-clear-broker.mjs";
import {runStorySupplementalClearWorker} from "../../../lib/hoopfeed/story-supplemental-clear-worker.mjs";
import {STORY_SUPPLEMENTAL_NATIVE_SQL as statements} from "../../../lib/hoopfeed/story-supplemental-native-broker.mjs";
const {PGlite}=await import(process.env.DM_PGLITE||"@electric-sql/pglite");
const db=new PGlite();
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const job=id(1),owner=id(2),src=id(3),vid=id(4),thumb=id(5),fence=id(6),permit=id(7),wrong=id(8);
const video=Buffer.from("synthetic"),thumbnail=Buffer.from([255,216,255,217]);
const sha=b=>createHash("sha256").update(b).digest("hex");
const sh="a".repeat(64),vh=sha(video),th=sha(thumbnail),path="story-quarantine/"+owner+"/"+job+".mp4",
 prefix="story-processed/"+owner+"/"+job+"/"+fence+"/";
const machineRole="hoopcheck_story_machine_moderator",executorRole="hoopcheck_story_supplemental_executor",stopperRole="hoopcheck_story_supplemental_stopper";
const q=async(sql,params)=>(await db.query(sql,params)).rows;
const count=async(table)=>Number((await q("select count(*) n from hoopcheck_story_inspection."+table))[0].n);
const asRole=role=>async(statement,params)=>{
 await db.exec("SET ROLE "+role);
 try{return {rows:await q(statement,params)};}finally{await db.exec("RESET ROLE");}
};
try{
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA storage;CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE TABLE storage.buckets(id text primary key,public boolean);
 CREATE TABLE storage.objects(id uuid primary key,version text,name text,bucket_id text,archived_at timestamptz,is_delete_marker bool default false,is_versioned bool default false,metadata jsonb);
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 CREATE TABLE public.hoop_story_video_jobs(id uuid primary key,owner_id uuid,state text,created_at timestamptz DEFAULT now(),object_path text,size_bytes bigint,content_type text,declared_duration_ms integer);
 INSERT INTO storage.buckets VALUES('hoopfeed-private-videos',false);
 INSERT INTO storage.objects VALUES('${src}','s1','${path}','hoopfeed-private-videos',null,false,false,'{"size":42,"mimetype":"video/mp4"}'),('${vid}','v1','${prefix}video.mp4','hoopfeed-private-videos',null,false,false,'{"mimetype":"video/mp4"}'),('${thumb}','t1','${prefix}thumbnail.jpg','hoopfeed-private-videos',null,false,false,'{"mimetype":"image/jpeg"}');
 INSERT INTO public.hoop_story_video_jobs(id,owner_id,state,object_path,size_bytes,content_type,declared_duration_ms) VALUES('${job}','${owner}','awaiting_moderation','${path}',42,'video/mp4',1000);
 `);
 // Exact baseline migrations for technical claim, output identity, machine
 // claim/finish and one-use reservation. Use only output_current from review
 // lifecycle because no review/publication function is exercised here.
 for(const f of ["20261222120100_hoop_story_video_inspection.sql","20261222120200_hoop_story_video_transcode.sql"])
  await db.exec(await readFile(new URL("../../migrations/"+f,import.meta.url),"utf8"));
 const reviewBody=await readFile(new URL("../../migrations/20261222120300_hoop_story_video_review_lifecycle.sql",import.meta.url),"utf8");
 const start=reviewBody.indexOf("CREATE FUNCTION hoopcheck_story_inspection.output_current("),end=reviewBody.indexOf("$f$;",start)+4;
 assert.ok(start>=0&&end>start);await db.exec(reviewBody.slice(start,end));
 for(const f of ["20261222120400_hoop_story_video_automated_moderation.sql","20261222120500_hoop_story_supplemental_reservations.sql"])
  await db.exec(await readFile(new URL("../../migrations/"+f,import.meta.url),"utf8"));
 await db.exec(await readFile(new URL("../story_technical_budget_review_only.sql",import.meta.url),"utf8"));
 await db.exec(await readFile(new URL("../story_supplemental_clear_existing_claim_review_only.sql",import.meta.url),"utf8"));
 const directExecutor=asRole(executorRole),executor=(s,p)=>directExecutor(s===statements.begin?STORY_CLEAR_BUDGET_BEGIN_SQL:s,p),stopper=asRole(stopperRole),machine=asRole(machineRole);
 const read=()=>readExistingStoryClearAdmission({job,permitId:permit,query:executor});
 assert.equal(await read(),null);assert.equal(await count("machine_scans"),0);
 await db.exec(`UPDATE public.hoop_story_video_jobs SET inspection_state='verified',inspected_object='${src}',inspected_version='s1',inspected_sha256='${sh}',inspected_duration_ms=1000,inspected_width=160,inspected_height=90,inspected_audio=false WHERE id='${job}';
 INSERT INTO hoopcheck_story_inspection.transcodes(job_id,fence,lease_until,attempts,state,source_digest,video_id,video_version,video_sha256,thumbnail_id,thumbnail_version,thumbnail_sha256)
 VALUES('${job}','${fence}',now()+interval '5 minutes',1,'ready','${sh}','${vid}','v1','${vh}','${thumb}','t1','${th}');
 UPDATE hoopcheck_story_inspection.machine_config SET enabled=true;
 UPDATE hoopcheck_story_inspection.supplemental_config SET enabled=true;`);
 // Missing approval is not a claim. The old CLI would consume one here.
 assert.equal(await read(),null);assert.equal(await count("machine_scans"),0);assert.equal(await count("supplemental_permits"),0);
 await assert.rejects(asRole("service_role")(STORY_CLEAR_ADMISSION_SQL,[job,permit]));
 // The operator creates the real one-use claim and permit within one
 // transaction. Here test the rollback case on missing approval first.
 const claimSql="SELECT hoopcheck_story_inspection.claim_machine_story_scan($1::uuid) AS claim";
 await db.exec("BEGIN");const withdrawn=(await machine(claimSql,[job])).rows[0].claim;
 assert.equal(withdrawn.state,"claimed");await db.exec("ROLLBACK");assert.equal(await count("machine_scans"),0);
 // Disposable explicit authorization, exact output hash/claim identity,
 // no guess and no provider. Commit both or neither.
 await db.exec("BEGIN");
 const claim=(await machine(claimSql,[job])).rows[0].claim;
 assert.equal(claim.state,"claimed");assert.equal(claim.video_sha256,vh);assert.equal(claim.audio,false);
 await q("INSERT INTO hoopcheck_story_inspection.supplemental_permits(permit_id,job_id,scan_id,video_sha256,expires_at,max_requests,enabled) VALUES($1,$2,$3,$4,$5,20,true)",[permit,job,claim.scan_id,vh,claim.expires_at]);
 await db.exec("COMMIT");
 assert.equal(await readExistingStoryClearAdmission({job,permitId:wrong,query:executor}),null);
 assert.equal(await count("machine_scans"),1);assert.equal(await count("supplemental_permits"),1);
 const admission=await read();assert.ok(admission);assert.equal(admission.claim.scan_id,claim.scan_id);assert.ok(!Object.hasOwn(admission.identity,"expires_at"));
 assert.ok(Object.hasOwn(admission.pin,"expires_at"));assert.equal(admission.approval.max_requests,20);
 assert.equal(await readExistingStoryClearAdmission({job,permitId:permit,requested:21,query:executor}),null);
 let providerCalls=0,reads=0;
 const makeBroker=()=>createStorySupplementalClearBroker({identity:admission.identity,executorQuery:executor,stopperQuery:stopper,machineQuery:machine,
  readExact:async()=>{reads++;return {video,thumbnail}},readTranscript:async()=>null,
  assertRoleBinding:async(role,identity)=>[executorRole,stopperRole,machineRole].includes(role)&&Object.keys(admission.identity).every(k=>identity[k]===admission.identity[k])&&Date.now()<Date.parse(admission.pin.expires_at)});
 const opts={claim:admission.claim,approval:admission.approval,apiKey:"mock-only",inspect:async()=>({state:"verified",sha256:vh,audio:false,duration_ms:1000}),
 extract:async()=>Array(4).fill(thumbnail),reviewTransport:async url=>{providerCalls++;const r=new Response(JSON.stringify({results:[{flagged:false}]}),{status:200,headers:{"Content-Type":"application/json"}});Object.defineProperty(r,"url",{value:url});return r;}};
 const broker=makeBroker();assert.equal(await broker.assertScanCurrent(admission.identity),true);
 // No local byte allowance: begin remains unconsumed and no reads occur.
 assert.equal(await broker.begin(admission.identity),false);
 await assert.rejects(directExecutor(statements.begin,[permit,job,claim.scan_id,vh]));
 await assert.rejects(asRole("service_role")(STORY_CLEAR_BUDGET_BEGIN_SQL,[permit,job,claim.scan_id,vh]));
 const enableBudget=cap=>q("UPDATE hoopcheck_story_inspection.technical_budget_config SET enabled=true,approved_month=(date_trunc('month',now() AT TIME ZONE 'UTC'))::date,verified_at=now()-interval '1 minute',verified_until=now()+interval '1 hour',allowance_evidence_sha256=$1,max_monthly_egress_bytes=$2,max_lifetime_output_bytes=1000000",[sh,cap]);
 await enableBudget(53477375);assert.equal(await broker.begin(admission.identity),false);
 assert.equal(await read()!==null,true);
 await enableBudget(106954752);
 const budgetUsed=async()=>Number((await q("SELECT coalesce(sum(reserved_egress_bytes),0) n FROM hoopcheck_story_inspection.technical_budget_months"))[0].n);
 assert.equal(await budgetUsed(),0);
 // Simulate a racing duplicate AFTER another attempt owns the permit.
 // Explicit failed begin must not stop the owner's permit or read any bytes.
 assert.equal(await broker.begin(admission.identity),true);assert.equal(await budgetUsed(),53477376);
 const duplicate=await runStorySupplementalClearWorker({...opts,broker:makeBroker()});
 assert.equal(duplicate.state,"not_admitted");assert.equal(reads,0);assert.equal(providerCalls,0);assert.equal(await budgetUsed(),53477376);
 assert.equal((await q("SELECT stopped FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=$1",[permit]))[0].stopped,false);
 assert.equal(await read(),null); // started permit cannot be recovered/replayed
 // Restore disposable fixture-only pre-admission state to exercise one exact
 // full successful run on the real broker/role/permit/receipt functions.
 await q("UPDATE hoopcheck_story_inspection.supplemental_permits SET started_at=NULL WHERE permit_id=$1",[permit]);
 const outcome=await runStorySupplementalClearWorker({...opts,broker:makeBroker()});assert.equal(outcome.state,"stopped_clear");assert.equal(outcome.publication_authorized,false);assert.equal(await budgetUsed(),106954752);
 assert.equal(reads,1);assert.equal(providerCalls,5);assert.equal(await count("supplemental_requests"),5);
 assert.equal((await q("SELECT decision FROM hoopcheck_story_inspection.machine_scans WHERE job_id=$1",[job]))[0].decision,"clean_candidate");
 assert.equal((await q("SELECT stopped FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=$1",[permit]))[0].stopped,true);
 assert.equal(await read(),null);assert.equal((await runStorySupplementalClearWorker({...opts,broker:makeBroker()})).state,"not_admitted");
 assert.equal(providerCalls,5);
 console.log("PASS exact real role/claim/permit+broker/worker: absent/mismatched/unapproved reads never claim; atomic issuer rollback; real issued ID admission; duplicate refused without stopping owner; full fixture receipts -> stopped clean_candidate, replay denied. No real media/provider.");
}finally{await db.close();}
