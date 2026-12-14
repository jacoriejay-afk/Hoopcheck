-- Isolated verified-photo publication and read proof. No application grants.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_photo_attempts') IS NULL
 THEN RAISE EXCEPTION 'Only isolated verified photo rehearsal permitted'; END IF;
END $guard$;
CREATE VIEW private.fan_group_scoped_verified_photos WITH(security_barrier=true) AS
 SELECT r.submission_id,r.group_id,r.author_id,r.media_id,r.directory,r.mime,r.byte_count,x.sha256
 FROM private.fan_group_scoped_media_reservations r JOIN private.fan_group_scoped_photo_attempts x
 ON x.media_id=r.media_id AND x.submission_id=r.submission_id AND x.group_id=r.group_id
 AND x.author_id=r.author_id AND x.directory=r.directory AND x.mime=r.mime AND x.byte_count=r.byte_count
 WHERE x.state='staged_verified' AND x.staged_at IS NOT NULL;
REVOKE ALL ON private.fan_group_scoped_verified_photos FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.fan_group_scoped_media_publication_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF EXISTS(SELECT FROM private.fan_group_scoped_media_reservations WHERE submission_id=NEW.submission_id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_verified_photos WHERE submission_id=NEW.submission_id)
 THEN RAISE EXCEPTION 'Verified media required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $fn$;
-- Do not allow a premature approval to freeze a still-staging photo.
CREATE FUNCTION private.fan_group_scoped_photo_review_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF NEW.decision='approved_for_publication'
 AND EXISTS(SELECT FROM private.fan_group_scoped_photo_attempts WHERE submission_id=NEW.submission_id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_verified_photos WHERE submission_id=NEW.submission_id)
 THEN RAISE EXCEPTION 'Verified photo required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER scoped_photo_review_guard BEFORE INSERT ON private.fan_group_scoped_submission_decisions FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_photo_review_guard();
CREATE FUNCTION public.fan_group_scoped_photo_read_proof(p_directory text,p_club uuid,p_group uuid,p_submission uuid,p_mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); g uuid; v record;
BEGIN
 IF p_submission IS NULL OR p_mode IS NULL OR p_mode NOT IN ('member','review') THEN RAISE EXCEPTION 'Invalid photo request' USING ERRCODE='22023'; END IF;
 IF p_mode='member' THEN g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 ELSE a:=private.fan_group_scoped_review_actor(p_directory,p_club,p_group);g:=p_group; END IF;
 SELECT x.* INTO v FROM private.fan_group_scoped_verified_photos x
 JOIN private.fan_group_scoped_submissions q ON q.id=x.submission_id AND q.group_id=x.group_id AND q.author_id=x.author_id AND q.kind='post'
 JOIN public.profiles u ON u.id=q.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 WHERE x.group_id=g AND x.submission_id=p_submission AND x.directory=p_directory
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests z WHERE z.user_id=q.author_id AND z.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=g AND z.kind='post' AND z.target_id=q.id)
 AND ((p_mode='member' AND EXISTS(SELECT FROM private.fan_group_scoped_read_posts p WHERE p.group_id=g AND p.id=q.id AND p.parent_source='scoped')
 AND (q.author_id=a OR private.hoopfeed_share_sender_unblocked(q.author_id) IS TRUE))
 OR (p_mode='review' AND q.author_id<>a AND EXISTS(SELECT FROM private.fan_group_scoped_members m WHERE m.group_id=g AND m.user_id=q.author_id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions z WHERE z.submission_id=q.id AND z.decision='rejected')));
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',a,'submissionId',v.submission_id,'mediaId',v.media_id,'authorId',v.author_id,'mime',v.mime,'byteCount',v.byte_count,'sha256',v.sha256,'mode',p_mode);
END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_media_publication_guard(),private.fan_group_scoped_photo_review_guard(),public.fan_group_scoped_photo_read_proof(text,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
