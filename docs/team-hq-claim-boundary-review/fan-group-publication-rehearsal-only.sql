-- Isolated review-only publication marker. No content duplicated or written
-- into legacy tables. The scoped reader cutover is a separate held increment.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_submission_decisions') IS NULL
 OR to_regclass('public.user_blocks') IS NULL
 THEN RAISE EXCEPTION 'Only isolated publication rehearsal permitted'; END IF;
END $guard$;
CREATE TABLE private.fan_group_scoped_publications(
 submission_id uuid PRIMARY KEY REFERENCES private.fan_group_scoped_submission_decisions(submission_id) ON DELETE CASCADE,
 publisher_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 published_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE private.fan_group_scoped_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_publications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_publications FROM PUBLIC,anon,authenticated,service_role;

-- Bind scoped comments to an existing publication marker as well as a
-- same-group post-kind row; neither approval-only nor another comment qualifies.
ALTER TABLE private.fan_group_scoped_submissions
 ADD CONSTRAINT scoped_comment_publication_fk FOREIGN KEY(scoped_parent_id)
 REFERENCES private.fan_group_scoped_publications(submission_id) ON DELETE CASCADE;
CREATE FUNCTION private.fan_group_scoped_comment_parent(p_group uuid,p_parent uuid,p_author uuid,p_caller_check boolean)
RETURNS TABLE(source_kind text,parent_author uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE legacy_exists boolean; scoped_exists boolean;
BEGIN
 SELECT EXISTS(SELECT FROM public.team_fan_group_posts p WHERE p.id=p_parent) INTO legacy_exists;
 SELECT EXISTS(SELECT FROM private.fan_group_scoped_submissions q WHERE q.id=p_parent) INTO scoped_exists;
 IF legacy_exists=scoped_exists OR p_author IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF legacy_exists THEN
  SELECT p.author_id INTO parent_author FROM private.fan_group_scoped_post_map m
  JOIN private.fan_group_scoped_identity i ON i.id=m.group_id AND i.migration_state='mapped'
  JOIN public.team_fan_group_posts p ON p.id=m.legacy_id AND p.team_id=i.legacy_team_id
  JOIN public.profiles u ON u.id=p.author_id AND u.account_type='fan' AND u.moderation_status='normal'
  WHERE m.group_id=p_group AND p.id=p_parent AND p.status='published' AND length(trim(p.body))>0
  AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=u.id AND d.status IN ('pending','processing','failed','completed')) FOR SHARE OF m,p,u;
  source_kind:='legacy';
 ELSE
  SELECT q.author_id INTO parent_author FROM private.fan_group_scoped_submissions q
  JOIN private.fan_group_scoped_submission_decisions d ON d.submission_id=q.id AND d.decision='approved_for_publication'
  JOIN private.fan_group_scoped_publications pub ON pub.submission_id=d.submission_id
  JOIN public.profiles u ON u.id=q.author_id AND u.account_type='fan' AND u.moderation_status='normal'
  WHERE q.id=p_parent AND q.group_id=p_group AND q.kind='post'
  AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=u.id AND x.status IN ('pending','processing','failed','completed')) FOR SHARE OF q,d,pub,u;
  source_kind:='scoped';
 END IF;
 IF parent_author IS NULL OR EXISTS(SELECT FROM public.user_blocks b
 WHERE (b.blocker_id=p_author AND b.blocked_id=parent_author) OR (b.blocker_id=parent_author AND b.blocked_id=p_author))
 OR (p_caller_check AND (p_author IS DISTINCT FROM auth.uid() OR (parent_author IS DISTINCT FROM p_author AND private.hoopfeed_share_sender_unblocked(parent_author) IS NOT TRUE)))
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN NEXT;
END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_comment_parent(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.fan_group_scoped_publish_text(p_directory text,p_club uuid,p_group uuid,p_submission uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid; q private.fan_group_scoped_submissions%ROWTYPE; d private.fan_group_scoped_submission_decisions%ROWTYPE; pub private.fan_group_scoped_publications%ROWTYPE; issuer uuid; parent_author uuid;
BEGIN
 IF p_submission IS NULL THEN RAISE EXCEPTION 'Invalid publication' USING ERRCODE='22023'; END IF;
 a:=private.fan_group_scoped_review_actor(p_directory,p_club,p_group);
 -- A co-moderator cannot publish. Require current admin or exact claim owner,
 -- even if the caller is eligible to record a review decision.
 PERFORM 1 FROM public.admin_roles WHERE user_id=a AND role='admin' FOR SHARE;
 IF NOT FOUND THEN
  issuer:=private.team_hq_scoped_owner(p_directory,p_club,a);
  IF issuer IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.profile_claim_requests WHERE id=issuer FOR SHARE;
  IF NOT FOUND OR private.team_hq_scoped_owner(p_directory,p_club,a) IS DISTINCT FROM issuer
  THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT * INTO q FROM private.fan_group_scoped_submissions WHERE id=p_submission AND group_id=p_group FOR UPDATE;
 IF NOT FOUND OR q.author_id=a THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM private.fan_group_scoped_submission_decisions WHERE submission_id=q.id AND decision='approved_for_publication' FOR SHARE;
 IF NOT FOUND OR d.reviewer_id IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 -- First increment: a direct reviewer may publish their own approval; for
 -- co-moderator review, only the still-authorized issuing owner/admin may
 -- publish, and the appointment must predate the decision. No substitution
 -- of a different reviewer or resurrected appointment.
 IF d.reviewer_id IS DISTINCT FROM a THEN
  PERFORM 1 FROM private.fan_group_scoped_co_moderators cm
  JOIN private.fan_group_scoped_members m ON m.group_id=cm.group_id AND m.user_id=cm.user_id
  JOIN public.profiles p ON p.id=cm.user_id AND p.account_type='fan' AND p.moderation_status='normal'
  WHERE cm.group_id=p_group AND cm.user_id=d.reviewer_id AND cm.appointed_by=a
  AND cm.claim_id IS NOT DISTINCT FROM issuer AND cm.appointed_at<=d.decided_at
  AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=cm.user_id AND x.status IN ('pending','processing','failed','completed'))
  FOR SHARE OF cm,m,p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM 1 FROM public.profiles p JOIN private.fan_group_scoped_members m ON m.user_id=p.id AND m.group_id=p_group
 WHERE p.id=q.author_id AND p.account_type='fan' AND p.moderation_status='normal' FOR SHARE OF p,m;
 IF NOT FOUND OR EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=q.author_id AND x.status IN ('pending','processing','failed','completed'))
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 -- The existing helper binds its comparison to auth.uid(), which is the
 -- publisher, not the comment author. Check the actual author pair instead.
 IF q.kind='comment' THEN
  PERFORM 1 FROM private.fan_group_scoped_comment_parent(p_group,q.parent_post_id,q.author_id,false) x
  WHERE x.source_kind=CASE WHEN q.scoped_parent_id IS NULL THEN 'legacy' ELSE 'scoped' END;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT * INTO pub FROM private.fan_group_scoped_publications WHERE submission_id=q.id;
 IF FOUND THEN
  IF pub.publisher_id IS DISTINCT FROM a THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 ELSE
  INSERT INTO private.fan_group_scoped_publications(submission_id,publisher_id) VALUES(q.id,a) RETURNING * INTO pub;
 END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',p_group,'userId',a,'submissionId',q.id,'status','publication_recorded','publishedAt',pub.published_at);
END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_publish_text(text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Candidate client boundary: authorization and idempotency remain in the
-- private implementation (including any later removal/replay hardening).
-- No API role may invoke this wrapper until separately accepted and granted.
CREATE FUNCTION public.fan_group_scoped_publish_text(p_directory text,p_club uuid,p_group uuid,p_submission uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_publish_text(p_directory,p_club,p_group,p_submission);
$fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_publish_text(text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $publication_acl$
BEGIN
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) AS roles(name)
 WHERE has_function_privilege(roles.name,'public.fan_group_scoped_publish_text(text,uuid,uuid,uuid)','EXECUTE'))
 THEN RAISE EXCEPTION 'Publication wrapper ACL leak'; END IF;
 IF EXISTS(SELECT FROM pg_catalog.pg_proc p
 JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
 CROSS JOIN LATERAL pg_catalog.aclexplode(COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
 WHERE n.nspname='public' AND p.oid='public.fan_group_scoped_publish_text(text,uuid,uuid,uuid)'::regprocedure
 AND a.grantee=0 AND a.privilege_type='EXECUTE')
 THEN RAISE EXCEPTION 'Publication wrapper PUBLIC ACL leak'; END IF;
END $publication_acl$;
