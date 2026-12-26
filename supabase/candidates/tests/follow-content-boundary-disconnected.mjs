// Disconnected content boundary fixture. Uses exact read-only catalog preimages and synthetic rows only. No network or live DDL.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const {PGlite}=await import(process.env.FOLLOW_PRIVACY_PGLITE || '@electric-sql/pglite');
const db=new PGlite();const q=(sql,args)=>db.query(sql,args);
let passed=0;const test=async(name,fn)=>{await fn();passed++;console.log('PASS '+name)};
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const a=id(1),b=id(2),c=id(3),d=id(4),e=id(5),f=id(6),g=id(7),h=id(8),i=id(9),j=id(10);
const setup="CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;\nCREATE SCHEMA auth;CREATE SCHEMA private;CREATE SCHEMA hoopcheck_deletion_private;CREATE SCHEMA hoopcheck_security;CREATE SCHEMA hoopcheck_player_market;\nCREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.uid',true),'')::uuid$$;\nCREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT jsonb_build_object('role',coalesce(nullif(current_setting('fixture.role',true),''),'anon'))$$;\nCREATE TABLE auth.users(id uuid PRIMARY KEY,role text DEFAULT 'authenticated',banned_until timestamptz);\nCREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id),profile_visibility text NOT NULL DEFAULT 'public',account_type text NOT NULL,moderation_status text DEFAULT 'normal',display_name text,avatar_url text,avatar_moderation_status text DEFAULT 'approved',player_verified boolean DEFAULT false);\nCREATE TABLE public.account_deletion_requests(user_id uuid,status text);\nCREATE TABLE public.teams(id uuid PRIMARY KEY,name text,logo_url text);CREATE TABLE public.womens_teams(id uuid PRIMARY KEY,name text,logo_url text);\nCREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated' AND coalesce(current_setting('fixture.session',true),'ok')<>'bad'$$;\nCREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT coalesce(current_setting('fixture.mfa',true),'ok')<>'bad'$$;\nCREATE FUNCTION hoopcheck_player_market.deletion_blocked(p_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT p_id IS NULL OR EXISTS(SELECT 1 FROM public.account_deletion_requests WHERE user_id=p_id AND status IN('pending','processing','failed','completed'))$$;\nCREATE TABLE public.follow_relationships(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,target_type text NOT NULL,target_id uuid NOT NULL,notify_reviews boolean NOT NULL DEFAULT true,notify_ratings boolean NOT NULL DEFAULT false,notify_updates boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now(),CONSTRAINT follow_relationships_follower_id_target_type_target_id_key UNIQUE(follower_id,target_type,target_id),CONSTRAINT follow_relationships_target_type_check CHECK(target_type=ANY(ARRAY['team'::text,'player'::text,'league'::text,'fan'::text])));\nALTER TABLE public.follow_relationships ADD CONSTRAINT follow_relationships_no_self CHECK(follower_id<>target_id OR target_type<>ALL(ARRAY['player'::text,'fan'::text])) NOT VALID;\nCREATE TABLE public.user_blocks(blocker_id uuid REFERENCES auth.users(id),blocked_id uuid REFERENCES auth.users(id),created_at timestamptz DEFAULT now(),PRIMARY KEY(blocker_id,blocked_id),CHECK(blocker_id<>blocked_id));\nALTER TABLE public.follow_relationships ENABLE ROW LEVEL SECURITY;CREATE POLICY own ON public.follow_relationships FOR ALL TO authenticated USING(follower_id=auth.uid()) WITH CHECK(follower_id=auth.uid());\nALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;CREATE POLICY own ON public.user_blocks FOR ALL TO authenticated USING(blocker_id=auth.uid()) WITH CHECK(blocker_id=auth.uid());\nGRANT USAGE ON SCHEMA auth,private TO authenticated,anon,service_role;\nGRANT SELECT,INSERT,UPDATE,DELETE ON public.follow_relationships TO authenticated;\nGRANT SELECT,INSERT,DELETE ON public.user_blocks TO authenticated;\n\nCREATE OR REPLACE FUNCTION public.get_public_follow_list(\n  p_mode text, p_target_type text DEFAULT NULL::text,\n  p_target_id uuid DEFAULT NULL::uuid, p_user_id uuid DEFAULT NULL::uuid\n)\nRETURNS TABLE(id uuid, target_type text, target_id uuid, display_name text,\n              avatar_url text, account_type text, player_verified boolean)\nLANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''\nAS $function$\n  SELECT\n    CASE WHEN p_mode = 'followers' THEN follower.id ELSE fr.target_id END,\n    fr.target_type, fr.target_id,\n    CASE WHEN p_mode = 'followers' THEN follower.display_name\n      WHEN fr.target_type IN ('player','fan') THEN target_profile.display_name\n      WHEN fr.target_type = 'team' THEN coalesce(team.name,womens_team.name)\n      ELSE NULL END,\n    CASE WHEN p_mode = 'followers' THEN follower.avatar_url\n      ELSE coalesce(target_profile.avatar_url,team.logo_url,womens_team.logo_url) END,\n    CASE WHEN p_mode = 'followers' THEN follower.account_type ELSE target_profile.account_type END,\n    CASE WHEN p_mode = 'followers' THEN coalesce(follower.player_verified,false)\n      ELSE coalesce(target_profile.player_verified,false) END\n  FROM public.follow_relationships fr\n  LEFT JOIN public.profiles follower ON follower.id = fr.follower_id\n  LEFT JOIN public.profiles target_profile ON fr.target_type IN ('player','fan') AND target_profile.id=fr.target_id\n  LEFT JOIN public.teams team ON fr.target_type='team' AND team.id=fr.target_id\n  LEFT JOIN public.womens_teams womens_team ON fr.target_type='team' AND womens_team.id=fr.target_id\n  WHERE (\n    (p_mode='followers' AND fr.target_type=p_target_type AND fr.target_id=p_target_id)\n    OR (p_mode='following' AND fr.follower_id=p_user_id\n      AND (auth.uid()=p_user_id OR follower.profile_visibility='public'))\n  )\n  AND (\n    (p_mode='followers' AND follower.profile_visibility='public')\n    OR (p_mode='following' AND (fr.target_type='team'\n      OR target_profile.profile_visibility='public' OR target_profile.id=auth.uid()))\n  )\n  AND (\n    p_mode <> 'followers'\n    OR p_target_type='team'\n    OR (p_target_type IN ('player','fan') AND EXISTS (\n      SELECT 1 FROM public.profiles requested\n      WHERE requested.id=p_target_id\n        AND (requested.profile_visibility='public' OR requested.id=auth.uid())\n    ))\n  )\n  ORDER BY fr.created_at DESC;\n$function$;\nCREATE OR REPLACE FUNCTION public.get_follow_count(p_target_type text, p_target_id uuid)\nRETURNS bigint\nLANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''\nAS $function$\n  SELECT count(*)::bigint\n  FROM public.follow_relationships AS follow\n  WHERE follow.target_type = p_target_type\n    AND follow.target_id = p_target_id\n    AND (\n      p_target_type NOT IN ('player', 'fan')\n      OR EXISTS (\n        SELECT 1 FROM public.profiles AS target\n        WHERE target.id = p_target_id\n          AND (target.profile_visibility = 'public' OR target.id = (SELECT auth.uid()))\n      )\n    );\n$function$;\nCREATE OR REPLACE FUNCTION public.get_public_following_count(p_user_id uuid)\n RETURNS bigint\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\n  select count(*)\n  from public.follow_relationships fr\n  left join public.profiles owner_profile on owner_profile.id = p_user_id\n  left join public.profiles target_profile on fr.target_type in ('player','fan') and target_profile.id = fr.target_id\n  where fr.follower_id = p_user_id\n    and (auth.uid() = p_user_id or owner_profile.profile_visibility = 'public')\n    and (\n      auth.uid() = p_user_id\n      or fr.target_type = 'team'\n      or target_profile.profile_visibility = 'public'\n    );\n$function$;\nCREATE OR REPLACE FUNCTION public.get_shared_team_followers(p_team_id uuid)\n RETURNS TABLE(display_name text)\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\n  select distinct follower.display_name\n  from public.follow_relationships mine\n  join public.follow_relationships team_follow\n    on team_follow.follower_id = mine.target_id\n   and team_follow.target_type = 'team'\n   and team_follow.target_id = p_team_id\n  join public.profiles follower on follower.id = mine.target_id\n  where mine.follower_id = auth.uid()\n    and mine.target_type = 'player'\n    and follower.account_type = 'player'\n    and follower.profile_visibility = 'public'\n    and follower.moderation_status is distinct from 'suspended'\n    and follower.display_name is not null\n  order by follower.display_name\n  limit 3;\n$function$;";
await db.exec(setup);

