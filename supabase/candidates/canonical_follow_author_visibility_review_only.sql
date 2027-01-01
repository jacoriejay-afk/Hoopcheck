-- Source-only review candidate. Terminal rollback; never apply as a live migration.
-- Exact Production catalog preimage checked 2027-01-01. No graph release, grants,
-- mode transitions, media writes, billing changes or permission widening.
BEGIN;
DO $guard$
DECLARE bad integer;
BEGIN
  -- Refuse any unreviewed helper body, ACL, ownership, security mode or path.
  SELECT count(*) INTO bad FROM (VALUES
    ('private.hoopfeed_can_read_author(uuid)','0bf6843b9c14b988a38b2ce6908ea0c3','{postgres=X/postgres,authenticated=X/postgres}'),
    ('private.hoopcheck_content_owner_allowed(uuid)','51d4d5a2c56b677102ff9af5ca3c3e00','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}'),
    ('public.hoopcheck_account_privacy_enabled()','4f6883f925b6f35e15bdd75db0bbfc52','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}'),
    ('hoopcheck_follow_private.accepted(uuid,uuid)','1a85e0e8f47df5f4997a176f509d3a3d','{postgres=X/postgres}')
  ) AS expected(signature,body_md5,acl)
  LEFT JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature)
  WHERE p.oid IS NULL OR md5(p.prosrc) IS DISTINCT FROM expected.body_md5
    OR pg_get_userbyid(p.proowner) IS DISTINCT FROM 'postgres'
    OR p.prosecdef IS DISTINCT FROM true OR p.provolatile IS DISTINCT FROM 's'
    OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[]
    OR p.proacl::text IS DISTINCT FROM expected.acl;
  IF bad<>0 THEN RAISE EXCEPTION 'Canonical follow read preimage mismatch'; END IF;
  IF public.hoopcheck_account_privacy_enabled() IS DISTINCT FROM false
     OR public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'Canonical follow release must remain dark'; END IF;
END $guard$;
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
      -- Canonical account edges are eligible only after the reviewed graph is enabled.
      or (public.hoopcheck_account_privacy_enabled() IS TRUE
          and hoopcheck_follow_private.accepted(auth.uid(), p_author_id))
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
DO $post$
BEGIN
  IF (SELECT proacl::text FROM pg_proc WHERE oid='private.hoopfeed_can_read_author(uuid)'::regprocedure)
    IS DISTINCT FROM '{postgres=X/postgres,authenticated=X/postgres}'
  THEN RAISE EXCEPTION 'Canonical follow ACL drift'; END IF;
  IF public.hoopcheck_account_privacy_enabled() IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'Unexpected graph activation'; END IF;
END $post$;
ROLLBACK;
