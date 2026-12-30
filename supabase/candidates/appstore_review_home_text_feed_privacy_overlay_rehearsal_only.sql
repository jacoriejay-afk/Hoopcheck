-- Successor to #1968: require the exact current privacy overlay; terminal rollback only.
-- Review-only, exact Test catalog 7720368535670470033; never production.
-- Sequential after #1967 (74b039e446027eb4bd8aece1a582ff76101e05cb).
-- No fixture, account, transaction, provider, release or selector. Terminal rollback.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='35s';
DO $lock$
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT pg_has_role(current_user,'hoopcheck_app_review_broker','SET')
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='hoopcheck_app_review_private' AND c.relname IN ('settings','subjects','enrollments','resources','sessions','lease_keys','apple_operations')
 AND c.relkind='r' AND c.relowner='hoopcheck_app_review_broker'::regrole)<>7
 THEN RAISE EXCEPTION 'Review Home Test preimage held'; END IF;
END $lock$;
SET LOCAL ROLE hoopcheck_app_review_broker;
LOCK TABLE hoopcheck_app_review_private.settings,hoopcheck_app_review_private.subjects,hoopcheck_app_review_private.enrollments,hoopcheck_app_review_private.resources,hoopcheck_app_review_private.sessions,hoopcheck_app_review_private.lease_keys,hoopcheck_app_review_private.apple_operations IN SHARE ROW EXCLUSIVE MODE NOWAIT;
RESET ROLE;
LOCK TABLE public.feed_posts,public.feed_post_archives,public.follow_relationships IN SHARE ROW EXCLUSIVE MODE NOWAIT;
CREATE TEMP TABLE review_home_catalog ON COMMIT DROP AS
select c.relname,md5(jsonb_build_object('owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force',c.relforcerowsecurity,'acl',c.relacl::text,'columns',(select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl::text) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),'policies',(select jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) order by p.polname) from pg_policy p where p.polrelid=c.oid))::text) as hash from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('feed_posts','feed_post_archives','follow_relationships');
DO $preimage$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_home_reader')
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_directory_reader' AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper AND NOT rolinherit)
 OR NOT pg_has_role(current_user,'hoopcheck_app_review_directory_reader','SET')
 OR NOT EXISTS(SELECT 1 FROM pg_db_role_setting s JOIN pg_roles r ON r.oid=s.setrole WHERE r.rolname='authenticator' AND s.setdatabase=0 AND 'pgrst.db_pre_request=hoopcheck_security.require_mfa_and_deletion_access'=ANY(s.setconfig))
 OR (SELECT count(*) FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) v WHERE split_part(v,'=',1)='pgrst.db_pre_request')<>1
 OR to_regprocedure('public.app_review_home_text_feed_read()') IS NOT NULL
 OR to_regprocedure('hoopcheck_app_review_private.home_text_scope()') IS NOT NULL
 OR to_regprocedure('hoopcheck_app_review_private.home_text_paid()') IS NOT NULL
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.hoopcheck_account_privacy_enabled()') AND proowner='postgres'::regrole AND prosecdef) IS DISTINCT FROM '02fcdc4f69cea7c578b151f784e4f179'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.hoopcheck_account_privacy_policy_active()') AND proowner='postgres'::regrole AND prosecdef) IS DISTINCT FROM '7d77247fb1a17633cb210b59bdeccfa5'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.hoopcheck_follow_owner_is_public(uuid)') AND proowner='postgres'::regrole AND prosecdef) IS DISTINCT FROM '081b6da2e4327b3f618e34fa9d904fa0'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_follow_private.available(uuid)') AND proowner='postgres'::regrole AND prosecdef) IS DISTINCT FROM 'b9bf236a170e3eb54a58c09e498fdef3'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_follow_private.mode_for(uuid)') AND proowner='postgres'::regrole AND prosecdef) IS DISTINCT FROM 'ad3f3f80157f573c959fdd4b0239c21e'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('private.hoopcheck_follow_owner_is_public(uuid)') AND proowner='postgres'::regrole AND prosecdef) IS DISTINCT FROM '24e3e356f6948d19aac0fbe1626e30e5'
  OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_app_review_private.directory_scope()')) IS DISTINCT FROM '96c23c5ed94135ca22524ee7c6f9ad5d'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_app_review_private.directory_owner_player()')) IS DISTINCT FROM '313ff44559489b27e59bed625e90ddbe'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_app_review_private.directory_paid_player()')) IS DISTINCT FROM 'a89f50dc21a7122d23937c395acb2c86'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_app_review_private.directory_peer_public()')) IS DISTINCT FROM '9ea64d68eb459a0d6b1b8328d01252e5'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_app_review_private.current_generation()')) IS DISTINCT FROM '5f595ea411a64438fed09881d939ddfd'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_app_review_private.registry_terminal()')) IS DISTINCT FROM '13a54e20f1110cc09f6109a7e79ef657'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.app_review_directory_read(boolean)')) IS DISTINCT FROM 'bc1a1975dcaf8b6810a9d76c77188031'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.require_mfa_and_deletion_access()')) IS DISTINCT FROM '8da58c8031c69fbb733eb2d804921bb0'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)')) IS DISTINCT FROM '8f8a390becb409bd61d2be44d7647d65'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.can_use_unified_hoopfeed()')) IS DISTINCT FROM 'a602379f4a6f52ec07087022e4aefcd1'
 OR md5(pg_get_viewdef('public.membership_authorizations'::regclass,true)) IS DISTINCT FROM 'f94ebf11f51dc3960b90eb96ea94bee2'
 OR md5(pg_get_viewdef('public.membership_entitlements'::regclass,true)) IS DISTINCT FROM 'aaf7294825bc5a5804ed457e4ad62601'
 OR md5(pg_get_viewdef('public.membership_sources'::regclass,true)) IS DISTINCT FROM '179f126272d0c4d06c03317158046f46'
 OR (SELECT count(*) FROM pg_temp.review_home_catalog)<>3
 OR (SELECT count(*) FROM pg_temp.review_home_catalog h JOIN (VALUES ('feed_posts','68a10ed04ed86d533ba64ae0218fa0ea'),('feed_post_archives','6aba11457b2813be758027890f25e3bf'),('follow_relationships','ea5cc937abbc633ea672cdace50b16ea')) v(rel,hash) ON h.relname=v.rel AND h.hash=v.hash)<>3
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='hoopcheck_app_review_private.resources'::regclass AND conname='resources_kind_check' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((kind = ANY (ARRAY[''own-profile''::text, ''own-membership''::text, ''demo-club''::text, ''demo-peer''::text, ''demo-review''::text])))')
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='hoopcheck_app_review_private.resources'::regclass AND conname='resources_resource_owner_check' AND convalidated AND pg_get_constraintdef(oid)=$owner_check$CHECK ((((kind = ANY (ARRAY['own-profile'::text, 'own-membership'::text])) AND (resource_id = owner_id) AND (resource_owner = owner_id)) OR ((kind = 'demo-club'::text) AND (resource_owner = owner_id) AND (resource_id <> owner_id)) OR ((kind = 'demo-peer'::text) AND (resource_owner = resource_id) AND (resource_id <> owner_id)) OR ((kind = 'demo-review'::text) AND (resource_owner <> owner_id) AND (resource_id <> owner_id) AND (resource_id <> resource_owner))))$owner_check$)
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='hoopcheck_app_review_private.resources'::regclass AND conname='review_directory_one_kind' AND convalidated AND pg_get_constraintdef(oid)='UNIQUE (owner_id, generation, kind)')
 OR (SELECT count(*) FROM pg_trigger WHERE tgrelid='hoopcheck_app_review_private.resources'::regclass AND tgname IN ('resources_terminal','resources_terminal_truncate') AND tgenabled='O' AND tgfoid=to_regprocedure('hoopcheck_app_review_private.registry_terminal()'))<>2
 THEN RAISE EXCEPTION 'Exact signed Home/Feed preimage held'; END IF;
