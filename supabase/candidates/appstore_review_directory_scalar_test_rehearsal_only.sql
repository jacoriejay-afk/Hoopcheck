-- Exact Test-only sequential source candidate; never execute in Production.
-- #1957 installed; #1959 must independently pass and be installed first.
-- No subject, enrollment, registry/fixture rows, token, provider, or activation.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='35s';
-- The registry is owned by a NOLOGIN/NOBYPASSRLS broker; postgres has SET
-- membership, not inherited write/lock rights. Use only that owner for locks.
DO $lock_owner_preflight$
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT oid FROM pg_database WHERE datname=current_database())<>5
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_broker' AND NOT rolcanlogin AND NOT rolbypassrls)
 OR NOT pg_has_role(current_user,'hoopcheck_app_review_broker','SET')
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='hoopcheck_app_review_private' AND c.relname IN ('settings','subjects','enrollments','resources','sessions','lease_keys','apple_operations')
     AND c.relkind='r' AND c.relowner='hoopcheck_app_review_broker'::regrole)<>7
 THEN RAISE EXCEPTION 'Exact App Review registry lock owner held'; END IF;
END $lock_owner_preflight$;
SET LOCAL ROLE hoopcheck_app_review_broker;
LOCK TABLE hoopcheck_app_review_private.settings,hoopcheck_app_review_private.subjects,hoopcheck_app_review_private.enrollments,hoopcheck_app_review_private.resources,hoopcheck_app_review_private.sessions,hoopcheck_app_review_private.lease_keys,hoopcheck_app_review_private.apple_operations IN SHARE ROW EXCLUSIVE MODE NOWAIT;
RESET ROLE;
LOCK TABLE public.teams,public.profiles,public.reviews IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $preflight$
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT oid FROM pg_database WHERE datname=current_database())<>5
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_directory_reader')
 OR to_regprocedure('public.app_review_directory_read(boolean)') IS NOT NULL
 OR to_regprocedure('hoopcheck_app_review_private.directory_scope()') IS NOT NULL OR to_regprocedure('hoopcheck_app_review_private.directory_paid_player()') IS NOT NULL OR to_regprocedure('hoopcheck_app_review_private.directory_peer_public()') IS NOT NULL OR to_regprocedure('hoopcheck_app_review_private.directory_owner_player()') IS NOT NULL
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.app_review_own_billing_read(text)')) IS DISTINCT FROM '60591cdc8e0a5ce5fb6cdd8307610b8a'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.app_review_resource_authorized(text,uuid,uuid)')) IS DISTINCT FROM 'daa613db85fe92f8360d4f45ef4dc059'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('public.app_review_is_subject()')) IS DISTINCT FROM '80536f0aa322db547e0447a57d3fd7cc'
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.require_mfa_and_deletion_access()') AND prosrc=$expected_hook$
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
     '/rpc/app_review_own_billing_read','/rpc/app_review_own_profile_read')
   THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
END $expected_hook$ AND proowner='postgres'::regrole AND NOT prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.app_review_own_profile_read()') AND prosrc=$expected_profile$
DECLARE owner uuid:=auth.uid(); snapshot jsonb; projection jsonb;
BEGIN
 IF current_user<>'authenticated' OR owner IS NULL
 OR public.app_review_is_subject() IS DISTINCT FROM true
 OR public.app_review_resource_authorized('own-profile',owner,owner) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 snapshot:=public.get_own_profile();
 IF snapshot IS NULL OR jsonb_typeof(snapshot)<>'object' OR snapshot->>'id' IS DISTINCT FROM owner::text
 OR snapshot->>'account_type' IS DISTINCT FROM 'player'
 OR coalesce(snapshot->>'moderation_status','') IN ('suspended','banned','removed')
 OR public.app_review_resource_authorized('own-profile',owner,owner) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_object_agg(e.key,e.value) INTO projection FROM jsonb_each(snapshot) e
 WHERE e.key=ANY(ARRAY['id','account_type','display_name','bio','username','first_name','last_name',
  'years_pro','country','current_country','current_country_public','position','height','free_agent','current_team',
  'profile_visibility','hometown','nationality','interests','favorite_leagues','favorite_teams',
  'experience_summary','player_verified','player_verified_at','preferred_language']::text[])
 AND jsonb_typeof(e.value) IN ('string','number','boolean','null');
 RETURN projection;
