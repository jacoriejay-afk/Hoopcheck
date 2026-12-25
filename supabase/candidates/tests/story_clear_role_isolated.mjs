// Actual disconnected PG17 role/permit/worker fixture. No provider, secret, hosted data or release action.

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {readExistingStoryClearAdmission} from "../../../lib/hoopfeed/story-supplemental-clear-admission.mjs";
import {createStorySupplementalClearBroker} from "../../../lib/hoopfeed/story-supplemental-clear-broker.mjs";
import {runStorySupplementalClearWorker} from "../../../lib/hoopfeed/story-supplemental-clear-worker.mjs";
import {bindStoryClearRoleStatement,validateStoryClearDbUrl,STORY_CLEAR_LOGIN_CHECK_SQL,STORY_CLEAR_DB_LOGIN,STORY_CLEAR_DB_ROLE} from "../../../scripts/run-story-supplemental-clear-scan.mjs";
const {PGlite}=await import(process.env.DM_PGLITE||"@electric-sql/pglite");
const db=new PGlite();
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const job=id(1),owner=id(2),src=id(3),vid=id(4),thumb=id(5),fence=id(6),permit=id(7),wrong=id(8);
const sha=b=>createHash("sha256").update(b).digest("hex");
const sh="a".repeat(64),vh=sha("synthetic"),th=sha(Buffer.from([255,216,255,217])),path="story-quarantine/"+owner+"/"+job+".mp4",prefix="story-processed/"+owner+"/"+job+"/"+fence+"/";
const q=async(s,p)=> (await db.query(s,p)).rows;
const role=STORY_CLEAR_DB_ROLE,machine="hoopcheck_story_machine_moderator",executor="hoopcheck_story_supplemental_executor",stopper="hoopcheck_story_supplemental_stopper",ns="hoopcheck_story_inspection.";
async function asRole(role,stmt,params){await db.exec("SET ROLE "+role);try{return await q(stmt,params);}finally{await db.exec("RESET ROLE");}}
async function asLogin(stmt,params){return await asRole(role,stmt,params);}
const count=async(t)=>Number((await q("select count(*) as n from "+ns+t))[0].n);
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
 const migration=async n=>db.exec(await readFile(new URL("../../migrations/"+n,import.meta.url),"utf8"));
 for(const n of ["20261222120100_hoop_story_video_inspection.sql","20261222120200_hoop_story_video_transcode.sql"])await migration(n);
 const review=await readFile(new URL("../../migrations/20261222120300_hoop_story_video_review_lifecycle.sql",import.meta.url),"utf8");
 const start=review.indexOf("CREATE FUNCTION hoopcheck_story_inspection.output_current("),end=review.indexOf("$f$;",start)+4;
 assert.ok(start>=0&&end>start);await db.exec(review.slice(start,end));
 for(const n of ["20261222120400_hoop_story_video_automated_moderation.sql","20261222120500_hoop_story_supplemental_reservations.sql"])await migration(n);
 for(const n of ["story_technical_budget_review_only.sql","story_supplemental_clear_existing_claim_review_only.sql","story_clear_dedicated_role_review_only.sql"])await db.exec(await readFile(new URL("../"+n,import.meta.url),"utf8"));
 const names=[["read_existing_supplemental_clear_claim","read_clear_scan_admission","uuid,uuid","uuid,uuid"],["begin_supplemental_attempt","begin_clear_scan_internal","uuid,uuid,uuid,text","uuid,uuid,uuid,text"],["begin_supplemental_clear_budgeted","begin_clear_scan_budgeted","uuid,uuid,uuid,text","uuid,uuid,uuid,text"],["check_supplemental_scan","check_clear_scan","uuid,uuid,uuid,text,text,text","uuid,uuid,uuid,text,text,text,uuid"],["reserve_supplemental_request","reserve_clear_scan_request","uuid,uuid,uuid,text,integer,text,text","uuid,uuid,uuid,text,integer,text,text"],["settle_supplemental_request","settle_clear_scan_request","uuid,uuid,uuid,text,integer,text,text,text,text","uuid,uuid,uuid,text,integer,text,text,text,text"],["stop_supplemental_attempt","stop_clear_scan_attempt","uuid,uuid,uuid,text","uuid,uuid,uuid,text"],["finish_machine_story_scan","finish_clear_scan_receipt","uuid,uuid,uuid,text,text,text,text,text","uuid,uuid,uuid,text,text,text,text,text,uuid,text"]];
 // Creating a disposable LOGIN only in the disconnected fixture verifies the
 // actual role membership boundary; production provisioning remains held.
 await db.exec("CREATE ROLE "+STORY_CLEAR_DB_LOGIN+" LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION; GRANT "+role+" TO "+STORY_CLEAR_DB_LOGIN);
 assert.equal(validateStoryClearDbUrl("postgresql://"+STORY_CLEAR_DB_LOGIN+".oibsppyngtbfaitlxlvl:fixture-only@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres","oibsppyngtbfaitlxlvl").username,STORY_CLEAR_DB_LOGIN+".oibsppyngtbfaitlxlvl");
 assert.throws(()=>validateStoryClearDbUrl("postgresql://postgres.oibsppyngtbfaitlxlvl:fixture-only@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres","oibsppyngtbfaitlxlvl"));
 assert.throws(()=>validateStoryClearDbUrl("postgresql://"+STORY_CLEAR_DB_LOGIN+".ucbdceaieyenljcwlhnj:fixture-only@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres","ucbdceaieyenljcwlhnj"));
 for(const [oldName,newName,oldSig,newSig] of names){
  const actual=await q("select has_function_privilege($1,$2,'EXECUTE') as allowed;",[role,ns+newName+"("+newSig+")"]);
  assert.equal(actual[0].allowed,newName!=="begin_clear_scan_internal");
  assert.equal((await q("select has_function_privilege($1,$2,'EXECUTE') as allowed;",[role,ns+oldName+"("+oldSig+")"]))[0].allowed,false);
 }
 for(const f of ["claim_machine_story_scan(uuid)","reserve_supplemental_caption(uuid,uuid,uuid,text,text)"])assert.equal((await q("select has_function_privilege($1,$2,'EXECUTE') as allowed",[role,ns+f]))[0].allowed,false);
 for(const t of ["supplemental_permits","supplemental_requests","machine_scans","technical_budget_config","technical_budget_months"])assert.equal((await q("select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE') as allowed",[role,ns+t]))[0].allowed,false);
 for(const r of [machine,executor,stopper,"postgres"])assert.equal((await q("select pg_has_role('hoopcheck_story_clear_scan_login',$1,'MEMBER') as allowed",[r]))[0].allowed,false);
 const invoke=(name,args)=>asLogin("select "+ns+name+"("+args.map((_,i)=>"$"+(i+1)).join(",")+") as result",args).then(r=>r[0].result);
 const admitted=()=>invoke("read_clear_scan_admission",[job,permit]);
 assert.equal(await admitted(),null);
 await db.exec(`UPDATE public.hoop_story_video_jobs SET inspection_state='verified',inspected_object='${src}',inspected_version='s1',inspected_sha256='${sh}',inspected_duration_ms=1000,inspected_width=160,inspected_height=90,inspected_audio=false WHERE id='${job}';
 INSERT INTO hoopcheck_story_inspection.transcodes(job_id,fence,lease_until,attempts,state,source_digest,video_id,video_version,video_sha256,thumbnail_id,thumbnail_version,thumbnail_sha256) VALUES('${job}','${fence}',now()+interval '5 minutes',1,'ready','${sh}','${vid}','v1','${vh}','${thumb}','t1','${th}');
 UPDATE hoopcheck_story_inspection.machine_config SET enabled=true;
 UPDATE hoopcheck_story_inspection.supplemental_config SET enabled=true;`);
 assert.equal(await admitted(),null);assert.equal(await count("machine_scans"),0);
 const claim=(await asRole(machine,"select "+ns+"claim_machine_story_scan($1::uuid) as claim",[job]))[0].claim;
 assert.equal(claim.state,"claimed");
 await q("INSERT INTO "+ns+"supplemental_permits(permit_id,job_id,scan_id,video_sha256,expires_at,max_requests,enabled) VALUES($1,$2,$3,$4,$5,20,true)",[permit,job,claim.scan_id,vh,claim.expires_at]);
 const base=[permit,job,claim.scan_id,vh],finish=[job,claim.scan_id,fence,vh,th,sh,"clear","no_audio",permit,sh],check=[job,claim.scan_id,fence,vh,th,sh,permit];
 assert.equal((await admitted()).claim.scan_id,claim.scan_id);
 assert.equal(await invoke("read_clear_scan_admission",[job,wrong]),null);
 assert.equal(await invoke("check_clear_scan",check),true);
 assert.equal(await invoke("check_clear_scan",[...check.slice(0,-1),wrong]),false);
 assert.equal(await invoke("stop_clear_scan_attempt",base),false);
 assert.equal(await invoke("begin_clear_scan_budgeted",base),false);
 assert.equal(await invoke("finish_clear_scan_receipt",finish),false);
 await q("UPDATE "+ns+"technical_budget_config SET enabled=true,approved_month=(date_trunc('month',now() at time zone 'UTC'))::date,verified_at=now()-interval '1 minute',verified_until=now()+interval '1 hour',allowance_evidence_sha256=$1,max_monthly_egress_bytes=106954752,max_lifetime_output_bytes=1000000",[sh]);
 await db.exec("BEGIN");
 // Error cases with a transaction are tested using explicit ACL reads before
 // opening it; the fixture's full direct lifecycle rolls back afterward.

 assert.equal(await invoke("begin_clear_scan_budgeted",base),true);
 assert.equal(await invoke("begin_clear_scan_budgeted",base),false);
 assert.equal(await admitted(),null);
 assert.equal(Number((await q("select sum(reserved_egress_bytes) as n from "+ns+"technical_budget_months"))[0].n),53477376);
 assert.equal(await invoke("reserve_clear_scan_request",[...base,1,sh,"text"]),false);
 assert.equal(await invoke("reserve_clear_scan_request",[...base,1,sh,"image_url"]),true);
 assert.equal(await invoke("settle_clear_scan_request",[...base,1,sh,"image_url","no_signal",th]),true);
 await db.exec("SAVEPOINT partial");
 assert.equal(await invoke("stop_clear_scan_attempt",base),true);
 assert.equal(await invoke("finish_clear_scan_receipt",finish),false); // incomplete receipt count
 await db.exec("ROLLBACK TO SAVEPOINT partial");
 assert.equal(await invoke("finish_clear_scan_receipt",finish),false);
 // A duplicate cannot finish and cannot mark a different permit.
 assert.equal(await invoke("finish_clear_scan_receipt",[...finish.slice(0,8),wrong,sh]),false);
 for(let i=2;i<=5;i++){assert.equal(await invoke("reserve_clear_scan_request",[...base,i,sh,"image_url"]),true);assert.equal(await invoke("settle_clear_scan_request",[...base,i,sh,"image_url","no_signal",th]),true);}
 assert.equal(await invoke("finish_clear_scan_receipt",finish),false); // still active
 assert.equal(await invoke("stop_clear_scan_attempt",base),true);
 assert.equal(await invoke("finish_clear_scan_receipt",[...finish.slice(0,9),th]),false); // changed source
 assert.equal(await invoke("finish_clear_scan_receipt",finish),true);
 assert.equal(await invoke("finish_clear_scan_receipt",finish),false);
 assert.equal((await q("select decision from "+ns+"machine_scans where job_id=$1",[job]))[0].decision,"clean_candidate");
 await db.exec("ROLLBACK");
 assert.equal(Number((await q("select coalesce(sum(reserved_egress_bytes),0) as n from "+ns+"technical_budget_months"))[0].n),0);
 const routed=(logical,pin)=>async(stmt,args)=>{
  const b=bindStoryClearRoleStatement(logical,stmt,args,pin);
  return b?{rows:await asRole(role,b.statement,b.params)}:{rows:[{accepted:false}]};
 };
 const admission=await readExistingStoryClearAdmission({job,permitId:permit,query:routed(executor,null)});
 assert.ok(admission);assert.equal(admission.claim.scan_id,claim.scan_id);
 const broker=createStorySupplementalClearBroker({identity:admission.identity,executorQuery:routed(executor,admission.pin),stopperQuery:routed(stopper,admission.pin),machineQuery:routed(machine,admission.pin),
  readExact:async()=>({video:Buffer.from("synthetic"),thumbnail:Buffer.from([255,216,255,217])}),readTranscript:async()=>null,assertRoleBinding:async()=>true});
 let calls=0;
 const out=await runStorySupplementalClearWorker({claim:admission.claim,approval:admission.approval,broker,apiKey:"fixture-only",inspect:async()=>({state:"verified",sha256:vh,audio:false,duration_ms:1000}),extract:async()=>Array(4).fill(Buffer.from([255,216,255,217])),
  reviewTransport:async url=>{calls++;const r=new Response(JSON.stringify({results:[{flagged:false}]}),{status:200,headers:{"Content-Type":"application/json"}});Object.defineProperty(r,"url",{value:url});return r;}});
 assert.equal(out.state,"stopped_clear");assert.equal(out.publication_authorized,false);assert.equal(calls,5);
 assert.equal(Number((await q("select sum(reserved_egress_bytes) as n from "+ns+"technical_budget_months"))[0].n),53477376);
 assert.equal(await admitted(),null);
 await db.exec("SET SESSION AUTHORIZATION "+STORY_CLEAR_DB_LOGIN);
 const identity=await q(STORY_CLEAR_LOGIN_CHECK_SQL);
 assert.equal(identity[0].login_role,STORY_CLEAR_DB_LOGIN);assert.equal(identity[0].effective_role,STORY_CLEAR_DB_LOGIN);
 assert.equal(identity[0].limited_login,true);assert.equal(identity[0].exact_membership,true);assert.equal(identity[0].no_direct_privileges,true);
 for(const r of [machine,executor,stopper,"postgres"])await assert.rejects(db.exec("SET ROLE "+r));
 await db.exec("SET ROLE "+role);
 assert.equal((await q("select current_user as role"))[0].role,role);
 await assert.rejects(q("select * from "+ns+"supplemental_permits"));
 await assert.rejects(q("select "+ns+"claim_machine_story_scan($1::uuid)",[job]));
 console.log("PASS actual disconnected Story clear role/ACL; no legacy claim/caption/begin/finish, exact signed permit/start/stop/receipt + shared egress budget, role isolation and replay denial.");
}finally{await db.close();}
