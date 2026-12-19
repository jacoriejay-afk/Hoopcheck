-- Review only. This exact-author pending-post preflight reserves no bytes,
-- confers no publishing privilege, and must not be callable by browser/service roles.
-- First candidate excludes private spaces and private channels, even for their owners.
BEGIN;
DO $guard$ BEGIN
 IF to_regprocedure('hoopcheck_group_access.active()') IS NULL
 OR to_regprocedure('hoopcheck_group_access.post_visible(uuid,uuid)') IS NULL
 OR to_regclass('hoopcheck_group_access.bans') IS NULL
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_policy WHERE polrelid='public.hoop_group_posts'::regclass AND polname='group_access_post_read' AND polcmd='r')
 THEN RAISE EXCEPTION 'HoopGroups photo boundary baseline drift'; END IF;
END $guard$;
CREATE FUNCTION hoopcheck_group_access.photo_pending_scope(p_space uuid,p_channel uuid,p_post uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT auth.uid() IS NOT NULL
 AND row_security_active('public.hoop_group_posts'::regclass)
 AND hoopcheck_group_access.active() IS TRUE
 AND EXISTS(SELECT FROM public.hoop_group_posts p
   JOIN public.hoop_group_channels c ON c.id=p.channel_id
   JOIN public.hoop_group_spaces s ON s.id=c.space_id
   JOIN public.profiles actor ON actor.id=p.author_id
   WHERE p.id=p_post AND c.id=p_channel AND s.id=p_space
   AND p.author_id=auth.uid() AND actor.moderation_status='normal'
   AND s.visibility='public' AND c.visibility='public' AND p.moderation_status='pending'
   AND hoopcheck_group_access.post_visible(c.id,p.author_id) IS TRUE
   AND NOT hoopcheck_group_access.bilateral_block(auth.uid(),s.owner_id)
   AND NOT EXISTS(SELECT FROM hoopcheck_group_access.bans b WHERE b.space_id=s.id AND b.user_id=auth.uid()))
$f$;
REVOKE ALL ON FUNCTION hoopcheck_group_access.photo_pending_scope(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
