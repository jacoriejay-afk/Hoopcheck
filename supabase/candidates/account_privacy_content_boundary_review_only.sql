-- REVIEW ONLY. Existing catalog must match the exact tracked preimages;
-- production deployment remains held pending all other direct/definer/Storage
-- carrier and legal-erasure boundaries. Nothing here enables privacy.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('private.hoopcheck_can_view_social_owner(uuid)') IS NULL
 OR to_regprocedure('public.hoopcheck_account_privacy_policy_active()') IS NULL
 OR to_regprocedure('hoopcheck_follow_private.social_access_for(uuid,uuid)') IS NULL
 OR to_regprocedure('hoopcheck_follow_private.lock_graph()') IS NULL THEN
 RAISE EXCEPTION 'Follow privacy core prerequisites absent'; END IF;
END $$;

-- Exact verified production and isolated present-function preimages.
DO $catalog$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)') AND (
    (md5(p.prosrc)='92f7b69a06a0342dc8d023e84f37e399' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
    OR (md5(p.prosrc)='7f2721560de03908e105bc109312a6d2' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: private.hoopfeed_can_read_author(uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)') AND (
    (md5(p.prosrc)='7d34263290816772c2bb32a89aedd139' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: private.hoopfeed_can_read_post_author(uuid,boolean)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopfeed_can_read_reshare_source(uuid)') AND (
    (md5(p.prosrc)='5876c74a3e8e844e5201b81bca1eb738' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
    OR (md5(p.prosrc)='f048a438207cd98bec2acd5c04091a67' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: private.hoopfeed_can_read_reshare_source(uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.can_view_fan_feed_post(uuid)') AND (
    (md5(p.prosrc)='fc2b39667a854017ac9a20aa2df61a15' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=public']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
    OR (md5(p.prosrc)='bf33e6b9cf9ef4a5f1b2e83e28f914cf' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=public']::text[] AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: public.can_view_fan_feed_post(uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.get_fan_team_hub_posts(uuid,uuid)') AND (
    (md5(p.prosrc)='a4136d73f62ff1563c7c9d48cb78282a' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS TRUE AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=public']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: public.get_fan_team_hub_posts(uuid,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.hoopfeed_send_share_atomic(uuid,uuid,uuid)') AND (
    (md5(p.prosrc)='d0696b315554c75ab84c812ac32a05a3' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef IS FALSE AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}'))) THEN RAISE EXCEPTION 'Exact catalog preimage missing/drifted: public.hoopfeed_send_share_atomic(uuid,uuid,uuid)'; END IF;
 -- Accept only a coherent audited origin tuple, not an arbitrary mixture.
 IF NOT (
   ((SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)'))='92f7b69a06a0342dc8d023e84f37e399'
     AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_reshare_source(uuid)'))='5876c74a3e8e844e5201b81bca1eb738'
     AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.can_view_fan_feed_post(uuid)'))='fc2b39667a854017ac9a20aa2df61a15')
   OR
   ((SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)'))='7f2721560de03908e105bc109312a6d2'
     AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_reshare_source(uuid)'))='f048a438207cd98bec2acd5c04091a67'
     AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.can_view_fan_feed_post(uuid)'))='bf33e6b9cf9ef4a5f1b2e83e28f914cf')
 ) THEN RAISE EXCEPTION 'Mixed content catalog origin tuple; reconcile separately'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.team_fanfeed_posts') AND attname='author_id' AND NOT attisdropped)
 OR to_regclass('public.hoopfeed_post_shares') IS NULL
 THEN RAISE EXCEPTION 'Missing exact official FanFeed/share dependency baseline'; END IF;
END $catalog$;

CREATE FUNCTION private.hoopcheck_content_owner_allowed(p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT CASE WHEN public.hoopcheck_account_privacy_policy_active() IS FALSE THEN true
 WHEN public.hoopcheck_account_privacy_policy_active() IS TRUE THEN COALESCE(private.hoopcheck_can_view_social_owner(p_owner),false)
 ELSE false END $$;
REVOKE ALL ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hoopcheck_content_owner_allowed(uuid) TO anon,authenticated;

-- Keep existing permissive policies; add a conjunctive restriction only.
-- In dark mode exact legacy outcomes remain; active rows use the strict signed
-- owner predicate, never treat an authenticated NULL subject as anonymous.
CREATE POLICY account_privacy_feed_posts_read ON public.feed_posts AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(author_id) AND (public.hoopcheck_account_privacy_policy_active() IS FALSE OR shared_post_id IS NULL OR private.hoopfeed_can_read_reshare_source(shared_post_id)));
CREATE POLICY account_privacy_fan_feed_posts_read ON public.fan_feed_posts AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(author_id));
CREATE POLICY account_privacy_team_fanfeed_posts_read ON public.team_fanfeed_posts AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(author_id));
CREATE POLICY account_privacy_feed_comments_read ON public.feed_post_comments AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(author_id) AND (public.hoopcheck_account_privacy_policy_active() IS FALSE OR EXISTS(SELECT 1 FROM public.feed_posts fp WHERE fp.id=post_id)));
CREATE POLICY account_privacy_feed_checks_read ON public.feed_post_checks AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(user_id) AND (public.hoopcheck_account_privacy_policy_active() IS FALSE OR EXISTS(SELECT 1 FROM public.feed_posts fp WHERE fp.id=post_id)));
CREATE POLICY account_privacy_feed_votes_read ON public.feed_poll_votes AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(user_id) AND (public.hoopcheck_account_privacy_policy_active() IS FALSE OR EXISTS(SELECT 1 FROM public.feed_posts fp WHERE fp.id=post_id)));
CREATE POLICY account_privacy_fan_comments_read ON public.fan_feed_comments AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(author_id) AND (public.hoopcheck_account_privacy_policy_active() IS FALSE OR EXISTS(SELECT 1 FROM public.fan_feed_posts fp WHERE fp.id=post_id)));
CREATE POLICY account_privacy_fan_likes_read ON public.fan_feed_likes AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(user_id) AND (public.hoopcheck_account_privacy_policy_active() IS FALSE OR EXISTS(SELECT 1 FROM public.fan_feed_posts fp WHERE fp.id=post_id)));
CREATE POLICY account_privacy_share_receive ON public.hoopfeed_post_shares AS RESTRICTIVE FOR SELECT TO authenticated
USING (public.hoopcheck_account_privacy_policy_active() IS FALSE OR
 (auth.uid() IS NOT NULL AND recipient_id=auth.uid() AND private.hoopcheck_content_owner_allowed(sender_id)
 AND EXISTS(SELECT 1 FROM public.feed_posts fp WHERE fp.id=post_id)));
CREATE POLICY account_privacy_career_rows ON public.player_career_stops AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(player_id));
CREATE POLICY account_privacy_review_rows ON public.reviews AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(author_id));
CREATE POLICY account_privacy_womens_review_rows ON public.womens_team_reviews AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (private.hoopcheck_content_owner_allowed(author_id));

-- Preserve legacy aggregates and anonymity, but full review payloads served by
-- a privileged service need current author privacy authorization. Never
-- return author IDs or grant a browser an arbitrary viewer/author oracle.
CREATE FUNCTION public.hoopcheck_review_privacy_allowed_ids(p_viewer uuid,p_kind text,p_ids uuid[])
RETURNS uuid[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$ DECLARE result uuid[];
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_viewer IS NULL
 OR p_kind NOT IN ('reviews','womens_team_reviews') OR p_ids IS NULL
 OR cardinality(p_ids)>1000 OR array_position(p_ids,NULL) IS NOT NULL THEN RETURN NULL; END IF;
 IF public.hoopcheck_account_privacy_policy_active() IS FALSE THEN RETURN p_ids; END IF;
 IF public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM true THEN RETURN NULL; END IF;
 IF p_kind='reviews' THEN
 SELECT COALESCE(array_agg(r.id),ARRAY[]::uuid[]) INTO result FROM public.reviews r
 WHERE r.id=ANY(p_ids) AND r.status='approved' AND hoopcheck_follow_private.social_access_for(p_viewer,r.author_id);
 ELSE
 SELECT COALESCE(array_agg(r.id),ARRAY[]::uuid[]) INTO result FROM public.womens_team_reviews r
 WHERE r.id=ANY(p_ids) AND r.status='approved' AND hoopcheck_follow_private.social_access_for(p_viewer,r.author_id);
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.hoopcheck_review_privacy_allowed_ids(uuid,text,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopcheck_review_privacy_allowed_ids(uuid,text,uuid[]) TO service_role;

create or replace function private.hoopfeed_can_read_author(p_author_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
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
$$;

CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_post_author(p_author_id uuid, p_community_visible boolean)
returns boolean language sql stable security definer set search_path = ''
as $$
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
$$;

-- Actual Test present fan-post body keeps its existing subscriptions authority.
-- Production must never regress membership_authorizations to subscriptions.
DO $fan_variant$ BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.can_view_fan_feed_post(uuid)'::regprocedure)='fc2b39667a854017ac9a20aa2df61a15' THEN
  EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.can_view_fan_feed_post(p_post_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.fan_feed_posts fp
    join public.profiles viewer on viewer.id=(select auth.uid()) and viewer.account_type='fan'
    join public.membership_authorizations sub on sub.user_id=viewer.id
    where fp.id=p_post_id and private.hoopcheck_content_owner_allowed(fp.author_id) and fp.status='approved' and fp.expires_at>now()
      and sub.plan in ('pro','premium') and sub.status in ('active','trialing')
        and (sub.current_period_end is null or sub.current_period_end > now())
      and coalesce(sub.access_status,'active') in ('active','trialing','pro','premium')
      and (
        fp.author_id=viewer.id
        or exists(select 1 from public.follow_relationships fr where fr.follower_id=viewer.id and fr.target_type='fan' and fr.target_id=fp.author_id)
        or exists(select 1 from public.follow_relationships tr where tr.follower_id=viewer.id and tr.target_type='team' and tr.target_id=fp.team_id)
      )
  );
$function$;$ddl$;
 ELSIF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.can_view_fan_feed_post(uuid)'::regprocedure)='bf33e6b9cf9ef4a5f1b2e83e28f914cf' THEN
  EXECUTE $ddl$CREATE OR REPLACE FUNCTION public.can_view_fan_feed_post(p_post_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.fan_feed_posts fp
    join public.profiles viewer on viewer.id=(select auth.uid()) and viewer.account_type='fan'
    join public.subscriptions sub on sub.user_id=viewer.id
    where fp.id=p_post_id and private.hoopcheck_content_owner_allowed(fp.author_id) and fp.status='approved' and fp.expires_at>now()
      and sub.plan in ('pro','premium') and sub.status in ('active','trialing')
        and (sub.current_period_end is null or sub.current_period_end > now())
      and coalesce(sub.access_status,'active') in ('active','trialing','pro','premium')
      and (
        fp.author_id=viewer.id
        or exists(select 1 from public.follow_relationships fr where fr.follower_id=viewer.id and fr.target_type='fan' and fr.target_id=fp.author_id)
        or exists(select 1 from public.follow_relationships tr where tr.follower_id=viewer.id and tr.target_type='team' and tr.target_id=fp.team_id)
      )
  );
$function$;$ddl$;
 ELSE RAISE EXCEPTION 'Fan post preimage drifted during review'; END IF;
END $fan_variant$;

CREATE OR REPLACE FUNCTION public.get_fan_team_hub_posts(p_team_id uuid, p_womens_team_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, author_id uuid, body text, image_url text, created_at timestamp with time zone, expires_at timestamp with time zone, display_name text, avatar_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select fp.id, fp.author_id, fp.body, fp.image_url, fp.created_at, fp.expires_at,
         author.display_name, author.avatar_url
  from public.fan_feed_posts fp
  join public.profiles author on author.id = fp.author_id and author.account_type = 'fan'
  where (
      (p_womens_team_id is null and fp.team_id = p_team_id)
      or
      (p_womens_team_id is not null and fp.womens_team_id = p_womens_team_id)
    )
    and private.hoopcheck_content_owner_allowed(fp.author_id)
    and fp.status = 'approved'
    and fp.expires_at > now()
    and exists (
      select 1
      from public.profiles viewer
      join public.membership_authorizations sub on sub.user_id = viewer.id
      where viewer.id = (select auth.uid())
        and viewer.account_type = 'fan'
        and sub.plan in ('pro','premium')
        and sub.status in ('active','trialing')
        and (sub.current_period_end is null or sub.current_period_end > now())
        and coalesce(sub.access_status,'active') in ('active','trialing','pro','premium')
        and exists (
          select 1
          from public.follow_relationships fr
          where fr.follower_id = viewer.id
            and fr.target_type = 'team'
            and fr.target_id = coalesce(fp.team_id, fp.womens_team_id)
        )
    )
  order by fp.created_at desc
  limit 20;
$function$;

CREATE OR REPLACE FUNCTION public.hoopfeed_send_share_atomic(
  p_post_id uuid, p_sender_id uuid, p_recipient_id uuid
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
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
$$;

ALTER FUNCTION public.hoopfeed_send_share_atomic(uuid,uuid,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopfeed_send_share_atomic(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_send_share_atomic(uuid,uuid,uuid) TO service_role;

-- Direct Storage read/sign paths are not a substitute for exact post RLS.
-- Public bucket HTTP delivery bypasses Storage RLS, so this alone is never
-- sufficient to authorize a mode change. Protected media transition proof
-- must establish real external-byte absence and old lease drain.
CREATE POLICY account_privacy_direct_feed_storage_read ON storage.objects AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (public.hoopcheck_account_privacy_policy_active() IS FALSE OR
 bucket_id NOT IN ('feed-images','feed-videos','hoopfeed-private-images','hoopfeed-private-videos'));

-- Counts are aggregate only, no hidden content fallback. The core view calls
-- this postgres-only helper after signed legacy visibility. Preserve tier and
-- source chain restrictions; return NULL rather than fabricated zero where
-- the caller's content access cannot be proven.
CREATE FUNCTION hoopcheck_follow_private.eligible_published_posts_count(p_owner uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT CASE WHEN (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_reshare_source(uuid)')) IS DISTINCT FROM '5876c74a3e8e844e5201b81bca1eb738'
 OR auth.uid() IS NULL OR NOT hoopcheck_follow_private.caller_ok()
 OR NOT public.can_use_unified_hoopfeed() OR NOT private.hoopcheck_content_owner_allowed(p_owner)
 THEN NULL ELSE (
 SELECT count(*) FROM public.feed_posts p
 WHERE p.author_id=p_owner AND p.status='approved' AND p.expires_at IS NULL
 AND (p.post_kind IS NULL OR p.post_kind<>'story')
 AND private.hoopfeed_can_read_post_author(p.author_id,p.community_visible)
 AND (p.shared_post_id IS NULL OR private.hoopfeed_can_read_reshare_source(p.shared_post_id))
 ) END
$$;
ALTER FUNCTION hoopcheck_follow_private.eligible_published_posts_count(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION hoopcheck_follow_private.eligible_published_posts_count(uuid) FROM PUBLIC,anon,authenticated,service_role;

ROLLBACK;
