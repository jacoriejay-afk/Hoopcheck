-- Rollback-only in-group notification inbox. No external delivery.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_reply_intents') IS NULL
 THEN RAISE EXCEPTION 'Only isolated group inbox rehearsal permitted'; END IF;
END $guard$;
CREATE VIEW private.fan_group_scoped_inbox_events WITH(security_barrier=true) AS
 SELECT q.group_id,q.author_id AS recipient_id,q.id AS submission_id,d.decision AS event_kind,d.decided_at AS event_at
 FROM private.fan_group_scoped_submissions q JOIN private.fan_group_scoped_submission_decisions d ON d.submission_id=q.id
 UNION ALL
 SELECT q.group_id,q.author_id,q.id,'publication_recorded',p.published_at
 FROM private.fan_group_scoped_submissions q JOIN private.fan_group_scoped_publications p ON p.submission_id=q.id
 UNION ALL
 SELECT q.group_id,q.author_id,q.id,'removed',z.removed_at
 FROM private.fan_group_scoped_submissions q JOIN private.fan_group_scoped_removals z ON z.group_id=q.group_id AND z.kind=q.kind AND z.target_id=q.id AND z.source_kind='scoped'
 UNION ALL
 SELECT i.group_id,i.recipient_id,q.id,'reply',i.created_at
 FROM private.fan_group_scoped_reply_intents i
 JOIN private.fan_group_scoped_submissions q ON q.id=i.submission_id AND q.group_id=i.group_id AND q.kind='comment'
 JOIN private.fan_group_scoped_read_comments c ON c.id=q.id AND c.group_id=q.group_id AND c.post_id=q.parent_post_id AND c.author_id=q.author_id
 JOIN private.fan_group_scoped_read_posts p ON p.id=c.post_id AND p.group_id=c.group_id AND p.author_id=i.recipient_id
 JOIN public.profiles u ON u.id=q.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 JOIN private.fan_group_scoped_members m ON m.group_id=q.group_id AND m.user_id=q.author_id
 WHERE p.parent_source=CASE WHEN q.scoped_parent_id IS NULL THEN 'legacy' ELSE 'scoped' END
 AND q.author_id<>i.recipient_id
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=q.author_id AND d.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=q.author_id AND b.blocked_id=i.recipient_id) OR (b.blocker_id=i.recipient_id AND b.blocked_id=q.author_id));
CREATE TABLE private.fan_group_scoped_inbox_reads(
 submission_id uuid NOT NULL REFERENCES private.fan_group_scoped_submissions(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 event_kind text NOT NULL CHECK(event_kind IN ('approved_for_publication','rejected','publication_recorded','removed','reply')),
 read_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(submission_id,recipient_id,event_kind)
);
CREATE INDEX fan_group_scoped_inbox_reads_recipient_idx ON private.fan_group_scoped_inbox_reads(recipient_id);
ALTER TABLE private.fan_group_scoped_inbox_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_inbox_reads FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_inbox_reads,private.fan_group_scoped_inbox_events FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.fan_group_scoped_inbox(p_directory text,p_club uuid,p_group uuid,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; a uuid:=auth.uid(); rows jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r."createdAt" DESC,r."submissionId",r.kind),'[]'::jsonb) INTO rows FROM (
 SELECT e.submission_id AS "submissionId",e.event_kind AS kind,e.event_at AS "createdAt",(m.read_at IS NOT NULL) AS read
 FROM private.fan_group_scoped_inbox_events e LEFT JOIN private.fan_group_scoped_inbox_reads m ON m.submission_id=e.submission_id AND m.event_kind=e.event_kind AND m.recipient_id=e.recipient_id
 WHERE e.group_id=g AND e.recipient_id=a ORDER BY e.event_at DESC,e.submission_id,e.event_kind LIMIT p_limit
 ) r;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',a,'events',rows);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_mark_inbox_read(p_directory text,p_club uuid,p_group uuid,p_submission uuid,p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; a uuid:=auth.uid();
BEGIN
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=g FOR UPDATE;
 IF NOT FOUND OR private.fan_group_scoped_history_group(p_directory,p_club,p_group) IS DISTINCT FROM g THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM private.fan_group_scoped_inbox_events WHERE group_id=g AND recipient_id=a AND submission_id=p_submission AND event_kind=p_kind;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO private.fan_group_scoped_inbox_reads(submission_id,recipient_id,event_kind) VALUES(p_submission,a,p_kind) ON CONFLICT DO NOTHING;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',a,'submissionId',p_submission,'kind',p_kind,'read',true);
END $fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_inbox(text,uuid,uuid,integer),public.fan_group_scoped_mark_inbox_read(text,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