END $expected_profile$ AND proowner='postgres'::regrole AND NOT prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_app_review_private.current_generation()') AND prosrc=$expected_generation$
 SELECT e.generation
 FROM hoopcheck_app_review_private.settings c
 JOIN hoopcheck_app_review_private.subjects s ON s.owner_id=hoopcheck_app_review_private.caller_uid()
 JOIN hoopcheck_app_review_private.enrollments e ON e.owner_id=s.owner_id
 JOIN hoopcheck_app_review_private.sessions l ON l.owner_id=e.owner_id AND l.generation=e.generation
 JOIN hoopcheck_app_review_private.lease_keys k ON k.owner_id=e.owner_id AND k.generation=e.generation
 WHERE c.singleton AND c.enabled AND s.retired_at IS NULL AND k.revoked_at IS NULL
 AND e.revoked_at IS NULL AND e.created_at<=now() AND e.expires_at>now()
 AND l.revoked_at IS NULL AND l.bound_at<=now() AND l.expires_at>now()
 AND l.session_id::text=hoopcheck_app_review_private.caller_claims()->>'session_id'
 AND hoopcheck_app_review_private.caller_claims()->>'iss'=e.issuer
 AND hoopcheck_app_review_private.caller_claims()->>'sub'=s.owner_id::text
 AND hoopcheck_app_review_private.caller_claims()->>'aud'='authenticated' AND hoopcheck_app_review_private.caller_claims()->>'role'='authenticated'
 AND hoopcheck_app_review_private.caller_claims()->>'is_anonymous'='false'
 AND hoopcheck_app_review_private.caller_claims()->>'aal' IN ('aal1','aal2')
 
 AND NOT (hoopcheck_app_review_private.caller_claims() ? 'client_id')
 AND CASE WHEN (hoopcheck_app_review_private.caller_claims()->>'exp') ~ '^[0-9]{1,12}$'
          THEN (hoopcheck_app_review_private.caller_claims()->>'exp')::numeric>extract(epoch from now())
          ELSE false END
 AND hoopcheck_app_review_private.caller_active_non_staff_mfa() IS TRUE;
