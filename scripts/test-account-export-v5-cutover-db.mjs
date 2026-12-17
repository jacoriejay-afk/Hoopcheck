import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import test from "node:test";

const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const root=new URL("../",import.meta.url);
const fixture=new URL("supabase/tests/account_export_comment_checks_v5_isolated.sql",root);
function expand(text,source){
 return text.split("\n").map(line=>line.startsWith("\\ir ")
   ?load(new URL(line.slice(4).trim(),source)):line.startsWith("\\")?"":line).join("\n");
}
function load(url){return expand(readFileSync(fileURLToPath(url),"utf8"),url);}
const file=readFileSync(fileURLToPath(fixture),"utf8");
const forwardLine="\\ir ../candidates/account_export_comment_checks_v5_review_only.sql";
const [before,after]=file.split(forwardLine);
assert.ok(before&&after);
const cleanName=(text)=>text.replace("current_database()<>'hoopcheck_arena_export_v2_test'","current_database()<>'template1'");
const forward=load(new URL("supabase/candidates/account_export_comment_checks_v5_review_only.sql",root));
const rollback=load(new URL("supabase/candidates/account_export_comment_checks_v5_rollback_review_only.sql",root));
const policy="SELECT enabled,scope_version,download_ttl::text,retry_delay::text,max_attempts,request_interval::text,max_rows FROM hoopcheck_export_private.policy WHERE singleton";
const owner="11111111-1111-4111-8111-111111111111";
const id="aaaaaaaa-aaaa-4aaa-8aaa-000000000099";
const format=async db=>(await db.query(policy)).rows[0];

test("v5 upgrades an enabled v4 service without losing a job or rewriting policy settings",async()=>{
 const db=new PGlite();
 try{
  await db.exec(cleanName(expand(before,fixture)));
  const original=await format(db);
  assert.equal(original.enabled,true);
  assert.equal(original.scope_version,"owned-records-v4-chat-attachments");
  const originalWorker=(await db.query("SELECT md5(prosrc) AS fingerprint FROM pg_proc WHERE oid='hoopcheck_export_private.work_one()'::regprocedure")).rows[0];
  await db.query("INSERT INTO hoopcheck_export_private.jobs(id,owner_id,scope_version,state) VALUES ($1,$2,$3,'queued')",[id,owner,original.scope_version]);
  for(const state of ["queued","ready"]){
   if(state==="ready")await db.query("UPDATE hoopcheck_export_private.jobs SET state='ready',expires_at=now()+interval '1 hour',finished_at=now() WHERE id=$1",[id]);
   await assert.rejects(db.exec(forward),/Queued or ready exports exist; no cutover performed/);
   await db.exec("ROLLBACK");
   assert.deepEqual(await format(db),original);
   assert.equal((await db.query("SELECT state FROM hoopcheck_export_private.jobs WHERE id=$1",[id])).rows[0].state,state);
   assert.deepEqual((await db.query("SELECT md5(prosrc) AS fingerprint FROM pg_proc WHERE oid='hoopcheck_export_private.work_one()'::regprocedure")).rows[0],originalWorker);
  }
  // Synthetic fixture cleanup only; the production upgrade never expires or cancels existing work.
  await db.query("DELETE FROM hoopcheck_export_private.jobs WHERE id=$1",[id]);
  await db.exec(forward);
  const upgraded={...original,scope_version:"owned-records-v5-comment-checks"};
  assert.deepEqual(await format(db),upgraded);
  await assert.rejects(db.exec(rollback),/Retained v5-owned records exist; keep v5 export active/);
  await db.exec("ROLLBACK");
  assert.deepEqual(await format(db),upgraded);
  await db.exec(cleanName(expand(after,fixture)));
  assert.deepEqual(await format(db),original);
 }finally{await db.close();}
});


