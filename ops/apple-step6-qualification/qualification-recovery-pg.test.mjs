import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.APPLE_STEP6_PGLITE||"@electric-sql/pglite");
const db=new PGlite();
const read=p=>readFile(new URL("../../"+p,import.meta.url),"utf8");
const worker=await read("supabase/candidates/appstore_deletion_worker_state.sql");
const apple=await read("supabase/candidates/appstore_deletion_apple_revocations.sql");
const freeze=await read("supabase/migrations/20261222100200_deletion_frozen_account_proof.sql");
const transport=await read("supabase/candidates/account_deletion_apple_step6_transport_review_only.sql");
const prep=await read("supabase/candidates/account_deletion_apple_step6_preparation_review_only.sql");
const jit=await read("supabase/candidates/account_deletion_apple_step6_qualification_claim_review_only.sql");
const recovery=await read("supabase/candidates/account_deletion_apple_step6_qualification_recovery_review_only.sql");
const request="00000000-0000-4000-8000-000000000001",owner="00000000-0000-4000-8000-000000000002",permit="00000000-0000-4000-8000-000000000003",future="00000000-0000-4000-8000-000000000004",peer="00000000-0000-4000-8000-000000000005";
const policy="hoopcheck-deletion-v1-owner-approved",rev="a".repeat(40),intake="123451",prepare="123452",qualify="123453",origin="https://hoopcheck-apple-sandbox-abcdef123-hoopcheck.vercel.app",deployment="dpl_fixture",target="apple-step6-qualification",hash="a".repeat(64),otherHash="b".repeat(64),ref="oibsppyngtbfaitlxlvl";
const oldRun="52073319723",oldRev="a1c1afdae270b529558a58e4f4b3fc069e9c5a84",oldOrigin="https://hoopcheck-apple-sandbox-57374h5jw-hoopcheck.vercel.app",oldDeployment="dpl_5wQmG4j3ZMXS2T5Lbg5EdE8bKRd9",oldFuture="213a9dbe-e45c-4d7f-b4f7-5364c6e90725";
const labels=["approved_full_deletion_scope","completion_contact_captured","full_account_write_freeze_verified","auth_sessions_absent_and_login_blocked","lawful_billing_retention_proof_verified"];
const q=(s,a=[])=>db.query(s,a),value=async(s,a=[])=>Object.values((await q(s,a)).rows[0])[0];
const localCommit=s=>{assert.match(s,/ROLLBACK;\s*$/);return s.replace(/ROLLBACK;\s*$/,"COMMIT;");};
const role=async(r="service_role",project=ref,issuer="supabase")=>{await db.exec("RESET ROLE");await q("SELECT set_config('fixture.ref',$1,false),set_config('fixture.iss',$2,false)",[project,issuer]);await db.exec("SET ROLE "+r);};
const claim=(a="ready",over={})=>{const b={request,owner,future,policy,hash,qualify,rev,origin,deployment,target,...over};return value("SELECT public.claim_exact_apple_step6_qualification($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",[b.request,b.owner,b.future,b.policy,b.hash,b.qualify,b.rev,b.origin,b.deployment,b.target,a]);};
const existing=(a,h=hash)=>value("SELECT public.account_deletion_apple_step6_transport($1,$2,$3,$4,$5,$6)",[request,owner,future,policy,h,a]);
let prior;
try{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE SCHEMA hoopcheck_deletion_private;CREATE SCHEMA hoopcheck_apple_private;CREATE SCHEMA auth;
 CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid,status text,scheduled_for timestamptz,updated_at timestamptz,completed_at timestamptz,created_at timestamptz DEFAULT clock_timestamp());
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,role text,banned_until timestamptz,created_at timestamptz DEFAULT clock_timestamp());
 CREATE TABLE auth.sessions(user_id uuid,not_after timestamptz);
 CREATE TABLE auth.refresh_tokens(user_id text);
 CREATE TABLE auth.identities(user_id uuid,provider text,provider_id text);
 CREATE TABLE hoopcheck_apple_private.authorization_vault(owner_id uuid,apple_subject text,encrypted_refresh_token text);
 CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid,request_id uuid);
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $q$SELECT jsonb_build_object('role',current_setting('role',true),'ref',current_setting('fixture.ref',true),'iss',current_setting('fixture.iss',true))$q$;
 `);
 await db.exec(worker);await db.exec(apple);await db.exec(freeze);await db.exec(localCommit(transport));await db.exec(localCommit(prep));
 await db.exec(jit);assert.equal(await value("SELECT to_regclass('hoopcheck_deletion_private.apple_step6_qualification_permits')::text"),null);await db.exec(localCommit(jit));
 // Model only disposable synthetic identity/request data here; no actual Auth,
 // external provider, account, hosted SQL, or earlier receipts are fabricated live.
 await q("INSERT INTO hoopcheck_deletion_private.apple_step6_preparation_permit(permit,intake_run,intake_revision,intake_expires) VALUES($1,$2,$3,clock_timestamp()+interval '9 minutes')",[permit,intake,rev]);
 await role();const reserved=await value("SELECT public.apple_step6_prep_intake($1,$2,$3,'reserve',NULL,NULL)",[permit,intake,rev]);assert.equal(reserved.state,"reserved");
 await db.exec("RESET ROLE");await q("INSERT INTO auth.users(id,email,email_confirmed_at,role) VALUES($1,$2,clock_timestamp(),'authenticated')",[owner,reserved.email]);
 await q("INSERT INTO public.account_deletion_requests(id,user_id,status,scheduled_for,updated_at) VALUES($1,$2,'pending',clock_timestamp(),clock_timestamp())",[request,owner]);
 await role();const sealed=await value("SELECT public.apple_step6_prep_intake($1,$2,$3,'seal',$4,$5)",[permit,intake,rev,owner,request]);assert.equal(sealed.state,"sealed");
 await db.exec("RESET ROLE");await q("INSERT INTO hoopcheck_deletion_private.worker_state(request_id,policy_version,approved_at) VALUES($1,$2,clock_timestamp())",[request,policy]);await q("UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true,policy_version=$1",[policy]);
 await q("UPDATE hoopcheck_deletion_private.apple_step6_preparation_permit SET prep_run=$1,prep_revision=$2,prep_expires=clock_timestamp()+interval '9 minutes' WHERE permit=$3",[prepare,rev,permit]);
 await role();const prepared=await value("SELECT public.claim_exact_apple_step6_preparation($1,$2,$3,$4,$5)",[permit,prepare,rev,request,owner]);prior=prepared.fence;assert.ok(prior);assert.notEqual(prior,future);
 // Actual worker checkpoint RPC writes each modeled local result. These are
 // synthetic fixture effects, never an operator shortcut for real Test setup.
 for(let i=0;i<labels.length;i++){
  if(i===2){await db.exec("RESET ROLE");await q("INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES($1,$2)",[owner,request]);await role();}
  const steps=["approve_scope","capture_completion_contact","freeze_account_writes","revoke_sessions","preserve_lawful_billing_records"];
  assert.equal(await value("SELECT public.checkpoint_account_deletion_worker($1,$2,$3,$4,$5)",[request,owner,prior,steps[i],labels[i]]),true);
 }
 await db.exec("RESET ROLE");

 // Only modeled local elapsed time and Auth ban. No hosted state or forced
 // expiry; actual old run and deployment pins below are source constants.
 await q("UPDATE auth.users SET banned_until=clock_timestamp()+interval '1 day' WHERE id=$1",[owner]);
 await q("UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()-interval '1 second' WHERE request_id=$1",[request]);
 await q("INSERT INTO hoopcheck_deletion_private.apple_step6_qualification_permits(request_id,owner_id,policy_version,prep_permit,intake_run_id,intake_revision,prep_run_id,prep_revision,prep_fence,future_fence,run_id,revision,immutable_origin,deployment_id,target,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$6,$8,$9,$10,$11,$12,$13,$14,clock_timestamp()+interval '100 milliseconds')",[request,owner,policy,permit,intake,rev,prepare,prior,oldFuture,oldRun,oldRev,oldOrigin,oldDeployment,target]);
 await q("SELECT pg_sleep(0.2)");
 const historicalDigest=await value("SELECT md5(to_jsonb(t)::text) FROM hoopcheck_deletion_private.apple_step6_qualification_permits t");
 const oldClaim={qualify:oldRun,rev:oldRev,origin:oldOrigin,deployment:oldDeployment,future:oldFuture};
 const table="hoopcheck_deletion_private.apple_step6_qualification_recovery_permit",old="hoopcheck_deletion_private.apple_step6_qualification_permits";
 const oldClaimHash=await value("SELECT md5(prosrc) FROM pg_proc WHERE oid='public.claim_exact_apple_step6_qualification(uuid,uuid,uuid,text,text,text,text,text,text,text,text)'::regprocedure");
 await db.exec(recovery);assert.equal(await value("SELECT to_regclass('"+table+"')::text"),null);assert.equal(await value("SELECT md5(prosrc) FROM pg_proc WHERE oid='public.claim_exact_apple_step6_qualification(uuid,uuid,uuid,text,text,text,text,text,text,text,text)'::regprocedure"),oldClaimHash);
 assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+old+" t"),historicalDigest);
 await db.exec(localCommit(recovery));assert.equal(await value("SELECT count(*)::int FROM "+table),0);
 assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+old+" t"),historicalDigest);
 const arm=(over={})=>{const v={request,owner,policy,permit,intake,rev,prepare,prior,future,qualify,origin,deployment,target,...over};return q("INSERT INTO "+table+"(request_id,owner_id,policy_version,prep_permit,intake_run_id,intake_revision,prep_run_id,prep_revision,prep_fence,future_fence,run_id,revision,immutable_origin,deployment_id,target,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$6,$8,$9,$10,$11,$12,$13,$14,clock_timestamp()+interval '9 minutes')",[v.request,v.owner,v.policy,v.permit,v.intake,v.rev,v.prepare,v.prior,v.future,v.qualify,v.revision??"b".repeat(40),v.origin,v.deployment,v.target]);};
 const fresh={rev:"b".repeat(40)};
 // Old exact expired ticket cannot claim; fresh unarmed request is denied.
 await role();assert.equal(await claim("ready",oldClaim),false);assert.equal(await claim("claim_and_reserve",oldClaim),false);assert.equal(await claim("ready",fresh),false);
 await assert.rejects(arm(),/permission denied/);await assert.rejects(q("SELECT * FROM "+table),/permission denied/);await db.exec("RESET ROLE");
 // Wrong detached request/owner, old run/revision/host/deployment/fence cannot arm.
 for(const bad of [{request:peer},{owner:peer},{permit:peer},{future:oldFuture},{qualify:oldRun},{revision:oldRev},{origin:oldOrigin},{deployment:oldDeployment},{target:"preview"}])await assert.rejects(arm(bad),/held|check constraint/);
 // Disconnected transaction models a consumed predecessor, an unknown
 // transport/future fence, live lease, wrong receipts, lost frozen proof and
 // unexpected sessions. Each exact guard refuses before creating a row.
 const refused=async(effect)=>{await db.exec("BEGIN");await effect();await db.exec("SAVEPOINT try_arm");await assert.rejects(arm(),/held/);await db.exec("ROLLBACK TO SAVEPOINT try_arm; ROLLBACK");assert.equal(await value("SELECT count(*)::int FROM "+table),0);assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+old+" t"),historicalDigest);};
 await refused(()=>q("UPDATE "+old+" SET consumed_at=issued_at,transport_hash=$1",[hash]));
 await refused(()=>q("UPDATE hoopcheck_deletion_private.worker_state SET apple_step6_transport_hash=$1 WHERE request_id=$2",[hash,request]));
 await refused(()=>q("UPDATE hoopcheck_deletion_private.worker_state SET fence=$1 WHERE request_id=$2",[oldFuture,request]));
 await refused(()=>q("UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()+interval '1 minute' WHERE request_id=$1",[request]));
 await refused(()=>q("UPDATE hoopcheck_deletion_private.worker_receipts SET receipt='wrong' WHERE request_id=$1 AND step_number=5",[request]));
 await refused(()=>q("DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE request_id=$1",[request]));
 await refused(()=>q("INSERT INTO auth.sessions VALUES($1,NULL)",[owner]));
 await refused(()=>q("INSERT INTO auth.refresh_tokens VALUES($1)",[owner]));
 await refused(()=>q("UPDATE auth.users SET banned_until=NULL WHERE id=$1",[owner]));
 await arm();assert.equal(await value("SELECT count(*)::int FROM "+table),1);
 await assert.rejects(arm({qualify:"123999",future:peer}),/held|unique/);
 assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+old+" t"),historicalDigest);
 await role();assert.equal(await claim("ready",fresh),true);assert.equal(await claim("ready",fresh),true);assert.equal(await claim("claim_and_reserve",oldClaim),false);await db.exec("RESET ROLE");
 assert.equal(await value("SELECT consumed_at IS NULL FROM "+table),true);assert.equal(await value("SELECT fence::text FROM hoopcheck_deletion_private.worker_state"),prior);
 // An old ticket becoming consumed after recovery arming blocks the new
 // ready/claim in the same transaction; no replacement or new lease.
 await db.exec("BEGIN");await q("UPDATE "+old+" SET consumed_at=issued_at,transport_hash=$1",[hash]);await role();assert.equal(await claim("ready",fresh),false);assert.equal(await claim("claim_and_reserve",fresh),false);await db.exec("ROLLBACK; RESET ROLE");
 await db.exec("BEGIN");await q("UPDATE hoopcheck_deletion_private.worker_state SET apple_step6_transport_hash=$1 WHERE request_id=$2",[hash,request]);await role();assert.equal(await claim("ready",fresh),false);assert.equal(await claim("claim_and_reserve",fresh),false);await db.exec("ROLLBACK; RESET ROLE");
 await role("service_role",ref,"wrong-issuer");assert.equal(await claim("claim_and_reserve",fresh),false);await role("authenticated");await assert.rejects(claim("ready",fresh),/permission denied/);
 await role();for(const drift of [{owner:peer},{future:oldFuture},{qualify:oldRun},{rev:oldRev},{origin:oldOrigin},{deployment:oldDeployment},{target:"preview"}])assert.equal(await claim("claim_and_reserve",{...fresh,...drift}),false);
 assert.equal(await claim("claim_and_reserve",fresh),true);assert.equal(await claim("claim_and_reserve",fresh),false);assert.equal(await claim("claim_and_reserve",{...fresh,hash:otherHash}),false);
 await db.exec("RESET ROLE");assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+old+" t"),historicalDigest);assert.equal(await value("SELECT consumed_at IS NOT NULL AND transport_hash=$1 FROM "+table,[hash]),true);assert.equal(await value("SELECT fence::text FROM hoopcheck_deletion_private.worker_state"),future);
 await assert.rejects(q("DELETE FROM "+table),/immutable/);await assert.rejects(q("UPDATE "+table+" SET consumed_at=NULL,transport_hash=NULL"),/immutable/);
 await role();assert.equal(await existing("consume",otherHash),false);assert.equal(await existing("consume"),true);assert.equal(await existing("consume"),false);assert.equal(await existing("verify"),true);
 await db.exec("RESET ROLE");assert.equal(await value("SELECT next_step FROM hoopcheck_deletion_private.worker_state"),6);assert.deepEqual((await q("SELECT receipt FROM hoopcheck_deletion_private.worker_receipts ORDER BY step_number")).rows.map(r=>r.receipt),labels);
 assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+old+" t"),historicalDigest);
 await q("UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()-interval '1 second' WHERE request_id=$1",[request]);await role();assert.equal(await claim("claim_and_reserve",fresh),false);
 console.log("PASS separate exact expired-unused recovery permit, immutable original, wrong/consumed/ambiguous/stale denials, one fresh claim and no replay/checkpoint/provider");
}finally{await db.close();}
