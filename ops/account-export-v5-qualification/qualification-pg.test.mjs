import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE||"@electric-sql/pglite");
const root=new URL("../../",import.meta.url);
const file=new URL("supabase/tests/account_export_comment_checks_v5_isolated.sql",root);
const expand=(s,u)=>s.split("\n").map(l=>l.startsWith("\\ir ")?load(new URL(l.slice(4).trim(),u)):l.startsWith("\\")?"":l).join("\n");
const load=u=>expand(readFileSync(fileURLToPath(u),"utf8"),u);
const before=readFileSync(fileURLToPath(file),"utf8").split("\\ir ../candidates/account_export_comment_checks_v5_review_only.sql")[0];
const forward=load(new URL("supabase/candidates/account_export_comment_checks_v5_review_only.sql",root));
const db=new PGlite();
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
const r=async(sql,args=[]) => (await q(sql,args))[0]?.value;
const uid="aaaaaaaa-aaaa-4aaa-8aaa-000000000900",sid="aaaaaaaa-aaaa-4aaa-8aaa-000000000901",permit="aaaaaaaa-aaaa-4aaa-8aaa-000000000902",job="aaaaaaaa-aaaa-4aaa-8aaa-000000000903",wrong="aaaaaaaa-aaaa-4aaa-8aaa-000000000904",foreign="22222222-2222-4222-8222-222222222222",sha="1".repeat(40),run=1000;
const recoveryMode=process.argv.includes("--historical-recovery"), priorPermit="2f6f1704-589b-43bc-857b-05dd94b7ecf6",priorJob="46a1c7f4-e1fa-4b97-8ad5-73d8ad9f7e7a",priorRun=52136583568,priorRev="a4091db906216a6f4851fb7115929beaa5ba0fdc",priorExpiry="2026-12-27 16:35:08.916615+00";
const priorRpc=(action)=>r("SELECT public.account_export_v5_qualification_once($1,$2,$3,$4,NULL,NULL) value",[priorPermit,priorRun,priorRev,action]);
const jwt=async(role,who=null,session=null)=>{await db.exec("RESET ROLE; SET ROLE "+role);await q("SELECT set_config('request.jwt.claims',$1,false)",[JSON.stringify({role,sub:who,session_id:session,session_active:"true",mfa:"true"})]);};
const rpc=(a,o=null,s=null)=>r("SELECT public.account_export_v5_qualification_once($1,$2,$3,$4,$5,$6) value",[permit,run,sha,a,o,s]);
const owner=(a,j=job)=>r("SELECT public.account_export_job($1,$2,0) value",[a,j]);
const parkedOld="aaaaaaaa-aaaa-4aaa-8aaa-000000000910",parkedFresh="aaaaaaaa-aaaa-4aaa-8aaa-000000000911",parkedOwnerOld="aaaaaaaa-aaaa-4aaa-8aaa-000000000912",parkedOwnerFresh="aaaaaaaa-aaaa-4aaa-8aaa-000000000913",competing="aaaaaaaa-aaaa-4aaa-8aaa-000000000914";
const historyNegatives=async(action,who=null,session=null)=>{
 if(!recoveryMode)return;
 const mutations=[
  ["UPDATE hoopcheck_export_private.v5_qualification_permit SET state='prepared' WHERE permit_id=$1","UPDATE hoopcheck_export_private.v5_qualification_permit SET state='failed' WHERE permit_id=$1"],
  ["UPDATE hoopcheck_export_private.v5_qualification_permit SET owner_id='22222222-2222-4222-8222-222222222222' WHERE permit_id=$1","UPDATE hoopcheck_export_private.v5_qualification_permit SET owner_id=NULL WHERE permit_id=$1"],
  ["UPDATE hoopcheck_export_private.v5_qualification_permit SET revision=repeat('2',40) WHERE permit_id=$1","UPDATE hoopcheck_export_private.v5_qualification_permit SET revision='a4091db906216a6f4851fb7115929beaa5ba0fdc' WHERE permit_id=$1"],
  ["UPDATE hoopcheck_export_private.v5_qualification_permit SET ready_ttl_checked=true WHERE permit_id=$1","UPDATE hoopcheck_export_private.v5_qualification_permit SET ready_ttl_checked=false WHERE permit_id=$1"]
 ];
 for(const [mutate,restore] of mutations){await db.exec("RESET ROLE");await q(mutate,[priorPermit]);await jwt("service_role");await assert.rejects(rpc(action,who,session),/Exact historical qualification fence held/);await db.exec("RESET ROLE");await q(restore,[priorPermit]);}
 await q("INSERT INTO hoopcheck_export_private.v5_qualification_permit(permit_id,job_id,github_run,revision,expires_at) VALUES($1,$2,3000,repeat('3',40),now()+interval '10 minutes')",[wrong,competing]);
 await jwt("service_role");await assert.rejects(rpc(action,who,session),/Exact historical qualification fence held/);await db.exec("RESET ROLE");await q("DELETE FROM hoopcheck_export_private.v5_qualification_permit WHERE permit_id=$1",[wrong]);
 await q("INSERT INTO auth.users(id,email_confirmed_at,email,role) VALUES($1,now(),$2,'authenticated')",[competing,"export-v5-"+priorPermit+"@example.invalid"]);
 await jwt("service_role");await assert.rejects(rpc(action,who,session),/Exact historical qualification fence held/);await db.exec("RESET ROLE");await q("DELETE FROM auth.users WHERE id=$1",[competing]);
 for(const historicalAction of ["reserve","bind","work","finish","abort"]){await jwt("service_role");await assert.rejects(priorRpc(historicalAction),/Historical qualification is sealed/);}
 await db.exec("RESET ROLE");
};
const inactivePhase=async(action,who=null,session=null)=>{
 for(const [insert,remove] of [
  ["INSERT INTO cron.job VALUES(true,'fixture-other','SELECT public.run_account_export_worker()')","DELETE FROM cron.job"],
  ["INSERT INTO hoopcheck_deletion_private.worker_state VALUES(now()+interval '1 hour')","DELETE FROM hoopcheck_deletion_private.worker_state"],
  ["UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true","UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=false"],
  ["UPDATE hoopcheck_deletion_private.v5_fixture_history SET ok=false","UPDATE hoopcheck_deletion_private.v5_fixture_history SET ok=true"],
  ["INSERT INTO public.account_deletion_requests(id,user_id,status) VALUES('"+competing+"','"+foreign+"','pending')","DELETE FROM public.account_deletion_requests WHERE id='"+competing+"'"]
 ]){
  await db.exec("RESET ROLE; "+insert);await jwt("service_role");await assert.rejects(rpc(action,who,session),/Competing Test export or deletion lane/);await db.exec("RESET ROLE; "+remove);
 }
 // Offline-only simulation of a queue-drift writer with catalog authority.
 // Never disable the guard on the hosted Test database.
 await db.exec("RESET ROLE; ALTER TABLE hoopcheck_export_private.jobs DISABLE TRIGGER v5_qualification_job_guard");
 await q("INSERT INTO hoopcheck_export_private.jobs(id,owner_id,scope_version,state) VALUES($1,$2,'owned-records-v5-comment-checks','queued')",[competing,foreign]);
 await db.exec("ALTER TABLE hoopcheck_export_private.jobs ENABLE TRIGGER v5_qualification_job_guard");
 await jwt("service_role");await assert.rejects(rpc(action,who,session),/Qualification reservation held|Qualification owner held|Exact one queued job required/);
 await db.exec("RESET ROLE");await q("DELETE FROM hoopcheck_export_private.jobs WHERE id=$1",[competing]);
};
try{
 await db.exec(expand(before,file).replaceAll("current_database()<>'hoopcheck_arena_export_v2_test'","current_database()<>'template1'"));
 await db.exec(forward);
 await db.exec("RESET ROLE; DELETE FROM hoopcheck_export_private.events; DELETE FROM hoopcheck_export_private.records; DELETE FROM hoopcheck_export_private.jobs; UPDATE hoopcheck_export_private.policy SET enabled=false,scope_version=NULL,download_ttl=NULL,max_attempts=NULL,retry_delay=NULL,request_interval=NULL,max_rows=NULL;");
 await db.exec("ALTER TABLE auth.users ADD COLUMN email text,ADD COLUMN role text,ADD COLUMN is_anonymous boolean DEFAULT false,ADD COLUMN banned_until timestamptz; CREATE TABLE auth.sessions(id uuid,user_id uuid,not_after timestamptz,oauth_client_id uuid); CREATE TABLE auth.mfa_factors(user_id uuid); CREATE SCHEMA cron; CREATE TABLE cron.job(active boolean,jobname text,command text); CREATE TABLE hoopcheck_deletion_private.worker_config(singleton boolean,worker_enabled boolean); INSERT INTO hoopcheck_deletion_private.worker_config VALUES(true,false); CREATE TABLE hoopcheck_deletion_private.worker_state(lease_until timestamptz);");
 // Disposable-only stubs model the actual Test history helper and parked rows.
 await db.exec("ALTER TABLE public.account_deletion_requests ADD COLUMN id uuid; CREATE TABLE hoopcheck_deletion_private.apple_step6_preparation_permit(request_id uuid,owner_id uuid); CREATE TABLE hoopcheck_deletion_private.apple_step6_fresh_preparation_permit(request_id uuid,owner_id uuid); CREATE TABLE hoopcheck_deletion_private.v5_fixture_history(ok boolean); INSERT INTO hoopcheck_deletion_private.v5_fixture_history VALUES(true); CREATE FUNCTION hoopcheck_deletion_private.apple_step6_fresh_history_matches() RETURNS boolean LANGUAGE sql AS $$SELECT ok FROM hoopcheck_deletion_private.v5_fixture_history$$;");
 await q("INSERT INTO public.account_deletion_requests(id,user_id,status) VALUES($1,$2,'processing'),($3,$4,'processing')",[parkedOld,parkedOwnerOld,parkedFresh,parkedOwnerFresh]);
 await q("INSERT INTO hoopcheck_deletion_private.apple_step6_preparation_permit VALUES($1,$2)",[parkedOld,parkedOwnerOld]);
 await q("INSERT INTO hoopcheck_deletion_private.apple_step6_fresh_preparation_permit VALUES($1,$2)",[parkedFresh,parkedOwnerFresh]);
 await db.exec(readFileSync(new URL("supabase/candidates/account_export_v5_signed_qualification_review_only.sql",root),"utf8").replace(/ROLLBACK;\s*$/,"COMMIT;"));
 if(recoveryMode){
  await q("INSERT INTO hoopcheck_export_private.v5_qualification_permit(permit_id,job_id,github_run,revision,expires_at,state) VALUES($1,$2,$3,$4,$5,'failed')",[priorPermit,priorJob,priorRun,priorRev,priorExpiry]);
  await db.exec("DROP TRIGGER v5_qualification_job_guard ON hoopcheck_export_private.jobs; REVOKE EXECUTE ON FUNCTION public.account_export_v5_qualification_once(uuid,bigint,text,text,uuid,uuid) FROM service_role;");
  const recovery=readFileSync(new URL("supabase/candidates/account_export_v5_signed_qualification_recovery_review_only.sql",root),"utf8");
  const priorSnapshot=await r("SELECT to_jsonb(p) value FROM hoopcheck_export_private.v5_qualification_permit p WHERE permit_id=$1",[priorPermit]);
  await db.exec(recovery);
  assert.deepEqual(await r("SELECT to_jsonb(p) value FROM hoopcheck_export_private.v5_qualification_permit p WHERE permit_id=$1",[priorPermit]),priorSnapshot);
  assert.equal(await r("SELECT has_function_privilege('service_role','public.account_export_v5_qualification_once(uuid,bigint,text,text,uuid,uuid)','EXECUTE') value"),false);
  assert.equal(await r("SELECT count(*)::int value FROM pg_trigger WHERE tgrelid='hoopcheck_export_private.jobs'::regclass AND tgname='v5_qualification_job_guard'"),0);
  await db.exec(recovery.replace(/ROLLBACK;\s*$/,"COMMIT;"));
  assert.deepEqual(await r("SELECT to_jsonb(p) value FROM hoopcheck_export_private.v5_qualification_permit p WHERE permit_id=$1",[priorPermit]),priorSnapshot);
 }
 await q("INSERT INTO hoopcheck_export_private.v5_qualification_permit(permit_id,job_id,github_run,revision,expires_at) VALUES($1,$2,$3,$4,now()+interval '10 minutes')",[permit,job,run,sha]);
 await jwt("authenticated",foreign,wrong);await assert.rejects(rpc("reserve"));
 await historyNegatives("reserve");
 await inactivePhase("reserve");
 await jwt("service_role");assert.equal((await rpc("reserve")).state,"reserved");await assert.rejects(rpc("reserve"));
 await db.exec("RESET ROLE");await q("INSERT INTO auth.users(id,email_confirmed_at,email,role) VALUES($1,now(),$2,'authenticated')",[uid,"export-v5-"+permit+"@example.invalid"]);await q("INSERT INTO auth.sessions VALUES($1,$2,NULL,NULL)",[sid,uid]);
 await historyNegatives("bind",uid,sid);
 await inactivePhase("bind",uid,sid);
 await jwt("service_role");await assert.rejects(rpc("bind",uid,wrong));assert.equal((await rpc("bind",uid,sid)).state,"bound");await assert.rejects(rpc("bind",uid,sid));
 await jwt("authenticated",foreign,wrong);await assert.rejects(owner("request"));await jwt("authenticated",uid,sid);await assert.rejects(owner("request",wrong));assert.equal((await owner("request")).state,"queued");
 await historyNegatives("work",uid,sid);
 await inactivePhase("work",uid,sid);
 await jwt("service_role");assert.equal((await rpc("work",uid,sid)).state,"worked");await assert.rejects(rpc("work",uid,sid));
 await jwt("authenticated",foreign,wrong);await assert.rejects(owner("status"));await assert.rejects(owner("download"));
 await jwt("authenticated",uid,sid);assert.equal((await owner("status")).row_count,2);const art=await owner("download");assert.equal(art.rows.length,2);assert.deepEqual(art.rows.map(x=>x.section).sort(),["chat_attachment_scope_receipt","profile"]);assert.equal(art.rows.find(x=>x.section==="profile").data.id,uid);assert.equal((await owner("cancel")).state,"cancelled");
 await jwt("service_role");await assert.rejects(rpc("finish",uid,sid));await db.exec("RESET ROLE");await q("DELETE FROM auth.sessions WHERE id=$1",[sid]);await q("UPDATE auth.users SET banned_until=now()+interval '1 year' WHERE id=$1",[uid]);await jwt("service_role");assert.equal((await rpc("finish",uid,sid)).state,"qualified");await assert.rejects(rpc("abort",uid,sid));await db.exec("RESET ROLE");assert.equal(await r("SELECT count(*)::int value FROM hoopcheck_export_private.records"),0);assert.equal(await r("SELECT count(*)::int value FROM hoopcheck_export_private.jobs"),1);if(recoveryMode){assert.equal(await r("SELECT count(*)::int value FROM hoopcheck_export_private.v5_qualification_permit WHERE permit_id=$1 AND state='failed' AND owner_id IS NULL AND session_id IS NULL AND NOT ready_ttl_checked",[priorPermit]),1);assert.equal(await r("SELECT count(*)::int value FROM hoopcheck_export_private.v5_qualification_permit"),2);console.log("PASS sealed exact prior row, rollback rebind, old run replay refused, prior mutation/actor/foreign third row refused in all three admission phases");}console.log("PASS exact V5 permit, competing jobs/cron/worker/lease/unrelated request/history denied independently at reserve/bind/work; wrong actor/job/role/session, one actual canonical snapshot, receipt/owner/TTL, cleanup and replay denial");
}catch(err){console.error('FAIL',err.message,err.code,err.where);process.exitCode=1;}finally{await db.close();}