test("badges rehearse the exact Founder cutoff, signed audiences, v6 export and erasure in a disposable database",async()=>{
 const db=new PGlite();
 const foreign="22222222-2222-4222-8222-222222222222";
 const late="33333333-3333-4333-8333-333333333333";
 const loadSql=name=>load(new URL("supabase/candidates/"+name+".sql",root));
 const read=async sql=>(await db.query(sql)).rows[0]?.value;
 const jwt=async (actor,overrides={})=>{
  await db.exec("RESET ROLE; SET ROLE authenticated");
  await db.query("SELECT set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:actor,role:"authenticated",session_active:"true",mfa:"true",...overrides})]);
 };
 const founder=who=>read("SELECT public.get_profile_founder_badge('"+who+"') AS value");
 const publicBadge=who=>read("SELECT public.get_public_premium_badge('"+who+"') AS value");
 const mutate=(badge,action)=>db.query("SELECT public.set_profile_premium_badge($1,$2) AS value",[badge,action]).then(r=>r.rows[0].value);
 const v6="owned-records-v6-premium-badges";
 const job="aaaaaaaa-aaaa-4aaa-8aaa-000000000088";
 try{
  await db.exec(cleanName(expand(before,fixture)));
  await db.exec(forward);
  const proofSetup=after.split("-- A deployment with no scoped tables")[0];
  assert.ok(proofSetup&&proofSetup!==after);
  await db.exec(cleanName(expand(proofSetup,fixture)));
  const checks=load(new URL("supabase/migrations/20261217090030_standard_comment_checks_and_exact_links.sql",root));
  const readiness=checks.match(/CREATE FUNCTION hoopcheck_comment_checks_private\.owner_export_ready\(\)[\s\S]*?GRANT EXECUTE ON FUNCTION hoopcheck_comment_checks_private\.owner_export_ready\(\) TO hoopcheck_comment_checks_runtime;/)?.[0];
  assert.ok(readiness);
  await db.exec("CREATE ROLE hoopcheck_comment_checks_runtime NOLOGIN;"+readiness);
  await db.exec("ALTER TABLE auth.users ADD COLUMN created_at timestamptz,ADD COLUMN is_anonymous boolean DEFAULT false;"+
   "UPDATE auth.users SET created_at=CASE WHEN id='"+owner+"' THEN '2026-12-17 07:04:32.000000Z'::timestamptz ELSE '2026-12-17 07:04:31.999999Z'::timestamptz END;"+
   "INSERT INTO auth.users(id,email_confirmed_at,created_at) VALUES ('"+late+"',now(),'2026-12-17 07:04:32.000001Z');"+
   "ALTER TABLE public.profiles ADD UNIQUE(id);"+
   "UPDATE public.profiles SET account_type=CASE WHEN id='"+owner+"' THEN 'player' ELSE 'fan' END,profile_visibility='public';"+
   "INSERT INTO public.profiles(id,account_type,profile_visibility,moderation_status) VALUES ('"+late+"','coach','public','normal');"+
   "CREATE TABLE public.membership_entitlements(user_id uuid,plan text,status text,current_period_end timestamptz);"+
   "INSERT INTO public.membership_entitlements VALUES ('"+owner+"','premium','active',now()+interval '1 day'),('"+foreign+"','premium','active',now()+interval '1 day');"+
   "CREATE FUNCTION public.get_public_player_profile(p_user_id uuid) RETURNS TABLE(id uuid) LANGUAGE sql STABLE AS $$SELECT p.id FROM public.profiles p WHERE p.id=p_user_id AND p.account_type='player' AND (p.profile_visibility='public' OR p.profile_visibility='players_only' AND EXISTS(SELECT 1 FROM public.profiles v WHERE v.id=auth.uid() AND v.account_type='player'))$$;");
  await db.query("DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=$1",[foreign]);
  await db.exec(loadSql("founder_badge_cohort_review_only"));
  await db.exec(loadSql("premium_profile_badges_review_only"));
  await jwt(owner);
  assert.equal(await founder(owner),true);
  await assert.rejects(db.query("SELECT * FROM hoopcheck_founder_private.eligible_profiles"),/permission denied/);
  await assert.rejects(mutate("player-paint-artist","collect"),/Badge case unavailable/);
  await jwt(late);
  assert.equal(await founder(late),false);
  assert.equal(await founder(owner),true);
  await jwt(foreign);
  assert.equal(await founder(foreign),true);
  assert.equal(await founder(owner),false);
  await jwt(owner,{session_active:"false"});
  assert.equal(await founder(owner),false);
  await db.exec("RESET ROLE;");
  await db.exec(loadSql("account_export_premium_badges_v6_review_only"));
  assert.equal((await format(db)).scope_version,v6);
  assert.equal(await read("SELECT hoopcheck_comment_checks_private.owner_export_ready() AS value"),true);
  await db.exec("UPDATE hoopcheck_premium_badges.rollout SET verified_export_and_erasure=true;");
  await jwt(owner);
  await assert.rejects(mutate("player-paint-artist","select"),/Collect this badge/);
  await assert.rejects(mutate("fan-away-day","collect"),/membership or role/);
  for (const i of [0,1]) assert.deepEqual((await mutate("player-paint-artist","collect")).collected,["player-paint-artist"],String(i));
  assert.equal((await mutate("player-paint-artist","select")).selected,"player-paint-artist");
  await jwt(foreign);
  assert.equal(await publicBadge(owner),null);
  {
   assert.deepEqual((await mutate("fan-away-day","collect")).collected,["fan-away-day"]);
   assert.equal((await mutate("fan-away-day","select")).selected,"fan-away-day");
  }
  await jwt(late);
  assert.equal((await publicBadge(owner))?.id,"player-paint-artist");
  await assert.rejects(mutate("coach-film-room","collect"),/membership or role/);
  await db.exec("RESET ROLE; INSERT INTO public.user_blocks VALUES ('"+owner+"','"+late+"')");
  await jwt(late);
  assert.equal(await founder(owner),false);
  assert.equal(await publicBadge(owner),null);
  await jwt(owner,{mfa:"false"});
  assert.equal(await founder(owner),false);
  assert.equal(await publicBadge(owner),null);
  await db.exec("RESET ROLE; UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day'; UPDATE public.membership_entitlements SET current_period_end=now()-interval '1 hour' WHERE user_id='"+owner+"';");
  await jwt(owner);
  assert.equal((await read("SELECT public.profile_premium_badges() AS value")).eligible,false);
  assert.equal(await publicBadge(owner),null);
  await db.query("SELECT public.account_export_job('request',$1)",[job]);
  await db.exec("RESET ROLE; SET ROLE service_role; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  assert.equal(await read("SELECT public.run_account_export_worker() AS value"),"ready");
  await db.exec("RESET ROLE;");
  const badgeRows=(await db.query("SELECT payload FROM hoopcheck_export_private.records WHERE job_id=$1 AND section='premium_profile_badges'",[job])).rows;
  assert.equal(badgeRows.length,1);
  assert.equal(badgeRows[0].payload.badge_id,"player-paint-artist");
  assert.equal(badgeRows[0].payload.selected,true);
  for (const section of ["comment_checks","career_claims","historical_club_requests","player_achievement_claims","chat_attachment_scope_receipt"]){
   assert.ok((await db.query("SELECT 1 FROM hoopcheck_export_private.records WHERE job_id=$1 AND section=$2 LIMIT 1",[job,section])).rows.length,section);
  }
  await db.exec("INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id) VALUES('"+owner+"');");
  await jwt(owner);
  assert.equal(await founder(owner),false);
  await assert.rejects(mutate(null,"select"),/Badge case unavailable/);
  await db.exec("RESET ROLE; UPDATE hoopcheck_premium_badges.rollout SET verified_export_and_erasure=false;");
  await assert.rejects(db.exec(loadSql("account_export_premium_badges_v6_rollback_review_only")),/Queued or ready exports/);
  await db.exec("ROLLBACK; UPDATE hoopcheck_export_private.jobs SET expires_at=now()-interval '1 minute' WHERE id='"+job+"'; SELECT hoopcheck_export_private.expire_job('"+job+"');");
  assert.equal((await db.query("SELECT 1 FROM hoopcheck_export_private.records WHERE job_id=$1 LIMIT 1",[job])).rows.length,0);
  await assert.rejects(db.exec(loadSql("account_export_premium_badges_v6_rollback_review_only")),/Premium badge data exists: retain v6 export coverage/);
  await db.exec("ROLLBACK; DELETE FROM public.profiles WHERE id IN ('"+owner+"','"+foreign+"'); DELETE FROM auth.users WHERE id IN ('"+owner+"','"+foreign+"');");
  for(const table of ["hoopcheck_premium_badges.collected","hoopcheck_premium_badges.selected","hoopcheck_founder_private.eligible_profiles"]){
   assert.equal(await read("SELECT NOT EXISTS(SELECT 1 FROM "+table+") AS value"),true,table);
  }
  await db.exec(loadSql("account_export_premium_badges_v6_rollback_review_only"));
  assert.equal((await format(db)).scope_version,"owned-records-v5-comment-checks");
 }finally{await db.close();}
});
