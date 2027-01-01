-- Review-only, isolated Test preimage observed 2027-01-01.
-- No live installation or activation; terminal ROLLBACK. Production already
-- has the share table and owner predicate, so the exact absence guard refuses it.
-- Before any separately authorized Test install, independently identify the
-- project, exclusive handoff, D5/V5 lifecycle dependencies and fixture state.
BEGIN;
DO $guard$
DECLARE bad integer;
BEGIN
 IF to_regclass('public.hoopfeed_post_shares') IS NOT NULL
 OR to_regprocedure('public.hoopfeed_send_share_atomic(uuid,uuid,uuid)') IS NOT NULL
 OR to_regprocedure('private.hoopfeed_share_sender_unblocked(uuid)') IS NOT NULL
 OR to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NOT NULL
 OR to_regprocedure('public.hoopfeed_send_canonical_share_atomic(uuid,uuid,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'Share baseline absent-only guard failed'; END IF;
 SELECT count(*) INTO bad FROM (VALUES
 ('private.hoopfeed_can_read_author(uuid)','92f7b69a06a0342dc8d023e84f37e399','{postgres=X/postgres,authenticated=X/postgres}',true,'s'),
 ('private.hoopfeed_can_read_post_author(uuid,boolean)','7d34263290816772c2bb32a89aedd139','{postgres=X/postgres,authenticated=X/postgres}',true,'s'),
 ('hoopcheck_deletion_private.active_caller_session()','1361ba8ef698c8941d96aafaa067a4e0','{postgres=X/postgres,authenticated=X/postgres}',true,'s'),
 ('hoopcheck_security.mfa_satisfied()','a33b1ec1ad58e5d6539e8ba490b1392e','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'s'),
 ('private.hoopfeed_can_read_reshare_source(uuid)','5876c74a3e8e844e5201b81bca1eb738','{postgres=X/postgres,authenticated=X/postgres}',true,'s'),
 ('hoopcheck_follow_private.lock_graph()','555cd031c018d35e788d961194d7139c','{postgres=X/postgres}',true,'v'),
 ('public.hoopcheck_account_privacy_enabled()','4f6883f925b6f35e15bdd75db0bbfc52','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'s'),
 ('public.hoopcheck_account_privacy_policy_active()','6f6ec5a0e1acd9f83fc5296e5f549754','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'s'),
 ('hoopcheck_follow_private.accepted(uuid,uuid)','1a85e0e8f47df5f4997a176f509d3a3d','{postgres=X/postgres}',true,'s'),
 ('hoopcheck_follow_private.social_access_for(uuid,uuid)','9123a7ed54ef4ea0cdaf504eaa60127e','{postgres=X/postgres}',true,'s'),
 ('private.hoopcheck_can_view_social_owner(uuid)','edef30e2a1aed29edaf63cc422ad9a04','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}',true,'s')
 ) AS expected(signature,body_md5,acl,definer,volatility)
 LEFT JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature)
 WHERE p.oid IS NULL OR md5(p.prosrc) IS DISTINCT FROM expected.body_md5
 OR pg_get_userbyid(p.proowner) IS DISTINCT FROM 'postgres'
 OR p.prosecdef IS DISTINCT FROM expected.definer OR p.provolatile::text IS DISTINCT FROM expected.volatility
 OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[] OR p.proacl::text IS DISTINCT FROM expected.acl;
 IF bad<>0 THEN RAISE EXCEPTION 'Isolated follow baseline function drift'; END IF;
 IF public.hoopcheck_account_privacy_enabled() IS DISTINCT FROM false
 OR public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.account_modes)
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests)
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.media_transition_proofs)
 THEN RAISE EXCEPTION 'Isolated follow baseline must remain unused and dark'; END IF;
 SELECT count(*) INTO bad FROM (VALUES
 ('eligible community photo stories read','SELECT','PERMISSIVE','{authenticated}','cdb15a8163fa0de9aa27ddf8adb4c50a','d41d8cd98f00b204e9800998ecf8427e'),
 ('hoopcheck_deletion_freeze','ALL','RESTRICTIVE','{authenticated}','31506630ed9dcb46b05134e5fab5a368','31506630ed9dcb46b05134e5fab5a368'),
 ('player experience feed insert','INSERT','PERMISSIVE','{authenticated}','d41d8cd98f00b204e9800998ecf8427e','d3e052adf79de46da2b4b8da7e142e61'),
 ('player feed post delete own','DELETE','PERMISSIVE','{authenticated}','fb29d0add93020fcbfb365b2663f041a','d41d8cd98f00b204e9800998ecf8427e'),
 ('player feed post update own','UPDATE','PERMISSIVE','{authenticated}','fb29d0add93020fcbfb365b2663f041a','fb29d0add93020fcbfb365b2663f041a'),
 ('reviewed_story_video_read_guard','SELECT','RESTRICTIVE','{authenticated}','e4b2fa2647f13c720796d173c7817d30','d41d8cd98f00b204e9800998ecf8427e'),
 ('unified hoopfeed approved posts read','SELECT','PERMISSIVE','{authenticated}','9ea91ab2e8f89ec49a1ad47639d71b80','d41d8cd98f00b204e9800998ecf8427e')
 ) AS e(name,cmd,mode,roles,qual_md5,check_md5)
 FULL JOIN (SELECT * FROM pg_policies WHERE schemaname='public' AND tablename='feed_posts') p ON p.policyname=e.name
 WHERE p.policyname IS NULL OR e.name IS NULL OR p.cmd IS DISTINCT FROM e.cmd
 OR p.permissive IS DISTINCT FROM e.mode OR p.roles::text IS DISTINCT FROM e.roles
 OR md5(coalesce(p.qual,'')) IS DISTINCT FROM e.qual_md5 OR md5(coalesce(p.with_check,'')) IS DISTINCT FROM e.check_md5;
 IF bad<>0 THEN RAISE EXCEPTION 'Isolated feed policy baseline drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('public.feed_posts') AND relrowsecurity AND pg_get_userbyid(relowner)='postgres')
 THEN RAISE EXCEPTION 'Isolated feed table RLS missing'; END IF;
