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
const request="00000000-0000-4000-8000-000000000001",owner="00000000-0000-4000-8000-000000000002",permit="00000000-0000-4000-8000-000000000003",future="00000000-0000-4000-8000-000000000004",peer="00000000-0000-4000-8000-000000000005";
const policy="hoopcheck-deletion-v1-owner-approved",rev="a".repeat(40),intake="123451",prepare="123452",qualify="123453",origin="https://hoopcheck-apple-sandbox-abcdef123-hoopcheck.vercel.app",deployment="dpl_fixture",target="apple-step6-qualification",hash="a".repeat(64),otherHash="b".repeat(64),ref="oibsppyngtbfaitlxlvl";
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
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,role text,created_at timestamptz DEFAULT clock_timestamp());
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
 const arm=ttl=>q("INSERT INTO hoopcheck_deletion_private.apple_step6_qualification_permits(request_id,owner_id,policy_version,prep_permit,intake_run_id,intake_revision,prep_run_id,prep_revision,prep_fence,future_fence,run_id,revision,immutable_origin,deployment_id,target,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$6,$8,$9,$10,$6,$11,$12,$13,clock_timestamp()+$14::interval)",[request,owner,policy,permit,intake,rev,prepare,prior,future,qualify,origin,deployment,target,ttl]);
 // Disconnected expiry-race twin: the actual reserve UPDATE waits past a very
 // short synthetic permit. The post-reserve check must roll back both fence
 // and hash, leaving the unspent original permit; roll back the entire twin.
 await db.exec("BEGIN");
 await q("UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()-interval '1 second' WHERE request_id=$1",[request]);
 await db.exec(`CREATE FUNCTION hoopcheck_deletion_private.fixture_reserve_delay() RETURNS trigger LANGUAGE plpgsql AS $q$ BEGIN IF NEW.apple_step6_transport_hash IS NOT NULL AND NEW.apple_step6_transport_hash IS DISTINCT FROM OLD.apple_step6_transport_hash THEN PERFORM pg_sleep(2.1); END IF; RETURN NEW; END $q$;
 CREATE TRIGGER zz_fixture_reserve_delay BEFORE UPDATE ON hoopcheck_deletion_private.worker_state FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.fixture_reserve_delay();`);
 await arm("2 seconds");
 await db.exec("SAVEPOINT expiry_claim");
 await role();await assert.rejects(claim("claim_and_reserve"),/Qualification permit expired/);
 await db.exec("ROLLBACK TO SAVEPOINT expiry_claim; RESET ROLE");
 assert.equal(await value("SELECT fence::text FROM hoopcheck_deletion_private.worker_state"),prior);
 assert.equal(await value("SELECT apple_step6_transport_hash IS NULL FROM hoopcheck_deletion_private.worker_state"),true);
 assert.equal(await value("SELECT consumed_at IS NULL FROM hoopcheck_deletion_private.apple_step6_qualification_permits"),true);
 await db.exec("ROLLBACK");
 await arm("9 minutes");
 await role();
 assert.equal(await claim("ready"),false);assert.equal(await claim("claim_and_reserve"),false); // live original lease
 await db.exec("RESET ROLE");
 // Fixture simulates elapsed time in local disposable PG only. Live source
 // never changes or shortens the genuine prior lease; natural expiry required.
 await q("UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()-interval '1 second' WHERE request_id=$1",[request]);
 await role("service_role","ucbdceaieyenljcwlhnj");assert.equal(await claim("claim_and_reserve"),false);
 await role("service_role",ref,"wrong-issuer");assert.equal(await claim("claim_and_reserve"),false);
 await role("authenticated");await assert.rejects(claim(),/permission denied/);
 await role();await assert.rejects(q("SELECT * FROM hoopcheck_deletion_private.apple_step6_qualification_permits"),/permission denied/);
 for(const over of [{owner:peer},{request:peer},{future:prior},{qualify:intake},{qualify:prepare},{rev:"b".repeat(40)},{origin:"https://hoopcheck-apple-sandbox-abcdef124-hoopcheck.vercel.app"},{deployment:"dpl_other"},{target:"preview"},{hash:"bad"}])assert.equal(await claim("claim_and_reserve",over),false);
 await db.exec("RESET ROLE");await q("UPDATE hoopcheck_deletion_private.worker_state SET retry_after=clock_timestamp()+interval '1 minute' WHERE request_id=$1",[request]);await role();assert.equal(await claim(),false);
 await db.exec("RESET ROLE");await q("UPDATE hoopcheck_deletion_private.worker_state SET retry_after=clock_timestamp()-interval '1 second' WHERE request_id=$1",[request]);
 await q("INSERT INTO auth.sessions VALUES($1,NULL)",[owner]);await role();assert.equal(await claim(),false);
 await db.exec("RESET ROLE");await q("DELETE FROM auth.sessions WHERE user_id=$1",[owner]);await q("INSERT INTO auth.identities VALUES($1,'apple','fixture-subject')",[owner]);await role();assert.equal(await claim(),false);
 await db.exec("RESET ROLE");await q("DELETE FROM auth.identities WHERE user_id=$1",[owner]);await q("INSERT INTO hoopcheck_apple_private.authorization_vault VALUES($1,'fixture-subject','synthetic-envelope')",[owner]);await role();assert.equal(await claim(),false);
 await db.exec("RESET ROLE");await q("DELETE FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=$1",[owner]);
 await q("UPDATE hoopcheck_deletion_private.worker_receipts SET receipt='wrong' WHERE request_id=$1 AND step_number=5",[request]);
 await role();assert.equal(await claim(),false);
 await db.exec("RESET ROLE");await q("UPDATE hoopcheck_deletion_private.worker_receipts SET receipt=$2 WHERE request_id=$1 AND step_number=5",[request,labels[4]]);
 await role();assert.equal(await claim(),true);assert.equal(await claim(),true);
 await db.exec("RESET ROLE");assert.equal(await value("SELECT consumed_at IS NULL FROM hoopcheck_deletion_private.apple_step6_qualification_permits"),true);
 // Force only a disposable transaction reservation conflict after fence update;
 // candidate must raise so the new fence/lease and permit remain untouched.
 await db.exec(`CREATE FUNCTION hoopcheck_deletion_private.fixture_reserve_conflict() RETURNS trigger LANGUAGE plpgsql AS $q$ BEGIN IF NEW.fence IS DISTINCT FROM OLD.fence THEN NEW.apple_step6_transport_hash=repeat('b',64); END IF; RETURN NEW; END $q$;
 CREATE TRIGGER zz_fixture_reserve_conflict BEFORE UPDATE ON hoopcheck_deletion_private.worker_state FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.fixture_reserve_conflict();`);
 await role();await assert.rejects(claim("claim_and_reserve"),/Qualification reservation held/);
 await db.exec("RESET ROLE");assert.equal(await value("SELECT fence::text FROM hoopcheck_deletion_private.worker_state"),prior);assert.equal(await value("SELECT consumed_at IS NULL FROM hoopcheck_deletion_private.apple_step6_qualification_permits"),true);
 await db.exec("DROP TRIGGER zz_fixture_reserve_conflict ON hoopcheck_deletion_private.worker_state;DROP FUNCTION hoopcheck_deletion_private.fixture_reserve_conflict();");
 await role();assert.equal(await claim("claim_and_reserve"),true);assert.equal(await claim("claim_and_reserve"),false);assert.equal(await claim("claim_and_reserve",{hash:otherHash}),false);
 await db.exec("RESET ROLE");assert.equal(await value("SELECT fence::text FROM hoopcheck_deletion_private.worker_state"),future);assert.equal(await value("SELECT lease_until>clock_timestamp() AND lease_until<=clock_timestamp()+interval '5 minutes' FROM hoopcheck_deletion_private.worker_state"),true);
 assert.equal(await value("SELECT apple_step6_transport_hash FROM hoopcheck_deletion_private.worker_state"),hash);assert.equal(await value("SELECT consumed_at IS NOT NULL AND transport_hash=$1 FROM hoopcheck_deletion_private.apple_step6_qualification_permits",[hash]),true);
 await assert.rejects(q("UPDATE hoopcheck_deletion_private.apple_step6_qualification_permits SET consumed_at=NULL,transport_hash=NULL"),/immutable/);
 await assert.rejects(q("DELETE FROM hoopcheck_deletion_private.apple_step6_qualification_permits"),/immutable/);
 await role();assert.equal(await existing("consume",otherHash),false);assert.equal(await existing("consume"),true);assert.equal(await existing("consume"),false);assert.equal(await existing("verify"),true);
 await db.exec("RESET ROLE");assert.equal(await value("SELECT next_step FROM hoopcheck_deletion_private.worker_state"),6);assert.deepEqual((await q("SELECT receipt FROM hoopcheck_deletion_private.worker_receipts ORDER BY step_number")).rows.map(r=>r.receipt),labels);
 await q("UPDATE hoopcheck_deletion_private.worker_state SET lease_until=clock_timestamp()-interval '1 second' WHERE request_id=$1",[request]);
 await role();assert.equal(await claim("claim_and_reserve"),false); // consumed permit is never rearmed after expiry
 console.log("PASS exact Test JIT claim/ready/reserve, distinct real source prep provenance, natural expiry fixture, fail-closed checks, atomic rollback and no replay/checkpoint/provider");
}finally{await db.close();}