$expected_generation$ AND proowner='hoopcheck_app_review_broker'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_app_review_private.registry_terminal()') AND prosrc=$expected_terminal$
BEGIN
 IF TG_OP IN ('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'Review registry is terminal'; END IF;
 IF TG_TABLE_NAME='subjects' THEN
  IF OLD.retired_at IS NOT NULL OR NEW.retired_at IS NULL
  OR OLD.owner_id IS DISTINCT FROM NEW.owner_id
  OR OLD.designated_at IS DISTINCT FROM NEW.designated_at
  THEN RAISE EXCEPTION 'Review subject is terminal'; END IF;
 ELSIF TG_TABLE_NAME='sessions' THEN
  IF OLD.revoked_at IS NOT NULL
  OR OLD.owner_id IS DISTINCT FROM NEW.owner_id
  OR OLD.generation IS DISTINCT FROM NEW.generation
  OR OLD.session_id IS DISTINCT FROM NEW.session_id
  THEN RAISE EXCEPTION 'Review session is terminal'; END IF;
  IF NEW.revoked_at IS NOT NULL THEN
   IF OLD.bound_at IS DISTINCT FROM NEW.bound_at OR OLD.expires_at IS DISTINCT FROM NEW.expires_at
   THEN RAISE EXCEPTION 'Review session is terminal'; END IF;
  ELSIF NEW.bound_at<OLD.bound_at OR NEW.expires_at<=OLD.expires_at
  THEN RAISE EXCEPTION 'Review session is terminal'; END IF;
 ELSIF TG_TABLE_NAME IN ('enrollments','resources') THEN
  IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
  OR (to_jsonb(OLD)-'revoked_at') IS DISTINCT FROM (to_jsonb(NEW)-'revoked_at')
  THEN RAISE EXCEPTION 'Review registry is terminal'; END IF;
 ELSE RAISE EXCEPTION 'Review registry is terminal';
 END IF;
 RETURN NEW;
END $expected_terminal$)
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_player_market.deletion_blocked(uuid)') AND prosrc=$expected_deletion$ SELECT p_id IS NULL OR EXISTS (SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_id AND d.status IN ('pending','processing','failed','completed')) $expected_deletion$ AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_player_market.unblocked(uuid,uuid)') AND prosrc=$expected_blocks$ SELECT a IS NOT NULL AND b IS NOT NULL AND a=auth.uid() AND hoopcheck_player_market.caller_session_ok() AND NOT EXISTS(SELECT 1 FROM public.user_blocks x WHERE (x.blocker_id=a AND x.blocked_id=b) OR (x.blocker_id=b AND x.blocked_id=a)) $expected_blocks$ AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('public.membership_entitlements') AND relkind='v' AND reloptions=ARRAY['security_invoker=true'] AND md5(pg_get_viewdef(oid))='d42e3ff7ef6ffab8c3eab2e32f3a5716')
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('public.membership_sources') AND relkind='v' AND reloptions=ARRAY['security_invoker=true'] AND md5(pg_get_viewdef(oid))='1e7ad8ca5cb944c4281ecd0ac7d132ef')
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('public.teams'::regclass,'public.profiles'::regclass,'public.reviews'::regclass) AND relkind='r' AND relrowsecurity AND relowner='postgres'::regrole)<>3
 OR (SELECT count(*) FROM pg_policy WHERE polrelid IN ('public.teams'::regclass,'public.profiles'::regclass,'public.reviews'::regclass) AND polname='hoopcheck_deletion_freeze' AND NOT polpermissive AND polcmd='*' AND polroles=ARRAY['authenticated'::regrole::oid])<>3
 OR EXISTS(SELECT 1 FROM pg_policy WHERE polrelid IN ('public.teams'::regclass,'public.profiles'::regclass,'public.reviews'::regclass) AND 0::oid=ANY(polroles))
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='hoopcheck_app_review_private.resources'::regclass AND conname='resources_kind_check' AND pg_get_constraintdef(oid)='CHECK ((kind = ANY (ARRAY[''own-profile''::text, ''own-membership''::text])))')
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='hoopcheck_app_review_private.resources'::regclass AND conname='resources_check' AND convalidated AND pg_get_constraintdef(oid)='CHECK (((resource_owner = owner_id) AND (resource_id = owner_id)))')
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='hoopcheck_app_review_private.resources'::regclass AND tgname='resources_terminal' AND tgenabled='O' AND tgfoid=to_regprocedure('hoopcheck_app_review_private.registry_terminal()'))
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='hoopcheck_app_review_private.resources'::regclass AND tgname='resources_terminal_truncate' AND tgenabled='O' AND tgfoid=to_regprocedure('hoopcheck_app_review_private.registry_terminal()'))
 OR NOT EXISTS(SELECT 1 FROM pg_db_role_setting s JOIN pg_roles r ON r.oid=s.setrole WHERE r.rolname='authenticator' AND s.setdatabase=0 AND 'pgrst.db_pre_request=hoopcheck_security.require_mfa_and_deletion_access'=ANY(s.setconfig))
 OR (SELECT count(*) FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) v WHERE split_part(v,'=',1)='pgrst.db_pre_request')<>1
 THEN RAISE EXCEPTION 'Exact sequential Review directory preimage held'; END IF;
END $preflight$;

