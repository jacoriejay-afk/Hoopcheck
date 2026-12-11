-- Isolated review-only moderation tombstones, not permanent deletion.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_report_decisions') IS NULL
 THEN RAISE EXCEPTION 'Only isolated removal rehearsal permitted'; END IF;
END $guard$;
CREATE TABLE private.fan_group_scoped_removals(
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('post','comment')),
 target_id uuid NOT NULL,
 source_kind text NOT NULL CHECK(source_kind IN ('legacy','scoped')),
 parent_id uuid,
 legacy_post_id uuid GENERATED ALWAYS AS (CASE WHEN source_kind='legacy' AND kind='post' THEN target_id END) STORED,
 legacy_comment_id uuid GENERATED ALWAYS AS (CASE WHEN source_kind='legacy' AND kind='comment' THEN target_id END) STORED,
 scoped_id uuid GENERATED ALWAYS AS (CASE WHEN source_kind='scoped' THEN target_id END) STORED,
 removed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 removed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(group_id,kind,target_id),
 CHECK((kind='comment')=(parent_id IS NOT NULL)),
 FOREIGN KEY(legacy_post_id,group_id) REFERENCES private.fan_group_scoped_post_map(legacy_id,group_id) ON DELETE CASCADE,
 FOREIGN KEY(legacy_comment_id,group_id,parent_id) REFERENCES private.fan_group_scoped_comment_map(legacy_id,group_id,post_id) ON DELETE CASCADE,
 FOREIGN KEY(scoped_id,group_id,kind) REFERENCES private.fan_group_scoped_submissions(id,group_id,kind) ON DELETE CASCADE,
 FOREIGN KEY(scoped_id,group_id,kind,parent_id) REFERENCES private.fan_group_scoped_submissions(id,group_id,kind,parent_post_id) ON DELETE CASCADE
);
ALTER TABLE private.fan_group_scoped_removals ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_removals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_removals FROM PUBLIC,anon,authenticated,service_role;
-- Keep removal independent of reporter/report lifetime, so reporter erasure
-- does not restore hidden content. Actual content erasure cascades the marker.
CREATE FUNCTION private.fan_group_scoped_remove_reported(p_directory text,p_club uuid,p_group uuid,p_kind text,p_report uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid; target uuid; parent uuid; reporter uuid; src text; r record; z private.fan_group_scoped_removals%ROWTYPE;
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('post','comment') OR p_report IS NULL THEN RAISE EXCEPTION 'Invalid removal' USING ERRCODE='22023'; END IF;
 a:=private.fan_group_scoped_report_reviewer(p_directory,p_club,p_group);
 IF p_kind='post' THEN
  SELECT target_id,reporter_id,CASE WHEN scoped_target_id IS NULL THEN 'legacy' ELSE 'scoped' END INTO target,reporter,src
  FROM private.fan_group_scoped_post_reports WHERE id=p_report AND group_id=p_group FOR SHARE;
 ELSE
  SELECT target_id,post_id,reporter_id,CASE WHEN scoped_target_id IS NULL THEN 'legacy' ELSE 'scoped' END INTO target,parent,reporter,src
  FROM private.fan_group_scoped_comment_reports WHERE id=p_report AND group_id=p_group FOR SHARE;
 END IF;
 IF NOT FOUND OR reporter=a THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM private.fan_group_scoped_report_decisions WHERE kind=p_kind AND report_id=p_report AND decision='escalated_for_removal' AND reviewer_id=a FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO z FROM private.fan_group_scoped_removals WHERE group_id=p_group AND kind=p_kind AND target_id=target;
 IF FOUND THEN
  IF z.removed_by IS DISTINCT FROM a OR z.source_kind IS DISTINCT FROM src OR z.parent_id IS DISTINCT FROM parent THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 ELSE
  SELECT * INTO r FROM private.fan_group_scoped_reviewable_reports x WHERE x.kind=p_kind AND x.report_id=p_report AND x.group_id=p_group AND x.author_id<>a
  AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id IN(x.author_id,x.reporter_id) AND d.status IN ('pending','processing','failed','completed'));
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO private.fan_group_scoped_removals(group_id,kind,target_id,source_kind,parent_id,removed_by)
  VALUES(p_group,p_kind,target,src,parent,a) RETURNING * INTO z;
 END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',p_group,'userId',a,'kind',p_kind,'targetId',target,'parentPostId',parent,'status','removed','removedAt',z.removed_at);
