// Fresh disconnected synthetic fixture of current rebuilt candidate. No network.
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
for(const [n,r,v] of [[1,'player','public'],[2,'player','public'],[3,'fan','public'],[4,'coach','public'],[5,'club_admin','public'],[6,'agent','private'],[7,'fan','public'],[8,'manager','public'],[9,'scout','public'],[10,'agent','public']]){
 await q('INSERT INTO auth.users(id) VALUES($1)',[id(n)]);
 await q("INSERT INTO public.profiles(id,account_type,profile_visibility,display_name,avatar_url) VALUES($1,$2,$3,$4,'https://fixture.invalid/avatar')",[id(n),r,v,'Synthetic '+n]);
}
await q("INSERT INTO public.teams(id,name) VALUES($1,'Synthetic directory collision')",[d]);
await q("INSERT INTO public.follow_relationships(follower_id,target_type,target_id) VALUES($1,'player',$2),($3,'fan',$2),($1,'fan',$2),($1,'team',$4)",[a,b,c,d]);
const sql=await fs.readFile(process.env.FOLLOW_PRIVACY_SQL || new URL('../follow_account_privacy_review_only.sql',import.meta.url),'utf8');
try {await db.exec(sql)} catch(error){console.error('MIGRATION_FAILED',error.message,error.code,error.position);throw error;}
const actor=async(uid,role='authenticated',session='ok',mfa='ok')=>{
 await db.exec('RESET ROLE');
 await q("SELECT set_config('fixture.uid',$1,false),set_config('fixture.role',$2,false),set_config('fixture.session',$3,false),set_config('fixture.mfa',$4,false)",[uid??'',role,session,mfa]);
 if(role!=='postgres')await db.exec('SET ROLE '+role);
};
const admin=()=>actor(null,'postgres');
const rpc=async(name,args=[])=>(await q('SELECT public.'+name+'('+args.map((_,n)=>'$'+(n+1)).join(',')+') AS v',args)).rows[0].v;
const rel=x=>rpc('my_follow_relationship',[x]),view=x=>rpc('public_follow_account_view',[x]),mode=(m=null,c=false)=>rpc('my_follow_account_mode',[m,c]),action=(x,a)=>rpc('change_follow_relationship',[x,a]),requests=()=>rpc('my_follow_requests',[50,null,null]);
await test('dark preserves legacy graph and denies new mode/edge writes',async()=>{
 await actor(a);assert.equal((await rel(b)).status,'held');assert.equal(await rpc('hoopcheck_account_privacy_enabled'),false);
 assert.equal((await q("SELECT count(*)::int n FROM public.get_public_follow_list('followers','player',$1,null)",[b])).rows[0].n,1);
 await assert.rejects(()=>q("INSERT INTO public.follow_relationships(follower_id,target_type,target_id) VALUES($1,'account',$2)",[a,d]));
});
await admin();await db.exec('UPDATE hoopcheck_follow_private.config SET enabled=true WHERE singleton');
await test('missing exact media consume helper refuses transition',async()=>{
 await actor(b);assert.equal((await mode('private')).status,'held');assert.equal((await mode()).mode,'public');
});
await admin();
const media=await fs.readFile(process.env.FOLLOW_PRIVACY_MEDIA_SQL || new URL('../account_privacy_media_transition_review_only.sql',import.meta.url),'utf8');
assert.equal(createHash('sha256').update(media).digest('hex'),'3694af8c4dab9416d0dabfe399c0108868fddbe1e2233fb61716791368373c87');
await db.exec(media.replace(/ROLLBACK;\s*$/,'COMMIT;'));
assert.equal((await q("SELECT md5(pg_get_functiondef('hoopcheck_follow_private.consume_private_transition_media(uuid)'::regprocedure)) h")).rows[0].h,'0da14ee5863b0b993857e3f308747411');
const proof=async(owner,kind='valid')=>{
 await admin();await q(`INSERT INTO hoopcheck_follow_private.media_transition_proofs(owner_id,proof_id,inventory_sha256,verified_at,expires_at,old_lease_deadline,
 public_bytes_absent,legacy_carriers_fenced,media_writers_fenced,exact_versions_checked,revoked_at)
 VALUES($1,gen_random_uuid(),repeat('a',64),now()-interval '2 minutes',
 CASE WHEN $2='expired' THEN now()-interval '1 minute' ELSE now()+interval '3 minutes' END,now()-interval '3 minutes',true,true,true,true,
 CASE WHEN $2='revoked' THEN now() ELSE NULL END)
 ON CONFLICT(owner_id) DO UPDATE SET proof_id=excluded.proof_id,inventory_sha256=excluded.inventory_sha256,verified_at=excluded.verified_at,
 expires_at=excluded.expires_at,old_lease_deadline=excluded.old_lease_deadline,revoked_at=excluded.revoked_at,consumed_at=NULL`,[owner,kind]);
};
const consumed=async(owner)=>{await admin();return (await q('SELECT consumed_at IS NOT NULL c FROM hoopcheck_follow_private.media_transition_proofs WHERE owner_id=$1',[owner])).rows[0]?.c??null};
await test('public instant across roles, directory collision distinct, alias counts dedup',async()=>{
 await actor(a);assert.equal((await action(b,'follow')).changed,false);assert.equal((await action(d,'follow')).relationship,'following');
 assert.equal((await action(e,'follow')).relationship,'following');assert.equal((await view(b)).followers_count,2);
 assert.equal((await q("SELECT count(*)::int n FROM public.get_public_follow_list('followers','player',$1,null)",[b])).rows[0].n,2);
 await admin();assert.equal((await q("SELECT count(*)::int n FROM public.follow_relationships WHERE follower_id=$1 AND target_id=$2",[a,d])).rows[0].n,2);
});
await test('legacy invisible UUID unavailable; direct account changes and private tables denied',async()=>{
 await actor(a);assert.equal((await rel(f)).status,'unavailable');assert.equal((await action(f,'follow')).status,'unavailable');
 await assert.rejects(()=>q('SELECT * FROM hoopcheck_follow_private.requests'));
 await assert.rejects(()=>q("INSERT INTO public.follow_relationships(follower_id,target_type,target_id) VALUES($1,'player',$2)",[a,g]));
 await assert.rejects(()=>q("UPDATE public.follow_relationships SET target_type='account' WHERE follower_id=$1 AND target_id=$2",[a,b]));
 await q("UPDATE public.follow_relationships SET notify_updates=false WHERE follower_id=$1 AND target_id=$2",[a,b]);
});
await test('empty, expired, revoked, foreign and wrongly granted proof denied',async()=>{
 await actor(b);assert.equal((await mode('private')).status,'held');
 await proof(a);await actor(b);assert.equal((await mode('private')).status,'held');assert.equal(await consumed(a),false);
 await proof(b,'expired');await actor(b);assert.equal((await mode('private')).status,'held');assert.equal(await consumed(b),false);
 await proof(b,'revoked');await actor(b);assert.equal((await mode('private')).status,'held');assert.equal(await consumed(b),false);
 await proof(b);await db.exec('GRANT EXECUTE ON FUNCTION hoopcheck_follow_private.consume_private_transition_media(uuid) TO authenticated');
 await actor(b);assert.equal((await mode('private')).status,'held');assert.equal(await consumed(b),false);
 await db.exec('REVOKE EXECUTE ON FUNCTION hoopcheck_follow_private.consume_private_transition_media(uuid) FROM authenticated');
});
await test('wrong helper body denied and failed mode write rolls back real consumption',async()=>{
 await proof(b);await db.exec("BEGIN; CREATE OR REPLACE FUNCTION hoopcheck_follow_private.consume_private_transition_media(p_owner uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$ BEGIN RETURN true; END $$;");
 await actor(b);assert.equal((await mode('private')).status,'held');await db.exec('ROLLBACK');assert.equal(await consumed(b),false);
 await db.exec("CREATE FUNCTION hoopcheck_follow_private.fixture_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture fail'; END $$; CREATE TRIGGER fixture_fail BEFORE INSERT OR UPDATE ON hoopcheck_follow_private.account_modes FOR EACH ROW EXECUTE FUNCTION hoopcheck_follow_private.fixture_fail()");
 await actor(b);await assert.rejects(()=>mode('private'));assert.equal(await consumed(b),false);
 await db.exec('DROP TRIGGER fixture_fail ON hoopcheck_follow_private.account_modes; DROP FUNCTION hoopcheck_follow_private.fixture_fail()');
});
await test('private transition consumes proof; existing followers remain, nonfollowers/guest locked',async()=>{
 await actor(b);assert.equal((await mode('private')).mode,'private');assert.equal(await consumed(b),true);
 await actor(a);assert.equal((await view(b)).content_allowed,true);
 await actor(g);const x=await view(b);assert.equal(x.content_allowed,false);assert.equal(x.followers_count,2);assert.equal(x.posts_count,null);
 await actor(null,'anon');const y=await view(b);assert.equal(y.relationship,'none');assert.equal(y.content_allowed,false);assert.equal(y.followers_count,null);
 assert.equal((await q("SELECT count(*)::int n FROM public.get_public_follow_list('followers','player',$1,null)",[b])).rows[0].n,0);
});
await test('service mode oracle requires service JWT; private owner-mode helper not directly app callable',async()=>{
 await actor(null,'service_role');assert.equal(await rpc('hoopcheck_follow_owner_is_public',[b]),false);assert.equal(await rpc('hoopcheck_follow_owner_is_public',[c]),true);
 await q("SELECT set_config('fixture.role','authenticated',false)");assert.equal(await rpc('hoopcheck_follow_owner_is_public',[c]),false);
 await actor(a);await assert.rejects(()=>q('SELECT private.hoopcheck_follow_owner_is_public($1)',[b]));
 await assert.rejects(()=>rpc('hoopcheck_follow_owner_is_public',[b]));
});
await test('private followers excluded from other lists but visible in own graph',async()=>{
 await actor(b);await action(a,'follow');
 await actor(c);assert.equal((await q("SELECT count(*)::int n FROM public.get_public_follow_list('followers','player',$1,null) WHERE id=$2",[a,b])).rows[0].n,0);
 await actor(a);assert.equal((await q("SELECT count(*)::int n FROM public.get_public_follow_list('followers','player',$1,null) WHERE id=$2",[a,b])).rows[0].n,1);
});
await test('pending request dedup/withdraw/decline silent and approved relation',async()=>{
 await actor(g);assert.equal((await action(b,'follow')).relationship,'requested');assert.equal((await action(b,'follow')).changed,false);
 assert.equal((await action(b,'withdraw')).relationship,'none');await action(b,'follow');
 await actor(b);assert.equal((await requests()).pending_count,1);assert.equal((await requests()).rows[0].requester_id,g);assert.equal((await action(g,'decline')).changed,true);
 await actor(g);assert.equal((await rel(b)).relationship,'none');await action(b,'follow');
 await actor(b);assert.equal((await action(g,'approve')).relationship,'following');
 await actor(g);assert.equal((await rel(b)).relationship,'following');
});
await test('approve all and private to public confirmed atomic, no expiry',async()=>{
 await actor(d);await action(b,'follow');await actor(e);await action(b,'follow');await actor(b);
 assert.equal((await requests()).pending_count,2);assert.equal((await action(null,'approve_all')).pending_count,0);
 await actor(h);await action(b,'follow');await admin();await q("UPDATE hoopcheck_follow_private.requests SET requested_at=now()-interval '2 years' WHERE requester_id=$1",[h]);
 await actor(b);assert.equal((await requests()).pending_count,1);assert.equal((await mode('public')).status,'confirmation_required');
 await actor(h);assert.equal((await rel(b)).relationship,'requested');await actor(b);assert.equal((await mode('public',true)).mode,'public');
 await actor(h);assert.equal((await rel(b)).relationship,'following');
});
await test('consumed proof replay denied; fresh exact proof permits second private transition',async()=>{
 await actor(b);assert.equal((await mode('private')).status,'held');await proof(b);await actor(b);assert.equal((await mode('private')).mode,'private');assert.equal(await consumed(b),true);
});
await test('block removes both account edge directions, preserves directory collision',async()=>{
 await actor(d);await action(a,'follow');await actor(a);await q('INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES($1,$2)',[a,d]);
 assert.equal((await action(d,'follow')).status,'unavailable');await admin();
 assert.equal((await q("SELECT count(*)::int n FROM public.follow_relationships WHERE target_type IN ('player','fan','account') AND ((follower_id=$1 AND target_id=$2) OR(follower_id=$2 AND target_id=$1))",[a,d])).rows[0].n,0);
 assert.equal((await q("SELECT count(*)::int n FROM public.follow_relationships WHERE follower_id=$1 AND target_type='team' AND target_id=$2",[a,d])).rows[0].n,1);
});
await test('pending block removes request; frozen request prevents approve-all partial result',async()=>{
 await actor(i);await action(b,'follow');await actor(b);await q('INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES($1,$2)',[b,i]);assert.equal((await requests()).pending_count,0);
 await actor(j);await action(b,'follow');await admin();await q("INSERT INTO public.account_deletion_requests VALUES($1,'pending')",[j]);
 await actor(b);assert.equal((await action(null,'approve_all')).status,'unavailable');await admin();
 assert.equal((await q('SELECT count(*)::int n FROM hoopcheck_follow_private.requests WHERE requester_id=$1',[j])).rows[0].n,1);
});
await test('disable latches privacy and prevents new actions; session/MFA/freeze guards',async()=>{
 await admin();await db.exec('UPDATE hoopcheck_follow_private.config SET enabled=false');assert.equal(await rpc('hoopcheck_account_privacy_policy_active'),true);
 await actor(a);assert.equal((await rel(b)).status,'held');await assert.rejects(()=>q("INSERT INTO public.follow_relationships(follower_id,target_type,target_id) VALUES($1,'player',$2)",[a,g]));
 await actor(null,'anon');assert.equal((await q('SELECT private.hoopcheck_can_view_social_owner($1) ok',[b])).rows[0].ok,false);
 await admin();await db.exec('UPDATE hoopcheck_follow_private.config SET enabled=true');
 await actor(a,'authenticated','bad');assert.equal((await rel(b)).status,'unavailable');await actor(a,'authenticated','ok','bad');assert.equal((await action(b,'follow')).status,'unavailable');
 await admin();await q("INSERT INTO public.account_deletion_requests VALUES($1,'pending')",[a]);await actor(a);assert.equal((await rel(b)).status,'unavailable');
});
await test('mode/request endpoint cascade proven; polymorphic inbound account edge remains F5 blocker',async()=>{
 await admin();await q("INSERT INTO hoopcheck_follow_private.account_modes VALUES($1,'private',now()) ON CONFLICT(owner_id) DO UPDATE SET mode='private'",[e]);
 await q('INSERT INTO hoopcheck_follow_private.requests(owner_id,requester_id) VALUES($1,$2),($3,$1) ON CONFLICT DO NOTHING',[e,g,h]);
 await q('DELETE FROM public.profiles WHERE id=$1',[e]);
 assert.equal((await q('SELECT count(*)::int n FROM hoopcheck_follow_private.account_modes WHERE owner_id=$1',[e])).rows[0].n,0);
 assert.equal((await q('SELECT count(*)::int n FROM hoopcheck_follow_private.requests WHERE owner_id=$1 OR requester_id=$1',[e])).rows[0].n,0);
 assert.equal((await q("SELECT count(*)::int n FROM public.follow_relationships WHERE target_id=$1 AND target_type='account'",[e])).rows[0].n,1);
 await actor(g);assert.equal((await view(e)).status,'unavailable');
});
console.log('TOTAL '+passed+' passed');await db.close();