-- Preserve every existing application policy and ordinary grant in transaction.
CREATE TEMP TABLE review_directory_preimage ON COMMIT DROP AS
 SELECT c.oid,c.relacl::text AS acl,
  (SELECT jsonb_agg(jsonb_build_array(a.attnum,a.attacl::text) ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS columns,
  (SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid) AS policies
 FROM pg_class c WHERE c.oid IN ('public.teams'::regclass,'public.profiles'::regclass,'public.reviews'::regclass);

-- Existing transaction-local CREATE grant must precede the owner-created
-- unique index; the original later REVOKE and postimage remain unchanged.
GRANT CREATE ON SCHEMA hoopcheck_app_review_private TO hoopcheck_app_review_broker;
SET LOCAL ROLE hoopcheck_app_review_broker;
ALTER TABLE hoopcheck_app_review_private.resources DROP CONSTRAINT resources_kind_check,DROP CONSTRAINT resources_check;
ALTER TABLE hoopcheck_app_review_private.resources ADD CONSTRAINT resources_kind_check CHECK(kind IN ('own-profile','own-membership','demo-club','demo-peer','demo-review')),
 ADD CONSTRAINT resources_resource_owner_check CHECK(
  (kind IN ('own-profile','own-membership') AND resource_id=owner_id AND resource_owner=owner_id)
  OR (kind='demo-club' AND resource_owner=owner_id AND resource_id<>owner_id)
  OR (kind='demo-peer' AND resource_owner=resource_id AND resource_id<>owner_id)
  OR (kind='demo-review' AND resource_owner<>owner_id AND resource_id<>owner_id AND resource_id<>resource_owner)),
 ADD CONSTRAINT review_directory_one_kind UNIQUE(owner_id,generation,kind);
RESET ROLE;

CREATE ROLE hoopcheck_app_review_directory_reader NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT hoopcheck_app_review_directory_reader TO postgres WITH SET TRUE,INHERIT FALSE;
GRANT USAGE ON SCHEMA public,hoopcheck_app_review_private,hoopcheck_player_market TO hoopcheck_app_review_directory_reader;
GRANT CREATE ON SCHEMA public TO hoopcheck_app_review_directory_reader;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.deletion_blocked(uuid),hoopcheck_player_market.unblocked(uuid,uuid) TO hoopcheck_app_review_directory_reader;

-- No caller-selected owner, generation, resource or kind. Exact signed lease,
-- registry row ownership and current nonstaff/frozen/MFA gates stay canonical.
CREATE FUNCTION hoopcheck_app_review_private.directory_scope()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $scope$
 SELECT jsonb_build_object('owner',a.owner_id,'club',c.resource_id,'peer',p.resource_id,'review',r.resource_id)
 FROM hoopcheck_app_review_private.resources a
 JOIN hoopcheck_app_review_private.resources m ON m.owner_id=a.owner_id AND m.generation=a.generation AND m.kind='own-membership'
 JOIN hoopcheck_app_review_private.resources c ON c.owner_id=a.owner_id AND c.generation=a.generation AND c.kind='demo-club'
 JOIN hoopcheck_app_review_private.resources p ON p.owner_id=a.owner_id AND p.generation=a.generation AND p.kind='demo-peer'
 JOIN hoopcheck_app_review_private.resources r ON r.owner_id=a.owner_id AND r.generation=a.generation AND r.kind='demo-review'
 WHERE a.owner_id=hoopcheck_app_review_private.caller_uid() AND a.generation=hoopcheck_app_review_private.current_generation()
 AND a.kind='own-profile' AND a.resource_owner=a.owner_id AND a.resource_id=a.owner_id
 AND m.resource_owner=a.owner_id AND m.resource_id=a.owner_id AND c.resource_owner=a.owner_id
 AND p.resource_owner=p.resource_id AND p.resource_id<>a.owner_id AND r.resource_owner=p.resource_id
 AND c.resource_id<>p.resource_id AND c.resource_id<>r.resource_id AND p.resource_id<>r.resource_id
 AND a.revoked_at IS NULL AND m.revoked_at IS NULL AND c.revoked_at IS NULL AND p.revoked_at IS NULL AND r.revoked_at IS NULL
 AND LEAST(a.expires_at,m.expires_at,c.expires_at,p.expires_at,r.expires_at)>now()
$scope$;
ALTER FUNCTION hoopcheck_app_review_private.directory_scope() OWNER TO hoopcheck_app_review_broker;
SET LOCAL ROLE hoopcheck_app_review_broker;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.directory_scope() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_app_review_private.directory_scope() TO postgres,hoopcheck_app_review_directory_reader;
RESET ROLE;
REVOKE CREATE ON SCHEMA hoopcheck_app_review_private FROM hoopcheck_app_review_broker;

-- The entire directory is only for the currently signed, enrolled normal
-- adult Player. Never infer the role from a client field or historical grant.
-- Private fixed boolean, no generic owner parameter or profile payload.
CREATE FUNCTION hoopcheck_app_review_private.directory_owner_player()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $player$
 SELECT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=((SELECT hoopcheck_app_review_private.directory_scope())->>'owner')::uuid
  AND p.account_type='player' AND p.is_adult IS TRUE AND p.moderation_status='normal')
$player$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.directory_owner_player() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_app_review_private.directory_owner_player() TO hoopcheck_app_review_directory_reader;

-- Preserve the ordinary current privacy overlay as well as the row-level
-- public profile, deletion and block checks below. Absence is acceptable only
-- if the overlay schema and every canonical entry point are all absent.
-- Unknown/partial/changed overlay fails closed, never uses service-role auth.
CREATE FUNCTION hoopcheck_app_review_private.directory_peer_public()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $privacy$
DECLARE scope jsonb; peer uuid;
BEGIN
 scope:=hoopcheck_app_review_private.directory_scope();
 IF scope IS NULL THEN RETURN false; END IF;
 peer:=(scope->>'peer')::uuid;
 IF peer IS NULL THEN RETURN false; END IF;
 IF to_regnamespace('hoopcheck_follow_private') IS NULL
 AND to_regprocedure('public.hoopcheck_account_privacy_enabled()') IS NULL
 AND to_regprocedure('public.hoopcheck_account_privacy_policy_active()') IS NULL
 AND to_regprocedure('private.hoopcheck_follow_owner_is_public(uuid)') IS NULL
 AND to_regprocedure('public.hoopcheck_follow_owner_is_public(uuid)') IS NULL
 THEN RETURN true; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.hoopcheck_account_privacy_policy_active()')
  AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'] AND prosrc=$expected_privacy_active$
 SELECT public.hoopcheck_account_privacy_enabled()
 OR coalesce((SELECT ever_enabled FROM hoopcheck_follow_private.config WHERE singleton),true)
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.account_modes WHERE mode='private')
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests)
$expected_privacy_active$)
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('private.hoopcheck_follow_owner_is_public(uuid)')
  AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'] AND prosrc=$expected_peer_public$
 SELECT NOT public.hoopcheck_account_privacy_policy_active() OR (hoopcheck_follow_private.available(p_owner) AND hoopcheck_follow_private.mode_for(p_owner)='public')
