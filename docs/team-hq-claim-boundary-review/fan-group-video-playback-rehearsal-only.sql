-- Extend the existing review and publication markers, with a closed default.
DO $guard$ BEGIN
 IF current_user <> 'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_video_attempts') IS NULL
 THEN RAISE EXCEPTION 'Only isolated video playback rehearsal permitted'; END IF;
END $guard$;

CREATE TABLE private.fan_group_scoped_video_release (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  playback_accepted boolean NOT NULL DEFAULT false
);
INSERT INTO private.fan_group_scoped_video_release DEFAULT VALUES;
REVOKE ALL ON private.fan_group_scoped_video_release FROM PUBLIC,anon,authenticated,service_role;

CREATE VIEW private.fan_group_scoped_verified_videos WITH (security_barrier=true) AS
 SELECT x.media_id,x.submission_id,x.author_id,x.group_id,x.directory,x.byte_count,x.sha256
 FROM private.fan_group_scoped_video_attempts x
 JOIN private.fan_group_scoped_media_reservations r
 ON (r.media_id,r.submission_id,r.author_id,r.group_id,r.directory,r.byte_count) =
    (x.media_id,x.submission_id,x.author_id,x.group_id,x.directory,x.byte_count)
 WHERE x.state='human_review' AND x.source_ticket_state='issued'
 AND x.asset_id IS NOT NULL AND x.playback_id IS NOT NULL AND x.moderation_id IS NOT NULL
 AND r.mime='video/mp4' AND EXISTS(SELECT FROM private.fan_group_scoped_video_release WHERE playback_accepted);
REVOKE ALL ON private.fan_group_scoped_verified_videos FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.fan_group_scoped_video_review_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF NEW.decision='approved_for_publication'
 AND EXISTS(SELECT FROM private.fan_group_scoped_media_reservations WHERE submission_id=NEW.submission_id AND mime='video/mp4')
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_verified_videos WHERE submission_id=NEW.submission_id)
 THEN RAISE EXCEPTION 'Video review and playback acceptance required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $fn$;

CREATE OR REPLACE FUNCTION private.fan_group_scoped_media_publication_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF EXISTS(SELECT FROM private.fan_group_scoped_media_reservations WHERE submission_id=NEW.submission_id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_verified_photos WHERE submission_id=NEW.submission_id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_verified_videos WHERE submission_id=NEW.submission_id)
 THEN RAISE EXCEPTION 'Verified media required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $fn$;

CREATE FUNCTION public.fan_group_scoped_video_read_proof(p_directory text,p_club uuid,p_group uuid,p_submission uuid,p_mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); resolved_group uuid; v record;
BEGIN
 IF p_submission IS NULL OR p_mode IS NULL OR p_mode NOT IN ('member','review') THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_mode='member' THEN resolved_group:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 ELSE actor:=private.fan_group_scoped_review_actor(p_directory,p_club,p_group);resolved_group:=p_group; END IF;
 SELECT x.* INTO v FROM private.fan_group_scoped_verified_videos x
 JOIN private.fan_group_scoped_submissions q ON q.id=x.submission_id AND q.group_id=x.group_id AND q.author_id=x.author_id AND q.kind='post'
 JOIN public.profiles u ON u.id=q.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 WHERE x.group_id=p_group AND resolved_group=p_group AND x.submission_id=p_submission AND x.directory=p_directory
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests z WHERE z.user_id=q.author_id AND z.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=p_group AND z.kind='post' AND z.target_id=q.id)
 AND ((p_mode='member' AND EXISTS(SELECT FROM private.fan_group_scoped_read_posts p WHERE p.group_id=p_group AND p.id=q.id AND p.parent_source='scoped')
 AND (q.author_id=actor OR private.hoopfeed_share_sender_unblocked(q.author_id) IS TRUE))
 OR (p_mode='review' AND q.author_id<>actor AND EXISTS(SELECT FROM private.fan_group_scoped_members m WHERE m.group_id=p_group AND m.user_id=q.author_id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions z WHERE z.submission_id=q.id AND z.decision='rejected')));
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',v.group_id,'userId',actor,'submissionId',v.submission_id,
 'mediaId',v.media_id,'authorId',v.author_id,'byteCount',v.byte_count,'sha256',v.sha256,'mode',p_mode);
END $fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_video_read_proof(text,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

-- Return only the attachment category and readiness. The separate read proof
-- is still required before revealing any bytes.
CREATE FUNCTION private.fan_group_scoped_media_kind(p_group uuid,p_submission uuid)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT CASE
  WHEN EXISTS(SELECT FROM private.fan_group_scoped_verified_videos v WHERE v.group_id=p_group AND v.submission_id=p_submission) THEN 'video'
  WHEN EXISTS(SELECT FROM private.fan_group_scoped_media_reservations r WHERE r.group_id=p_group AND r.submission_id=p_submission AND r.mime='video/mp4') THEN 'video_pending'
  WHEN EXISTS(SELECT FROM private.fan_group_scoped_verified_photos p WHERE p.group_id=p_group AND p.submission_id=p_submission) THEN 'photo'
  ELSE NULL END;
$fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_media_kind(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