END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_remove_reported(text,uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE VIEW private.fan_group_scoped_read_posts WITH (security_barrier=true) AS
 SELECT m.group_id,p.id,p.author_id,p.body,p.created_at,'legacy'::text AS parent_source
 FROM private.fan_group_scoped_post_map m
 JOIN private.fan_group_scoped_identity i ON i.id=m.group_id AND i.migration_state='mapped'
 JOIN public.team_fan_group_posts p ON p.id=m.legacy_id AND p.team_id=i.legacy_team_id
 WHERE p.status='published' AND length(trim(p.body))>0
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=m.group_id AND z.kind='post' AND z.target_id=p.id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submissions q WHERE q.id=p.id)
 UNION ALL
 SELECT q.group_id,q.id,q.author_id,q.body,pub.published_at,'scoped'::text
 FROM private.fan_group_scoped_submissions q
 JOIN private.fan_group_scoped_submission_decisions d ON d.submission_id=q.id AND d.decision='approved_for_publication'
 JOIN private.fan_group_scoped_publications pub ON pub.submission_id=d.submission_id
 WHERE q.kind='post' AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=q.group_id AND z.kind='post' AND z.target_id=q.id) AND NOT EXISTS(SELECT FROM public.team_fan_group_posts p WHERE p.id=q.id);
CREATE OR REPLACE VIEW private.fan_group_scoped_read_comments WITH (security_barrier=true) AS
 SELECT m.group_id,c.post_id,c.id,c.author_id,c.body,c.created_at
 FROM private.fan_group_scoped_comment_map m
 JOIN public.team_fan_group_comments c ON c.id=m.legacy_id AND c.post_id=m.post_id
 JOIN private.fan_group_scoped_read_posts parent ON parent.group_id=m.group_id AND parent.id=m.post_id AND parent.parent_source='legacy'
 WHERE NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=m.group_id AND z.kind='comment' AND z.target_id=c.id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submissions q WHERE q.id=c.id)
 UNION ALL
 SELECT q.group_id,q.parent_post_id,q.id,q.author_id,q.body,pub.published_at
 FROM private.fan_group_scoped_submissions q
 JOIN private.fan_group_scoped_submission_decisions d ON d.submission_id=q.id AND d.decision='approved_for_publication'
 JOIN private.fan_group_scoped_publications pub ON pub.submission_id=d.submission_id
 JOIN private.fan_group_scoped_read_posts parent ON parent.group_id=q.group_id AND parent.id=q.parent_post_id
 AND parent.parent_source=CASE WHEN q.scoped_parent_id IS NULL THEN 'legacy' ELSE 'scoped' END
 WHERE q.kind='comment'
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=q.group_id AND z.kind='comment' AND z.target_id=q.id)
 AND NOT EXISTS(SELECT FROM public.team_fan_group_comments c WHERE c.id=q.id)
 AND NOT EXISTS(SELECT FROM public.user_blocks b
 WHERE (b.blocker_id=q.author_id AND b.blocked_id=parent.author_id)
 OR (b.blocker_id=parent.author_id AND b.blocked_id=q.author_id));
REVOKE ALL ON private.fan_group_scoped_read_posts,private.fan_group_scoped_read_comments FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.fan_group_scoped_comment_parent(p_group uuid,p_parent uuid,p_author uuid,p_caller_check boolean)
RETURNS TABLE(source_kind text,parent_author uuid) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE legacy_exists boolean; scoped_exists boolean;
BEGIN
 SELECT EXISTS(SELECT FROM public.team_fan_group_posts p WHERE p.id=p_parent) INTO legacy_exists;
 SELECT EXISTS(SELECT FROM private.fan_group_scoped_submissions q WHERE q.id=p_parent) INTO scoped_exists;
 IF legacy_exists=scoped_exists OR p_author IS NULL OR EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=p_group AND z.kind='post' AND z.target_id=p_parent) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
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

CREATE OR REPLACE FUNCTION private.fan_group_scoped_publish_text(p_directory text,p_club uuid,p_group uuid,p_submission uuid)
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
 IF NOT FOUND OR q.author_id=a OR EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=p_group AND z.kind=q.kind AND z.target_id=q.id) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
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

