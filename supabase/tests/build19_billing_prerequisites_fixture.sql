\set ON_ERROR_STOP on
BEGIN;
DO $fixture_guard$ BEGIN IF current_database() <> 'hoopcheck_billing_fixture' OR inet_server_addr() IS NOT NULL OR current_setting('server_version_num')::integer/10000 <> 17 OR to_regnamespace('auth') IS NOT NULL OR to_regnamespace('supabase_migrations') IS NOT NULL THEN RAISE EXCEPTION 'Disposable PG17 fixture only'; END IF; END $fixture_guard$;
CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid,status text);
DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticator; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(auth.jwt()->>'sub','')::uuid $$;
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION auth.uid(),auth.jwt() TO anon,authenticated,service_role;
INSERT INTO auth.users VALUES('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333');
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text);
INSERT INTO public.profiles VALUES('11111111-1111-4111-8111-111111111111','player'),('22222222-2222-4222-8222-222222222222','fan');
GRANT SELECT ON public.profiles TO authenticated;
CREATE TABLE public.subscriptions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid UNIQUE,plan text,status text,current_period_end timestamptz,access_status text,billing_interval text DEFAULT 'month',cancel_at_period_end boolean DEFAULT false,stripe_subscription_id text);
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_subscription ON public.subscriptions FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
GRANT SELECT ON public.subscriptions TO anon,authenticated;
GRANT USAGE ON SCHEMA private TO anon,authenticated;
CREATE FUNCTION private.is_active_subscriber() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.subscriptions WHERE user_id=(SELECT auth.uid()) AND status IN ('active','trialing') AND (current_period_end IS NULL OR current_period_end>now())) $$;
CREATE FUNCTION public.can_use_unified_hoopfeed() RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.profiles p JOIN public.subscriptions s ON s.user_id=p.id WHERE p.id=(SELECT auth.uid()) AND p.account_type IN ('player','fan') AND s.plan IN ('pro','premium') AND s.status IN ('active','trialing') AND coalesce(s.access_status,'active') IN ('active','trialing','pro','premium') AND (s.current_period_end IS NULL OR s.current_period_end>now())) $$;
CREATE TABLE public.reviews(id integer,author_id uuid,status text NOT NULL DEFAULT 'approved');
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.reviews TO authenticated;
CREATE POLICY reviews_subscriber_read ON public.reviews FOR SELECT TO authenticated USING(author_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.subscriptions s WHERE s.user_id=(SELECT auth.uid()) AND s.plan='premium' AND s.status IN ('active','trialing')));
INSERT INTO public.reviews VALUES(1,'11111111-1111-4111-8111-111111111111'),(2,'22222222-2222-4222-8222-222222222222');
-- Synthetic reproduction of the five additional live authorization paths.
CREATE TABLE public.player_career_stops(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),player_id uuid NOT NULL,team_name text);
ALTER TABLE public.player_career_stops ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.player_career_stops TO authenticated;
CREATE POLICY career_read ON public.player_career_stops FOR SELECT TO authenticated USING(player_id=auth.uid());
CREATE POLICY "career stops eligible owner insert" ON public.player_career_stops FOR INSERT TO authenticated WITH CHECK(player_id=auth.uid() AND EXISTS(SELECT 1 FROM public.profiles p JOIN public.subscriptions s ON s.user_id=p.id WHERE p.id=auth.uid() AND p.account_type='player' AND s.plan='premium' AND s.status IN ('active','trialing') AND (s.current_period_end IS NULL OR s.current_period_end>now())));
CREATE POLICY "career stops eligible owner update" ON public.player_career_stops FOR UPDATE TO authenticated USING(player_id=auth.uid() AND EXISTS(SELECT 1 FROM public.profiles p JOIN public.subscriptions s ON s.user_id=p.id WHERE p.id=auth.uid() AND p.account_type='player' AND s.plan='premium' AND s.status IN ('active','trialing') AND (s.current_period_end IS NULL OR s.current_period_end>now()))) WITH CHECK(player_id=auth.uid() AND EXISTS(SELECT 1 FROM public.profiles p JOIN public.subscriptions s ON s.user_id=p.id WHERE p.id=auth.uid() AND p.account_type='player' AND s.plan='premium' AND s.status IN ('active','trialing') AND (s.current_period_end IS NULL OR s.current_period_end>now())));
CREATE POLICY "career stops eligible owner delete" ON public.player_career_stops FOR DELETE TO authenticated USING(player_id=auth.uid() AND EXISTS(SELECT 1 FROM public.profiles p JOIN public.subscriptions s ON s.user_id=p.id WHERE p.id=auth.uid() AND p.account_type='player' AND s.plan='premium' AND s.status IN ('active','trialing') AND (s.current_period_end IS NULL OR s.current_period_end>now())));
CREATE TABLE public.fixture_review_refs(review_id uuid PRIMARY KEY,author_id uuid,status text);
INSERT INTO public.fixture_review_refs VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','approved'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','pending');
CREATE TABLE public.review_likes(review_id uuid);
INSERT INTO public.review_likes VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
CREATE FUNCTION private.is_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION private.can_interact_with_approved_review(p_review_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.fixture_review_refs r WHERE r.review_id=p_review_id AND r.status='approved')
 AND (private.is_admin_or_moderator() OR EXISTS(SELECT 1 FROM public.profiles p JOIN public.subscriptions s ON s.user_id=p.id WHERE p.id=auth.uid()
 AND p.account_type IN ('player','fan','coach','scout','agent','club_admin','manager','admin') AND s.plan IN ('pro','premium') AND s.status IN ('active','trialing')
 AND (s.current_period_end IS NULL OR s.current_period_end>pg_catalog.now()) AND (p.account_type<>'fan' OR s.plan='premium')))