END $preimage$;
CREATE TEMP TABLE review_home_preimage ON COMMIT DROP AS
 SELECT c.oid,c.relacl::text AS acl,
 (SELECT jsonb_agg(jsonb_build_array(a.attnum,a.attacl::text) ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS columns,
 (SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid) AS policies
 FROM pg_class c WHERE c.oid IN ('public.feed_posts'::regclass,'public.feed_post_archives'::regclass,'public.follow_relationships'::regclass);
GRANT CREATE ON SCHEMA hoopcheck_app_review_private TO hoopcheck_app_review_broker;
SET LOCAL ROLE hoopcheck_app_review_broker;
ALTER TABLE hoopcheck_app_review_private.resources DROP CONSTRAINT resources_kind_check,DROP CONSTRAINT resources_resource_owner_check;
ALTER TABLE hoopcheck_app_review_private.resources ADD CONSTRAINT resources_kind_check CHECK(kind IN ('own-profile','own-membership','demo-club','demo-peer','demo-review','demo-feed-post')),
 ADD CONSTRAINT resources_resource_owner_check CHECK(
  (kind IN ('own-profile','own-membership') AND resource_id=owner_id AND resource_owner=owner_id)
  OR (kind='demo-club' AND resource_owner=owner_id AND resource_id<>owner_id)
  OR (kind='demo-peer' AND resource_owner=resource_id AND resource_id<>owner_id)
  OR (kind IN ('demo-review','demo-feed-post') AND resource_owner<>owner_id AND resource_id<>owner_id AND resource_id<>resource_owner));
RESET ROLE;
CREATE ROLE hoopcheck_app_review_home_reader NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT hoopcheck_app_review_home_reader TO postgres WITH SET TRUE,INHERIT FALSE;
GRANT USAGE ON SCHEMA public,hoopcheck_app_review_private TO hoopcheck_app_review_home_reader;
GRANT CREATE ON SCHEMA public TO hoopcheck_app_review_home_reader;
-- Only the current exact cohort, already authenticated by directory_scope, and
-- one additional immutable resource with its author bound to the registered peer.
CREATE FUNCTION hoopcheck_app_review_private.home_text_scope() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $body$
 SELECT d.scope || jsonb_build_object('post',f.resource_id)
 FROM (SELECT hoopcheck_app_review_private.directory_scope() AS scope) d
 JOIN hoopcheck_app_review_private.resources f ON f.owner_id=(d.scope->>'owner')::uuid AND f.generation=hoopcheck_app_review_private.current_generation() AND f.kind='demo-feed-post'
 WHERE f.resource_owner=(d.scope->>'peer')::uuid AND f.resource_id NOT IN ((d.scope->>'owner')::uuid,(d.scope->>'club')::uuid,(d.scope->>'peer')::uuid,(d.scope->>'review')::uuid)
 AND f.revoked_at IS NULL AND f.expires_at>now()
$body$;
ALTER FUNCTION hoopcheck_app_review_private.home_text_scope() OWNER TO hoopcheck_app_review_broker;
SET LOCAL ROLE hoopcheck_app_review_broker;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.home_text_scope() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_app_review_private.home_text_scope() TO postgres,hoopcheck_app_review_home_reader;
RESET ROLE;
REVOKE CREATE ON SCHEMA hoopcheck_app_review_private FROM hoopcheck_app_review_broker;
-- The ordinary Feed membership predicate plus stricter verified Apple Sandbox.
-- No fallback to staff, Stripe, manual grants, unknown privacy overlay or public-only peer.
CREATE FUNCTION hoopcheck_app_review_private.home_text_paid() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $body$
 SELECT coalesce(hoopcheck_app_review_private.directory_owner_player() IS TRUE AND hoopcheck_app_review_private.directory_paid_player() IS TRUE AND
 hoopcheck_app_review_private.directory_peer_public() IS TRUE
 AND private.hoopfeed_can_read_author((s.scope->>'peer')::uuid) IS TRUE AND EXISTS(
 SELECT 1 FROM public.membership_authorizations a WHERE a.user_id=(s.scope->>'owner')::uuid
 AND a.provider='apple' AND a.plan IN ('pro','premium') AND a.status IN ('active','trialing') AND coalesce(a.access_status,'active') IN ('active','trialing','pro','premium') AND a.current_period_end>now()
 ),false)
 FROM (SELECT hoopcheck_app_review_private.home_text_scope() AS scope) s
$body$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.home_text_paid() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_app_review_private.home_text_paid() TO hoopcheck_app_review_home_reader;
SET LOCAL ROLE hoopcheck_app_review_directory_reader;
GRANT EXECUTE ON FUNCTION public.app_review_directory_read(boolean) TO hoopcheck_app_review_home_reader;
RESET ROLE;
GRANT SELECT (id,author_id,body,status,created_at,expires_at,shared_post_id,post_kind,image_url,image_urls,video_url,poll_options,post_location,location_country,topic_tag,club_id,womens_club_id,league_id,womens_league_id,team_tag_id,game_day_team,game_day_opponent,game_day_score_for,game_day_score_against,community_pinned_at,community_visible) ON public.feed_posts TO hoopcheck_app_review_home_reader;
CREATE POLICY app_review_home_exact_permit ON public.feed_posts FOR SELECT TO hoopcheck_app_review_home_reader USING (id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'post')::uuid AND author_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'peer')::uuid AND (SELECT hoopcheck_app_review_private.home_text_paid()) IS TRUE AND status='approved' AND post_kind='discussion' AND expires_at IS NULL AND shared_post_id IS NULL AND length(btrim(body)) BETWEEN 1 AND 2000 AND image_url IS NULL AND image_urls='[]'::jsonb AND video_url IS NULL AND poll_options IS NULL AND post_location IS NULL AND location_country IS NULL AND topic_tag IS NULL AND club_id IS NULL AND womens_club_id IS NULL AND league_id IS NULL AND womens_league_id IS NULL AND team_tag_id IS NULL AND game_day_team IS NULL AND game_day_opponent IS NULL AND game_day_score_for IS NULL AND game_day_score_against IS NULL AND community_pinned_at IS NULL AND NOT community_visible);
CREATE POLICY app_review_home_exact_limit ON public.feed_posts AS RESTRICTIVE FOR SELECT TO hoopcheck_app_review_home_reader USING (id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'post')::uuid AND author_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'peer')::uuid AND (SELECT hoopcheck_app_review_private.home_text_paid()) IS TRUE AND status='approved' AND post_kind='discussion' AND expires_at IS NULL AND shared_post_id IS NULL AND length(btrim(body)) BETWEEN 1 AND 2000 AND image_url IS NULL AND image_urls='[]'::jsonb AND video_url IS NULL AND poll_options IS NULL AND post_location IS NULL AND location_country IS NULL AND topic_tag IS NULL AND club_id IS NULL AND womens_club_id IS NULL AND league_id IS NULL AND womens_league_id IS NULL AND team_tag_id IS NULL AND game_day_team IS NULL AND game_day_opponent IS NULL AND game_day_score_for IS NULL AND game_day_score_against IS NULL AND community_pinned_at IS NULL AND NOT community_visible);
GRANT SELECT (user_id,post_id) ON public.feed_post_archives TO hoopcheck_app_review_home_reader;
CREATE POLICY app_review_home_exact_permit ON public.feed_post_archives FOR SELECT TO hoopcheck_app_review_home_reader USING (user_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'owner')::uuid AND post_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'post')::uuid);
CREATE POLICY app_review_home_exact_limit ON public.feed_post_archives AS RESTRICTIVE FOR SELECT TO hoopcheck_app_review_home_reader USING (user_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'owner')::uuid AND post_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'post')::uuid);
GRANT SELECT (follower_id,target_type,target_id) ON public.follow_relationships TO hoopcheck_app_review_home_reader;
CREATE POLICY app_review_home_exact_permit ON public.follow_relationships FOR SELECT TO hoopcheck_app_review_home_reader USING (follower_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'owner')::uuid AND ((target_type='team' AND target_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'club')::uuid) OR (target_type='player' AND target_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'peer')::uuid)));
CREATE POLICY app_review_home_exact_limit ON public.follow_relationships AS RESTRICTIVE FOR SELECT TO hoopcheck_app_review_home_reader USING (follower_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'owner')::uuid AND ((target_type='team' AND target_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'club')::uuid) OR (target_type='player' AND target_id=((SELECT hoopcheck_app_review_private.home_text_scope())->>'peer')::uuid)));
-- The directory RPC itself checks peer/club visibility, exact resource and active
-- non-staff session; do not expose a directory or arbitrary follow data here.
CREATE FUNCTION public.app_review_home_text_feed_read() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $body$
DECLARE s jsonb; d jsonb; club jsonb; post jsonb;
BEGIN
 s:=hoopcheck_app_review_private.home_text_scope();
 IF s IS NULL THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 d:=public.app_review_directory_read(false);
 IF d IS NULL OR d->'club'->>'id' IS DISTINCT FROM s->>'club' OR d->'peer'->>'id' IS DISTINCT FROM s->>'peer' THEN
 RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.follow_relationships f WHERE f.follower_id=(s->>'owner')::uuid AND f.target_type='team' AND f.target_id=(s->>'club')::uuid) THEN club:=d->'club'; END IF;
 IF hoopcheck_app_review_private.home_text_paid() IS TRUE
 AND EXISTS(SELECT 1 FROM public.follow_relationships f WHERE f.follower_id=(s->>'owner')::uuid AND f.target_type='player' AND f.target_id=(s->>'peer')::uuid)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_archives a WHERE a.user_id=(s->>'owner')::uuid AND a.post_id=(s->>'post')::uuid)
 THEN
 SELECT jsonb_build_object('id',p.id,'author_id',p.author_id,'body',p.body,'created_at',p.created_at,'expires_at',p.expires_at,'display_name',d->'peer'->'display_name')
 INTO post FROM public.feed_posts p WHERE p.id=(s->>'post')::uuid AND p.author_id=(s->>'peer')::uuid;
 END IF;
 IF hoopcheck_app_review_private.home_text_scope() IS DISTINCT FROM s THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('club',club,'post',post);
