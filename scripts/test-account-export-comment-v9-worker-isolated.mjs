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

test("cumulative v9 preserves exact worker v6 records and adds only approved owner projections",async()=>{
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
  await db.exec("RESET ROLE;");
  // Fixtures model only the detached additions; the exact old v6 worker,
  // controls and projections are installed by the existing regression setup.
  await db.exec(`
   CREATE SCHEMA hoop_dm_private; CREATE SCHEMA hoopcheck_comment_attachment_private;
   CREATE TABLE hoop_dm_private.fixture_sent(owner_id uuid,payload jsonb);
   INSERT INTO hoop_dm_private.fixture_sent VALUES ('${owner}','{"body":"own dm"}'),('${foreign}','{"body":"FOREIGN_DM"}');
   CREATE FUNCTION hoop_dm_private.export_owned(scope text,p_owner uuid)
   RETURNS TABLE(section text,payload jsonb) LANGUAGE sql AS $f$
    SELECT 'basic_dm_sent_messages',m.payload FROM hoop_dm_private.fixture_sent m
     WHERE scope='owned-records-v7-basic-dm' AND m.owner_id=p_owner $f$;
   CREATE TABLE hoopcheck_export_private.fixture_story(owner_id uuid,payload jsonb);
   INSERT INTO hoopcheck_export_private.fixture_story VALUES ('${owner}','{"emoji":"heart"}'),('${foreign}','{"emoji":"FOREIGN_STORY"}');
   CREATE FUNCTION hoopcheck_export_private.v8_dm_and_story_sections(scope text,p_owner uuid)
   RETURNS TABLE(section text,payload jsonb) LANGUAGE sql AS $f$
    SELECT d.section,d.payload FROM hoop_dm_private.export_owned('owned-records-v7-basic-dm',p_owner) d WHERE scope='owned-records-v8-story-reactions'
    UNION ALL SELECT 'own_story_reactions',m.payload FROM hoopcheck_export_private.fixture_story m 
     WHERE scope='owned-records-v8-story-reactions' AND m.owner_id=p_owner $f$;
   CREATE FUNCTION hoopcheck_export_private.resolve_inline_comment_export(uuid,uuid,uuid) RETURNS jsonb LANGUAGE sql AS $f$SELECT NULL::jsonb$f$;
   CREATE TABLE hoopcheck_comment_attachment_private.journal(
    admission_id uuid, owner uuid, post_id uuid, comment_id uuid, stage text, inline_transport boolean,
    media_type text, canonical_sha text,object_id uuid
   );
   CREATE TABLE hoopcheck_comment_attachment_private.inline_media(
    admission_id uuid, owner uuid, post_id uuid, comment_id uuid, parent_id uuid, media_type text, canonical_sha text, media bytea
   );
   INSERT INTO public.feed_post_comments(id,post_id,body,created_at,parent_id,author_id) VALUES
    ('aaaaaaaa-aaaa-4aaa-8aaa-000000000201','aaaaaaaa-aaaa-4aaa-8aaa-000000000101','own attachment','2026-12-18T10:00:00Z',NULL,'${owner}'),
    ('aaaaaaaa-aaaa-4aaa-8aaa-000000000202','aaaaaaaa-aaaa-4aaa-8aaa-000000000101','FOREIGN_ATTACHMENT','2026-12-18T10:00:00Z',NULL,'${foreign}');
   INSERT INTO hoopcheck_comment_attachment_private.inline_media(admission_id,owner,post_id,comment_id,parent_id,media_type,canonical_sha,media)
    SELECT gen_random_uuid(),c.author_id,c.post_id,c.id,c.parent_id,'image/png',repeat('a',64),decode('414243','hex')
    FROM public.feed_post_comments c WHERE c.id IN ('aaaaaaaa-aaaa-4aaa-8aaa-000000000201','aaaaaaaa-aaaa-4aaa-8aaa-000000000202');
   INSERT INTO hoopcheck_comment_attachment_private.journal
    SELECT m.admission_id,m.owner,m.post_id,m.comment_id,'committed',true,m.media_type,m.canonical_sha,gen_random_uuid()
    FROM hoopcheck_comment_attachment_private.inline_media m;
  `);
  await jwt(owner);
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

  const priorRows=(await db.query("SELECT section,payload FROM hoopcheck_export_private.records WHERE job_id=$1 ORDER BY ordinal",[job])).rows;
  const priorWorker=await read("SELECT pg_get_functiondef('hoopcheck_export_private.work_one()'::regprocedure) AS value");
  const priorPolicy=await format(db);
  await db.exec(loadSql("hoopfeed_comment_attachment_cumulative_v9_review_only"));
  assert.equal(await read("SELECT pg_get_functiondef('hoopcheck_export_private.work_one()'::regprocedure) AS value"),priorWorker);
  assert.deepEqual(await format(db),priorPolicy);
  const testWorker=()=>read("SELECT hoopcheck_export_private.work_one_comment_v9() AS value");
  await db.exec("SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  assert.equal(await testWorker(),"disabled");
  await db.exec("SET ROLE service_role");await assert.rejects(testWorker(),/permission denied/);await db.exec("RESET ROLE;");
  await jwt(owner);
  assert.equal((await db.query("SELECT public.account_export_job('cancel',$1) AS value",[job])).rows[0].value.state,"cancelled");
  await db.exec("RESET ROLE;");
  // Only the test fixture extends its old policy constraint and selects a
  // new scope; neither action exists in the review-only SQL under test.
  await db.exec(`S
  `.replace("S","ALTER TABLE hoopcheck_export_private.policy DROP CONSTRAINT account_export_scope_premium_badges_check;"+
   "ALTER TABLE hoopcheck_export_private.policy ADD CHECK(NOT enabled OR scope_version IN ('owned-records-v6-premium-badges','owned-records-v9-comment-media'));"+
   "UPDATE hoopcheck_export_private.comment_v9_worker_policy SET enabled=true;"+
   "UPDATE hoopcheck_export_private.policy SET scope_version='owned-records-v9-comment-media';"+
   "UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';"));
  const next="aaaaaaaa-aaaa-4aaa-8aaa-000000000090";
  await jwt(owner);
  assert.equal((await db.query("SELECT public.account_export_job('request',$1) AS value",[next])).rows[0].value.scope,"owned-records-v9-comment-media");
  await db.exec("RESET ROLE; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  assert.equal(await testWorker(),"ready");
  await jwt(foreign);
  await assert.rejects(db.query("SELECT public.account_export_job('download',$1)",[next]),/Export unavailable/);
  await jwt(owner,{mfa:"false"});
  await assert.rejects(db.query("SELECT public.account_export_job('download',$1)",[next]),/Verified active owner required/);
  await jwt(owner);
  const rows=[];let afterId=0;for(let i=0;i<80;i++){
   const data=(await db.query("SELECT public.account_export_job('download',$1,$2) AS value",[next,afterId])).rows[0].value;
   assert.equal(data.scope,"owned-records-v9-comment-media");assert.equal(data.complete,false);
   rows.push(...data.rows.map(r=>({section:r.section,payload:r.data})));
   if(data.next_after===null)break;afterId=data.next_after;
  }
  const additions=new Set(["basic_dm_sent_messages","own_story_reactions","own_comment_attachments"]);
  assert.deepEqual(rows.filter(r=>!additions.has(r.section)),priorRows,"All prior v6 sections and owned payloads remain exact");
  assert.deepEqual(rows.filter(r=>r.section==="basic_dm_sent_messages").map(r=>r.payload),[{body:"own dm"}]);
  assert.deepEqual(rows.filter(r=>r.section==="own_story_reactions").map(r=>r.payload),[{emoji:"heart"}]);
  const own=rows.filter(r=>r.section==="own_comment_attachments");
  assert.equal(own.length,1);assert.equal(own[0].payload.comment_id,"aaaaaaaa-aaaa-4aaa-8aaa-000000000201");
  assert.deepEqual(Object.keys(own[0].payload).sort(),["attachment_id","comment_id","media_type","post_id"]);
  assert.ok(!JSON.stringify(rows).includes("FOREIGN_"));
 }finally{await db.close();}
});
