-- REVIEW ONLY: restore the exact temporary isolated original-Reel route
-- preparation. Do not touch the graph, any other app review policy, or data.
-- Abort on drift; no CASCADE and no new scope. End ROLLBACK.
BEGIN;
DO $target$ BEGIN
 IF (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033' OR current_user<>'postgres' THEN RAISE EXCEPTION 'Exact isolated postgres target only'; END IF;
END $target$;
LOCK TABLE public.feed_posts, public.feed_post_archives, public.user_blocks, public.profiles IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $pre$
BEGIN
 IF (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033' OR current_user<>'postgres' THEN RAISE EXCEPTION 'Exact isolated postgres target only'; END IF;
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
END $pre$;
REVOKE SELECT (username,avatar_url,avatar_moderation_status) ON public.profiles FROM authenticated;
DROP POLICY account_privacy_feed_posts_read ON public.feed_posts;
DROP POLICY hoopcheck_opted_in_mfa ON public.feed_posts;
DROP POLICY hoopcheck_opted_in_mfa ON public.feed_post_archives;
DROP POLICY hoopcheck_opted_in_mfa ON public.user_blocks;
CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_author(p_author_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null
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
    );
$function$;
CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_post_author(p_author_id uuid, p_community_visible boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.hoopfeed_can_read_author(p_author_id)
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
    );
$function$;
DROP FUNCTION private.hoopcheck_content_owner_allowed(uuid) RESTRICT;
DO $post$
BEGIN
 IF md5(pg_get_functiondef(to_regprocedure('private.hoopfeed_can_read_author(uuid)'))) IS DISTINCT FROM '8f8a390becb409bd61d2be44d7647d65' OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)')) IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres}' THEN RAISE EXCEPTION 'Route function pin changed: author'; END IF;
 IF md5(pg_get_functiondef(to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)'))) IS DISTINCT FROM '6d34d7bc697a9da43fde650c0dab4e6a' OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)')) IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres}' THEN RAISE EXCEPTION 'Route function pin changed: post author'; END IF;
 IF to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Temporary content helper survived'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='feed_posts') IS DISTINCT FROM '12a541ff761aea0ec0aa4709976694f9' OR (SELECT relacl::text FROM pg_class WHERE oid='public.feed_posts'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,authenticated=r/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.feed_posts'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: feed_posts'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='feed_post_archives') IS DISTINCT FROM '5c1c1c5b76c5aa9c73cc2a44f4c8eea1' OR (SELECT relacl::text FROM pg_class WHERE oid='public.feed_post_archives'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,authenticated=ard/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.feed_post_archives'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: feed_post_archives'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='user_blocks') IS DISTINCT FROM '6d13067e3f618593563b6b35c8b690d7' OR (SELECT relacl::text FROM pg_class WHERE oid='public.user_blocks'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=ard/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.user_blocks'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: user_blocks'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename='profiles') IS DISTINCT FROM '3b97507fe48e648f3b243a4e30cf3415' OR (SELECT relacl::text FROM pg_class WHERE oid='public.profiles'::regclass) IS DISTINCT FROM '{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}' OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.profiles'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres') THEN RAISE EXCEPTION 'Route relation changed: profiles'; END IF;
 IF has_column_privilege('authenticated','public.profiles','username','SELECT') OR has_column_privilege('authenticated','public.profiles','avatar_url','SELECT') OR has_column_privilege('authenticated','public.profiles','avatar_moderation_status','SELECT') THEN RAISE EXCEPTION 'Temporary column privilege already present'; END IF;
 IF (SELECT attacl::text FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='username') IS DISTINCT FROM '{hoopcheck_market_executor=r/postgres,hoopcheck_app_review_directory_reader=r/postgres}'
 OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname IN ('avatar_url','avatar_moderation_status') AND coalesce(cardinality(attacl),0)<>0)
 THEN RAISE EXCEPTION 'Column privilege restoration mismatch'; END IF;
END $post$;
ROLLBACK;