$$;
CREATE FUNCTION public.get_review_like_count(p_review_id uuid) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT count(*)::bigint FROM public.review_likes rl WHERE rl.review_id=p_review_id AND auth.uid() IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.fixture_review_refs r WHERE r.review_id=p_review_id AND (r.author_id=auth.uid() OR private.is_admin_or_moderator() OR
 (r.status='approved' AND EXISTS(SELECT 1 FROM public.profiles p JOIN public.subscriptions s ON s.user_id=p.id WHERE p.id=auth.uid()
 AND p.account_type IN ('player','fan','coach','scout','agent','club_admin','manager','admin') AND s.plan IN ('pro','premium') AND s.status IN ('active','trialing')
 AND (s.current_period_end IS NULL OR s.current_period_end>pg_catalog.now()) AND (p.account_type<>'fan' OR s.plan='premium')))))
$$;
REVOKE ALL ON FUNCTION private.can_interact_with_approved_review(uuid),public.get_review_like_count(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.can_interact_with_approved_review(uuid),public.get_review_like_count(uuid) TO authenticated;

-- Synthetic managed Auth shape; no production records or restore.
ALTER TABLE auth.users ADD COLUMN role text NOT NULL DEFAULT 'authenticated', ADD COLUMN banned_until timestamptz, ADD COLUMN email_confirmed_at timestamptz;
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),not_after timestamptz);
CREATE TABLE public.admin_roles(user_id uuid,role text);
GRANT SELECT ON public.admin_roles TO authenticated;
INSERT INTO auth.sessions VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111',NULL),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222',NULL),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','33333333-3333-4333-8333-333333333333',NULL);
UPDATE auth.users SET email_confirmed_at=now();
INSERT INTO public.subscriptions(user_id,plan,status,access_status,stripe_subscription_id,current_period_end) VALUES
 ('11111111-1111-4111-8111-111111111111','pro','active','pro','sub_fixture',now()+interval '1 month'),
 ('22222222-2222-4222-8222-222222222222','premium','active','premium',NULL,now()+interval '1 month');
