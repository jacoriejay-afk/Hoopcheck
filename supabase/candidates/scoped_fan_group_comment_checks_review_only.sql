-- REVIEW ONLY. Existing isolated scoped history/publication/report foundations only.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';
DO $gate$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL OR
 current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance') OR
 to_regclass('private.fan_group_scoped_read_comments') IS NULL OR
 to_regclass('private.fan_group_scoped_read_posts') IS NULL OR
 to_regclass('private.fan_group_scoped_comment_map') IS NULL OR
 to_regclass('private.fan_group_scoped_identity') IS NULL OR
 to_regclass('private.fan_group_scoped_submissions') IS NULL OR
 to_regclass('private.fan_group_scoped_publications') IS NULL OR
 to_regprocedure('private.fan_group_scoped_history_group(text,uuid,uuid)') IS NULL OR
 to_regclass('hoopcheck_comment_checks_private.hoopfeed_checks') IS NULL
 THEN RAISE EXCEPTION 'Scoped comment check prerequisite absent'; END IF;
END $gate$;
CREATE TABLE hoopcheck_comment_checks_private.scoped_fan_group_checks (
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE,
 post_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 comment_id uuid NOT NULL,
 legacy_id uuid,
 scoped_id uuid,
 scoped_kind text GENERATED ALWAYS AS (CASE WHEN scoped_id IS NOT NULL THEN 'comment'::text END) STORED,
 PRIMARY KEY(group_id,post_id,comment_id,actor_id),
 CHECK((legacy_id IS NULL)<>(scoped_id IS NULL)),
 CHECK(comment_id=coalesce(legacy_id,scoped_id)),
 FOREIGN KEY(legacy_id,group_id,post_id) REFERENCES private.fan_group_scoped_comment_map(legacy_id,group_id,post_id) ON DELETE CASCADE,
 FOREIGN KEY(scoped_id,group_id,scoped_kind,post_id) REFERENCES private.fan_group_scoped_submissions(id,group_id,kind,parent_post_id) ON DELETE CASCADE,
 FOREIGN KEY(scoped_id) REFERENCES private.fan_group_scoped_publications(submission_id) ON DELETE CASCADE
);
CREATE INDEX scoped_fan_group_checks_actor_idx ON hoopcheck_comment_checks_private.scoped_fan_group_checks(actor_id);
ALTER TABLE hoopcheck_comment_checks_private.scoped_fan_group_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_comment_checks_private.scoped_fan_group_checks FROM PUBLIC,anon,authenticated,service_role;

-- Same reviewed visibility predicates as the existing scoped published history,
-- over the exact parent/comment pair and same group. Never use legacy public ACL.
CREATE FUNCTION hoopcheck_comment_checks_private.scoped_visible(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_ids uuid[])
RETURNS TABLE(id uuid,author_id uuid,post_id uuid,group_id uuid,body text,created_at timestamptz,legacy boolean)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE g uuid;
BEGIN
 IF NOT hoopcheck_comment_checks_private.actor_allowed() OR p_post IS NULL OR p_ids IS NULL
 OR cardinality(p_ids) NOT BETWEEN 1 AND 100 OR array_position(p_ids,NULL) IS NOT NULL THEN RETURN; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 RETURN QUERY
 SELECT c.id,c.author_id,c.post_id,c.group_id,c.body,c.created_at,
  EXISTS(SELECT FROM private.fan_group_scoped_comment_map m WHERE m.legacy_id=c.id AND m.group_id=g AND m.post_id=p_post)
 FROM private.fan_group_scoped_read_comments c
 JOIN private.fan_group_scoped_read_posts p ON p.group_id=c.group_id AND p.id=c.post_id
 JOIN public.profiles a ON a.id=c.author_id AND a.account_type='fan' AND a.moderation_status='normal'
 JOIN public.profiles v ON v.id=p.author_id AND v.account_type='fan' AND v.moderation_status='normal'
 WHERE c.group_id=g AND c.post_id=p_post AND c.id=ANY(p_ids)
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id IN(a.id,v.id) AND d.status IN ('pending','processing','failed','completed'))
 AND (a.id=auth.uid() OR private.hoopfeed_share_sender_unblocked(a.id) IS TRUE)
 AND (v.id=auth.uid() OR private.hoopfeed_share_sender_unblocked(v.id) IS TRUE);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_checks_private.scoped_visible(text,uuid,uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.scoped_fan_group_exact_comment(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_comment uuid)
RETURNS TABLE(id uuid,author_id uuid,post_id uuid,group_id uuid,body text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT v.id,v.author_id,v.post_id,v.group_id,v.body,v.created_at
 FROM hoopcheck_comment_checks_private.scoped_visible(p_directory,p_club,p_group,p_post,ARRAY[p_comment]) v
$f$;
CREATE FUNCTION public.scoped_fan_group_comment_check_state(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_comment_ids uuid[])
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT v.id,count(r.actor_id),coalesce(bool_or(r.actor_id=auth.uid()),false)
 FROM hoopcheck_comment_checks_private.scoped_visible(p_directory,p_club,p_group,p_post,p_comment_ids) v
 LEFT JOIN hoopcheck_comment_checks_private.scoped_fan_group_checks r
 ON r.group_id=v.group_id AND r.post_id=v.post_id AND r.comment_id=v.id AND v.legacy=(r.legacy_id IS NOT NULL)
 AND (r.actor_id=auth.uid() OR private.hoopfeed_share_sender_unblocked(r.actor_id) IS TRUE)
 GROUP BY v.id
$f$;
CREATE FUNCTION public.scoped_fan_group_set_comment_check(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_comment uuid,p_checked boolean)
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=auth.uid(); kind boolean;
BEGIN
 IF p_comment IS NULL OR p_checked IS NULL OR NOT hoopcheck_comment_checks_private.actor_allowed() THEN RETURN; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,17001));
 IF NOT hoopcheck_comment_checks_private.actor_allowed() THEN RETURN; END IF;
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=p_group FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT v.legacy INTO kind FROM hoopcheck_comment_checks_private.scoped_visible(p_directory,p_club,p_group,p_post,ARRAY[p_comment]) v;
 IF NOT FOUND THEN RETURN; END IF;
 IF p_checked THEN
  INSERT INTO hoopcheck_comment_checks_private.scoped_fan_group_checks(group_id,post_id,actor_id,comment_id,legacy_id,scoped_id)
  VALUES(p_group,p_post,a,p_comment,CASE WHEN kind THEN p_comment END,CASE WHEN NOT kind THEN p_comment END)
  ON CONFLICT DO NOTHING;
 ELSE
  DELETE FROM hoopcheck_comment_checks_private.scoped_fan_group_checks r
   WHERE r.group_id=p_group AND r.post_id=p_post AND r.actor_id=a AND r.comment_id=p_comment;
 END IF;
 RETURN QUERY SELECT s.* FROM public.scoped_fan_group_comment_check_state(p_directory,p_club,p_group,p_post,ARRAY[p_comment]) s;
END $f$;
-- Rehearsal only like scoped published history/report. Do not expose these by applying this file.
REVOKE ALL ON FUNCTION public.scoped_fan_group_exact_comment(text,uuid,uuid,uuid,uuid),
 public.scoped_fan_group_comment_check_state(text,uuid,uuid,uuid,uuid[]),
 public.scoped_fan_group_set_comment_check(text,uuid,uuid,uuid,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