END $body$;
ALTER FUNCTION public.app_review_home_text_feed_read() OWNER TO hoopcheck_app_review_home_reader;
SET LOCAL ROLE hoopcheck_app_review_home_reader;
REVOKE ALL ON FUNCTION public.app_review_home_text_feed_read() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_home_text_feed_read() TO authenticated;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM hoopcheck_app_review_home_reader;
CREATE OR REPLACE FUNCTION hoopcheck_security.require_mfa_and_deletion_access()
RETURNS void LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE request_headers jsonb;
BEGIN
 PERFORM hoopcheck_security.require_mfa();
 IF auth.jwt()->>'role'='authenticated' THEN
  IF NOT hoopcheck_deletion_private.active_caller_session() THEN
   RAISE EXCEPTION 'Account session is unavailable' USING ERRCODE='42501';
  END IF;
  IF public.app_review_is_subject() THEN
   request_headers:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
   IF current_setting('request.method',true) IS DISTINCT FROM 'POST'
    OR coalesce(request_headers->>'accept-profile','public')<>'public'
    OR coalesce(request_headers->>'content-profile','public')<>'public'
    OR coalesce(current_setting('request.path',true),'') NOT IN (
     '/rpc/confirm_active_account_session','/rpc/get_current_user_admin_role',
     '/rpc/app_review_bind_session_lease','/rpc/app_review_has_session_lease',
     '/rpc/app_review_begin_apple_operation','/rpc/app_review_commit_apple_operation',
     '/rpc/app_review_own_billing_read','/rpc/app_review_own_profile_read','/rpc/app_review_directory_read','/rpc/app_review_home_text_feed_read')
   THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