-- Use exact candidate effects only in this empty synthetic fixture. Never replay on hosted DB.
\ir ../migrations/20261106190000_add_account_deletion_requests.sql
\ir ../candidates/appstore_deletion_request_only.sql
\ir ../candidates/appstore_deletion_worker_state.sql
\ir ../migrations/20261118162456_opted_in_mfa_enforcement.sql
\ir ../migrations/20261119043244_storekit_membership_sources.sql
\ir ../candidates/appstore_storekit_entitlement_coverage.sql
-- Install freeze guard after billing so its restrictive policies cover new billing tables.
\ir ../candidates/appstore_deletion_account_freeze.sql
DO $$ BEGIN
 IF (SELECT enabled OR environment IS NOT NULL FROM public.apple_billing_config WHERE singleton)
 OR (SELECT worker_enabled FROM hoopcheck_deletion_private.worker_config WHERE singleton)
 OR (SELECT request_enabled FROM hoopcheck_deletion_private.config WHERE singleton)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts)
 THEN RAISE EXCEPTION 'Unexpected activation'; END IF;
 IF EXISTS(SELECT 1 FROM (VALUES ('subscriptions'),('apple_memberships'),('apple_billing_config')) t(name) WHERE
 (SELECT count(*) FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=t.name AND p.policyname IN ('hoopcheck_opted_in_mfa','hoopcheck_deletion_freeze') AND p.permissive='RESTRICTIVE')<>2)
 THEN RAISE EXCEPTION 'Missing composed RLS guard'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c WHERE c.oid IN ('public.membership_sources'::regclass,'public.membership_entitlements'::regclass,'public.membership_authorizations'::regclass) AND NOT coalesce(c.reloptions @> ARRAY['security_invoker=true'],false))
 OR has_function_privilege('anon','public.confirm_active_account_session()','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected privilege'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal1"}',true);
DO $$ BEGIN
 IF public.confirm_active_account_session() IS NOT TRUE OR (SELECT count(*) FROM public.membership_entitlements)<>1
 OR NOT EXISTS(SELECT FROM public.membership_entitlements WHERE user_id=auth.uid() AND plan='pro' AND provider='stripe')
 THEN RAISE EXCEPTION 'Stripe owner compatibility'; END IF;
 PERFORM hoopcheck_security.require_mfa_and_deletion_access();
END $$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"22222222-2222-4222-8222-222222222222","session_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","aal":"aal1"}',true);
DO $$ BEGIN
 IF public.confirm_active_account_session() IS NOT TRUE OR (SELECT count(*) FROM public.membership_entitlements)<>1
 OR NOT EXISTS(SELECT FROM public.membership_entitlements WHERE user_id=auth.uid() AND plan='premium' AND provider='manual')
 THEN RAISE EXCEPTION 'Manual owner compatibility'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"33333333-3333-4333-8333-333333333333","session_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","aal":"aal1"}',true);
DO $$ BEGIN IF public.confirm_active_account_session() IS NOT TRUE OR EXISTS(SELECT FROM public.membership_entitlements) THEN RAISE EXCEPTION 'Unpaid compatibility'; END IF; END $$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"11111111-1111-4111-8111-111111111111","session_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","aal":"aal1"}',true);
DO $$ BEGIN
 IF public.confirm_active_account_session() IS NOT FALSE OR EXISTS(SELECT FROM public.membership_entitlements) THEN RAISE EXCEPTION 'Foreign session bypass'; END IF;
 BEGIN PERFORM hoopcheck_security.require_mfa_and_deletion_access(); RAISE EXCEPTION 'Foreign session hook bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
INSERT INTO auth.mfa_factors VALUES('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','verified');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal1"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.membership_entitlements) THEN RAISE EXCEPTION 'MFA entitlement bypass'; END IF;
 BEGIN PERFORM hoopcheck_security.require_mfa_and_deletion_access(); RAISE EXCEPTION 'MFA hook bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","aal":"aal2"}',true);
DO $$ BEGIN
 PERFORM hoopcheck_security.require_mfa_and_deletion_access();
 IF NOT EXISTS(SELECT FROM public.membership_entitlements WHERE provider='stripe') THEN RAISE EXCEPTION 'Verified MFA lost Stripe access'; END IF;
END $$;
RESET ROLE;
DELETE FROM auth.sessions WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF public.confirm_active_account_session() IS NOT FALSE OR EXISTS(SELECT FROM public.membership_entitlements) THEN RAISE EXCEPTION 'Revoked session bypass'; END IF; END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM public.subscriptions)<>2 OR NOT EXISTS(SELECT FROM public.subscriptions WHERE stripe_subscription_id='sub_fixture' AND plan='pro') THEN RAISE EXCEPTION 'Legacy records changed'; END IF; END $$;
ROLLBACK;
DO $$ BEGIN IF to_regnamespace('auth') IS NOT NULL OR to_regnamespace('hoopcheck_billing') IS NOT NULL OR to_regnamespace('hoopcheck_deletion_private') IS NOT NULL OR to_regprocedure('public.confirm_active_account_session()') IS NOT NULL OR to_regclass('public.subscriptions') IS NOT NULL THEN RAISE EXCEPTION 'Rollback leaked fixture state'; END IF; END $$;
SELECT 'PASS: composed disabled billing/security prerequisites and rollback (synthetic only)' AS result;