END $guard$;
-- Exact current Production helper bodies (not old migrations).
CREATE FUNCTION private.hoopcheck_content_owner_allowed(p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $actual$ SELECT CASE WHEN public.hoopcheck_account_privacy_policy_active() IS FALSE THEN true
 WHEN public.hoopcheck_account_privacy_policy_active() IS TRUE THEN COALESCE(private.hoopcheck_can_view_social_owner(p_owner),false)
 ELSE false END $actual$;
ALTER FUNCTION private.hoopcheck_content_owner_allowed(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) TO anon;
GRANT EXECUTE ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_author(p_author_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $actual$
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
$actual$;
ALTER FUNCTION private.hoopfeed_can_read_author(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.hoopfeed_can_read_author(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hoopfeed_can_read_author(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_post_author(p_author_id uuid,p_community_visible boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $actual$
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
$actual$;
ALTER FUNCTION private.hoopfeed_can_read_post_author(uuid,boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.hoopfeed_can_read_post_author(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hoopfeed_can_read_post_author(uuid,boolean) TO authenticated;

CREATE FUNCTION private.hoopfeed_share_sender_unblocked(p_sender_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $actual$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND p_sender_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = (SELECT auth.uid()) AND b.blocked_id = p_sender_id)
         OR (b.blocker_id = p_sender_id AND b.blocked_id = (SELECT auth.uid()))
    );
$actual$;
ALTER FUNCTION private.hoopfeed_share_sender_unblocked(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.hoopfeed_share_sender_unblocked(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hoopfeed_share_sender_unblocked(uuid) TO authenticated;

CREATE POLICY account_privacy_feed_posts_read ON public.feed_posts AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(author_id) AND (public.hoopcheck_account_privacy_policy_active() IS FALSE OR shared_post_id IS NULL OR private.hoopfeed_can_read_reshare_source(shared_post_id)));
CREATE POLICY hoopcheck_opted_in_mfa ON public.feed_posts AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK ((SELECT hoopcheck_security.mfa_satisfied()));

-- Reference only. No copied post body or media and no client writers.
CREATE TABLE public.hoopfeed_post_shares(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT hoopfeed_post_shares_not_self CHECK(sender_id<>recipient_id),
 CONSTRAINT hoopfeed_post_shares_unique UNIQUE(post_id,sender_id,recipient_id));
ALTER TABLE public.hoopfeed_post_shares OWNER TO postgres;
CREATE INDEX hoopfeed_post_shares_recipient_idx ON public.hoopfeed_post_shares(recipient_id,created_at DESC);
ALTER TABLE public.hoopfeed_post_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hoopfeed_post_shares FROM PUBLIC,anon,authenticated,service_role;
GRANT ALL ON public.hoopfeed_post_shares TO service_role;
GRANT SELECT ON public.hoopfeed_post_shares TO authenticated;
CREATE POLICY "hoopfeed shares recipient read" ON public.hoopfeed_post_shares FOR SELECT TO authenticated
USING (recipient_id=(SELECT auth.uid()) AND private.hoopfeed_share_sender_unblocked(sender_id)
 AND EXISTS(SELECT 1 FROM public.feed_posts fp WHERE fp.id=post_id AND fp.status='approved' AND (fp.expires_at IS NULL OR fp.expires_at>now())));
CREATE POLICY account_privacy_share_receive ON public.hoopfeed_post_shares AS RESTRICTIVE FOR SELECT TO authenticated
USING (public.hoopcheck_account_privacy_policy_active() IS FALSE OR
 (auth.uid() IS NOT NULL AND recipient_id=auth.uid() AND private.hoopcheck_content_owner_allowed(sender_id)
 AND EXISTS(SELECT 1 FROM public.feed_posts fp WHERE fp.id=post_id)));
CREATE POLICY hoopcheck_deletion_freeze ON public.hoopfeed_post_shares AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT hoopcheck_deletion_private.active_caller_session())) WITH CHECK ((SELECT hoopcheck_deletion_private.active_caller_session()));
CREATE POLICY hoopcheck_opted_in_mfa ON public.hoopfeed_post_shares AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK ((SELECT hoopcheck_security.mfa_satisfied()));
CREATE FUNCTION public.hoopfeed_send_share_atomic(p_post_id uuid,p_sender_id uuid,p_recipient_id uuid) RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $actual$
DECLARE recent_count integer;
BEGIN
  IF p_post_id IS NULL OR p_sender_id IS NULL OR p_recipient_id IS NULL OR p_sender_id = p_recipient_id THEN
    RETURN 'invalid';
  END IF;
  IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RETURN 'invalid'; END IF;
  PERFORM hoopcheck_follow_private.lock_graph();
  IF public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM false THEN
    IF public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM true THEN RETURN 'invalid'; END IF;
    IF NOT hoopcheck_follow_private.social_access_for(p_sender_id,p_recipient_id)
      OR NOT hoopcheck_follow_private.social_access_for(p_recipient_id,p_sender_id)
      OR NOT EXISTS(SELECT 1 FROM public.follow_relationships fr JOIN public.profiles pr ON pr.id=fr.target_id
         WHERE fr.follower_id=p_sender_id AND fr.target_id=p_recipient_id AND fr.target_type=pr.account_type AND pr.account_type IN ('player','fan'))
    THEN RETURN 'invalid'; END IF;
    IF NOT (
      WITH RECURSIVE sources AS (
        SELECT id,author_id,shared_post_id,status,expires_at FROM public.feed_posts WHERE id=p_post_id
        UNION
        SELECT p.id,p.author_id,p.shared_post_id,p.status,p.expires_at FROM public.feed_posts p JOIN sources s ON p.id=s.shared_post_id
      )
      SELECT COALESCE(bool_or(shared_post_id IS NULL),false) AND
       COALESCE(bool_and(status='approved' AND expires_at IS NULL
        AND hoopcheck_follow_private.social_access_for(p_sender_id,author_id)
        AND hoopcheck_follow_private.social_access_for(p_recipient_id,author_id)
        AND (author_id=p_recipient_id OR EXISTS(SELECT 1 FROM public.follow_relationships fr JOIN public.profiles pr ON pr.id=fr.target_id
           WHERE fr.follower_id=p_recipient_id AND fr.target_id=sources.author_id AND fr.target_type=pr.account_type AND pr.account_type IN ('player','fan')))
       ),false)
      FROM sources
    ) THEN RETURN 'invalid'; END IF;
  END IF;
  -- A sender-specific transaction lock serializes concurrent sends across workers.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_sender_id::text, 38191));
  IF EXISTS (SELECT 1 FROM public.hoopfeed_post_shares
             WHERE post_id=p_post_id AND sender_id=p_sender_id AND recipient_id=p_recipient_id) THEN
    RETURN 'duplicate';
  END IF;
  SELECT count(*) INTO recent_count FROM public.hoopfeed_post_shares
    WHERE sender_id=p_sender_id AND created_at >= pg_catalog.now() - interval '1 minute';
  IF recent_count >= 5 THEN RETURN 'rate_limited'; END IF;
  INSERT INTO public.hoopfeed_post_shares(post_id,sender_id,recipient_id)
    VALUES(p_post_id,p_sender_id,p_recipient_id);
  RETURN 'sent';
END;
$actual$;
ALTER FUNCTION public.hoopfeed_send_share_atomic(uuid,uuid,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopfeed_send_share_atomic(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_send_share_atomic(uuid,uuid,uuid) TO service_role;

DO $post$
DECLARE bad integer;
BEGIN
 SELECT count(*) INTO bad FROM (VALUES
 ('private.hoopfeed_can_read_author(uuid)','0bf6843b9c14b988a38b2ce6908ea0c3','{postgres=X/postgres,authenticated=X/postgres}',true,'s'),
 ('private.hoopfeed_share_sender_unblocked(uuid)','91da0c621bdb6fdb2f5b9f8e5588849f','{postgres=X/postgres,authenticated=X/postgres}',true,'s'),
 ('public.hoopfeed_send_share_atomic(uuid,uuid,uuid)','3ca1e0d8744d172497e765e73fc9d07c','{postgres=X/postgres,service_role=X/postgres}',true,'v'),
 ('private.hoopfeed_can_read_post_author(uuid,boolean)','8b1eb92dc66ae56f511c7985e5888f3e','{postgres=X/postgres,authenticated=X/postgres}',true,'s'),
 ('private.hoopcheck_content_owner_allowed(uuid)','51d4d5a2c56b677102ff9af5ca3c3e00','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}',true,'s')
 ) AS expected(signature,body_md5,acl,definer,volatility)
 LEFT JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature)
 WHERE p.oid IS NULL OR md5(p.prosrc) IS DISTINCT FROM expected.body_md5
 OR pg_get_userbyid(p.proowner) IS DISTINCT FROM 'postgres'
 OR p.prosecdef IS DISTINCT FROM expected.definer OR p.provolatile::text IS DISTINCT FROM expected.volatility
 OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[] OR p.proacl::text IS DISTINCT FROM expected.acl;
 IF bad<>0 OR public.hoopcheck_account_privacy_enabled() IS DISTINCT FROM false
 OR public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM public.hoopfeed_post_shares)
 OR has_table_privilege('authenticated','public.hoopfeed_post_shares','INSERT,UPDATE,DELETE')
 OR has_table_privilege('anon','public.hoopfeed_post_shares','SELECT')
 THEN RAISE EXCEPTION 'Share baseline postcondition failed'; END IF;
END $post$;
ROLLBACK;
