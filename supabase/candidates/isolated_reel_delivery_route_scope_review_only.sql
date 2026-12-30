-- REVIEW ONLY: one isolated original silent Reel route. Never execute in Production.
-- The exact #1965 core and media baseline must already be installed, dormant.
-- No ordinary content/app privacy enable, no share function/table, no FanFeed work.
-- End ROLLBACK. Prepare and restore are separately pinned; retain exclusive lane
-- until restoration, signed-run reconciliation and expiration of all permits.
BEGIN;
DO $target$ BEGIN
 IF (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033' OR current_user<>'postgres' THEN RAISE EXCEPTION 'Exact isolated postgres target only'; END IF;
END $target$;
LOCK TABLE public.feed_posts, public.feed_post_archives, public.user_blocks, public.profiles IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $pre$
BEGIN
 IF (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033' OR current_user<>'postgres' THEN RAISE EXCEPTION 'Exact isolated postgres target only'; END IF;
 IF NOT pg_try_advisory_xact_lock(18305914,20261225) THEN RAISE EXCEPTION 'Graph busy'; END IF;
 IF NOT (SELECT count(*)=1 AND bool_and(singleton AND NOT enabled AND NOT ever_enabled) FROM hoopcheck_follow_private.config) OR public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM false
 OR EXISTS(SELECT FROM hoopcheck_follow_private.account_modes) OR EXISTS(SELECT FROM hoopcheck_follow_private.requests) OR EXISTS(SELECT FROM hoopcheck_follow_private.media_transition_proofs)
 THEN RAISE EXCEPTION 'Privacy graph not dark'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid='public.hoopcheck_media_issue_allowed(uuid,boolean)'::regprocedure AND md5(prosrc)='d7de7880f0cf0d74ff5cc62205a4d1e8' AND proacl::text='{postgres=X/postgres,service_role=X/postgres}' AND prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'])
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid='private.hoopcheck_can_view_social_owner(uuid)'::regprocedure AND md5(prosrc)='edef30e2a1aed29edaf63cc422ad9a04' AND proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}' AND prosecdef AND pg_get_userbyid(proowner)='postgres')
 OR md5(pg_get_functiondef(to_regprocedure('private.hoopfeed_can_read_reshare_source(uuid)'))) IS DISTINCT FROM '2ffb133fc6d8b2f52b6fdd96a915ada1'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_security.mfa_satisfied()'))) IS DISTINCT FROM '86be516e80772e4a4f5f098424ccf1a0'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_deletion_private.active_caller_session()'))) IS DISTINCT FROM '29bec7238dad13817146f8eb1585db03'
 THEN RAISE EXCEPTION 'Graph or caller prerequisite changed'; END IF;
 IF NOT (SELECT count(*)=1 AND bool_and(singleton AND NOT enabled) FROM hoopcheck_app_review_private.settings)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.subjects) OR EXISTS(SELECT FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.sessions) OR EXISTS(SELECT FROM hoopcheck_app_review_private.resources)
 THEN RAISE EXCEPTION 'App Review scope not idle'; END IF;
 IF to_regclass('public.hoopfeed_post_shares') IS NOT NULL OR to_regprocedure('public.hoopfeed_send_share_atomic(uuid,uuid,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'Share baseline changed; re-review exact original-media route'; END IF;
 IF (SELECT count(*) FROM pg_trigger WHERE tgrelid='public.subscriptions'::regclass AND NOT tgisinternal)<>1 OR
 NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.subscriptions'::regclass AND NOT tgisinternal AND md5(pg_get_triggerdef(oid))='c64f603b9216a7ccf51cb1a1377264aa' AND tgenabled='O') OR
 EXISTS(SELECT FROM pg_rules WHERE schemaname='public' AND tablename='subscriptions')
 THEN RAISE EXCEPTION 'Exact isolated manual entitlement writer set changed'; END IF;
 IF NOT EXISTS(SELECT FROM auth.users u JOIN public.profiles p ON p.id=u.id
 WHERE u.id='ccab2fb6-534c-443b-b72f-b3316e906cff' AND u.email LIKE '%@example.invalid' AND u.email_confirmed_at IS NOT NULL
 AND u.role='authenticated' AND NOT u.is_anonymous AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND p.display_name ~* 'synthetic|fixture|test' AND p.is_adult IS TRUE AND p.account_type='player' AND p.moderation_status='normal' AND p.profile_visibility='public')
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id='ccab2fb6-534c-443b-b72f-b3316e906cff' AND status IN ('pending','processing','failed','completed'))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id='ccab2fb6-534c-443b-b72f-b3316e906cff')
 OR (SELECT count(*) FROM public.subscriptions WHERE user_id='ccab2fb6-534c-443b-b72f-b3316e906cff')<>1
 OR NOT EXISTS(SELECT FROM public.subscriptions s JOIN public.membership_authorizations a ON a.id=s.id AND a.user_id=s.user_id
 WHERE s.id='d1d35582-f2b2-4ba9-afec-e69e3be02852' AND s.user_id='ccab2fb6-534c-443b-b72f-b3316e906cff'
 AND s.stripe_customer_id IS NULL AND s.stripe_subscription_id IS NULL AND s.stripe_price_id IS NULL AND s.plan='pro' AND s.status='active' AND s.access_status='pro'
 AND s.billing_interval='month' AND s.cancel_at_period_end IS TRUE AND s.created_at='2026-12-28T15:32:24.96693+00:00'::timestamptz AND s.updated_at=s.created_at
 AND s.current_period_end='2026-12-29T15:32:24.96693+00:00'::timestamptz AND s.current_period_end<now()
 AND a.provider='manual' AND a.current_period_end=s.current_period_end AND a.plan=s.plan AND a.status=s.status AND a.access_status=s.access_status
 AND a.billing_interval=s.billing_interval AND a.cancel_at_period_end=s.cancel_at_period_end)
 THEN RAISE EXCEPTION 'Exact prior synthetic manual entitlement not in expired baseline'; END IF;
 IF NOT EXISTS(SELECT FROM public.feed_posts WHERE id='cc0aac88-133f-47ea-b9f1-316e30736161' AND author_id='ccab2fb6-534c-443b-b72f-b3316e906cff' AND status='approved' AND shared_post_id IS NULL AND expires_at IS NULL AND post_kind IS DISTINCT FROM 'story' AND community_visible IS FALSE)
 THEN RAISE EXCEPTION 'Exact original noncommunity synthetic source absent'; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.storage_work WHERE post_id='cc0aac88-133f-47ea-b9f1-316e30736161' AND owner_id='ccab2fb6-534c-443b-b72f-b3316e906cff' AND fence='81f1c335-dc35-469e-9476-2e9f3dd82c4d' AND audio IS FALSE AND state='approved' AND video_sha256='8c90572ccfe20a842ee59b6f57bc8f6339937e908ac09deac6fa15807337ae54' AND thumbnail_sha256='735881a82c5e0a60b13e4757229d37e9a5d8ee0afbfba0ba09244c5668eb3a38' AND hoopcheck_reel_submission_private.storage_outputs_current(post_id))
 THEN RAISE EXCEPTION 'Exact signed media source missing'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('private.hoopfeed_can_read_author(uuid)'))) IS DISTINCT FROM '8f8a390becb409bd61d2be44d7647d65' OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)')) IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres}' THEN RAISE EXCEPTION 'Route function pin changed: author'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)'))) IS DISTINCT FROM '6d34d7bc697a9da43fde650c0dab4e6a' OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)')) IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres}' THEN RAISE EXCEPTION 'Route function pin changed: post author'; END IF;
 IF to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Content helper already present'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='feed_posts') IS DISTINCT FROM '12a541ff761aea0ec0aa4709976694f9' OR (SELECT relacl::text FROM pg_class WHERE oid='public.feed_posts'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,authenticated=r/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.feed_posts'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: feed_posts'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='feed_post_archives') IS DISTINCT FROM '5c1c1c5b76c5aa9c73cc2a44f4c8eea1' OR (SELECT relacl::text FROM pg_class WHERE oid='public.feed_post_archives'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,authenticated=ard/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.feed_post_archives'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: feed_post_archives'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='user_blocks') IS DISTINCT FROM '6d13067e3f618593563b6b35c8b690d7' OR (SELECT relacl::text FROM pg_class WHERE oid='public.user_blocks'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=ard/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.user_blocks'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: user_blocks'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='profiles') IS DISTINCT FROM '3b97507fe48e648f3b243a4e30cf3415' OR (SELECT relacl::text FROM pg_class WHERE oid='public.profiles'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.profiles'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: profiles'; END IF;
 IF has_column_privilege('authenticated','public.profiles','username','SELECT') OR has_column_privilege('authenticated','public.profiles','avatar_url','SELECT') OR has_column_privilege('authenticated','public.profiles','avatar_moderation_status','SELECT') THEN RAISE EXCEPTION 'Temporary column privilege already present'; END IF;
 IF (SELECT attacl::text FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='username') IS DISTINCT FROM '{hoopcheck_market_executor=r/postgres,hoopcheck_app_review_directory_reader=r/postgres}'
 OR (SELECT attacl FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='avatar_url') IS NOT NULL
 OR (SELECT attacl FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='avatar_moderation_status') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact column ACL baseline changed'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION private.hoopcheck_content_owner_allowed(p_owner uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ SELECT CASE WHEN public.hoopcheck_account_privacy_policy_active() IS FALSE THEN true
 WHEN public.hoopcheck_account_privacy_policy_active() IS TRUE THEN COALESCE(private.hoopcheck_can_view_social_owner(p_owner),false)
 ELSE false END $function$;
