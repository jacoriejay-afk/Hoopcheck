-- Isolated review-only moderation decisions; never publishes content.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_submissions') IS NULL
 THEN RAISE EXCEPTION 'Only isolated moderation rehearsal permitted'; END IF;
END $guard$;
CREATE TABLE private.fan_group_scoped_submission_decisions(
 submission_id uuid PRIMARY KEY REFERENCES private.fan_group_scoped_submissions(id) ON DELETE CASCADE,
 reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 decision text NOT NULL CHECK(decision IN ('approved_for_publication','rejected')),
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE private.fan_group_scoped_submission_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_submission_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_submission_decisions FROM PUBLIC,anon,authenticated,service_role;
-- Platform admins, exact current approved club owners and freshly appointed
-- eligible co-moderators can review pending text. No legacy or staff grants.
-- This does not confer publication, role-management or self-review authority.
CREATE FUNCTION private.fan_group_scoped_review_actor(p_directory text,p_club uuid,p_group uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); claim uuid; appointment record;
BEGIN
 IF a IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity i
 WHERE i.id=p_group AND i.migration_state IN ('mapped','new')
 AND ((p_directory='men' AND i.men_team_id=p_club) OR (p_directory='women' AND i.women_team_id=p_club)) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=a AND moderation_status='normal' FOR SHARE;
 IF NOT FOUND OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=a AND status IN ('pending','processing','failed','completed'))
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_directory='men' THEN
  PERFORM 1 FROM public.teams WHERE id=p_club AND active IS TRUE AND basketball_type='mens' AND source IS DISTINCT FROM 'womens_teams_mirror' FOR SHARE;
 ELSIF p_directory='women' THEN
  PERFORM 1 FROM public.womens_teams WHERE id=p_club AND active IS TRUE FOR SHARE;
 ELSE RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.admin_roles WHERE user_id=a AND role='admin' FOR SHARE;
 IF NOT FOUND THEN
  claim:=private.team_hq_scoped_owner(p_directory,p_club,a);
  IF claim IS NOT NULL THEN
   PERFORM 1 FROM public.profile_claim_requests WHERE id=claim FOR SHARE;
   IF NOT FOUND OR private.team_hq_scoped_owner(p_directory,p_club,a) IS DISTINCT FROM claim
   THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  ELSE
   -- Fresh, exact-scope, membership-bound appointment only. Never infer
   -- content authority from a legacy moderator or delegated staff row.
   SELECT cm.claim_id,cm.appointed_by INTO appointment
   FROM private.fan_group_scoped_co_moderators cm
   JOIN private.fan_group_scoped_members m ON m.group_id=cm.group_id AND m.user_id=cm.user_id
   JOIN public.profiles p ON p.id=cm.user_id AND p.account_type='fan' AND p.moderation_status='normal'
   WHERE cm.group_id=p_group AND cm.user_id=a FOR SHARE OF cm,m,p;
   IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
   PERFORM 1 FROM public.profiles WHERE id=appointment.appointed_by AND moderation_status='normal' FOR SHARE;
   IF NOT FOUND OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=appointment.appointed_by AND status IN ('pending','processing','failed','completed'))
   THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
   IF appointment.claim_id IS NULL THEN
    PERFORM 1 FROM public.admin_roles WHERE user_id=appointment.appointed_by AND role='admin' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
   ELSE
    PERFORM 1 FROM public.profile_claim_requests WHERE id=appointment.claim_id FOR SHARE;
    IF NOT FOUND OR private.team_hq_scoped_owner(p_directory,p_club,appointment.appointed_by) IS DISTINCT FROM appointment.claim_id
    THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
   END IF;
  END IF;
 END IF;
 RETURN a;
END $fn$;
CREATE FUNCTION private.fan_group_scoped_review_queue(p_directory text,p_club uuid,p_group uuid,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid; rows jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 a:=private.fan_group_scoped_review_actor(p_directory,p_club,p_group);
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r."createdAt",r.id),'[]'::jsonb) INTO rows FROM (
  SELECT q.id,q.author_id AS "authorId",q.kind,q.parent_post_id AS "parentPostId",q.body,q.created_at AS "createdAt",
 CASE WHEN q.kind='post' THEN private.fan_group_scoped_media_kind(q.group_id,q.id) END AS "mediaKind"
  FROM private.fan_group_scoped_submissions q
  JOIN public.profiles p ON p.id=q.author_id AND p.account_type='fan' AND p.moderation_status='normal'
  JOIN private.fan_group_scoped_members m ON m.group_id=q.group_id AND m.user_id=q.author_id
  WHERE q.group_id=p_group AND q.author_id<>a
  AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions d WHERE d.submission_id=q.id)
  AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=q.group_id AND z.target_id=q.id AND z.source_kind='scoped' AND z.kind=q.kind)
  AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=q.author_id AND d.status IN ('pending','processing','failed','completed'))
  ORDER BY q.created_at,q.id LIMIT p_limit
 ) r;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',p_group,'userId',a,'submissions',rows);
