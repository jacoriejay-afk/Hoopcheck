-- Rehearsal only. Run inside the isolated identity/content transaction.
-- History reader, not a content writer or storage authorization.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_post_map') IS NULL
 THEN RAISE EXCEPTION 'Only isolated group history rehearsal is permitted'; END IF;
END $guard$;

CREATE FUNCTION private.fan_group_scoped_history_group(p_directory text,p_club uuid,p_group uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE s jsonb;
BEGIN
 s:=private.fan_group_scoped_self_summary(p_directory,p_club);
 IF p_group IS NULL OR (s->>'groupId')::uuid IS DISTINCT FROM p_group
 OR (s->>'member')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN p_group;
END $fn$;

CREATE FUNCTION private.fan_group_scoped_history_posts(p_directory text,p_club uuid,p_group uuid,p_limit integer,p_before_at timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; rows jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR ((p_before_at IS NULL)<>(p_before_id IS NULL))
 OR (p_before_at IS NOT NULL AND NOT isfinite(p_before_at)) THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r."createdAt" DESC,r.id DESC),'[]'::jsonb) INTO rows FROM (
 SELECT p.id,p.author_id AS "authorId",p.body,p.created_at AS "createdAt"
 FROM private.fan_group_scoped_post_map m
 JOIN private.fan_group_scoped_identity i ON i.id=m.group_id AND i.migration_state='mapped'
 JOIN public.team_fan_group_posts p ON p.id=m.legacy_id AND p.team_id=i.legacy_team_id
 JOIN public.profiles a ON a.id=p.author_id AND a.account_type='fan' AND a.moderation_status='normal'
 WHERE m.group_id=g AND p.status='published' AND length(trim(p.body))>0
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=a.id AND d.status IN ('pending','processing','failed','completed'))
 AND (a.id=auth.uid() OR private.hoopfeed_share_sender_unblocked(a.id) IS TRUE)
 AND (p_before_at IS NULL OR (p.created_at,p.id)<(p_before_at,p_before_id))
 ORDER BY p.created_at DESC,p.id DESC LIMIT p_limit
 ) r;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',auth.uid(),'posts',rows);
END $fn$;
CREATE FUNCTION private.fan_group_scoped_history_comments(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_limit integer,p_after_at timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; rows jsonb;
BEGIN
 IF p_post IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR ((p_after_at IS NULL)<>(p_after_id IS NULL))
 OR (p_after_at IS NOT NULL AND NOT isfinite(p_after_at)) THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 PERFORM 1 FROM private.fan_group_scoped_post_map m JOIN private.fan_group_scoped_identity i ON i.id=m.group_id AND i.migration_state='mapped'
 JOIN public.team_fan_group_posts p ON p.id=m.legacy_id AND p.team_id=i.legacy_team_id
 JOIN public.profiles a ON a.id=p.author_id AND a.account_type='fan' AND a.moderation_status='normal'
 WHERE m.group_id=g AND p.id=p_post AND p.status='published' AND length(trim(p.body))>0
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=a.id AND d.status IN ('pending','processing','failed','completed'))
 AND (a.id=auth.uid() OR private.hoopfeed_share_sender_unblocked(a.id) IS TRUE);
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r."createdAt",r.id),'[]'::jsonb) INTO rows FROM (
 SELECT c.id,c.author_id AS "authorId",c.body,c.created_at AS "createdAt"
 FROM private.fan_group_scoped_comment_map m
 JOIN public.team_fan_group_comments c ON c.id=m.legacy_id AND c.post_id=m.post_id
 JOIN public.profiles a ON a.id=c.author_id AND a.account_type='fan' AND a.moderation_status='normal'
 WHERE m.group_id=g AND m.post_id=p_post
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=a.id AND d.status IN ('pending','processing','failed','completed'))
 AND (a.id=auth.uid() OR private.hoopfeed_share_sender_unblocked(a.id) IS TRUE)
 AND (p_after_at IS NULL OR (c.created_at,c.id)>(p_after_at,p_after_id))
 ORDER BY c.created_at,c.id LIMIT p_limit
 ) r;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',auth.uid(),'postId',p_post,'comments',rows);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_history_posts(p_directory text,p_club uuid,p_group uuid,p_limit integer,p_before_at timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_history_posts($1,$2,$3,$4,$5,$6)
$fn$;
CREATE FUNCTION public.fan_group_scoped_history_comments(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_limit integer,p_after_at timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_history_comments($1,$2,$3,$4,$5,$6,$7)
$fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_history_group(text,uuid,uuid),private.fan_group_scoped_history_posts(text,uuid,uuid,integer,timestamptz,uuid),private.fan_group_scoped_history_comments(text,uuid,uuid,uuid,integer,timestamptz,uuid),public.fan_group_scoped_history_posts(text,uuid,uuid,integer,timestamptz,uuid),public.fan_group_scoped_history_comments(text,uuid,uuid,uuid,integer,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
