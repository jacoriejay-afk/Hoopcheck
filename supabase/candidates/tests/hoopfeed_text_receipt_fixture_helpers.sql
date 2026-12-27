-- Actual production read-only auth, membership, visibility and parent guard
-- definitions. No user rows, secret, or signed credentials.
CREATE OR REPLACE FUNCTION public.is_current_user_admin_or_moderator()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (
    select 1
    from public.admin_roles
    where user_id = (select auth.uid())
      and trim(lower(role)) in ('admin', 'moderator')
  );
$function$;
CREATE OR REPLACE FUNCTION public.get_current_user_admin_role()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select trim(lower(role))
  from public.admin_roles
  where user_id=(select auth.uid())
    and trim(lower(role)) in ('admin','moderator')
  order by case when trim(lower(role))='admin' then 0 else 1 end
  limit 1;
$function$;
CREATE OR REPLACE FUNCTION public.can_use_unified_hoopfeed()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles viewer
    WHERE viewer.id = (SELECT auth.uid())
      AND (
        viewer.account_type = 'admin'
        OR (SELECT public.get_current_user_admin_role()) = 'admin'
        OR (
          viewer.account_type IN ('player','fan','coach','scout','agent','club_admin','manager')
          AND EXISTS (
            SELECT 1 FROM public.membership_authorizations s
            WHERE s.user_id = viewer.id
              AND s.plan IN ('pro','premium')
              AND s.status IN ('active','trialing')
              AND coalesce(s.access_status,'active') IN ('active','trialing','pro','premium')
              AND (s.current_period_end IS NULL OR s.current_period_end > now())
          )
        )
      )
  );
$function$;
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
CREATE OR REPLACE FUNCTION hoopcheck_security.mfa_satisfied()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
    WHEN coalesce(auth.jwt()->>'aal', 'aal1') NOT IN ('aal1', 'aal2') THEN false
    WHEN auth.jwt()->>'aal' = 'aal2' THEN true
    ELSE NOT EXISTS (
      SELECT 1 FROM auth.mfa_factors f
      WHERE f.user_id = (SELECT auth.uid()) AND f.status = 'verified'
    )
  END;
$function$;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.caller_not_frozen()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT auth.uid() IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=auth.uid())
$function$;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.active_caller_session()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce(
  auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'
  AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
  AND NOT (auth.jwt() ? 'client_id')
  AND hoopcheck_deletion_private.caller_not_frozen()
  AND EXISTS(SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
    WHERE s.id::text=auth.jwt()->>'session_id' AND s.user_id=auth.uid()
      AND (s.not_after IS NULL OR s.not_after>now())
      AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=now())),
  false)
$function$;
CREATE OR REPLACE FUNCTION public.confirm_active_account_session()
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 SELECT hoopcheck_deletion_private.active_caller_session()
$function$;
CREATE OR REPLACE FUNCTION hoop_dm_private.member_ok(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
                                                  SELECT EXISTS(SELECT FROM public.profiles p JOIN auth.users u ON u.id=p.id
                                                    WHERE p.id=p_id AND p.moderation_status <> 'suspended' AND p.is_adult IS TRUE
                                                      AND u.role='authenticated' AND u.is_anonymous IS FALSE AND (u.banned_until IS NULL OR u.banned_until <= now())
                                                        AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p.id))
                                                        $function$;
CREATE OR REPLACE FUNCTION hoop_dm_private.blocked(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
                                                                   SELECT EXISTS(SELECT FROM public.user_blocks
                                                                     WHERE (blocker_id=a AND blocked_id=b) OR (blocker_id=b AND blocked_id=a))
                                                                     $function$;
CREATE OR REPLACE FUNCTION public.hoopfeed_validate_comment_parent()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- The only supported link change is detaching a reply when its parent is deleted.
    IF NEW.post_id IS DISTINCT FROM OLD.post_id
       OR (NEW.parent_id IS NOT NULL AND NEW.parent_id IS DISTINCT FROM OLD.parent_id) THEN
      RAISE EXCEPTION 'A comment cannot be moved or reparented';
    END IF;
  ELSIF NEW.parent_id IS NOT NULL AND (
    NEW.parent_id = NEW.id OR NOT EXISTS (
      SELECT 1 FROM public.feed_post_comments c
      WHERE c.id = NEW.parent_id AND c.post_id = NEW.post_id
    )
  ) THEN
    RAISE EXCEPTION 'Reply parent must already exist in the same post';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION private.post16_account_interaction_allowed(p_other_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and p_other_id is not null
    and (p_other_id = auth.uid() or not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id=auth.uid() and b.blocked_id=p_other_id)
         or (b.blocker_id=p_other_id and b.blocked_id=auth.uid())
    ));
$function$;
CREATE OR REPLACE FUNCTION hoop_dm_private.pair_lock(a uuid, b uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
                                                                      SELECT pg_advisory_xact_lock(hashtextextended(least(a,b)::text||':'||greatest(a,b)::text,92161))
                                                                      $function$;