const here=new URL('../',import.meta.url);
const variant=process.env.FOLLOW_PRIVACY_CATALOG_VARIANT||'production';
assert.ok(['production','test'].includes(variant));
const catalog=JSON.parse(await fs.readFile(new URL('./fixtures/follow_privacy_catalog_preimages.json',import.meta.url),'utf8'));
const canonicalSig=s=>s.startsWith('private.')||s.startsWith('hoop_dm_private.')||s.startsWith('hoopcheck_security.')||s.startsWith('public.')?s:'public.'+s;
const specs=env=>new Map(catalog[env].map(row=>[canonicalSig(row.sig),row]));
const production=specs('production'),isolated=specs('test');
const desired=variant==='production'?production:isolated;
const installDefinition=async row=>{
 const sig=canonicalSig(row.sig);
 assert.ok(row.ddl&&row.body_md5,sig);
 await db.exec(row.ddl);
 const hasPublic=row.acl.startsWith('{=X/');
 if(!hasPublic) await db.exec('REVOKE ALL ON FUNCTION '+sig+' FROM PUBLIC,anon,authenticated,service_role');
 else await db.exec('REVOKE ALL ON FUNCTION '+sig+' FROM anon,authenticated,service_role');
 for(const role of ['anon','authenticated','service_role']) if(row.acl.includes(role+'=X/'))await db.exec('GRANT EXECUTE ON FUNCTION '+sig+' TO '+role);
 const result=(await q("SELECT md5(prosrc) md5,pg_get_userbyid(proowner) owner,prosecdef,provolatile,proconfig,proacl::text acl FROM pg_proc WHERE oid=to_regprocedure($1)",[sig])).rows[0];
 assert.equal(result.md5,row.body_md5,sig);assert.equal(result.owner,row.owner,sig);assert.equal(result.prosecdef,row.secdef,sig);assert.equal(result.provolatile,row.volatility,sig);assert.deepEqual(result.proconfig,row.config,sig);assert.equal(result.acl,row.acl,sig);
};
const apply=async(path,override)=>{
 const sql=await fs.readFile(override||new URL(path,here),'utf8');
 await db.exec(sql.replace(/ROLLBACK;\s*$/,'COMMIT;'));
};
await db.exec(`
CREATE SCHEMA storage; CREATE SCHEMA hoop_dm_private;
ALTER TABLE auth.users ADD COLUMN created_at timestamptz DEFAULT now()-interval '30 days';
CREATE TABLE hoop_dm_private.role_policy(singleton boolean PRIMARY KEY,agent_scout_requires_verification boolean,club_first_contacts_per_day int,fan_to_player_requests_only boolean,player_mutual_direct boolean);
INSERT INTO hoop_dm_private.role_policy VALUES(true,true,10,true,true);
CREATE TABLE hoop_dm_private.privacy_settings(member_id uuid PRIMARY KEY,who_can_message text);
CREATE TABLE hoop_dm_private.config(singleton boolean PRIMARY KEY,new_starts_hour int,starts_hour int);
INSERT INTO hoop_dm_private.config VALUES(true,5,10);
CREATE TABLE hoop_dm_private.conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),participant_a_id uuid,participant_b_id uuid,started_by uuid,status text,request_accepted_at timestamptz,created_at timestamptz DEFAULT now());
CREATE TABLE public.player_contact_requests(id uuid PRIMARY KEY,requester_id uuid,player_id uuid,status text,responded_at timestamptz);
CREATE FUNCTION hoop_dm_private.actor() RETURNS uuid LANGUAGE sql AS $$SELECT auth.uid()$$;
CREATE FUNCTION hoop_dm_private.pair_lock(a uuid,b uuid) RETURNS void LANGUAGE sql AS $$SELECT pg_advisory_xact_lock(hashtextextended(least(a,b)::text||greatest(a,b)::text,7))$$;
CREATE FUNCTION hoop_dm_private.member_ok(b uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM public.profiles p WHERE id=b) $$;
CREATE FUNCTION hoop_dm_private.blocked(a uuid,b uuid) RETURNS boolean LANGUAGE sql AS $$SELECT EXISTS(SELECT 1 FROM public.user_blocks WHERE (blocker_id=a AND blocked_id=b) OR (blocker_id=b AND blocked_id=a))$$;
CREATE FUNCTION hoop_dm_private.role_class(a uuid) RETURNS text LANGUAGE sql AS $$SELECT CASE WHEN account_type='club_admin' THEN 'club' ELSE account_type END FROM public.profiles WHERE id=a$$;
CREATE FUNCTION hoop_dm_private.is_verified(a uuid) RETURNS boolean LANGUAGE sql AS $$SELECT player_verified FROM public.profiles WHERE id=a$$;
CREATE FUNCTION hoop_dm_private.signal(a uuid,b uuid) RETURNS void LANGUAGE sql AS $$SELECT $$;
CREATE FUNCTION hoop_dm_private.effective_privacy(a uuid) RETURNS TABLE(who_can_message text) LANGUAGE sql AS $$SELECT COALESCE((SELECT ps.who_can_message FROM hoop_dm_private.privacy_settings ps WHERE ps.member_id=a),'everyone')$$;

ALTER TABLE public.profiles ADD COLUMN country text,ADD COLUMN bio text,ADD COLUMN position text,
 ADD COLUMN years_pro integer,ADD COLUMN current_country text,ADD COLUMN current_country_public boolean,
 ADD COLUMN current_team text,ADD COLUMN player_verified_at timestamptz,
 ADD COLUMN selected_team_id uuid,ADD COLUMN selected_womens_team_id uuid,ADD COLUMN selected_team_verified boolean,ADD COLUMN free_agent boolean;
ALTER TABLE public.teams ADD COLUMN active boolean,ADD COLUMN basketball_type text;
ALTER TABLE public.womens_teams ADD COLUMN active boolean;
CREATE TABLE public.subscriptions(user_id uuid,plan text,status text,current_period_end timestamptz,access_status text);
CREATE TABLE public.membership_authorizations(user_id uuid,plan text,status text,current_period_end timestamptz,access_status text);
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid,status text,expires_at timestamptz,shared_post_id uuid,community_visible boolean,post_kind text);
CREATE TABLE public.fan_feed_posts(id uuid PRIMARY KEY,author_id uuid,status text,expires_at timestamptz,team_id uuid,womens_team_id uuid,body text,image_url text,created_at timestamptz);
CREATE TABLE public.team_fanfeed_posts(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE public.feed_post_comments(id uuid PRIMARY KEY,author_id uuid,post_id uuid);
CREATE TABLE public.feed_post_checks(id uuid PRIMARY KEY,user_id uuid,post_id uuid);
CREATE TABLE public.feed_poll_votes(id uuid PRIMARY KEY,user_id uuid,post_id uuid);
CREATE TABLE public.fan_feed_comments(id uuid PRIMARY KEY,author_id uuid,post_id uuid);
CREATE TABLE public.fan_feed_likes(id uuid PRIMARY KEY,user_id uuid,post_id uuid);
CREATE TABLE public.hoopfeed_post_shares(id uuid DEFAULT gen_random_uuid(),post_id uuid,sender_id uuid,recipient_id uuid,created_at timestamptz DEFAULT now(),UNIQUE(post_id,sender_id,recipient_id));
CREATE TABLE public.reviews(id uuid PRIMARY KEY,author_id uuid,status text);
CREATE TABLE public.womens_team_reviews(id uuid PRIMARY KEY,author_id uuid,status text);
CREATE TABLE public.player_career_stops(id uuid PRIMARY KEY,player_id uuid,is_public boolean);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text);
CREATE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.can_use_unified_hoopfeed() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL AND coalesce(current_setting('fixture.feed',true),'true')='true' $$;
GRANT USAGE ON SCHEMA hoopcheck_security,storage TO authenticated,anon,service_role;
GRANT SELECT ON public.profiles,public.teams,public.womens_teams TO authenticated,anon;
GRANT SELECT,INSERT ON public.hoopfeed_post_shares TO service_role;
GRANT SELECT ON public.feed_posts,public.follow_relationships,public.profiles,public.user_blocks TO service_role;
`);
for(const table of ['feed_posts','fan_feed_posts','team_fanfeed_posts','feed_post_comments','feed_post_checks','feed_poll_votes','fan_feed_comments','fan_feed_likes','hoopfeed_post_shares','reviews','womens_team_reviews','player_career_stops','storage.objects']){
 const qualified=table.includes('.')?table:'public.'+table;
 await db.exec('ALTER TABLE '+qualified+' ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_legacy ON '+qualified+' FOR SELECT TO authenticated,anon USING(true); GRANT SELECT ON '+qualified+' TO authenticated,anon;');
}
// Install only actual catalog definitions; for Test, absent dependencies are
// intentionally withheld until a failed preflight is proven, then populated
// from exact production bytes in this DISCONNECTED fixture only.
const names=[
 'private.hoopfeed_can_read_author(uuid)','private.hoopfeed_can_read_post_author(uuid,boolean)',
 'private.hoopfeed_can_read_reshare_source(uuid)','public.can_view_fan_feed_post(uuid)',
 'public.get_fan_team_hub_posts(uuid,uuid)','public.hoopfeed_send_share_atomic(uuid,uuid,uuid)',
 'public.get_public_player_profile(uuid)','hoop_dm_private.follows_member(uuid,uuid)',
 'hoop_dm_private.route(uuid,uuid)','public.hoop_dm_open(uuid)'
];
const missing=[];
for(const name of names){
 const row=desired.get(name);
 if(!row?.ddl){assert.equal(variant,'test');missing.push(name);continue;}
 await installDefinition(row);
}
assert.equal((await q("SELECT to_regprocedure('hoopcheck_security.player_profile(uuid)') IS NULL ok")).rows[0].ok,true);
for(const [n,role] of [[1,'player'],[2,'player'],[3,'player'],[4,'fan'],[5,'fan'],[6,'club_admin']]){
 await q('INSERT INTO auth.users(id) VALUES($1)',[id(n)]);
 await q("INSERT INTO public.profiles(id,account_type,display_name,avatar_url,years_pro,current_country,current_country_public,current_team,player_verified,selected_team_verified,bio,position,player_verified_at) VALUES($1,$2,'Synthetic','https://fixture.invalid/avatar',5,'Fixture country',true,'Fixture team',true,true,'Fixture bio','PG',now())",[id(n),role]);
}
await q("INSERT INTO public.teams(id,name,active,basketball_type) VALUES($1,'Fixture men',true,'mens'),($2,'Fixture women',true,'womens')",[id(20),id(21)]);
await q("INSERT INTO public.womens_teams(id,name,active) VALUES($1,'Fixture women',true)",[id(21)]);
await q("UPDATE public.profiles SET selected_team_id=$1 WHERE id=$2",[id(20),b]);
await q("INSERT INTO public.follow_relationships(follower_id,target_type,target_id) VALUES($1,'player',$2),($1,'player',$3),($3,'player',$1),($4,'fan',$5),($4,'team',$6),($2,'team',$3),($3,'team',$2)",[a,b,c,d,e,id(20)]);
await q("INSERT INTO public."+(variant==='production'?'membership_authorizations':'subscriptions')+" VALUES($1,'premium','active',now()+interval '1 day','active')",[d]);
const parent=id(30),reshare=id(31),story=id(32),fan=id(33),review=id(34),career=id(35),store=id(36);
await q("INSERT INTO public.feed_posts VALUES($1,$2,'approved',NULL,NULL,true,'discussion'),($3,$4,'approved',NULL,$1,true,'discussion'),($5,$2,'approved',now()+interval '1 day',NULL,true,'story')",[parent,b,reshare,a,story]);
await q("INSERT INTO public.fan_feed_posts VALUES($1,$2,'approved',now()+interval '1 day',$3,NULL,'Fixture','fixture',now())",[fan,e,id(20)]);
await q("INSERT INTO public.reviews VALUES($1,$2,'approved')",[review,b]);await q("INSERT INTO public.player_career_stops VALUES($1,$2,true)",[career,b]);
await q("INSERT INTO storage.objects VALUES($1,'hoopfeed-private-images')",[store]);
await q("INSERT INTO public.feed_post_comments VALUES($1,$2,$3)",[id(37),a,parent]);
await q("INSERT INTO public.hoopfeed_post_shares(post_id,sender_id,recipient_id) VALUES($1,$2,$3)",[parent,a,c]);
await apply('follow_account_privacy_review_only.sql',process.env.FOLLOW_PRIVACY_SQL);
await apply('account_privacy_media_transition_review_only.sql');
if(variant==='test'){
 assert.deepEqual(missing,['private.hoopfeed_can_read_post_author(uuid,boolean)','public.get_fan_team_hub_posts(uuid,uuid)','public.hoopfeed_send_share_atomic(uuid,uuid,uuid)']);
 await assert.rejects(()=>apply('account_privacy_content_boundary_review_only.sql'),/Exact catalog preimage missing\/drifted/);
 await db.exec('ROLLBACK;');
 assert.equal((await q("SELECT to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NULL ok")).rows[0].ok,true);
 console.log('PASS missing real Test dependencies stop before application');
 passed++;
 // No Test catalog change: populate the disconnected fixture only.
 for(const name of missing)await installDefinition(production.get(name));
}
// Legitimate known body with an illicit ACL must fail before any content
// update. Reset the synthetic fixture grant, then the exact preimage passes.
await db.exec('GRANT EXECUTE ON FUNCTION private.hoopfeed_can_read_author(uuid) TO anon');
await assert.rejects(()=>apply('account_privacy_content_boundary_review_only.sql'),/Exact catalog preimage missing\/drifted/);
await db.exec('ROLLBACK; REVOKE EXECUTE ON FUNCTION private.hoopfeed_can_read_author(uuid) FROM anon;');
console.log('PASS exact legacy ACL drift rejected before application');passed++;
await apply('account_privacy_content_boundary_review_only.sql');
await apply('player_card_selection_review_only.sql');
await apply('account_privacy_dm_request_routing_review_only.sql');
const actor=async(uid,role='authenticated',session='ok',mfa='ok')=>{
 await db.exec('RESET ROLE');await q("SELECT set_config('fixture.uid',$1,false),set_config('fixture.role',$2,false),set_config('fixture.session',$3,false),set_config('fixture.mfa',$4,false)",[uid??'',role,session,mfa]);if(role!=='postgres')await db.exec('SET ROLE '+role);
};
const admin=()=>actor(null,'postgres');
const scalar=async(sql,args=[])=>Object.values((await q(sql,args)).rows[0])[0];
const count=async(table)=>Number(await scalar('SELECT count(*) FROM '+table));
await test('default-dark ordinary content, direct storage and profile projection preserved',async()=>{
 await actor(c);assert.equal(await count('public.feed_posts'),3);assert.equal(await count('storage.objects'),1);
 await actor(null,'service_role');assert.equal(await scalar('SELECT years_pro FROM public.get_public_player_profile($1)',[b]),5);
 await actor(c);
 assert.equal(await scalar('SELECT years_pro FROM public.get_public_player_profile($1)',[b]),5);
 await admin();await q("UPDATE public.profiles SET current_country_public=false WHERE id=$1",[b]);
 await actor(c);assert.equal(await scalar('SELECT current_country FROM public.get_public_player_profile($1)',[b]),null);
 await actor(b);assert.equal(await scalar('SELECT current_country FROM public.get_public_player_profile($1)',[b]),'Fixture country');
 await admin();await q("UPDATE public.profiles SET current_country_public=true WHERE id=$1",[b]);
 await actor(d);assert.equal(await scalar('SELECT public.can_view_fan_feed_post($1)',[fan]),true);
 // Wrong billing source has no row. Production must keep membership_authorizations;
 // actual Test present fan helper keeps subscriptions until baseline parity review.
});
await test('DM dark-mode legacy routing unchanged',async()=>{
 await admin();assert.equal(await scalar('SELECT hoop_dm_private.route($1,$2)',[c,b]),'direct');
 await q("INSERT INTO hoop_dm_private.conversations(participant_a_id,participant_b_id,started_by,status) VALUES($1,$2,$1,'accepted')",[a,b]);
});
await test('enable synthetic privacy, strict signed null denies and private parent blocks reshares',async()=>{
 await admin();await db.exec('UPDATE hoopcheck_follow_private.config SET enabled=true');
 await q("INSERT INTO hoopcheck_follow_private.account_modes(owner_id,mode) VALUES($1,'private'),($2,'private')",[b,e]);
 await actor(null,'authenticated');assert.equal(await count('public.feed_posts'),0);
 assert.equal(await scalar('SELECT private.hoopcheck_content_owner_allowed($1)',[b]),false);
 await actor(c);assert.equal(await scalar('SELECT private.hoopfeed_can_read_reshare_source($1)',[parent]),false);
 assert.equal(Number(await scalar('SELECT count(*) FROM public.feed_posts WHERE id=$1',[reshare])),0);
 assert.equal(await count('public.feed_post_comments'),0);assert.equal(await count('public.hoopfeed_post_shares'),0);
 assert.equal(await count('public.player_career_stops'),0);
 await actor(a);assert.equal(await scalar('SELECT private.hoopfeed_can_read_reshare_source($1)',[parent]),true);
 assert.equal(await count('public.feed_post_comments'),1);
});
await test('fan definer team-follow route cannot bypass private owner',async()=>{
 await admin();await db.exec('ALTER TABLE public.follow_relationships DISABLE TRIGGER USER');
 await q("DELETE FROM public.follow_relationships WHERE follower_id=$1 AND target_id=$2",[d,e]);
 await db.exec('ALTER TABLE public.follow_relationships ENABLE TRIGGER USER');
 await admin();
 if(variant==='test')await q("INSERT INTO public.membership_authorizations VALUES($1,'premium','active',now()+interval '1 day','active')",[d]);
 await actor(d);assert.equal(await scalar('SELECT public.can_view_fan_feed_post($1)',[fan]),false);
 assert.equal(Number(await scalar('SELECT count(*) FROM public.get_fan_team_hub_posts($1,NULL)',[id(20)])),0);
});
await test('service-only media gate: unauthorized execute, malformed service JWT, private legacy carrier denied',async()=>{
 await actor(a);await assert.rejects(()=>q('SELECT public.hoopcheck_media_issue_allowed($1,true)',[b]));
 await actor(null,'anon');await assert.rejects(()=>q('SELECT public.hoopcheck_media_issue_allowed($1,false)',[b]));
 await admin();assert.equal(await scalar('SELECT public.hoopcheck_media_issue_allowed($1,false)',[b]),false);
 await actor(null,'service_role');assert.equal(await scalar('SELECT public.hoopcheck_media_issue_allowed($1,true)',[b]),false);
 assert.equal(await scalar('SELECT public.hoopcheck_media_issue_allowed($1,false)',[b]),true);
});
await test('service review helper returns IDs only and filters nonfollowers without author linkage',async()=>{
 await actor(c);await assert.rejects(()=>q("SELECT public.hoopcheck_review_privacy_allowed_ids($1,'reviews',ARRAY[$2]::uuid[])",[c,review]));
 await actor(null,'service_role');assert.deepEqual(await scalar("SELECT public.hoopcheck_review_privacy_allowed_ids($1,'reviews',ARRAY[$2]::uuid[])",[c,review]),[]);
 assert.deepEqual(await scalar("SELECT public.hoopcheck_review_privacy_allowed_ids($1,'reviews',ARRAY[$2]::uuid[])",[a,review]),[review]);
});
await test('verified card identity is narrow; private content masked, wrong session and anon denied selection',async()=>{
 await actor(c);const profile=(await q('SELECT * FROM public.get_public_player_profile($1)',[b])).rows[0];assert.equal(profile.bio,'Fixture bio');assert.equal(profile.years_pro,null);assert.equal(profile.current_country,null);
 let card=(await q('SELECT * FROM public.get_public_player_card_selection($1)',[b])).rows[0];assert.deepEqual(card,{entity_id:id(20),entity_type:'team',display_name:'Fixture men',free_agent:null});
 await actor(a);assert.equal(await scalar('SELECT years_pro FROM public.get_public_player_profile($1)',[b]),5);
 const accountView=await scalar('SELECT public.public_follow_account_view($1)',[b]);assert.equal(accountView.posts_count,variant==='production'?1:null);
 await actor(null,'service_role');assert.equal(Number(await scalar('SELECT count(*) FROM public.get_public_player_profile($1)',[b])),0);
 await actor(c,'authenticated','bad');assert.equal(Number(await scalar('SELECT count(*) FROM public.get_public_player_card_selection($1)',[b])),0);
 await actor(null,'anon');await assert.rejects(()=>q('SELECT * FROM public.get_public_player_card_selection($1)',[b]));
});
await test('atomic share cannot leak a private ancestor to recipient',async()=>{
 await actor(null,'service_role');assert.equal(await scalar('SELECT public.hoopfeed_send_share_atomic($1,$2,$3)',[reshare,a,c]),'invalid');
});
await test('DM active new private nonfollowers use requests; existing accepted conversations and no-one policy stay intact',async()=>{
 await admin();assert.equal(await scalar('SELECT hoop_dm_private.follows_member($1,$2)',[c,b]),false);
 assert.equal(await scalar('SELECT hoop_dm_private.route($1,$2)',[c,b]),'request');
 assert.equal(await scalar('SELECT hoop_dm_private.route($1,$2)',[f,b]),'request');
 await actor(a);const accepted=await scalar('SELECT public.hoop_dm_open($1)',[b]);assert.equal(accepted.status,'accepted');
 await actor(f);const pending=await scalar('SELECT public.hoop_dm_open($1)',[b]);assert.equal(pending.status,'pending');
 await admin();await q("INSERT INTO hoop_dm_private.privacy_settings VALUES($1,'no_one')",[b]);
 await actor(c);await assert.rejects(()=>scalar('SELECT public.hoop_dm_open($1)',[b]));
});
await test('active candidate direct feed-object route cannot sign independently; disabled latch still locks',async()=>{
 await actor(a);assert.equal(await count('storage.objects'),0);
 await admin();await db.exec('UPDATE hoopcheck_follow_private.config SET enabled=false');
 await actor(c);assert.equal(await count('storage.objects'),0);assert.equal(await scalar('SELECT private.hoopfeed_can_read_reshare_source($1)',[parent]),false);
});
console.log('TOTAL '+passed+' passed');
await db.close();
