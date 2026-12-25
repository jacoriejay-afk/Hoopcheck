import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.DM_PGLITE||'@electric-sql/pglite');
const db=new PGlite(), q=async(s,p)=>(await db.query(s,p)).rows;
const fixture=await readFile(new URL('./fixtures/story_production_public_acl_target_definitions.sql',import.meta.url),'utf8');
const candidate=await readFile(new URL('../story_clear_production_public_acl_review_only.sql',import.meta.url),'utf8');
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
const names=['can_view_player_feed_post(uuid)','check_profile_text_safety()','lock_player_identity_fields()','prevent_user_moderation_fields()','prevent_user_privileged_profile_fields()','touch_last_seen()'];
const roles=['postgres','anon','authenticated','service_role','restricted_probe'];
let step='bootstrap';
const snapshot=()=>q("select p.oid::int,p.proname,md5(p.prosrc) body,p.proconfig cfg,p.prosecdef definer,pg_get_userbyid(p.proowner) owner,md5(pg_get_functiondef(p.oid)) definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('can_view_player_feed_post','check_profile_text_safety','lock_player_identity_fields','prevent_user_moderation_fields','prevent_user_privileged_profile_fields','touch_last_seen') order by p.proname");
const priv=async(role,sig)=> (await q("SELECT has_function_privilege($1,$2,'EXECUTE') allowed",[role,'public.'+sig]))[0].allowed;
const as=async(role,fn)=>{await db.exec('SET ROLE '+role);try{return await fn()}finally{await db.exec('RESET ROLE')}};
try{
 assert.match((await q('SELECT version() v'))[0].v,/PostgreSQL 17/);
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE ROLE restricted_probe NOLOGIN NOINHERIT;
 CREATE SCHEMA auth;
 -- Inaccessible extension-like type: identity arguments render differently by search_path.
 CREATE SCHEMA fingerprint_extension;
 CREATE TYPE fingerprint_extension.gtrgm AS ENUM ('fixture');
 CREATE FUNCTION fingerprint_extension.gtrgm_out(fingerprint_extension.gtrgm) RETURNS text LANGUAGE sql AS $$ SELECT NULL::text $$;
 CREATE FUNCTION fingerprint_extension.gtrgm_same(fingerprint_extension.gtrgm,fingerprint_extension.gtrgm,integer) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
 REVOKE ALL ON FUNCTION auth.uid(),auth.role() FROM PUBLIC;
 GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION auth.uid(),auth.role() TO anon,authenticated,service_role;
 CREATE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
 CREATE FUNCTION public.is_approved_claim_owner() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
 CREATE FUNCTION public.get_current_user_admin_role() RETURNS text LANGUAGE sql AS $$ SELECT NULL::text $$;
 REVOKE ALL ON FUNCTION public.is_current_user_admin_or_moderator(),public.is_approved_claim_owner(),public.get_current_user_admin_role() FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION public.is_current_user_admin_or_moderator(),public.is_approved_claim_owner(),public.get_current_user_admin_role() TO authenticated,service_role;
 CREATE TABLE public.profiles(id uuid PRIMARY KEY,bio text,interests text,experience_summary text,display_name text,username text,account_type text,years_pro integer,current_country text,
 moderation_status text,moderation_note text,moderation_updated_at timestamptz,moderation_updated_by uuid,avatar_moderation_status text,avatar_moderation_note text,
 player_verified bool DEFAULT false,player_verified_at timestamptz,selected_team_verified bool,selected_team_id uuid,selected_womens_team_id uuid,
 coach_profile_id uuid,coach_verified bool,coach_verified_at timestamptz,profile_claimed bool,claimed_at timestamptz,identity_verification_status text,
 stripe_identity_verification_session_id text,basketball_type text,last_seen_at timestamptz,updated_at timestamptz);
 CREATE TABLE public.membership_authorizations(user_id uuid,plan text,status text,access_status text,current_period_end timestamptz);
 CREATE TABLE public.follow_relationships(follower_id uuid,target_id uuid,target_type text);
 INSERT INTO public.profiles(id,bio,display_name,username,account_type,years_pro,current_country) VALUES ('${ids[0]}','safe','Fixture','locked','player',1,'fixture'),('${ids[1]}','safe','Other','other','player',1,'fixture');
 GRANT SELECT,UPDATE ON public.profiles TO authenticated,service_role;
 GRANT SELECT ON public.profiles,public.membership_authorizations,public.follow_relationships TO authenticated,service_role;
 SET search_path TO public,pg_catalog;
 `);
 await db.exec(fixture);
 for(const n of names)await db.exec('GRANT EXECUTE ON FUNCTION public.'+n+' TO anon,authenticated,service_role');
 await db.exec("SELECT set_config('request.jwt.claim.sub','"+ids[0]+"',false),set_config('request.jwt.claim.role','authenticated',false)");
 const exercise=async()=>{
   await as('authenticated',async()=>{
    assert.equal((await q('SELECT public.can_view_player_feed_post($1::uuid) AS answer',[ids[0]]))[0].answer,true);
    await q('SELECT public.touch_last_seen()');
    assert.ok((await q('SELECT last_seen_at FROM public.profiles WHERE id=$1',[ids[0]]))[0].last_seen_at);
    await q("UPDATE public.profiles SET bio='safe content' WHERE id=$1",[ids[0]]);
    await assert.rejects(q("UPDATE public.profiles SET username='changed' WHERE id=$1",[ids[0]]),/Username is locked/);
    await assert.rejects(q("UPDATE public.profiles SET account_type='fan' WHERE id=$1",[ids[0]]),/Account type can only be changed/);
    await assert.rejects(q("UPDATE public.profiles SET bio='onlyfans' WHERE id=$1",[ids[0]]),/Profile text contains prohibited/);
   });
   await db.exec("SELECT set_config('request.jwt.claim.role','service_role',false)");
   await as('service_role',async()=>{await q("UPDATE public.profiles SET moderation_status='fixture' WHERE id=$1",[ids[0]])});
   await db.exec("SELECT set_config('request.jwt.claim.role','authenticated',false)");
 };
 step='before'; const before=await snapshot();assert.equal(before.length,6);
 for(const role of roles)for(const n of names)assert.equal(await priv(role,n),true);
 await exercise();
 const rawSql="SELECT count(*)::int n,md5(jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),pg_get_userbyid(p.proowner),coalesce(p.proacl,acldefault('f',p.proowner))::text,n.nspacl::text) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid))::text) fp FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_' AND EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')";
 const raw=(await q(rawSql))[0];assert.equal(raw.n,8);
 const post=(await q(rawSql+" AND n.nspname='fingerprint_extension'"))[0];assert.equal(post.n,2);
 const rendered=()=>q("SELECT proname,pg_get_function_identity_arguments(p.oid) args FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='fingerprint_extension' ORDER BY proname");
 assert.deepEqual((await rendered()).map(x=>x.args),['fingerprint_extension.gtrgm','fingerprint_extension.gtrgm, fingerprint_extension.gtrgm, integer']);
 await db.exec('SET search_path TO public,pg_catalog,fingerprint_extension');
 const alternate=(await q(rawSql))[0];assert.equal(alternate.n,raw.n);assert.notEqual(alternate.fp,raw.fp);
 assert.deepEqual((await rendered()).map(x=>x.args),['gtrgm','gtrgm, gtrgm, integer']);
 // Exact candidate must reject a different detached global provider baseline.
 step='production mismatch';await assert.rejects(db.exec(candidate),/Story PUBLIC baseline drift/);await db.exec('ROLLBACK');
 for(const n of names)assert.equal(await priv('restricted_probe',n),true);
 // Only substitute three detached global counts/fingerprints, not the six
 // exact definition/ACL/trigger/dependency guards or the REVOKE statement.
 const local=candidate.replace('n<>140','n<>8').replace("'2aa9f31af3d0e86f00dbc99516d1319d'","'"+raw.fp+"'").replaceAll("'ff15822edbd1bf55b147e0e3ef3b679f'","NULL").replace('n<>134','n<>2').replace("'982e0c1ec97f316b54824979e3710054'","'"+post.fp+"'");
 // The previous mistake: compute a fingerprint with the extension type visible,
 // then execute the candidate with its explicitly narrower search_path.
 const wrongContext=local.replace("'"+raw.fp+"'","'"+alternate.fp+"'");
 step='wrong search path';await assert.rejects(db.exec(wrongContext),/Story PUBLIC baseline drift/);await db.exec('ROLLBACK');
 for(const n of names)assert.equal(await priv('restricted_probe',n),true);
 step='precise fixture revoke';await db.exec(local);
 assert.deepEqual(await snapshot(),before);await db.exec('SET search_path TO public,pg_catalog');assert.deepEqual((await q(rawSql))[0],post);
 for(const role of roles)for(const n of names)assert.equal(await priv(role,n),role!=='restricted_probe');
 step='same live behavior';await exercise();
 step='restricted direct denial'; await as('restricted_probe',async()=>{await assert.rejects(q('SELECT public.touch_last_seen()'),/permission denied/);await assert.rejects(q('SELECT public.can_view_player_feed_post(NULL::uuid)'),/permission denied/)});
 console.log('PASS detached PostgreSQL 17: exact six ACL-only revokes preserve named grants, all function and trigger body guards, signed self-view/last-seen/profile guard behavior, deny restricted role, and reject production baseline or mismatched search-path rendering. Only fixture global fingerprints substituted.');
}catch(e){console.error('FAILED',step,e.message,e.code||'');process.exitCode=1}finally{await db.close()}
