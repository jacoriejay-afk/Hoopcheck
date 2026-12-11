-- Isolated cleanup worker contract. Neither the application nor service role can execute it yet.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_video_release') IS NULL
 THEN RAISE EXCEPTION 'Only isolated media cleanup rehearsal permitted'; END IF;
END $guard$;

CREATE FUNCTION private.fan_group_scoped_terminal_media_enqueue()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE submission uuid;
BEGIN
 IF TG_TABLE_NAME='fan_group_scoped_removals' THEN
  IF NEW.kind<>'post' OR NEW.source_kind<>'scoped' THEN RETURN NEW; END IF;
  submission:=NEW.target_id;
 ELSIF TG_TABLE_NAME='fan_group_scoped_submission_decisions' THEN
  IF NEW.decision<>'rejected' THEN RETURN NEW; END IF;
  submission:=NEW.submission_id;
 ELSE
  IF NEW.state<>'flagged' THEN RETURN NEW; END IF;
  submission:=NEW.submission_id;
 END IF;
 INSERT INTO private.fan_group_scoped_media_cleanup(media_id,directory,group_id,author_id,submission_id,mime)
 SELECT media_id,directory,group_id,author_id,submission_id,mime
 FROM private.fan_group_scoped_media_reservations WHERE submission_id=submission
 ON CONFLICT(media_id) DO NOTHING;
 RETURN NEW;
END $fn$;
CREATE TRIGGER scoped_rejected_media_cleanup AFTER INSERT ON private.fan_group_scoped_submission_decisions
FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_terminal_media_enqueue();
CREATE TRIGGER scoped_removed_media_cleanup AFTER INSERT ON private.fan_group_scoped_removals
FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_terminal_media_enqueue();
CREATE TRIGGER scoped_flagged_video_cleanup AFTER UPDATE OF state ON private.fan_group_scoped_video_attempts
FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_terminal_media_enqueue();

CREATE FUNCTION public.fan_group_scoped_media_cleanup_work(p_media uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$
 SELECT jsonb_build_object('mediaId',c.media_id,'directory',c.directory,'groupId',c.group_id,
   'authorId',c.author_id,'submissionId',c.submission_id,'mime',c.mime,'videoState',v.state,
   'uploadId',v.upload_id,'assetId',v.asset_id)
 FROM private.fan_group_scoped_media_cleanup c
 LEFT JOIN private.fan_group_scoped_video_attempts v ON v.media_id=c.media_id
  AND v.author_id=c.author_id AND v.group_id=c.group_id AND v.submission_id=c.submission_id
  AND v.directory=c.directory AND c.mime='video/mp4'
 WHERE auth.jwt()->>'role'='service_role' AND c.media_id=p_media
 AND (v.media_id IS NOT NULL OR NOT EXISTS(SELECT FROM private.fan_group_scoped_video_attempts mismatch WHERE mismatch.media_id=c.media_id))
 -- Signed source tickets are valid for two hours. The extra hour covers the
 -- bounded issuer and upload requests, including receipts lost before ack.
 AND c.queued_at<clock_timestamp()-interval '3 hours'
 AND (v.source_ticket_started_at IS NULL OR v.source_ticket_started_at<clock_timestamp()-interval '3 hours')
 AND (
  NOT EXISTS(SELECT FROM private.fan_group_scoped_media_reservations r WHERE r.media_id=c.media_id)
  OR v.state='flagged'
  OR EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions d WHERE d.submission_id=c.submission_id AND d.decision='rejected')
  OR EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.target_id=c.submission_id AND z.group_id=c.group_id AND z.kind='post' AND z.source_kind='scoped')
 )
$fn$;

CREATE FUNCTION public.fan_group_scoped_media_cleanup_confirm(p_media uuid,p_work jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE c private.fan_group_scoped_media_cleanup%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_work IS NULL THEN RETURN false; END IF;
 SELECT * INTO c FROM private.fan_group_scoped_media_cleanup WHERE media_id=p_media FOR UPDATE;
 IF NOT FOUND OR public.fan_group_scoped_media_cleanup_work(p_media) IS DISTINCT FROM p_work
 OR p_work->>'videoState'='creating' THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_media_reservations WHERE media_id=p_media) THEN
  DELETE FROM private.fan_group_scoped_video_attempts WHERE media_id=p_media AND submission_id=c.submission_id AND author_id=c.author_id AND group_id=c.group_id;
  DELETE FROM private.fan_group_scoped_photo_attempts WHERE media_id=p_media AND submission_id=c.submission_id AND author_id=c.author_id AND group_id=c.group_id;
 END IF;
 DELETE FROM private.fan_group_scoped_media_cleanup WHERE media_id=p_media;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_terminal_media_enqueue(),
 public.fan_group_scoped_media_cleanup_work(uuid),public.fan_group_scoped_media_cleanup_confirm(uuid,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