$expected_peer_public$)
 THEN RETURN false; END IF;
 RETURN private.hoopcheck_follow_owner_is_public(peer) IS TRUE;
END $privacy$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.directory_peer_public() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_app_review_private.directory_peer_public() TO hoopcheck_app_review_directory_reader;

-- Exact own paid Player entitlement witness, never a generic membership read.
-- The existing scalar view's definition is pinned above. Narrower than normal
-- paid membership: only existing Apple (Sandbox) active/trialing unexpired
-- membership; no staff/member override, real Stripe/paid activation or writes.
CREATE FUNCTION hoopcheck_app_review_private.directory_paid_player()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $paid$
 SELECT coalesce(EXISTS(
 SELECT 1 FROM public.profiles p JOIN public.membership_entitlements m ON m.user_id=p.id
 WHERE p.id=((SELECT hoopcheck_app_review_private.directory_scope())->>'owner')::uuid AND p.account_type='player'
 AND p.moderation_status='normal' AND p.is_adult IS TRUE AND m.plan IN ('pro','premium')
 AND m.provider='apple' AND m.status IN ('active','trialing') AND m.current_period_end>now()
 AND EXISTS(SELECT 1 FROM public.apple_billing_config c WHERE c.singleton AND c.enabled AND c.environment='Sandbox')
 ),false)
$paid$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.directory_paid_player() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_app_review_private.directory_paid_player() TO hoopcheck_app_review_directory_reader;