END $fn$;
CREATE FUNCTION private.fan_group_scoped_review_decide(p_directory text,p_club uuid,p_group uuid,p_submission uuid,p_decision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid; q private.fan_group_scoped_submissions%ROWTYPE; d private.fan_group_scoped_submission_decisions%ROWTYPE;
BEGIN
 IF p_submission IS NULL OR p_decision IS NULL OR p_decision NOT IN ('approved_for_publication','rejected') THEN RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023'; END IF;
 a:=private.fan_group_scoped_review_actor(p_directory,p_club,p_group);
 SELECT * INTO q FROM private.fan_group_scoped_submissions WHERE id=p_submission AND group_id=p_group FOR UPDATE;
 IF NOT FOUND OR q.author_id=a OR EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=q.group_id AND z.target_id=q.id AND z.source_kind='scoped' AND z.kind=q.kind) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.profiles p JOIN private.fan_group_scoped_members m ON m.user_id=p.id
 WHERE p.id=q.author_id AND p.account_type='fan' AND p.moderation_status='normal' AND m.group_id=p_group FOR SHARE OF p,m;
 IF NOT FOUND OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=q.author_id AND status IN ('pending','processing','failed','completed'))
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 -- Approval is not publication. The later publication worker must recheck
 -- author/parent eligibility, retention, blocking, and current authorization.
 IF p_decision='approved_for_publication' AND q.kind='comment' THEN
  PERFORM 1 FROM private.fan_group_scoped_comment_parent(p_group,q.parent_post_id,q.author_id,false) x
  WHERE x.source_kind=CASE WHEN q.scoped_parent_id IS NULL THEN 'legacy' ELSE 'scoped' END;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT * INTO d FROM private.fan_group_scoped_submission_decisions WHERE submission_id=q.id;
 IF FOUND THEN
  IF d.reviewer_id IS DISTINCT FROM a OR d.decision IS DISTINCT FROM p_decision THEN RAISE EXCEPTION 'Review already decided' USING ERRCODE='22023'; END IF;
 ELSE
  INSERT INTO private.fan_group_scoped_submission_decisions(submission_id,reviewer_id,decision)
  VALUES(q.id,a,p_decision) RETURNING * INTO d;
 END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',p_group,'userId',a,'submissionId',q.id,'decision',d.decision,'published',false);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_review_queue(p_directory text,p_club uuid,p_group uuid,p_limit integer)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_review_queue($1,$2,$3,$4)
$fn$;
CREATE FUNCTION public.fan_group_scoped_review_decide(p_directory text,p_club uuid,p_group uuid,p_submission uuid,p_decision text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_review_decide($1,$2,$3,$4,$5)
$fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_review_actor(text,uuid,uuid),private.fan_group_scoped_review_queue(text,uuid,uuid,integer),private.fan_group_scoped_review_decide(text,uuid,uuid,uuid,text),public.fan_group_scoped_review_queue(text,uuid,uuid,integer),public.fan_group_scoped_review_decide(text,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Resolve the independent group on the server; club owners need not join as fans.
CREATE FUNCTION private.fan_group_scoped_review_queue_for_club(p_directory text,p_club uuid,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid;
BEGIN
 SELECT id INTO g FROM private.fan_group_scoped_identity
 WHERE migration_state IN ('mapped','new')
 AND ((p_directory='men' AND men_team_id=p_club) OR (p_directory='women' AND women_team_id=p_club));
 IF g IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN private.fan_group_scoped_review_queue(p_directory,p_club,g,p_limit);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_review_queue_for_club(p_directory text,p_club uuid,p_limit integer)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_review_queue_for_club($1,$2,$3)
$fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_review_queue_for_club(text,uuid,integer),public.fan_group_scoped_review_queue_for_club(text,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
