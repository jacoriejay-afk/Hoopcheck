import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {factorCredentials,totp,totpWaitMs} from '../ops/account-export-v10-qualification/mfa.mjs';
const mfaSecret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const mfaId='11111111-1111-4111-8111-111111111111';
assert.equal(totp(mfaSecret,59000),'287082');
assert.deepEqual(factorCredentials({id:mfaId,totp:{secret:mfaSecret}}),{id:mfaId,secret:mfaSecret});
assert.deepEqual(factorCredentials({data:{factor:{id:mfaId,totp:{secret:mfaSecret}}}}),{id:mfaId,secret:mfaSecret});
assert.equal(totpWaitMs(59000,8000),1100);
assert.equal(totpWaitMs(50000,8000),0);

const {PGlite}=await import(process.env.HOOPCHECK_PGLITE_MODULE||'@electric-sql/pglite');
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const candidate=await read('supabase/candidates/account_export_private_chat_v10_review_only.sql');
const admission=await read('supabase/candidates/account_export_private_chat_v10_admission_review_only.sql');
const baselineScript=await read('scripts/test-private-chat-export-worker-install.mjs');
const original=JSON.parse(baselineScript.match(/const original=(.*?);\nconst testFence=/s)[1]);
// These definitions are the pinned production baseline, with synthetic auth.
const ownerAction="CREATE OR REPLACE FUNCTION hoopcheck_export_private.owner_action(p_action text, p_job uuid, p_after bigint DEFAULT 0)\n RETURNS jsonb\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO ''\nAS $function$\nDECLARE uid uuid:=hoopcheck_export_private.verified_owner(); pol hoopcheck_export_private.policy%ROWTYPE;\n j hoopcheck_export_private.jobs%ROWTYPE; page jsonb; last_ordinal bigint;\nBEGIN\n IF p_job IS NULL OR p_after IS NULL OR p_after<0 OR p_action IS NULL OR p_action NOT IN ('request','status','cancel','download') OR (p_action<>'download' AND p_after<>0)\n THEN RAISE EXCEPTION 'Invalid export action'; END IF;\n SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;\n IF NOT pol.enabled THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;\n PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,771));\n IF hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;\n FOR j IN SELECT * FROM hoopcheck_export_private.jobs WHERE owner_id=uid AND state='ready' AND expires_at<=clock_timestamp() LOOP\n  PERFORM hoopcheck_export_private.expire_job(j.id);\n END LOOP;\n SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE id=p_job AND owner_id=uid FOR UPDATE;\n IF NOT FOUND AND p_action='request' THEN\n  SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE owner_id=uid AND state IN ('queued','ready') FOR UPDATE;\n  IF NOT FOUND THEN\n   IF EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs WHERE owner_id=uid AND created_at>clock_timestamp()-pol.request_interval)\n   THEN RAISE EXCEPTION 'Export request unavailable' USING ERRCODE='42501'; END IF;\n   INSERT INTO hoopcheck_export_private.jobs(id,owner_id,scope_version,state) VALUES(p_job,uid,pol.scope_version,'queued') ON CONFLICT(id) DO NOTHING RETURNING * INTO j;\n   IF NOT FOUND THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;\n   INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'queued');\n  END IF;\n ELSIF NOT FOUND THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501';\n END IF;\n IF p_action='cancel' AND j.state IN ('queued','ready') THEN\n  UPDATE hoopcheck_export_private.jobs SET state='cancelled',finished_at=clock_timestamp(),row_count=0 WHERE id=j.id RETURNING * INTO j;\n  DELETE FROM hoopcheck_export_private.records WHERE job_id=j.id;\n  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'cancelled');\n END IF;\n IF p_action='download' THEN\n  IF j.state<>'ready' OR j.scope_version IS DISTINCT FROM pol.scope_version OR j.expires_at<=clock_timestamp() OR p_after>j.row_count\n  THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;\n  SELECT coalesce(jsonb_agg(jsonb_build_object('ordinal',r.ordinal,'section',r.section,'data',r.payload) ORDER BY r.ordinal),'[]'::jsonb),max(r.ordinal)\n  INTO page,last_ordinal FROM (SELECT ordinal,section,payload FROM hoopcheck_export_private.records WHERE job_id=j.id AND ordinal>p_after ORDER BY ordinal LIMIT 50) r;\n  IF jsonb_array_length(page)<>least(50,j.row_count-p_after) OR (last_ordinal IS NOT NULL AND last_ordinal<>p_after+jsonb_array_length(page))\n  THEN RAISE EXCEPTION 'Export integrity check failed'; END IF;\n  IF j.expires_at<=clock_timestamp() OR hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid\n  THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;\n  IF NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.events WHERE job_id=j.id AND event='download') THEN\n   INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'download');\n  END IF;\n  RETURN jsonb_build_object('id',j.id,'scope',j.scope_version,'complete',false,'rows',page,'next_after',CASE WHEN last_ordinal<j.row_count THEN last_ordinal ELSE NULL END,'row_count',j.row_count,'expires_at',j.expires_at);\n END IF;\n RETURN jsonb_build_object('id',j.id,'state',j.state,'scope',j.scope_version,'complete',false,'row_count',j.row_count,'expires_at',j.expires_at);\nEND $function$\n";
const legacyRpc="CREATE OR REPLACE FUNCTION public.account_export_job(p_action text, p_job uuid, p_after bigint DEFAULT 0)\n RETURNS jsonb\n LANGUAGE sql\n SET search_path TO ''\nAS $function$\n SELECT hoopcheck_export_private.owner_action(p_action,p_job,p_after)\n$function$\n";
const db=new PGlite();
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const job5='33333333-3333-4333-8333-333333333333',job10='44444444-4444-4444-8444-444444444444',other='55555555-5555-4555-8555-555555555555';
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
const rpc=(action,id,scope='owned-records-v10-private-chat',after=0)=>q('select public.account_export_job_v10($1,$2,$3,$4) as r',[action,id,after,scope]).then(r=>r[0].r);
const legacyCall=(action,id,after=0)=>q('select public.account_export_job($1,$2,$3) as r',[action,id,after]).then(r=>r[0].r);
const set=async(k,v)=>q('select set_config($1,$2,false)',[k,v]);
try{
 await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth; create schema hoopcheck_export_private; create schema hoop_dm_private; create schema private;
  create schema hoopcheck_deletion_private; create schema hoopcheck_arena_personal;
  create schema hoopcheck_v9_qualification_private;
  create table hoopcheck_v9_qualification_private.scheduler_fence(singleton boolean primary key,state text);
  insert into hoopcheck_v9_qualification_private.scheduler_fence values(true,'released');
  create table hoopcheck_v9_qualification_private.permits(state text);
  insert into hoopcheck_v9_qualification_private.permits values('sealed'),('sealed'),('sealed'),('sealed');
  create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('role',current_setting('fixture.role',true))$$;
  create table auth.users(id uuid primary key,email text,phone text,created_at timestamptz,email_confirmed_at timestamptz,phone_confirmed_at timestamptz);
  create table hoopcheck_deletion_private.frozen_accounts(owner_id uuid primary key);
  create schema hoopcheck_rewards;
  create table hoopcheck_rewards.days(owner_id uuid,day date,protected boolean);
  create table hoopcheck_rewards.ledger(owner_id uuid,kind text,source_key text,points integer,created_at timestamptz);
  create table hoopcheck_rewards.unlocks(owner_id uuid,reward_id text,earned_at timestamptz);
  create table hoopcheck_rewards.preferences(owner_id uuid,badge text,style text,rank_opt_in boolean);
  create table hoopcheck_rewards.protection_used(owner_id uuid,day date);
  create function hoopcheck_rewards.export_owned(p_owner uuid) returns jsonb language sql stable set search_path='' as $reward$
   select jsonb_build_object(
    'days',coalesce((select jsonb_agg(to_jsonb(d)-'owner_id' order by day) from hoopcheck_rewards.days d where owner_id=p_owner),'[]'::jsonb),
    'ledger',coalesce((select jsonb_agg(to_jsonb(l)-'owner_id' order by created_at,kind,source_key) from hoopcheck_rewards.ledger l where owner_id=p_owner),'[]'::jsonb),
    'unlocks',coalesce((select jsonb_agg(to_jsonb(u)-'owner_id' order by earned_at,reward_id) from hoopcheck_rewards.unlocks u where owner_id=p_owner),'[]'::jsonb),
    'preferences',(select to_jsonb(p)-'owner_id' from hoopcheck_rewards.preferences p where owner_id=p_owner),
    'protection',(select day from hoopcheck_rewards.protection_used where owner_id=p_owner))
  $reward$;
  create table hoopcheck_export_private.policy(singleton boolean primary key,enabled boolean,scope_version text,
    request_interval interval default interval '1 minute',max_rows integer default 10000,max_attempts integer default 3,
    retry_delay interval default interval '1 second',download_ttl interval default interval '1 hour');
  insert into hoopcheck_export_private.policy(singleton,enabled,scope_version) values(true,false,null);
  create table hoopcheck_export_private.jobs(id uuid primary key,owner_id uuid,scope_version text,state text,
    created_at timestamptz default clock_timestamp(),next_attempt timestamptz default clock_timestamp(),
    attempts integer default 0,finished_at timestamptz,expires_at timestamptz,row_count bigint default 0);
  create unique index one_active on hoopcheck_export_private.jobs(owner_id) where state in ('queued','ready');
  create table hoopcheck_export_private.records(job_id uuid,ordinal bigint,section text,payload jsonb);
  create table hoopcheck_export_private.events(job_id uuid,event text);
  create function hoopcheck_export_private.verified_owner() returns uuid language plpgsql as $$
  declare u uuid:=nullif(current_setting('fixture.uid',true),'')::uuid;
  begin
   if u is null or exists(select from hoopcheck_deletion_private.frozen_accounts where owner_id=u)
    then raise exception 'Export unavailable' using errcode='42501'; end if;
   return u;
  end$$;
  create function hoopcheck_export_private.expire_job(p uuid) returns void language plpgsql as $$
  begin update hoopcheck_export_private.jobs set state='expired' where id=p;
   delete from hoopcheck_export_private.records where job_id=p; end$$;
  create table hoop_dm_private.message_attachments(id uuid primary key,message_id uuid,conversation_id uuid,sender_id uuid,
    kind text,size_bytes bigint,duration_seconds numeric,width integer,height integer,created_at timestamptz);
  create table hoop_dm_private.messages(id uuid primary key,sender_id uuid,body text,conversation_id uuid);
  create table hoop_dm_private.conversations(id uuid primary key,participant_a_id uuid,participant_b_id uuid);
  create function hoop_dm_private.export_owned(s text,o uuid) returns table(section text,payload jsonb) language sql stable as $$
   select 'basic_dm_sent_messages'::text,jsonb_build_object('id',id,'body',body)
   from hoop_dm_private.messages where sender_id=o and s='owned-records-v7-basic-dm'$$;
  create function hoopcheck_export_private.group_chat_owned(s text,o uuid) returns table(section text,payload jsonb)
   language sql stable as $$select null::text,null::jsonb where false$$;
  create function hoopcheck_export_private.chat_attachments_owned(s text,o uuid) returns table(section text,payload jsonb)
   language sql stable as $$select 'chat_attachment_scope_receipt'::text,'{"owned_dm_count":0,"owned_group_count":0}'::jsonb where s='owned-records-v4-chat-attachments'$$;
  create function hoopcheck_export_private.notification_activity_owned(o uuid) returns table(section text,payload jsonb)
   language sql stable as $$select null::text,null::jsonb where false$$;
  create function hoopcheck_export_private.comment_checks_owned(s text,o uuid) returns table(section text,payload jsonb)
   language sql stable as $$select 'fixture_comment'::text,'{"body":"owned"}'::jsonb where s='owned-records-v5-comment-checks'$$;
  create function hoopcheck_export_private.historical_career_v5_owned(s text,o uuid) returns table(section text,payload jsonb)
   language sql stable as $$select null::text,null::jsonb where false$$;
  create function hoopcheck_export_private.achievement_claims_v5_owned(s text,o uuid) returns table(section text,payload jsonb)
   language sql stable as $$select null::text,null::jsonb where false$$;
 `);
 // Supply only the columns referenced by the exact worker's ordinary projections.
 const tables=new Map();
 for(const m of candidate.matchAll(/FROM \(\s*SELECT ([a-z_,\s]+) FROM ((?:public|private|hoop_dm_private|auth)\.\w+) WHERE (\w+)=(?:j\.owner_id|p_owner)(?:\s+AND [^)]*)?\s*\) r/g)){
  if(m[2]==='auth.users') continue;
  const cols=tables.get(m[2])||new Set();
  for(const col of m[1].split(',').map(x=>x.trim())) cols.add(col);
  cols.add(m[3]); tables.set(m[2],cols);
 }
 assert.ok(tables.size>20);
 tables.get('public.profiles').add('moderation_status');
 tables.get('public.profiles').add('avatar_url');
 for(const column of ['image_urls','image_url','video_url'])tables.get('public.feed_posts').add(column);
 for(const column of ['image_url','video_url'])tables.get('public.fan_feed_posts').add(column);
 for(const [table,cols] of tables){
  const ddl=[...cols].map(c=>c+' '+(c==='id'||c.endsWith('_id')?'uuid':['image_urls','poll_options','notification_preferences'].includes(c)?'jsonb':c.endsWith('_at')?'timestamptz':['enabled','notifications_enabled','reduced_motion','notify','follow','alert_reviews','alert_ratings','alert_updates','muted','alert_trust_score','alert_roster_spots','alert_pay_warning','verified','is_pinned','community_visible','is_adult','player_verified','profile_claimed','professional_experience','selected_team_verified','coach_verified','current_country_public'].includes(c)?'boolean':['game_day_score_for','game_day_score_against','pin_rank','size_bytes','declared_duration_ms'].includes(c)?'integer':'text')).join(',');
  await db.exec('create table '+table+'('+ddl+');');
 }
 await db.exec(`
  create table hoopcheck_arena_personal.entries(id uuid,attended_on text,game_label text,venue_label text,recorded_at text,owner_id uuid);
  create table public.native2_arena_self_checkins(game_id uuid,recorded_at text,user_id uuid);
  create table public.native2_arena_checkins(id uuid,game_id uuid,venue_id uuid,checked_in_at text,consent_recorded_at text,status text,user_id uuid);
  create table public.team_fanfeed_posts(id uuid,team_id uuid,author_id uuid,body text,status text,created_at timestamptz,updated_at timestamptz,image_url text);
  create table public.fan_connection_requests(id uuid,requester_id uuid,message text,status text,responded_at timestamptz,created_at timestamptz,fan_id uuid);
  create table public.player_team_season_claims(player_id uuid,team_id uuid,womens_team_id uuid,season_start_year int,season_end_year int,start_date date,end_date date,verification_status text,created_at timestamptz);
  create table public.player_team_affiliations(user_id uuid,team_id uuid,relationship text,start_date date,end_date date,verified boolean,created_at timestamptz,evidence_url text);
  create table public.coach_team_requests(user_id uuid,team_id uuid,requested_role text,note text,status text,created_at timestamptz,reviewed_at timestamptz,reviewer_id uuid,reviewer_note text);
  create table public.directory_team_requests(requester_id uuid,team_name text,country text,city text,league_name text,note text,status text,created_at timestamptz,reviewed_at timestamptz,reviewer_id uuid,reviewer_note text);
  create table public.game_winner_picks(user_id uuid,game_id uuid,picked_team_id uuid,created_at timestamptz,updated_at timestamptz);
 `);
 await db.exec(ownerAction+';'+legacyRpc+';'+original);
 await db.exec(candidate);
 await db.exec(admission);
 const enabled=()=>q('select enabled,scope_version from hoopcheck_export_private.policy').then(r=>r[0]);
 assert.deepEqual(await enabled(),{enabled:false,scope_version:'owned-records-v5-comment-checks'});
 assert.equal((await q('select enabled from hoopcheck_export_private.private_chat_v10_policy'))[0].enabled,false);
 assert.equal((await q("select has_function_privilege('anon','public.account_export_job_v10(text,uuid,bigint,text)','execute') as anon,has_function_privilege('authenticated','public.account_export_job_v10(text,uuid,bigint,text)','execute') as auth"))[0].anon,false);
 await set('fixture.uid',a); await set('fixture.role','service_role');
 await assert.rejects(rpc('request',job10),/Export disabled/);
 await assert.rejects(legacyCall('request',job5),/Export disabled/);
 await q('update hoopcheck_export_private.policy set enabled=true');
 await q("insert into auth.users(id,email,phone,created_at,email_confirmed_at,phone_confirmed_at) values($1,'a@example.test','+15550000001',now(),now(),null),($2,'b@example.test','+15550000002',now(),now(),null)",[a,b]);
 await q("insert into public.profiles(id,display_name,moderation_status) values($1,'A','normal'),($2,'B','normal')",[a,b]);
  await q("update public.profiles set notification_preferences='{\"feed\":true}'::jsonb where id=$1",[a]);
  await q("insert into public.user_preferences(user_id,language,notifications_enabled,reduced_motion,theme,updated_at) values($1,'en',true,false,'dark',now()),($2,'fr',false,true,'light',now())",[a,b]);
  await q("insert into public.fan_feed_checks(post_id,user_id,created_at) values($1,$2,now()),($3,$4,now())",[job5,a,job10,b]);
  await q("insert into public.team_fanfeed_posts(id,team_id,author_id,body,status,created_at,updated_at,image_url) values($1,$2,$3,'owned team post','published',now(),now(),'private/team/path'),($4,$2,$5,'other team post','published',now(),now(),'private/other/path')",[job5,other,a,job10,b]);
  await q("insert into hoopcheck_rewards.days(owner_id,day,protected) values($1,current_date,false),($2,current_date,false)",[a,b]);
  await q("insert into hoopcheck_rewards.ledger(owner_id,kind,source_key,points,created_at) values($1,'checkin','owner-reward',10,now()),($2,'checkin','other-reward',10,now())",[a,b]);
  await q("insert into hoopcheck_rewards.unlocks(owner_id,reward_id,earned_at) values($1,'rookie',now()),($2,'tipoff',now())",[a,b]);
  await q("insert into hoopcheck_rewards.preferences(owner_id,badge,style,rank_opt_in) values($1,'rookie',null,true),($2,'tipoff',null,false)",[a,b]);
  await q("insert into hoopcheck_rewards.protection_used(owner_id,day) values($1,current_date),($2,current_date-1)",[a,b]);
  await q("insert into public.feed_posts(id,author_id,body,status,created_at,post_kind,image_urls,image_url,video_url,topic_tag,game_day_team,game_day_opponent,game_day_score_for,game_day_score_against,shared_post_id,club_id,womens_club_id,league_id,womens_league_id,is_pinned,pinned_at,community_pinned_at,community_visible) values($1,$2,'own feed post','published',now(),'post','[\"secret-storage-path\"]'::jsonb,'secret-image-path','secret-video-path','tag','home','away',88,81,$3,$4,$4,$4,$4,false,null,null,true)",[job5,a,job10,other]);
 await q("insert into hoop_dm_private.conversations values($1,$2,$3)",[other,a,b]);
 await q("insert into hoop_dm_private.messages(id,sender_id,body,conversation_id) values($1,$2,'A private',$5),($3,$4,'B private',$5)",[job5,a,job10,b,other]);
 await q("insert into hoop_dm_private.message_attachments(id,message_id,conversation_id,sender_id,kind,size_bytes) values($1,$2,$3,$4,'photo',1024),($5,$6,$3,$7,'voice',2048)",[a,job5,other,a,b,job10,b]);
 await assert.rejects(rpc('request',job10),/Export disabled/);
 await assert.rejects(rpc('request',job10,'wrong'),/Compatible export client/);
 assert.equal((await legacyCall('request',job5)).scope,'owned-records-v5-comment-checks');
 assert.equal((await rpc('status',job5)).scope,'owned-records-v5-comment-checks');
 const work=()=>q('select hoopcheck_export_private.work_one() as r').then(r=>r[0].r);
 await q("update hoopcheck_v9_qualification_private.scheduler_fence set state='held'");
 assert.equal(await work(),'disabled');
 assert.equal((await q('select state from hoopcheck_export_private.jobs where id=$1',[job5]))[0].state,'queued');
 await q("update hoopcheck_v9_qualification_private.scheduler_fence set state='released'");
 await q("insert into hoopcheck_v9_qualification_private.permits values('open')");
 assert.equal(await work(),'disabled');
 await q("delete from hoopcheck_v9_qualification_private.permits where state='open'");
 assert.equal(await work(),'ready');
 const v5=await legacyCall('download',job5);
 assert.ok(v5.rows.some(r=>r.section==='profile'));
 assert.ok(!v5.rows.some(r=>r.section==='basic_dm_sent_messages'));
 await q("update hoopcheck_export_private.jobs set expires_at=now()-interval '1 second' where id=$1",[job5]);
 await q("update hoopcheck_export_private.policy set enabled=false,request_interval=interval '0 seconds'");
 await q('update hoopcheck_export_private.private_chat_v10_policy set enabled=true');
 assert.equal((await rpc('request',job10)).scope,'owned-records-v10-private-chat');
 // The legacy route is closed while V5 is off, and rejects V10 even when V5 is enabled.
 await assert.rejects(legacyCall('status',job10),/Export disabled/);
 await q('update hoopcheck_export_private.policy set enabled=true');
 await assert.rejects(legacyCall('status',job10),/Compatible export client/);
 await q('update hoopcheck_export_private.policy set enabled=false');
 assert.equal(await work(),'ready');
 const v10=await rpc('download',job10);
 assert.ok(v10.rows.some(r=>r.section==='basic_dm_sent_messages'&&r.data.body==='A private'));
 assert.ok(!JSON.stringify(v10).includes('B private'));
 assert.ok(v10.rows.some(r=>r.section==='private_chat_scope_receipt'));
  assert.ok(v10.rows.some(r=>r.section==='account_scope_v10_receipt'&&r.data.account_wide_complete===true));
  const rewardReceipt=v10.rows.find(r=>r.section==='account_scope_v10_receipt');
  assert.equal(rewardReceipt.data.volume01_rewards_schema_state,'complete');
  const rewardRow=v10.rows.find(r=>r.section==='volume01_rewards');
  assert.ok(rewardRow);
  assert.equal(rewardRow.data.ledger.length,1);
  assert.equal(rewardRow.data.ledger[0].source_key,'owner-reward');
  assert.doesNotMatch(JSON.stringify(rewardRow.data),/other-reward|tipoff/);
  assert.ok(v10.rows.some(r=>r.section==='account_contact'&&r.data.email==='a@example.test'));
  assert.ok(!v10.rows.some(r=>r.section==='account_contact'&&r.data.email==='b@example.test'));
  assert.ok(v10.rows.some(r=>r.section==='account_preferences'&&r.data.language==='en'));
  assert.ok(v10.rows.some(r=>r.section==='fan_checks'&&r.data.post_id===job5));
  assert.ok(v10.rows.some(r=>r.section==='team_fanfeed_posts'&&r.data.body==='owned team post'));
  assert.ok(!v10.rows.some(r=>r.section==='team_fanfeed_posts'&&r.data.body==='other team post'));
  assert.ok(v10.rows.some(r=>r.section==='player_post_details'&&r.data.game_day_team==='home'));
  assert.ok(v10.rows.some(r=>r.section==='player_post_media_metadata'&&r.data.image_count===1&&r.data.video_present===true));
  assert.doesNotMatch(JSON.stringify(v10),/secret-storage-path|secret-image-path|secret-video-path|private\/team\/path|private\/other\/path/);
 assert.ok(v10.rows.some(r=>r.section==='basic_dm_attachment_metadata'&&r.data.kind==='photo'&&r.data.bytes===1024));
 assert.ok(!v10.rows.some(r=>r.section==='basic_dm_attachment_metadata'&&r.data.kind==='voice'));
 const baseRows=v5.rows.filter(r=>r.section!=='subscriptions').map(r=>[r.section,r.data]);
 const baseSections=new Set(baseRows.map(([section])=>section));
 const common=v10.rows.filter(r=>baseSections.has(r.section)).map(r=>[r.section,r.data]);
 assert.deepEqual(common,baseRows);
 await set('fixture.uid',b);
 await assert.rejects(rpc('download',job10),/Export unavailable/);
 await set('fixture.uid',a);
 await q('insert into hoopcheck_deletion_private.frozen_accounts values($1)',[a]);
 await assert.rejects(rpc('download',job10),/Export unavailable/);
 await q('delete from hoopcheck_deletion_private.frozen_accounts');
 await rpc('cancel',job10);
 assert.equal((await q('select count(*)::int as n from hoopcheck_export_private.records where job_id=$1',[job10]))[0].n,0);
 await rpc('request',other);
 await q('update hoopcheck_export_private.private_chat_v10_policy set enabled=false');
 assert.equal(await work(),'disabled');
 assert.equal((await q('select state from hoopcheck_export_private.jobs where id=$1',[other]))[0].state,'queued');
 await assert.rejects(rpc('download',other),/Export disabled/);
 await q('update hoopcheck_export_private.private_chat_v10_policy set enabled=true');
 await rpc('cancel',other);
 await q('update hoopcheck_export_private.private_chat_v10_policy set enabled=false');
 await q('update hoopcheck_export_private.policy set enabled=true');
 // A disabled V10 lane must leave the original V5 worker usable.
 const last='66666666-6666-4666-8666-666666666666';
 assert.equal((await legacyCall('request',last)).scope,'owned-records-v5-comment-checks');
 assert.equal(await work(),'ready');
 console.log('Private chat V10 admission and full synthetic worker checks passed.');
}finally{await db.close();}
