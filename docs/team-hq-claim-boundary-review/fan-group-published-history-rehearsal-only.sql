-- Isolated review-only history extension. Same caller-bound RPCs, no grants.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_publications') IS NULL
 THEN RAISE EXCEPTION 'Only isolated published history rehearsal permitted'; END IF;
END $guard$;
CREATE VIEW private.fan_group_scoped_read_posts WITH (security_barrier=true) AS
 SELECT m.group_id,p.id,p.author_id,p.body,p.created_at,'legacy'::text AS parent_source
 FROM private.fan_group_scoped_post_map m
 JOIN private.fan_group_scoped_identity i ON i.id=m.group_id AND i.migration_state='mapped'
 JOIN public.team_fan_group_posts p ON p.id=m.legacy_id AND p.team_id=i.legacy_team_id
 WHERE p.status='published' AND length(trim(p.body))>0
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submissions q WHERE q.id=p.id)
 UNION ALL
 SELECT q.group_id,q.id,q.author_id,q.body,pub.published_at,'scoped'::text
 FROM private.fan_group_scoped_submissions q
 JOIN private.fan_group_scoped_submission_decisions d ON d.submission_id=q.id AND d.decision='approved_for_publication'
 JOIN private.fan_group_scoped_publications pub ON pub.submission_id=d.submission_id
 WHERE q.kind='post' AND NOT EXISTS(SELECT FROM public.team_fan_group_posts p WHERE p.id=q.id);
CREATE VIEW private.fan_group_scoped_read_comments WITH (security_barrier=true) AS
 SELECT m.group_id,c.post_id,c.id,c.author_id,c.body,c.created_at
 FROM private.fan_group_scoped_comment_map m
 JOIN public.team_fan_group_comments c ON c.id=m.legacy_id AND c.post_id=m.post_id
 WHERE NOT EXISTS(SELECT FROM private.fan_group_scoped_submissions q WHERE q.id=c.id)
 UNION ALL
 SELECT q.group_id,q.parent_post_id,q.id,q.author_id,q.body,pub.published_at
 FROM private.fan_group_scoped_submissions q
 JOIN private.fan_group_scoped_submission_decisions d ON d.submission_id=q.id AND d.decision='approved_for_publication'
 JOIN private.fan_group_scoped_publications pub ON pub.submission_id=d.submission_id
 JOIN private.fan_group_scoped_read_posts parent ON parent.group_id=q.group_id AND parent.id=q.parent_post_id
 AND parent.parent_source=CASE WHEN q.scoped_parent_id IS NULL THEN 'legacy' ELSE 'scoped' END
 WHERE q.kind='comment'
 AND NOT EXISTS(SELECT FROM public.team_fan_group_comments c WHERE c.id=q.id)
 AND NOT EXISTS(SELECT FROM public.user_blocks b
 WHERE (b.blocker_id=q.author_id AND b.blocked_id=parent.author_id)
 OR (b.blocker_id=parent.author_id AND b.blocked_id=q.author_id));
REVOKE ALL ON private.fan_group_scoped_read_posts,private.fan_group_scoped_read_comments FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.fan_group_scoped_history_posts(p_directory text,p_club uuid,p_group uuid,p_limit integer,p_before_at timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; rows jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR ((p_before_at IS NULL)<>(p_before_id IS NULL))
 OR (p_before_at IS NOT NULL AND NOT isfinite(p_before_at)) THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r."createdAt" DESC,r.id DESC),'[]'::jsonb) INTO rows FROM (
 SELECT p.id,p.author_id AS "authorId",p.body,p.created_at AS "createdAt",
 CASE WHEN p.parent_source='scoped' THEN private.fan_group_scoped_media_kind(p.group_id,p.id) END AS "mediaKind"
 FROM private.fan_group_scoped_read_posts p
 JOIN public.profiles a ON a.id=p.author_id AND a.account_type='fan' AND a.moderation_status='normal'
 WHERE p.group_id=g
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=a.id AND d.status IN ('pending','processing','failed','completed'))
 AND (a.id=auth.uid() OR private.hoopfeed_share_sender_unblocked(a.id) IS TRUE)
 AND (p_before_at IS NULL OR (p.created_at,p.id)<(p_before_at,p_before_id))
 ORDER BY p.created_at DESC,p.id DESC LIMIT p_limit
 ) r;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',auth.uid(),'posts',rows);
END $fn$;
CREATE OR REPLACE FUNCTION private.fan_group_scoped_history_comments(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_limit integer,p_after_at timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; rows jsonb;
BEGIN
 IF p_post IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR ((p_after_at IS NULL)<>(p_after_id IS NULL))
 OR (p_after_at IS NOT NULL AND NOT isfinite(p_after_at)) THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 -- Resolve parent visibility and the page from one statement snapshot.
 -- A visible parent with no comments returns []; a hidden parent returns no row.
 SELECT page.comments INTO rows
 FROM private.fan_group_scoped_read_posts p
 JOIN public.profiles parent_author ON parent_author.id=p.author_id AND parent_author.account_type='fan' AND parent_author.moderation_status='normal'
 CROSS JOIN LATERAL (
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r."createdAt",r.id),'[]'::jsonb) AS comments FROM (
   SELECT c.id,c.author_id AS "authorId",c.body,c.created_at AS "createdAt"
   FROM private.fan_group_scoped_read_comments c
   JOIN public.profiles a ON a.id=c.author_id AND a.account_type='fan' AND a.moderation_status='normal'
   WHERE c.group_id=p.group_id AND c.post_id=p.id
   AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=a.id AND d.status IN ('pending','processing','failed','completed'))
   AND (a.id=auth.uid() OR private.hoopfeed_share_sender_unblocked(a.id) IS TRUE)
   AND (p_after_at IS NULL OR (c.created_at,c.id)>(p_after_at,p_after_id))
   ORDER BY c.created_at,c.id LIMIT p_limit
  ) r
 ) page
 WHERE p.group_id=g AND p.id=p_post
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=parent_author.id AND d.status IN ('pending','processing','failed','completed'))
 AND (parent_author.id=auth.uid() OR private.hoopfeed_share_sender_unblocked(parent_author.id) IS TRUE);
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',auth.uid(),'postId',p_post,'comments',rows);
END $fn$;

REVOKE ALL ON FUNCTION private.fan_group_scoped_history_posts(text,uuid,uuid,integer,timestamptz,uuid),private.fan_group_scoped_history_comments(text,uuid,uuid,uuid,integer,timestamptz,uuid),public.fan_group_scoped_history_posts(text,uuid,uuid,integer,timestamptz,uuid),public.fan_group_scoped_history_comments(text,uuid,uuid,uuid,integer,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
