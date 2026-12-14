-- Review-only report resolution. No automatic removal, grants, or live writes.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_comment_reports') IS NULL
 THEN RAISE EXCEPTION 'Only isolated report review rehearsal permitted'; END IF;
END $guard$;
CREATE TABLE private.fan_group_scoped_report_decisions(
 kind text NOT NULL CHECK(kind IN ('post','comment')),
 report_id uuid NOT NULL,
 post_report_id uuid GENERATED ALWAYS AS (CASE WHEN kind='post' THEN report_id END) STORED REFERENCES private.fan_group_scoped_post_reports(id) ON DELETE CASCADE,
 comment_report_id uuid GENERATED ALWAYS AS (CASE WHEN kind='comment' THEN report_id END) STORED REFERENCES private.fan_group_scoped_comment_reports(id) ON DELETE CASCADE,
 reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 decision text NOT NULL CHECK(decision IN ('dismissed','escalated_for_removal')),
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(kind,report_id)
);
ALTER TABLE private.fan_group_scoped_report_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_report_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_report_decisions FROM PUBLIC,anon,authenticated,service_role;
-- Reporter IDs stay internal, never returned by a report review RPC.
CREATE VIEW private.fan_group_scoped_reviewable_reports WITH (security_barrier=true) AS
 SELECT 'post'::text AS kind,r.id AS report_id,r.group_id,r.reporter_id,r.target_id,NULL::uuid AS parent_id,p.author_id,r.reason,r.created_at
 FROM private.fan_group_scoped_post_reports r
 JOIN private.fan_group_scoped_read_posts p ON p.group_id=r.group_id AND p.id=r.target_id
 AND p.parent_source=CASE WHEN r.scoped_target_id IS NULL THEN 'legacy' ELSE 'scoped' END
 UNION ALL
 SELECT 'comment'::text,r.id,r.group_id,r.reporter_id,r.target_id,r.post_id,c.author_id,r.reason,r.created_at
 FROM private.fan_group_scoped_comment_reports r
 JOIN private.fan_group_scoped_read_comments c ON c.group_id=r.group_id AND c.id=r.target_id AND c.post_id=r.post_id
 JOIN private.fan_group_scoped_read_posts p ON p.group_id=c.group_id AND p.id=c.post_id
 WHERE (r.legacy_target_id IS NOT NULL AND EXISTS(SELECT FROM private.fan_group_scoped_comment_map m WHERE m.legacy_id=c.id AND m.group_id=c.group_id AND m.post_id=c.post_id))
 OR (r.scoped_target_id IS NOT NULL AND EXISTS(SELECT FROM private.fan_group_scoped_submissions q WHERE q.id=c.id AND q.group_id=c.group_id AND q.kind='comment' AND q.parent_post_id=c.post_id));
REVOKE ALL ON private.fan_group_scoped_reviewable_reports FROM PUBLIC,anon,authenticated,service_role;
-- Report resolution is provisionally restricted to current exact club owners
-- and platform administrators. Ordinary members and co-moderators cannot act.
CREATE FUNCTION private.fan_group_scoped_report_reviewer(p_directory text,p_club uuid,p_group uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a uuid; claim uuid;
BEGIN
 a:=private.fan_group_scoped_review_actor(p_directory,p_club,p_group);
 PERFORM 1 FROM public.admin_roles WHERE user_id=a AND role='admin' FOR SHARE;
 IF NOT FOUND THEN
  claim:=private.team_hq_scoped_owner(p_directory,p_club,a);
  IF claim IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.profile_claim_requests WHERE id=claim FOR SHARE;
  IF NOT FOUND OR private.team_hq_scoped_owner(p_directory,p_club,a) IS DISTINCT FROM claim THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN a;
END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_report_reviewer(text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.fan_group_scoped_report_queue(p_directory text,p_club uuid,p_group uuid,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid; rows jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 a:=private.fan_group_scoped_report_reviewer(p_directory,p_club,p_group);
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x."createdAt",x."reportId",x.kind),'[]'::jsonb) INTO rows FROM (
  SELECT r.report_id AS "reportId",r.kind,r.target_id AS "targetId",r.parent_id AS "parentPostId",r.reason,r.created_at AS "createdAt"
  FROM private.fan_group_scoped_reviewable_reports r
  WHERE r.group_id=p_group AND r.reporter_id<>a AND r.author_id<>a
  AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id IN(r.reporter_id,r.author_id) AND x.status IN ('pending','processing','failed','completed'))
  AND NOT EXISTS(SELECT FROM private.fan_group_scoped_report_decisions d WHERE d.kind=r.kind AND d.report_id=r.report_id)
  ORDER BY r.created_at,r.report_id,r.kind LIMIT p_limit
 ) x;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',p_group,'userId',a,'reports',rows);
END $fn$;
CREATE FUNCTION private.fan_group_scoped_report_decide(p_directory text,p_club uuid,p_group uuid,p_kind text,p_report uuid,p_decision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid; r record; d private.fan_group_scoped_report_decisions%ROWTYPE;
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('post','comment') OR p_report IS NULL OR p_decision IS NULL OR p_decision NOT IN ('dismissed','escalated_for_removal') THEN RAISE EXCEPTION 'Invalid decision' USING ERRCODE='22023'; END IF;
 a:=private.fan_group_scoped_report_reviewer(p_directory,p_club,p_group);
 IF p_kind='post' THEN
  PERFORM 1 FROM private.fan_group_scoped_post_reports WHERE id=p_report AND group_id=p_group FOR UPDATE;
 ELSE
  PERFORM 1 FROM private.fan_group_scoped_comment_reports WHERE id=p_report AND group_id=p_group FOR UPDATE;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM private.fan_group_scoped_reviewable_reports x WHERE x.kind=p_kind AND x.report_id=p_report AND x.group_id=p_group AND x.reporter_id<>a AND x.author_id<>a
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests z WHERE z.user_id IN(x.reporter_id,x.author_id) AND z.status IN ('pending','processing','failed','completed'));
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM private.fan_group_scoped_report_decisions WHERE kind=p_kind AND report_id=p_report;
 IF FOUND THEN
  IF d.reviewer_id IS DISTINCT FROM a OR d.decision IS DISTINCT FROM p_decision THEN RAISE EXCEPTION 'Report already decided' USING ERRCODE='22023'; END IF;
 ELSE
  INSERT INTO private.fan_group_scoped_report_decisions(kind,report_id,reviewer_id,decision) VALUES(p_kind,p_report,a,p_decision) RETURNING * INTO d;
 END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',p_group,'userId',a,'kind',p_kind,'reportId',p_report,'decision',d.decision,'removed',false);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_report_queue(p_directory text,p_club uuid,p_group uuid,p_limit integer)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT private.fan_group_scoped_report_queue($1,$2,$3,$4) $fn$;
CREATE FUNCTION public.fan_group_scoped_report_decide(p_directory text,p_club uuid,p_group uuid,p_kind text,p_report uuid,p_decision text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT private.fan_group_scoped_report_decide($1,$2,$3,$4,$5,$6) $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_report_queue(text,uuid,uuid,integer),private.fan_group_scoped_report_decide(text,uuid,uuid,text,uuid,text),public.fan_group_scoped_report_queue(text,uuid,uuid,integer),public.fan_group_scoped_report_decide(text,uuid,uuid,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
