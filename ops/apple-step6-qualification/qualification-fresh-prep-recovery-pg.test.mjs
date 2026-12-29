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
 const arm=(over={})=>{const v={request,owner,policy,permit,intake,rev,prepare,prior,future,qualify,origin,deployment,target,...over};return q("INSERT INTO "+table+"(request_id,owner_id,policy_version,prep_permit,intake_run_id,intake_revision,prep_run_id,prep_revision,prep_fence,future_fence,run_id,revision,immutable_origin,deployment_id,target,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$6,$8,$9,$10,$11,$12,$13,$14,clock_timestamp()+interval '100 milliseconds')",[v.request,v.owner,v.policy,v.permit,v.intake,v.rev,v.prepare,v.prior,v.future,v.qualify,v.revision??"b".repeat(40),v.origin,v.deployment,v.target]);};
 const priorRecovery={rev:"b".repeat(40)};
 // Fixture-only model: allow old recovery ticket to expire untouched. No prior claim.
 await arm({revision:priorRecovery.rev});await db.exec("RESET ROLE");
 // The immutable recovery expiry is modeled by replacing the fixture-local initial insert duration;
 // source guard never permits forced expiry in real Test.


 await q("SELECT pg_sleep(0.3)");
 const r2="00000000-0000-4000-8000-000000000030";
 await q("INSERT INTO public.account_deletion_requests(id,user_id,status,scheduled_for,updated_at) VALUES($1,$2,'completed',clock_timestamp(),clock_timestamp())",[r2,peer]);
 await q("INSERT INTO hoopcheck_deletion_private.worker_state(request_id,policy_version,next_step) VALUES($1,$2,13)",[r2,policy]);
 for(let i=1;i<=12;i++)await q("INSERT INTO hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt) VALUES($1,$2,$3)",[r2,i,"r2_fixture_"+i]);
 const oldPrep=await value("SELECT md5(to_jsonb(t)::text) FROM hoopcheck_deletion_private.apple_step6_preparation_permit t");
 const oldRec=await value("SELECT md5(to_jsonb(t)::text) FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit t");
 const oldWorker=await value("SELECT md5(to_jsonb(t)::text) FROM hoopcheck_deletion_private.worker_state t WHERE request_id=$1",[request]);
 const oldRequest=await value("SELECT md5(to_jsonb(t)::text) FROM public.account_deletion_requests t WHERE id=$1",[request]);
 const receipts=async id=>value("SELECT md5(string_agg(md5(to_jsonb(t)::text),',' ORDER BY step_number)) FROM hoopcheck_deletion_private.worker_receipts t WHERE request_id=$1",[id]);
 const oldReceipts=await receipts(request),r2Receipts=await receipts(r2);
 const r2Worker=await value("SELECT md5(string_agg(md5((to_jsonb(x)-ARRAY['apple_step6_transport_hash','apple_step6_transport_consumed'])::text),',' ORDER BY x.request_id)) FROM hoopcheck_deletion_private.worker_state x WHERE x.request_id=$1",[r2]);
 let freshSql=await read("supabase/candidates/account_deletion_apple_step6_fresh_lane_review_only.sql");
 // Only fixture identity/digest substitution, never alter real source function pins.
 for(const [from,to] of Object.entries({"ce41ba2b72b150f0187f192f2179c94c":oldPrep,"4c5b39652fb88c6b1deef11dd4903dc8":historicalDigest,"6e8f04025bcb21e3d0a75125cccede91":oldRec,"82a4d338214feca209d0300c10b7f72b":oldWorker,"c546c54cda13f073a2ddcb90b0e07044":oldRequest,"e03877ca0a86c47116dbe2b027cf66bb":oldReceipts,"fdd5e13c43ccbce6edb7e11874c02e68":r2Worker,"c5cce1b3bc07c02aceef084a5c2c99d1":r2Receipts})) {assert.ok(freshSql.includes(from));freshSql=freshSql.replaceAll(from,to);}
 const freshPrep="hoopcheck_deletion_private.apple_step6_fresh_preparation_permit",freshQual="hoopcheck_deletion_private.apple_step6_fresh_qualification_permit";
 await db.exec(freshSql);assert.equal(await value("SELECT to_regclass('"+freshPrep+"')::text"),null);
 await db.exec(localCommit(freshSql));assert.equal(await value("SELECT count(*)::int FROM "+freshPrep),0);
 const h=async()=>{assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM hoopcheck_deletion_private.apple_step6_preparation_permit t"),oldPrep);assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+old+" t"),historicalDigest);assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+table+" t"),oldRec);assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM hoopcheck_deletion_private.worker_state t WHERE request_id=$1",[request]),oldWorker);assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM public.account_deletion_requests t WHERE id=$1",[request]),oldRequest);assert.equal(await receipts(request),oldReceipts);assert.equal(await receipts(r2),r2Receipts);};
 await h();
 const newPermit="00000000-0000-4000-8000-000000000010",newReq="00000000-0000-4000-8000-000000000011",newOwner="00000000-0000-4000-8000-000000000012",newFuture="00000000-0000-4000-8000-000000000013",newIntake="123601",newPrep="123602",newQual="123603",newRev="c".repeat(40),newOrigin="https://hoopcheck-apple-sandbox-defabc456-hoopcheck.vercel.app",newDeploy="dpl_fresh";
 const armPrep=(id=newPermit,run=newIntake)=>q("INSERT INTO "+freshPrep+"(permit,intake_run,intake_revision,intake_expires) VALUES($1,$2,$3,clock_timestamp()+interval '9 minutes')",[id,run,newRev]);
 await assert.rejects(armPrep(permit),/held/);await assert.rejects(armPrep(newPermit,oldRun),/held/);
 await db.exec("BEGIN");await q("UPDATE public.account_deletion_requests SET updated_at=clock_timestamp() WHERE id=$1",[request]);await db.exec("SAVEPOINT x");await assert.rejects(armPrep(),/held/);await db.exec("ROLLBACK TO SAVEPOINT x;ROLLBACK");
 await armPrep();await assert.rejects(armPrep(peer),/held|unique/);await role();
 const newReserve=await value("SELECT public.apple_step6_prep_intake($1,$2,$3,'reserve',NULL,NULL)",[newPermit,newIntake,newRev]);assert.equal(newReserve.state,"reserved");
 assert.equal(await value("SELECT public.apple_step6_prep_intake($1,$2,$3,'reserve',NULL,NULL)",[newPermit,newIntake,newRev]),null);
 assert.equal(await value("SELECT public.apple_step6_prep_intake($1,$2,$3,'reserve',NULL,NULL)",[permit,intake,rev]),null);
 await db.exec("RESET ROLE");await q("INSERT INTO auth.users(id,email,email_confirmed_at,role) VALUES($1,$2,clock_timestamp(),'authenticated')",[newOwner,newReserve.email]);
 await q("INSERT INTO public.account_deletion_requests(id,user_id,status,scheduled_for,updated_at) VALUES($1,$2,'pending',clock_timestamp(),clock_timestamp())",[newReq,newOwner]);
 await role();assert.equal(await value("SELECT public.apple_step6_prep_intake($1,$2,$3,'seal',$4,$5)",[newPermit,newIntake,newRev,owner,request]),null);
 const newSeal=await value("SELECT public.apple_step6_prep_intake($1,$2,$3,'seal',$4,$5)",[newPermit,newIntake,newRev,newOwner,newReq]);assert.equal(newSeal.state,"sealed");
 await db.exec("RESET ROLE");await assert.rejects(q("UPDATE "+freshPrep+" SET sealed_at=NULL,owner_id=NULL,request_id=NULL"),/immutable/);
 await q("INSERT INTO hoopcheck_deletion_private.worker_state(request_id,policy_version,approved_at) VALUES($1,$2,clock_timestamp())",[newReq,policy]);
 const failedRun="52086781443",failedRev="d84c368d6ec4ea8b1820bf3889e404327e0e146a";
 await q("UPDATE "+freshPrep+" SET prep_run=$1,prep_revision=$2,prep_expires=clock_timestamp()+interval '100 milliseconds'",[failedRun,failedRev]);
 // Fixture models natural timeout and pre-claim HOLD; actual old row unchanged.
 await q("SELECT pg_sleep(0.3)");
 const latePrepDigest=await value("SELECT md5(to_jsonb(t)::text) FROM "+freshPrep+" t"),lateWorkerDigest=await value("SELECT md5(to_jsonb(t)::text) FROM hoopcheck_deletion_private.worker_state t WHERE request_id=$1",[newReq]),lateRequestDigest=await value("SELECT md5(to_jsonb(t)::text) FROM public.account_deletion_requests t WHERE id=$1",[newReq]);
 let retrySql=await read("supabase/candidates/account_deletion_apple_step6_fresh_preparation_recovery_review_only.sql");
 const fixtureHistoryFn=await value("SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_deletion_private.apple_step6_fresh_history_matches()'::regprocedure");
 // The prior fixture-only digest substitutions change only that history-function body's MD5.
 retrySql=retrySql.replaceAll("8bdc669cd938975b26fb0370618d17d2",fixtureHistoryFn);
 for(const [k,v] of Object.entries({"afcae5a5d9cee8e11099344307be3a4f":latePrepDigest,"cf843c361377a518ed3518d5aacb518b":lateWorkerDigest,"46af26255bf088b616f4eb1003fb805a":lateRequestDigest})) {assert.ok(retrySql.includes(k));retrySql=retrySql.replaceAll(k,v);}
 const retryPrep="hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit";
 await db.exec(retrySql);assert.equal(await value("SELECT to_regclass('"+retryPrep+"')::text"),null);
 await db.exec(localCommit(retrySql));assert.equal(await value("SELECT count(*)::int FROM "+retryPrep),0);
 await role();assert.equal(await value("SELECT public.claim_exact_apple_step6_preparation($1,$2,$3,$4,$5)",[newPermit,failedRun,failedRev,newReq,newOwner]),null);
 await assert.rejects(q("SELECT * FROM "+retryPrep),/permission denied/);await db.exec("RESET ROLE");
 const retryArm=(run=newPrep,revision=newRev,who=newOwner,ttl='9 minutes')=>q("INSERT INTO "+retryPrep+"(permit,intake_run,intake_revision,intake_expires,intake_reserved_at,owner_id,request_id,sealed_at,prep_run,prep_revision,prep_expires) SELECT permit,intake_run,intake_revision,intake_expires,intake_reserved_at,$3,request_id,sealed_at,$1,$2,clock_timestamp()+$4::interval FROM "+freshPrep,[run,revision,who,ttl]);
 await assert.rejects(retryArm(failedRun,newRev),/held/);
 await assert.rejects(retryArm(newPrep,failedRev),/held/);
 await assert.rejects(retryArm(newPrep,newRev,owner),/held/);
 await db.exec("BEGIN");await q("UPDATE public.account_deletion_requests SET updated_at=clock_timestamp() WHERE id=$1",[newReq]);await db.exec("SAVEPOINT t");await assert.rejects(retryArm(),/held/);await db.exec("ROLLBACK TO SAVEPOINT t;ROLLBACK");
 // Leave enough setup time for a loaded CI runner to enter the claim, then
 // delay the actual worker mutation until the exact local permit deadline.
 // Assert an exception (not an early NULL) and an entirely rolled-back claim.
 await db.exec("BEGIN; CREATE FUNCTION public.fixture_pause_fresh_claim() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep((GREATEST(0,EXTRACT(epoch FROM ((SELECT prep_expires FROM hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit WHERE singleton)-clock_timestamp())))+0.1)::double precision); RETURN NEW; END $$; CREATE TRIGGER fixture_pause_fresh_claim BEFORE UPDATE ON hoopcheck_deletion_private.worker_state FOR EACH ROW EXECUTE FUNCTION public.fixture_pause_fresh_claim();");
 await retryArm(newPrep,newRev,newOwner,'5 seconds');await db.exec("SAVEPOINT expiry_claim");await role();
 await assert.rejects(value("SELECT public.claim_exact_apple_step6_preparation($1,$2,$3,$4,$5)",[newPermit,newPrep,newRev,newReq,newOwner]),/expired|held|immutable/);
 await db.exec("ROLLBACK TO SAVEPOINT expiry_claim;RESET ROLE;");
 await role();assert.equal(await value("SELECT public.claim_exact_apple_step6_preparation($1,$2,$3,$4,$5)",[newPermit,newPrep,newRev,newReq,newOwner]),null); // Same naturally expired permit now refuses before mutation.
 await db.exec("RESET ROLE");assert.equal(await value("SELECT fence IS NULL AND lease_until IS NULL FROM hoopcheck_deletion_private.worker_state WHERE request_id=$1",[newReq]),true);assert.equal(await value("SELECT prep_claimed_at IS NULL AND prep_fence IS NULL FROM "+retryPrep),true);await db.exec("ROLLBACK");
 await retryArm();await assert.rejects(retryArm("123604"),/held|unique/);
 await role();assert.equal(await value("SELECT public.claim_exact_apple_step6_preparation($1,$2,$3,$4,$5)",[newPermit,failedRun,failedRev,newReq,newOwner]),null);
 await db.exec("RESET ROLE");assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+freshPrep+" t"),latePrepDigest);

 await role();assert.equal(await value("SELECT public.claim_exact_apple_step6_preparation($1,$2,$3,$4,$5)",[newPermit,newPrep,newRev,request,owner]),null);
 const newClaim=await value("SELECT public.claim_exact_apple_step6_preparation($1,$2,$3,$4,$5)",[newPermit,newPrep,newRev,newReq,newOwner]);assert.ok(newClaim.fence);let newFence=newClaim.fence;
 assert.equal(await value("SELECT public.claim_exact_apple_step6_preparation($1,$2,$3,$4,$5)",[newPermit,newPrep,newRev,newReq,newOwner]),null);
 for(let i=0;i<labels.length;i++){
  if(i===2){await db.exec("RESET ROLE");await q("INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES($1,$2)",[newOwner,newReq]);await role();}
  const steps=["approve_scope","capture_completion_contact","freeze_account_writes","revoke_sessions","preserve_lawful_billing_records"];
  assert.equal(await value("SELECT public.checkpoint_account_deletion_worker($1,$2,$3,$4,$5)",[newReq,newOwner,newFence,steps[i],labels[i]]),true);
 }
 await db.exec("RESET ROLE");await q("UPDATE auth.users SET banned_until=clock_timestamp()+interval '1 day' WHERE id=$1",[newOwner]);
 const a=(override={})=>{const v={request:newReq,owner:newOwner,permit:newPermit,intake:newIntake,prepare:newPrep,rev:newRev,prior:newFence,future:newFuture,qualify:newQual,origin:newOrigin,deployment:newDeploy,...override};return q("INSERT INTO "+freshQual+"(request_id,owner_id,policy_version,prep_permit,intake_run_id,intake_revision,prep_run_id,prep_revision,prep_fence,future_fence,run_id,revision,immutable_origin,deployment_id,target,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$6,$8,$9,$10,$6,$11,$12,$13,clock_timestamp()+interval '9 minutes')",[v.request,v.owner,policy,v.permit,v.intake,v.rev,v.prepare,v.prior,v.future,v.qualify,v.origin,v.deployment,target]);};
 await assert.rejects(a(),/held/); // active lease is never forced in real Test
 await q("UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()-interval '1 second' WHERE request_id=$1",[newReq]);
 for(const o of [{request,owner,permit},{qualify:oldRun},{future:oldFuture},{origin:oldOrigin},{deployment:oldDeployment},{qualify:newPrep}])await assert.rejects(a(o),/held/);
 await a();await assert.rejects(a(),/held|unique/);await h();
 const binding={request:newReq,owner:newOwner,future:newFuture,qualify:newQual,rev:newRev,origin:newOrigin,deployment:newDeploy};
 await role();assert.equal(await claim("ready",oldClaim),false);assert.equal(await claim("claim_and_reserve",oldClaim),false);assert.equal(await claim("ready",binding),true);
 assert.equal(await claim("claim_and_reserve",{...binding,owner}),false);assert.equal(await claim("claim_and_reserve",binding),true);assert.equal(await claim("claim_and_reserve",binding),false);
 assert.equal(await value("SELECT public.account_deletion_apple_step6_transport($1,$2,$3,$4,$5,'consume')",[newReq,newOwner,newFuture,policy,hash]),true);
 assert.equal(await value("SELECT public.account_deletion_apple_step6_transport($1,$2,$3,$4,$5,'verify')",[newReq,newOwner,newFuture,policy,hash]),true);
 await db.exec("RESET ROLE");assert.equal(await value("SELECT next_step FROM hoopcheck_deletion_private.worker_state WHERE request_id=$1",[newReq]),6);
 assert.equal(await value("SELECT count(*)::int FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=$1",[newReq]),5);await h();
 await assert.rejects(q("DELETE FROM "+freshPrep),/immutable/);await assert.rejects(q("DELETE FROM "+retryPrep),/immutable/);await assert.rejects(q("UPDATE "+retryPrep+" SET prep_claimed_at=NULL,prep_fence=NULL"),/immutable/);await assert.rejects(q("DELETE FROM "+freshQual),/immutable/);assert.equal(await value("SELECT md5(to_jsonb(t)::text) FROM "+freshPrep+" t"),latePrepDigest);
 console.log("PASS one late-arm preparation recovery binding, original fresh prep expired unclaimed immutable, exact same subject Steps1–5 and qualification once, wrong scope/replay denied");
}finally{await db.close();}