-- Rehearsal-only queue: only the current publisher's own approvals or
-- still-valid issued co-moderator approvals. Publication rechecks all gates.
CREATE FUNCTION public.fan_group_scoped_publication_queue_for_club(p_directory text,p_club uuid,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; a uuid; issuer uuid; rows jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 SELECT id INTO g FROM private.fan_group_scoped_identity
 WHERE migration_state IN ('mapped','new')
 AND ((p_directory='men' AND men_team_id=p_club) OR (p_directory='women' AND women_team_id=p_club));
 IF g IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 a:=private.fan_group_scoped_report_reviewer(p_directory,p_club,g);
 IF NOT EXISTS(SELECT FROM public.admin_roles WHERE user_id=a AND role='admin') THEN
  issuer:=private.team_hq_scoped_owner(p_directory,p_club,a);
  IF issuer IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r."createdAt",r.id),'[]'::jsonb) INTO rows FROM (
  SELECT q.id,q.author_id AS "authorId",q.kind,q.parent_post_id AS "parentPostId",q.body,q.created_at AS "createdAt",
 CASE WHEN q.kind='post' THEN private.fan_group_scoped_media_kind(q.group_id,q.id) END AS "mediaKind"
  FROM private.fan_group_scoped_submissions q
  JOIN private.fan_group_scoped_submission_decisions d ON d.submission_id=q.id AND d.decision='approved_for_publication'
  JOIN public.profiles p ON p.id=q.author_id AND p.account_type='fan' AND p.moderation_status='normal'
  JOIN private.fan_group_scoped_members m ON m.group_id=q.group_id AND m.user_id=q.author_id
  WHERE q.group_id=g AND q.author_id<>a
  AND NOT EXISTS(SELECT FROM private.fan_group_scoped_publications pub WHERE pub.submission_id=q.id)
  AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=g AND z.kind=q.kind AND z.target_id=q.id)
  AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=q.author_id AND x.status IN ('pending','processing','failed','completed'))
  AND (d.reviewer_id=a OR EXISTS(
   SELECT FROM private.fan_group_scoped_co_moderators cm
   JOIN private.fan_group_scoped_members mm ON mm.group_id=cm.group_id AND mm.user_id=cm.user_id
   JOIN public.profiles cp ON cp.id=cm.user_id AND cp.account_type='fan' AND cp.moderation_status='normal'
   WHERE cm.group_id=g AND cm.user_id=d.reviewer_id AND cm.appointed_by=a
   AND cm.claim_id IS NOT DISTINCT FROM issuer AND cm.appointed_at<=d.decided_at
   AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=cm.user_id AND x.status IN ('pending','processing','failed','completed'))))
  AND (q.kind='post' OR EXISTS(
   SELECT FROM private.fan_group_scoped_read_posts parent
   JOIN public.profiles pp ON pp.id=parent.author_id AND pp.account_type='fan' AND pp.moderation_status='normal'
   WHERE parent.group_id=g AND parent.id=q.parent_post_id
   AND parent.parent_source=CASE WHEN q.scoped_parent_id IS NULL THEN 'legacy' ELSE 'scoped' END
   AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=parent.author_id AND x.status IN ('pending','processing','failed','completed'))
   AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=q.author_id AND b.blocked_id=parent.author_id) OR (b.blocker_id=parent.author_id AND b.blocked_id=q.author_id))))
  ORDER BY q.created_at,q.id LIMIT p_limit
 ) r;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',a,'submissions',rows);