GRANT SELECT (id,name,country,city,league_name,active,basketball_type) ON public.teams TO hoopcheck_app_review_directory_reader;
CREATE POLICY app_review_directory_exact_permit ON public.teams FOR SELECT TO hoopcheck_app_review_directory_reader USING ((SELECT hoopcheck_app_review_private.directory_owner_player()) IS TRUE AND active IS TRUE AND basketball_type='mens' AND id=((SELECT hoopcheck_app_review_private.directory_scope())->>'club')::uuid);
CREATE POLICY app_review_directory_exact_limit ON public.teams AS RESTRICTIVE FOR SELECT TO hoopcheck_app_review_directory_reader USING ((SELECT hoopcheck_app_review_private.directory_owner_player()) IS TRUE AND active IS TRUE AND basketball_type='mens' AND id=((SELECT hoopcheck_app_review_private.directory_scope())->>'club')::uuid);
GRANT SELECT (id,display_name,username,country,player_verified,is_adult,moderation_status,profile_visibility,account_type,free_agent) ON public.profiles TO hoopcheck_app_review_directory_reader;
CREATE POLICY app_review_directory_exact_permit ON public.profiles FOR SELECT TO hoopcheck_app_review_directory_reader USING ((SELECT hoopcheck_app_review_private.directory_owner_player()) IS TRUE AND id=((SELECT hoopcheck_app_review_private.directory_scope())->>'peer')::uuid AND account_type='player' AND is_adult IS TRUE AND moderation_status='normal' AND profile_visibility='public' AND (SELECT hoopcheck_app_review_private.directory_peer_public()) IS TRUE AND hoopcheck_player_market.deletion_blocked(id) IS FALSE AND hoopcheck_player_market.unblocked(((SELECT hoopcheck_app_review_private.directory_scope())->>'owner')::uuid,id) IS TRUE);
CREATE POLICY app_review_directory_exact_limit ON public.profiles AS RESTRICTIVE FOR SELECT TO hoopcheck_app_review_directory_reader USING ((SELECT hoopcheck_app_review_private.directory_owner_player()) IS TRUE AND id=((SELECT hoopcheck_app_review_private.directory_scope())->>'peer')::uuid AND account_type='player' AND is_adult IS TRUE AND moderation_status='normal' AND profile_visibility='public' AND (SELECT hoopcheck_app_review_private.directory_peer_public()) IS TRUE AND hoopcheck_player_market.deletion_blocked(id) IS FALSE AND hoopcheck_player_market.unblocked(((SELECT hoopcheck_app_review_private.directory_scope())->>'owner')::uuid,id) IS TRUE);
GRANT SELECT (id,team_id,author_id,status,legal_review_required,title,body,overall_rating,created_at,player_season,is_anonymous) ON public.reviews TO hoopcheck_app_review_directory_reader;
CREATE POLICY app_review_directory_exact_permit ON public.reviews FOR SELECT TO hoopcheck_app_review_directory_reader USING ((SELECT hoopcheck_app_review_private.directory_owner_player()) IS TRUE AND id=((SELECT hoopcheck_app_review_private.directory_scope())->>'review')::uuid AND team_id=((SELECT hoopcheck_app_review_private.directory_scope())->>'club')::uuid AND author_id=((SELECT hoopcheck_app_review_private.directory_scope())->>'peer')::uuid AND status='approved' AND legal_review_required IS FALSE AND (SELECT hoopcheck_app_review_private.directory_peer_public()) IS TRUE AND (title IS NULL OR length(title)<=500) AND (body IS NULL OR length(body)<=20000) AND (SELECT hoopcheck_app_review_private.directory_paid_player()) IS TRUE);
CREATE POLICY app_review_directory_exact_limit ON public.reviews AS RESTRICTIVE FOR SELECT TO hoopcheck_app_review_directory_reader USING ((SELECT hoopcheck_app_review_private.directory_owner_player()) IS TRUE AND id=((SELECT hoopcheck_app_review_private.directory_scope())->>'review')::uuid AND team_id=((SELECT hoopcheck_app_review_private.directory_scope())->>'club')::uuid AND author_id=((SELECT hoopcheck_app_review_private.directory_scope())->>'peer')::uuid AND status='approved' AND legal_review_required IS FALSE AND (SELECT hoopcheck_app_review_private.directory_peer_public()) IS TRUE AND (title IS NULL OR length(title)<=500) AND (body IS NULL OR length(body)<=20000) AND (SELECT hoopcheck_app_review_private.directory_paid_player()) IS TRUE);
-- One JSON scalar, not a relation or embedding. Exact registered rows only;
-- no URLs/avatar, external links, birth date, contact, author or internal IDs.
CREATE FUNCTION public.app_review_directory_read(p_include_review boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $body$
DECLARE s jsonb; club_row jsonb; peer_row jsonb; review_row jsonb;
BEGIN
 s:=hoopcheck_app_review_private.directory_scope();
 IF s IS NULL OR p_include_review IS NULL OR hoopcheck_app_review_private.directory_owner_player() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',t.id,'name',t.name,'country',t.country,'city',t.city,'league_name',t.league_name)
 INTO club_row FROM public.teams t WHERE t.id=(s->>'club')::uuid;
 SELECT jsonb_build_object('id',p.id,'display_name',p.display_name,'username',p.username,'country',p.country,'player_verified',p.player_verified,'free_agent',p.free_agent)
 INTO peer_row FROM public.profiles p WHERE p.id=(s->>'peer')::uuid;
 IF club_row IS NULL OR peer_row IS NULL THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 IF p_include_review AND hoopcheck_app_review_private.directory_paid_player() THEN
 SELECT jsonb_build_object('id',r.id,'title',r.title,'body',r.body,'overall_rating',r.overall_rating,
 'created_at',r.created_at,'player_season',r.player_season,'is_anonymous',r.is_anonymous)
 INTO review_row FROM public.reviews r WHERE r.id=(s->>'review')::uuid;
 END IF;
 IF hoopcheck_app_review_private.directory_scope() IS DISTINCT FROM s OR hoopcheck_app_review_private.directory_owner_player() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('club',club_row,'peer',peer_row,'review',review_row);
END $body$;
ALTER FUNCTION public.app_review_directory_read(boolean) OWNER TO hoopcheck_app_review_directory_reader;
SET LOCAL ROLE hoopcheck_app_review_directory_reader;
REVOKE ALL ON FUNCTION public.app_review_directory_read(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_directory_read(boolean) TO authenticated;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM hoopcheck_app_review_directory_reader;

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
     '/rpc/app_review_own_billing_read','/rpc/app_review_own_profile_read','/rpc/app_review_directory_read')
   THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
END $function$;

DO $postimage$
DECLARE entry record; actual text[]; target regclass; role_oid oid:='hoopcheck_app_review_directory_reader'::regrole;
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE oid=role_oid AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit))
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=role_oid OR (roleid=role_oid AND member<>'postgres'::regrole))
 OR has_schema_privilege('hoopcheck_app_review_directory_reader','public','CREATE') OR has_schema_privilege('hoopcheck_app_review_directory_reader','hoopcheck_app_review_private','CREATE')
 OR has_schema_privilege('hoopcheck_app_review_broker','hoopcheck_app_review_private','CREATE')
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
 WHERE (p.oid='public.app_review_directory_read(boolean)'::regprocedure AND a.grantee NOT IN (role_oid,'authenticated'::regrole::oid))
 OR (p.oid='hoopcheck_app_review_private.directory_scope()'::regprocedure AND a.grantee NOT IN ('hoopcheck_app_review_broker'::regrole::oid,'postgres'::regrole::oid,role_oid))
 OR (p.oid IN ('hoopcheck_app_review_private.directory_paid_player()'::regprocedure,'hoopcheck_app_review_private.directory_peer_public()'::regprocedure,'hoopcheck_app_review_private.directory_owner_player()'::regprocedure) AND a.grantee NOT IN ('postgres'::regrole::oid,role_oid)))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname,c.relname) IN (('auth','users'),('public','admin_roles'),('public','subscriptions'),('public','account_deletion_requests'),('public','apple_memberships'),('storage','objects')) AND has_any_column_privilege('hoopcheck_app_review_directory_reader',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
 OR has_function_privilege('anon','public.app_review_directory_read(boolean)','EXECUTE')
 OR has_function_privilege('service_role','public.app_review_directory_read(boolean)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.app_review_directory_read(boolean)','EXECUTE')
 OR has_function_privilege('authenticated','hoopcheck_app_review_private.directory_scope()','EXECUTE') OR has_function_privilege('authenticated','hoopcheck_app_review_private.directory_paid_player()','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_app_review_private.directory_scope()','EXECUTE') OR has_function_privilege('service_role','hoopcheck_app_review_private.directory_paid_player()','EXECUTE')
 OR has_function_privilege('anon','hoopcheck_app_review_private.directory_scope()','EXECUTE') OR has_function_privilege('anon','hoopcheck_app_review_private.directory_paid_player()','EXECUTE')
 OR has_function_privilege('anon','hoopcheck_app_review_private.directory_peer_public()','EXECUTE') OR has_function_privilege('authenticated','hoopcheck_app_review_private.directory_peer_public()','EXECUTE') OR has_function_privilege('service_role','hoopcheck_app_review_private.directory_peer_public()','EXECUTE')
 OR has_function_privilege('anon','hoopcheck_app_review_private.directory_owner_player()','EXECUTE') OR has_function_privilege('authenticated','hoopcheck_app_review_private.directory_owner_player()','EXECUTE') OR has_function_privilege('service_role','hoopcheck_app_review_private.directory_owner_player()','EXECUTE')
 OR NOT has_function_privilege('hoopcheck_app_review_directory_reader','hoopcheck_app_review_private.directory_owner_player()','EXECUTE')
 OR NOT has_function_privilege('hoopcheck_app_review_directory_reader','hoopcheck_app_review_private.directory_peer_public()','EXECUTE')
 OR NOT has_function_privilege('hoopcheck_app_review_directory_reader','hoopcheck_app_review_private.directory_scope()','EXECUTE') OR NOT has_function_privilege('hoopcheck_app_review_directory_reader','hoopcheck_app_review_private.directory_paid_player()','EXECUTE')
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='public.app_review_directory_read(boolean)'::regprocedure AND proowner=role_oid AND prosecdef AND NOT proretset AND prorettype='jsonb'::regtype AND proconfig=ARRAY['search_path=""'])
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proname='app_review_directory_read' AND has_schema_privilege('authenticated',n.oid,'USAGE') AND has_function_privilege('authenticated',p.oid,'EXECUTE'))<>1
 OR (SELECT count(*) FROM pg_policy WHERE polrelid IN ('public.teams'::regclass,'public.profiles'::regclass,'public.reviews'::regclass) AND polname IN ('app_review_directory_exact_permit','app_review_directory_exact_limit') AND polroles=ARRAY[role_oid] AND polcmd='r')<>6
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='hoopcheck_security.require_mfa_and_deletion_access()'::regprocedure AND prosrc=$new_hook$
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
     '/rpc/app_review_own_billing_read','/rpc/app_review_own_profile_read','/rpc/app_review_directory_read')
   THEN RAISE EXCEPTION 'Isolated review resource unavailable' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
