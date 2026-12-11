-- Isolated review-only reporting for visible posts. No automatic removal,
-- public grants, legacy writes, or retention/notification activation.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_read_posts') IS NULL
 THEN RAISE EXCEPTION 'Only isolated post report rehearsal permitted'; END IF;
END $guard$;
CREATE TABLE private.fan_group_scoped_post_reports(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE,
 reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 target_id uuid NOT NULL,
 legacy_target_id uuid,
 scoped_target_id uuid,
 reason text NOT NULL CHECK(reason IN ('spam','harassment','unsafe_content','other')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(group_id,reporter_id,target_id),
 CHECK((legacy_target_id IS NULL)<>(scoped_target_id IS NULL)),
 CHECK(target_id=coalesce(legacy_target_id,scoped_target_id)),
 FOREIGN KEY(legacy_target_id,group_id) REFERENCES private.fan_group_scoped_post_map(legacy_id,group_id) ON DELETE CASCADE,
 FOREIGN KEY(scoped_target_id) REFERENCES private.fan_group_scoped_publications(submission_id) ON DELETE CASCADE
);
CREATE INDEX fan_group_scoped_post_reports_actor_time_idx ON private.fan_group_scoped_post_reports(reporter_id,created_at DESC);
CREATE INDEX fan_group_scoped_post_reports_legacy_idx ON private.fan_group_scoped_post_reports(legacy_target_id,group_id) WHERE legacy_target_id IS NOT NULL;
CREATE INDEX fan_group_scoped_post_reports_scoped_idx ON private.fan_group_scoped_post_reports(scoped_target_id) WHERE scoped_target_id IS NOT NULL;
ALTER TABLE private.fan_group_scoped_post_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_post_reports FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_post_reports FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.fan_group_scoped_report_post(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); g uuid; src text; r private.fan_group_scoped_post_reports%ROWTYPE;
BEGIN
 IF p_post IS NULL OR p_reason IS NULL OR p_reason NOT IN ('spam','harassment','unsafe_content','other')
 THEN RAISE EXCEPTION 'Invalid report' USING ERRCODE='22023'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=g FOR UPDATE;
 IF NOT FOUND OR private.fan_group_scoped_history_group(p_directory,p_club,p_group) IS DISTINCT FROM g
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT p.parent_source INTO src FROM private.fan_group_scoped_read_posts p
 JOIN public.profiles u ON u.id=p.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 WHERE p.group_id=g AND p.id=p_post AND u.id<>a
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=u.id AND x.status IN ('pending','processing','failed','completed'))
 AND private.hoopfeed_share_sender_unblocked(u.id) IS TRUE;
 IF NOT FOUND OR src NOT IN ('legacy','scoped') THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM private.fan_group_scoped_post_reports WHERE group_id=g AND reporter_id=a AND target_id=p_post;
 IF FOUND THEN
  IF r.reason IS DISTINCT FROM p_reason OR (src='legacy') IS DISTINCT FROM (r.legacy_target_id IS NOT NULL)
  THEN RAISE EXCEPTION 'Report already recorded' USING ERRCODE='22023'; END IF;
 ELSE
  -- Provisional abuse limit, to be reviewed before activation.
  IF (SELECT count(*) FROM private.fan_group_scoped_post_reports WHERE reporter_id=a AND created_at>=clock_timestamp()-interval '1 hour')>=12
  THEN RAISE EXCEPTION 'Report limit reached' USING ERRCODE='54000'; END IF;
  INSERT INTO private.fan_group_scoped_post_reports(group_id,reporter_id,target_id,legacy_target_id,scoped_target_id,reason)
  VALUES(g,a,p_post,CASE WHEN src='legacy' THEN p_post END,CASE WHEN src='scoped' THEN p_post END,p_reason) RETURNING * INTO r;
 END IF;
 IF private.fan_group_scoped_history_group(p_directory,p_club,p_group) IS DISTINCT FROM g THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',a,'postId',p_post,'reportId',r.id,'status','recorded');
END $fn$;
CREATE FUNCTION public.fan_group_scoped_report_post(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_reason text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_report_post($1,$2,$3,$4,$5)
$fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_report_post(text,uuid,uuid,uuid,text),public.fan_group_scoped_report_post(text,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