REVOKE ALL ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) TO anon,authenticated;
CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_author(p_author_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT (auth.uid() is not null
    and not exists (
      select 1 from public.user_blocks block
      where (block.blocker_id = auth.uid() and block.blocked_id = p_author_id)
         or (block.blocker_id = p_author_id and block.blocked_id = auth.uid())
    )
    and (
      p_author_id = auth.uid()
      or public.is_current_user_admin_or_moderator()
      or exists (
        select 1 from public.follow_relationships follow
        join public.profiles author on author.id = follow.target_id
        where follow.follower_id = auth.uid()
          and follow.target_id = p_author_id
          and follow.target_type in ('player', 'fan')
          and follow.target_type = author.account_type
      )
    )) AND private.hoopcheck_content_owner_allowed(p_author_id);
$function$;
CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_post_author(p_author_id uuid, p_community_visible boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT (private.hoopfeed_can_read_author(p_author_id)
    or (
      p_community_visible
      and auth.uid() is not null
      and exists (
        select 1 from public.profiles author
        where author.id = p_author_id and author.profile_visibility = 'public'
      )
      and not exists (
        select 1 from public.user_blocks block
        where (block.blocker_id = auth.uid() and block.blocked_id = p_author_id)
           or (block.blocker_id = p_author_id and block.blocked_id = auth.uid())
      )
    )) AND private.hoopcheck_content_owner_allowed(p_author_id);
$function$;
CREATE POLICY account_privacy_feed_posts_read ON public.feed_posts AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING (private.hoopcheck_content_owner_allowed(author_id) AND (public.hoopcheck_account_privacy_policy_active() IS FALSE OR shared_post_id IS NULL OR private.hoopfeed_can_read_reshare_source(shared_post_id)));
CREATE POLICY hoopcheck_opted_in_mfa ON public.feed_posts AS RESTRICTIVE FOR ALL TO authenticated
 USING ((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK ((SELECT hoopcheck_security.mfa_satisfied()));
CREATE POLICY hoopcheck_opted_in_mfa ON public.feed_post_archives AS RESTRICTIVE FOR ALL TO authenticated
 USING ((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK ((SELECT hoopcheck_security.mfa_satisfied()));
CREATE POLICY hoopcheck_opted_in_mfa ON public.user_blocks AS RESTRICTIVE FOR ALL TO authenticated
 USING ((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK ((SELECT hoopcheck_security.mfa_satisfied()));
-- Test's existing profiles policies permit authenticated own-profile only.
-- App Review resource restrictions and directory-reader grants stay unchanged.
GRANT SELECT (username,avatar_url,avatar_moderation_status) ON public.profiles TO authenticated;
DO $post$
BEGIN
 IF md5(pg_get_functiondef(to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)'))) IS DISTINCT FROM 'bf36ec653e1d049f28724b51d2beed21' OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)')) IS DISTINCT FROM '{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}' THEN RAISE EXCEPTION 'Route function pin changed: owner'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('private.hoopfeed_can_read_author(uuid)'))) IS DISTINCT FROM 'cb0bca16ed1b5386c2433caf67fae090' OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)')) IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres}' THEN RAISE EXCEPTION 'Route function pin changed: author'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)'))) IS DISTINCT FROM 'be7ea64af90b7ef6b3ac71be57efe205' OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)')) IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres}' THEN RAISE EXCEPTION 'Route function pin changed: post author'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='feed_posts' AND policyname NOT IN ('account_privacy_feed_posts_read','hoopcheck_opted_in_mfa')) IS DISTINCT FROM '12a541ff761aea0ec0aa4709976694f9' OR (SELECT relacl::text FROM pg_class WHERE oid='public.feed_posts'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,authenticated=r/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.feed_posts'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: feed_posts'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='feed_post_archives' AND policyname NOT IN ('hoopcheck_opted_in_mfa')) IS DISTINCT FROM '5c1c1c5b76c5aa9c73cc2a44f4c8eea1' OR (SELECT relacl::text FROM pg_class WHERE oid='public.feed_post_archives'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,authenticated=ard/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.feed_post_archives'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: feed_post_archives'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='user_blocks' AND policyname NOT IN ('hoopcheck_opted_in_mfa')) IS DISTINCT FROM '6d13067e3f618593563b6b35c8b690d7' OR (SELECT relacl::text FROM pg_class WHERE oid='public.user_blocks'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=ard/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.user_blocks'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: user_blocks'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='profiles') IS DISTINCT FROM '3b97507fe48e648f3b243a4e30cf3415' OR (SELECT relacl::text FROM pg_class WHERE oid='public.profiles'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.profiles'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: profiles'; END IF;
 IF NOT has_column_privilege('authenticated','public.profiles','username','SELECT') OR NOT has_column_privilege('authenticated','public.profiles','avatar_url','SELECT') OR NOT has_column_privilege('authenticated','public.profiles','avatar_moderation_status','SELECT') THEN RAISE EXCEPTION 'Temporary narrow column privilege absent'; END IF;
 IF NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='username' AND attacl::text='{hoopcheck_market_executor=r/postgres,hoopcheck_app_review_directory_reader=r/postgres,authenticated=r/postgres}')
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='avatar_url' AND attacl::text='{authenticated=r/postgres}')
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='avatar_moderation_status' AND attacl::text='{authenticated=r/postgres}')
 THEN RAISE EXCEPTION 'Exact narrow column ACL postimage changed'; END IF;
 IF NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='feed_posts' AND policyname='account_privacy_feed_posts_read' AND permissive='RESTRICTIVE' AND cmd='SELECT' AND roles=ARRAY['anon','authenticated']::name[] AND qual='(private.hoopcheck_content_owner_allowed(author_id) AND ((hoopcheck_account_privacy_policy_active() IS FALSE) OR (shared_post_id IS NULL) OR private.hoopfeed_can_read_reshare_source(shared_post_id)))')
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('feed_posts','feed_post_archives','user_blocks') AND policyname='hoopcheck_opted_in_mfa' AND cmd='ALL' AND permissive='RESTRICTIVE' AND roles=ARRAY['authenticated']::name[] AND qual='( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)' AND with_check='( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)')<>3
 THEN RAISE EXCEPTION 'Exact new policy predicates missing'; END IF;
END $post$;
ROLLBACK;