END $new_hook$ AND proowner='postgres'::regrole AND NOT prosecdef AND proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 THEN RAISE EXCEPTION 'Review directory postimage held'; END IF;
 FOR entry IN SELECT * FROM (VALUES ('public.teams',ARRAY['active','basketball_type','city','country','id','league_name','name']::text[]),('public.profiles',ARRAY['account_type','country','display_name','free_agent','id','is_adult','moderation_status','player_verified','profile_visibility','username']::text[]),('public.reviews',ARRAY['author_id','body','created_at','id','is_anonymous','legal_review_required','overall_rating','player_season','status','team_id','title']::text[])) v(rel,expected)
 LOOP
 target:=entry.rel::regclass;
 SELECT array_agg(a.attname::text ORDER BY a.attname) INTO actual FROM pg_attribute a WHERE a.attrelid=target AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege('hoopcheck_app_review_directory_reader',target,a.attnum,'SELECT');
 IF actual IS DISTINCT FROM entry.expected OR has_table_privilege('hoopcheck_app_review_directory_reader',target,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege('hoopcheck_app_review_directory_reader',target,'INSERT,UPDATE,REFERENCES')
 THEN RAISE EXCEPTION 'Directory reader column privilege drift: %',entry.rel; END IF;
 END LOOP;
 -- Exact existing table ACLs and policy definitions are preserved. Column
 -- ACLs may add only SELECT for the new role (ordinary grantees retained).
 IF EXISTS(SELECT 1 FROM pg_temp.review_directory_preimage b JOIN pg_class c ON c.oid=b.oid
 WHERE c.relacl::text IS DISTINCT FROM b.acl
 OR (SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid AND p.polname NOT IN ('app_review_directory_exact_permit','app_review_directory_exact_limit')) IS DISTINCT FROM b.policies)
 THEN RAISE EXCEPTION 'Existing ordinary relation policy/ACL drift'; END IF;
 IF EXISTS(SELECT 1 FROM pg_temp.review_directory_preimage b CROSS JOIN LATERAL jsonb_array_elements(b.columns) j
 JOIN pg_attribute a ON a.attrelid=b.oid AND a.attnum=(j->>0)::smallint
 WHERE (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.grantor,e.grantee,e.privilege_type,e.is_grantable),'[]'::jsonb) FROM aclexplode(a.attacl) e WHERE e.grantee<>role_oid)
 IS DISTINCT FROM (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.grantor,e.grantee,e.privilege_type,e.is_grantable),'[]'::jsonb) FROM aclexplode((j->>1)::aclitem[]) e))
 THEN RAISE EXCEPTION 'Existing ordinary column ACL drift'; END IF;
END $postimage$;
ROLLBACK;
