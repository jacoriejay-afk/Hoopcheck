import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runExactPreparation,STEPS,POLICY} from "./engine.mjs";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const permit="11111111-1111-4111-8111-111111111111",ownerId="22222222-2222-4222-8222-222222222222",requestId="33333333-3333-4333-8333-333333333333",fence="44444444-4444-4444-8444-444444444444";
const revision="a".repeat(40),intakeRun="100",prepRun="101";
test("one exact operator-pinned intake and prep claim; real worker checkpoints stop at Step6, no replay",async()=>{
 const db=new PGlite();const exec=s=>db.exec(s),query=async(s,a=[]) => (await db.query(s,a)).rows;
 const one=async(s,a=[]) => (await query(s,a))[0]?.r;
 try{
  await exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_deletion_private;
   CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT jsonb_build_object('role',current_setting('request.jwt.claim.role',true),'ref',current_setting('request.jwt.claim.ref',true),'iss',current_setting('request.jwt.claim.iss',true))$$;
   GRANT USAGE ON SCHEMA auth TO service_role,authenticated,anon;
   CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,role text,created_at timestamptz);
   CREATE TABLE auth.sessions(user_id uuid);CREATE TABLE auth.refresh_tokens(user_id text);
   CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid,status text,scheduled_for timestamptz,created_at timestamptz,updated_at timestamptz,completed_at timestamptz);
  `);
  await exec(read("../../supabase/candidates/appstore_deletion_worker_state.sql"));
  const sql=read("../../supabase/candidates/account_deletion_apple_step6_preparation_review_only.sql");
  assert.match(sql,/ROLLBACK;\s*$/);
  // Disconnected fixture only: exercise real reviewed definitions and rollback twin.
  await exec(sql.replace(/ROLLBACK;\s*$/,"COMMIT;"));
  const intake=(mode,run=intakeRun,owner=null,req=null)=>one("select public.apple_step6_prep_intake($1,$2,$3,$4,$5,$6) r",[permit,run,revision,mode,owner,req]);
  const claim=(run=prepRun,owner=ownerId,req=requestId)=>one("select public.claim_exact_apple_step6_preparation($1,$2,$3,$4,$5) r",[permit,run,revision,req,owner]);
  const readback=l=>one("select public.read_exact_apple_step6_preparation($1,$2,$3,$4,$5,$6) r",[permit,prepRun,revision,l.requestId,l.ownerId,l.fence]);
  await exec("SET ROLE service_role; SET request.jwt.claim.role='service_role'; SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl'; SET request.jwt.claim.iss='supabase'");
  assert.equal(await intake("reserve"),null);
  await exec("RESET ROLE");
  await query("insert into hoopcheck_deletion_private.apple_step6_preparation_permit(permit,intake_run,intake_revision,intake_expires) values($1,$2,$3,clock_timestamp()+interval '9 min')",[permit,intakeRun,revision]);
  await exec("SET ROLE authenticated; SET request.jwt.claim.role='authenticated'");
  await assert.rejects(intake("reserve"),/permission denied/);
  await exec("RESET ROLE; SET ROLE service_role; SET request.jwt.claim.role='service_role'; SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl'; SET request.jwt.claim.iss='supabase'");
  assert.equal(await intake("reserve","999"),null);assert.equal(await intake(null),null);
  await exec("SET request.jwt.claim.ref='ucbdceaieyenljcwlhnj'");assert.equal(await intake("reserve"),null);
  await exec("SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl'; SET request.jwt.claim.iss='foreign'");assert.equal(await intake("reserve"),null);
  await exec("SET request.jwt.claim.iss='supabase'");
  assert.deepEqual(await intake("reserve"),{state:"reserved",email:`d5-step6-${permit}@example.invalid`});
  assert.equal(await intake("reserve"),null);assert.equal(await claim(),null);
  await exec("RESET ROLE");
  // Synthetic model of separately executed genuine Auth + signed intake;
  // never a hosted sign-in or fabricated checkpoint.
  await query("insert into auth.users values($1,$2,clock_timestamp(),'authenticated',clock_timestamp())",[ownerId,`d5-step6-${permit}@example.invalid`]);
  await query("insert into public.account_deletion_requests values($1,$2,'pending',clock_timestamp(),clock_timestamp(),clock_timestamp(),null)",[requestId,ownerId]);
  await query("insert into auth.sessions values($1)",[ownerId]);
  await exec("SET ROLE service_role; SET request.jwt.claim.role='service_role'; SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl'; SET request.jwt.claim.iss='supabase'");
  assert.equal(await intake("seal",intakeRun,ownerId,requestId),null);
  await exec("RESET ROLE; DELETE FROM auth.sessions; SET ROLE service_role; SET request.jwt.claim.role='service_role'; SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl'; SET request.jwt.claim.iss='supabase'");
  assert.deepEqual(await intake("seal",intakeRun,ownerId,requestId),{state:"sealed",owner_id:ownerId,request_id:requestId});
  assert.equal(await intake("seal",intakeRun,ownerId,requestId),null);assert.equal(await claim(),null);
  await exec("RESET ROLE");
  // Independent operator approval only; service worker cannot self-approve.
  await query("update hoopcheck_deletion_private.apple_step6_preparation_permit set prep_run=$1,prep_revision=$2,prep_expires=clock_timestamp()+interval '9 min'",[prepRun,revision]);
  await exec("SET ROLE service_role; SET request.jwt.claim.role='service_role'; SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl'; SET request.jwt.claim.iss='supabase'");
  assert.equal(await claim(),null);
  await assert.rejects(query("insert into hoopcheck_deletion_private.worker_state(request_id,policy_version) values($1,$2)",[requestId,POLICY]),/permission denied/);
  await exec("RESET ROLE");
  await query("insert into hoopcheck_deletion_private.worker_state(request_id,policy_version,approved_at) values($1,$2,clock_timestamp())",[requestId,POLICY]);
  await query("update hoopcheck_deletion_private.worker_config set worker_enabled=true,policy_version=$1",[POLICY]);
  await exec("SET ROLE service_role; SET request.jwt.claim.role='service_role'; SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl'; SET request.jwt.claim.iss='supabase'");
  assert.equal(await claim("999"),null);assert.equal(await claim(prepRun,fence),null);
  const calls=[];let captured;
  const result=await runExactPreparation({scope:{requestId,ownerId},claim:async()=>{captured=await claim();return captured;},read:readback,
   guard:async(l)=>assert.equal(await one("select public.assert_account_deletion_worker($1,$2,$3) r",[l.requestId,l.ownerId,l.fence]),true),
   effects:STEPS.map(([step,receipt],i)=>async(l,key)=>{assert.ok(Object.isFrozen(l)&&Object.isFrozen(l.completed));assert.equal(l.completed.length,i);assert.equal(key,requestId+":"+step);calls.push(step);return {confirmed:true,receipt};}),
   checkpoint:(l,step,receipt)=>one("select public.checkpoint_account_deletion_worker($1,$2,$3,$4,$5) r",[l.requestId,l.ownerId,l.fence,step,receipt])});
  assert.deepEqual(result,{state:"prepared_step6",receipts:5});
  assert.deepEqual(calls,STEPS.map(x=>x[0]));assert.equal(await claim(),null);
  const rb=await readback(captured);assert.equal(rb.next_step,6);assert.equal(rb.receipts.length,5);
  await exec("RESET ROLE");assert.equal((await query("select next_step from hoopcheck_deletion_private.worker_state"))[0].next_step,6);
  assert.equal((await query("select count(*)::int n from hoopcheck_deletion_private.worker_receipts"))[0].n,5);
 }finally{await db.close();}
});
test("unknown checkpoint, invalid scope or wrong prefix stops before any next effect",async()=>{
 const scope={ownerId,requestId};let effects=0,checkpoints=0;
 const l={...scope,fence,policyVersion:POLICY,completed:[]};const future=()=>new Date(Date.now()+60000).toISOString();
 const read=async()=>({next_step:1,lease_until:future(),receipts:[]});
 const args={scope,claim:async()=>l,read,guard:async()=>{},effects:STEPS.map(([,receipt])=>async()=>{effects++;return {confirmed:true,receipt};}),checkpoint:async()=>{checkpoints++;return false;}};
 await assert.rejects(runExactPreparation(args),/checkpoint held/);assert.equal(effects,1);assert.equal(checkpoints,1);
 effects=0;checkpoints=0;
 await assert.rejects(runExactPreparation({...args,claim:async()=>({...l,completed:["approve_scope"]})}),/claim held/);
 await assert.rejects(runExactPreparation({...args,read:async()=>({next_step:2,lease_until:future(),receipts:[{step:1,receipt:"invented"}]})}),/receipt held/);
 assert.equal(effects,0);assert.equal(checkpoints,0);
});