END $fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_publication_queue_for_club(text,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;

-- Review-only moderator client boundary. No application grants.
CREATE FUNCTION public.fan_group_scoped_report_queue_for_club(p_directory text,p_club uuid,p_mode text,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; a uuid; rows jsonb;
BEGIN
 IF p_mode IS NULL OR p_mode NOT IN ('pending','escalated') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 SELECT id INTO g FROM private.fan_group_scoped_identity WHERE migration_state IN ('mapped','new')
 AND ((p_directory='men' AND men_team_id=p_club) OR (p_directory='women' AND women_team_id=p_club));
 IF g IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 a:=private.fan_group_scoped_report_reviewer(p_directory,p_club,g);
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x."createdAt",x."reportId",x.kind),'[]'::jsonb) INTO rows FROM (
 SELECT r.report_id AS "reportId",r.kind,r.target_id AS "targetId",r.parent_id AS "parentPostId",r.reason,r.created_at AS "createdAt",content.body
 FROM private.fan_group_scoped_reviewable_reports r
 LEFT JOIN private.fan_group_scoped_report_decisions d ON d.kind=r.kind AND d.report_id=r.report_id
 JOIN LATERAL (
 SELECT p.body FROM private.fan_group_scoped_read_posts p WHERE r.kind='post' AND p.group_id=r.group_id AND p.id=r.target_id
 UNION ALL
 SELECT c.body FROM private.fan_group_scoped_read_comments c WHERE r.kind='comment' AND c.group_id=r.group_id AND c.id=r.target_id AND c.post_id=r.parent_id
 ) content ON true
 WHERE r.group_id=g AND r.author_id<>a AND r.reporter_id<>a
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests z WHERE z.user_id IN(r.author_id,r.reporter_id) AND z.status IN ('pending','processing','failed','completed'))
 AND ((p_mode='pending' AND d.report_id IS NULL) OR (p_mode='escalated' AND d.decision='escalated_for_removal' AND d.reviewer_id=a))
 ORDER BY r.created_at,r.report_id,r.kind LIMIT p_limit
 ) x;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',a,'mode',p_mode,'reports',rows);
END $fn$;
CREATE OR REPLACE FUNCTION public.fan_group_scoped_report_decide(p_directory text,p_club uuid,p_group uuid,p_kind text,p_report uuid,p_decision text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$ SELECT private.fan_group_scoped_report_decide($1,$2,$3,$4,$5,$6) $fn$;
CREATE FUNCTION public.fan_group_scoped_remove_reported(p_directory text,p_club uuid,p_group uuid,p_kind text,p_report uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_remove_reported($1,$2,$3,$4,$5)||jsonb_build_object('reportId',$5)
$fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_report_queue_for_club(text,uuid,text,integer),public.fan_group_scoped_report_decide(text,uuid,uuid,text,uuid,text),public.fan_group_scoped_remove_reported(text,uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Isolated reply notification intent; no provider delivery or app grants.
CREATE TABLE private.fan_group_scoped_reply_intents(
 submission_id uuid PRIMARY KEY REFERENCES private.fan_group_scoped_publications(submission_id) ON DELETE CASCADE,
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE private.fan_group_scoped_reply_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_reply_intents FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_reply_intents FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX fan_group_scoped_reply_intents_recipient_idx ON private.fan_group_scoped_reply_intents(recipient_id);
CREATE FUNCTION private.fan_group_scoped_record_reply_intent()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE q private.fan_group_scoped_submissions%ROWTYPE; recipient uuid;
BEGIN
 SELECT * INTO STRICT q FROM private.fan_group_scoped_submissions WHERE id=NEW.submission_id;
 IF q.kind<>'comment' THEN RETURN NEW; END IF;
 SELECT p.author_id INTO recipient FROM private.fan_group_scoped_read_posts p
 JOIN private.fan_group_scoped_members m ON m.group_id=p.group_id AND m.user_id=p.author_id
 JOIN public.profiles u ON u.id=p.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 WHERE p.group_id=q.group_id AND p.id=q.parent_post_id
 AND p.parent_source=CASE WHEN q.scoped_parent_id IS NULL THEN 'legacy' ELSE 'scoped' END
 AND p.author_id<>q.author_id
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=p.author_id AND d.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=p.author_id AND b.blocked_id=q.author_id) OR (b.blocker_id=q.author_id AND b.blocked_id=p.author_id));
 IF recipient IS NOT NULL THEN
  INSERT INTO private.fan_group_scoped_reply_intents(submission_id,group_id,recipient_id)
  VALUES(q.id,q.group_id,recipient) ON CONFLICT(submission_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_record_reply_intent() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER fan_group_scoped_record_reply_intent AFTER INSERT ON private.fan_group_scoped_publications
FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_record_reply_intent();
-- Future delivery must independently revalidate visibility, membership,
-- both authors, blocks, recipient preference, deduplication and erasure.