END $function$;
DO $postimage$
DECLARE entry record; actual text[]; role_oid oid:='hoopcheck_app_review_home_reader'::regrole;
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE oid=role_oid AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=role_oid OR (roleid=role_oid AND member<>'postgres'::regrole))
 OR has_schema_privilege('hoopcheck_app_review_home_reader','public','CREATE') OR has_schema_privilege('hoopcheck_app_review_broker','hoopcheck_app_review_private','CREATE')
 OR NOT has_function_privilege('authenticated','public.app_review_home_text_feed_read()','EXECUTE')
 OR has_function_privilege('anon','public.app_review_home_text_feed_read()','EXECUTE')
 OR has_function_privilege('service_role','public.app_review_home_text_feed_read()','EXECUTE')
 OR has_function_privilege('authenticated','hoopcheck_app_review_private.home_text_scope()','EXECUTE')
 OR has_function_privilege('anon','hoopcheck_app_review_private.home_text_scope()','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_app_review_private.home_text_scope()','EXECUTE')
 OR has_function_privilege('authenticated','hoopcheck_app_review_private.home_text_paid()','EXECUTE')
 OR has_function_privilege('anon','hoopcheck_app_review_private.home_text_paid()','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_app_review_private.home_text_paid()','EXECUTE')
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.app_review_home_text_feed_read()') AND proowner=role_oid AND prosecdef AND proconfig=ARRAY['search_path=""'])
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.require_mfa_and_deletion_access()') AND proowner='postgres'::regrole AND NOT prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects) OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources) OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys) OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 THEN RAISE EXCEPTION 'Home reader postimage held'; END IF;
 FOR entry IN SELECT * FROM (VALUES ('public.feed_posts',ARRAY['author_id','body','club_id','community_pinned_at','community_visible','created_at','expires_at','game_day_opponent','game_day_score_against','game_day_score_for','game_day_team','id','image_url','image_urls','league_id','location_country','poll_options','post_kind','post_location','shared_post_id','status','team_tag_id','topic_tag','video_url','womens_club_id','womens_league_id']::text[]),('public.feed_post_archives',ARRAY['post_id','user_id']::text[]),('public.follow_relationships',ARRAY['follower_id','target_id','target_type']::text[])) v(rel,expected)
 LOOP
 SELECT array_agg(a.attname::text ORDER BY a.attname) INTO actual FROM pg_attribute a WHERE a.attrelid=entry.rel::regclass AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege('hoopcheck_app_review_home_reader',entry.rel::regclass,a.attnum,'SELECT');
 IF actual IS DISTINCT FROM entry.expected OR has_table_privilege('hoopcheck_app_review_home_reader',entry.rel::regclass,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege('hoopcheck_app_review_home_reader',entry.rel::regclass,'INSERT,UPDATE,REFERENCES')
 OR (SELECT count(*) FROM pg_policy WHERE polrelid=entry.rel::regclass AND polname IN ('app_review_home_exact_permit','app_review_home_exact_limit') AND polcmd='r' AND polroles=ARRAY[role_oid])<>2
 THEN RAISE EXCEPTION 'Home reader privileges drift: %',entry.rel; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_temp.review_home_preimage b JOIN pg_class c ON c.oid=b.oid WHERE c.relacl::text IS DISTINCT FROM b.acl
 OR (SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname NOT IN ('app_review_home_exact_permit','app_review_home_exact_limit')) IS DISTINCT FROM b.policies)
 THEN RAISE EXCEPTION 'Ordinary relation policy/ACL drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_temp.review_home_preimage b CROSS JOIN LATERAL jsonb_array_elements(b.columns) j JOIN pg_attribute a ON a.attrelid=b.oid AND a.attnum=(j->>0)::smallint
 WHERE (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.grantor,e.grantee,e.privilege_type,e.is_grantable),'[]'::jsonb) FROM aclexplode(a.attacl) e WHERE e.grantee<>role_oid)
 IS DISTINCT FROM (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.grantor,e.grantee,e.privilege_type,e.is_grantable),'[]'::jsonb) FROM aclexplode((j->>1)::aclitem[]) e))
 THEN RAISE EXCEPTION 'Ordinary column ACL drift'; END IF;
END $postimage$;
ROLLBACK;
