-- Isolated video reservation and worker boundary. No external provider calls or grants.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_verified_photos') IS NULL
 THEN RAISE EXCEPTION 'Only isolated video rehearsal permitted'; END IF;
END $guard$;
-- Deliberately durable after source erasure, for provider reconciliation.
CREATE TABLE private.fan_group_scoped_video_attempts(
 media_id uuid PRIMARY KEY, submission_id uuid NOT NULL UNIQUE,
 group_id uuid NOT NULL, author_id uuid NOT NULL,
 directory text NOT NULL CHECK(directory IN ('men','women')),
 byte_count bigint NOT NULL CHECK(byte_count BETWEEN 12 AND 52428800),
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','creating','issued','transferring','transferred','moderation_creating','moderation_submitted','human_review','flagged')),
 upload_id text UNIQUE CHECK(upload_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 asset_id text UNIQUE CHECK(asset_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 playback_id text UNIQUE CHECK(playback_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 moderation_id text UNIQUE CHECK(moderation_id ~ '^[A-Za-z0-9_-]{8,120}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((upload_id IS NOT NULL)=(state NOT IN ('reserved','creating'))),
 CHECK((asset_id IS NOT NULL)=(state IN ('moderation_creating','moderation_submitted','human_review','flagged'))),
 CHECK((playback_id IS NOT NULL)=(asset_id IS NOT NULL)),
 CHECK((moderation_id IS NOT NULL)=(state IN ('moderation_submitted','human_review','flagged')))
);
CREATE INDEX fan_group_scoped_video_attempts_author_idx ON private.fan_group_scoped_video_attempts(author_id);
ALTER TABLE private.fan_group_scoped_video_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_video_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_video_attempts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.fan_group_scoped_submit_video(p_directory text,p_club uuid,p_group uuid,p_request uuid,p_caption text,p_bytes bigint,p_sha text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); g uuid; previous uuid; q uuid; m uuid; sub jsonb; res jsonb; v private.fan_group_scoped_video_attempts%ROWTYPE;
BEGIN
 IF p_bytes IS NULL OR p_bytes NOT BETWEEN 12 AND 52428800 OR p_sha IS NULL OR p_sha !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid video' USING ERRCODE='22023'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=g FOR UPDATE;
 IF NOT FOUND OR private.fan_group_scoped_history_group(p_directory,p_club,p_group) IS DISTINCT FROM g THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT id INTO previous FROM private.fan_group_scoped_submissions WHERE group_id=g AND author_id=a AND request_id=p_request;
 IF previous IS NOT NULL AND NOT EXISTS(SELECT FROM private.fan_group_scoped_video_attempts WHERE submission_id=previous AND group_id=g AND author_id=a) THEN RAISE EXCEPTION 'Request already used' USING ERRCODE='22023'; END IF;
 sub:=private.fan_group_scoped_submit_text(p_directory,p_club,g,'post',NULL,p_request,p_caption);
 q:=(sub->>'submissionId')::uuid;
 res:=private.fan_group_scoped_reserve_media(p_directory,p_club,g,q,'video/mp4',p_bytes);
 m:=(res->>'mediaId')::uuid;
 INSERT INTO private.fan_group_scoped_video_attempts(media_id,submission_id,group_id,author_id,directory,byte_count,sha256)
 VALUES(m,q,g,a,p_directory,p_bytes,p_sha) ON CONFLICT(media_id) DO NOTHING;
 SELECT * INTO STRICT v FROM private.fan_group_scoped_video_attempts WHERE media_id=m;
 IF v.submission_id IS DISTINCT FROM q OR v.group_id IS DISTINCT FROM g OR v.author_id IS DISTINCT FROM a OR v.directory IS DISTINCT FROM p_directory OR v.byte_count IS DISTINCT FROM p_bytes OR v.sha256 IS DISTINCT FROM p_sha THEN RAISE EXCEPTION 'Video request conflict' USING ERRCODE='22023'; END IF;
 RETURN res||jsonb_build_object('requestId',p_request,'byteCount',p_bytes,'sha256',p_sha,'attemptState',v.state);
END $fn$;
-- The trusted worker must separately verify actual bytes, media inspection,
-- provider ownership and moderation evidence. No client may invoke this.
CREATE FUNCTION public.fan_group_scoped_video_advance(p_media uuid,p_group uuid,p_author uuid,p_submission uuid,p_sha text,p_expected text,p_next text,p_value text DEFAULT NULL,p_extra text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v private.fan_group_scoped_video_attempts%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_expected IS NULL OR p_next IS NULL OR NOT (
 (p_expected='reserved' AND p_next='creating') OR
 (p_expected='creating' AND p_next='issued') OR
 (p_expected='issued' AND p_next='transferring') OR
 (p_expected='transferring' AND p_next='transferred') OR
 (p_expected='transferred' AND p_next='moderation_creating') OR
 (p_expected='moderation_creating' AND p_next='moderation_submitted') OR
 (p_expected='moderation_submitted' AND p_next IN ('human_review','flagged'))) THEN RETURN false; END IF;
 IF p_next IN ('issued','moderation_creating','moderation_submitted') THEN
  IF p_value IS NULL OR p_value !~ '^[A-Za-z0-9_-]{8,120}$' OR (p_next='moderation_creating' AND (p_extra IS NULL OR p_extra !~ '^[A-Za-z0-9_-]{8,120}$')) OR (p_next<>'moderation_creating' AND p_extra IS NOT NULL) THEN RETURN false; END IF;
 ELSIF p_value IS NOT NULL OR p_extra IS NOT NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_author::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=p_group AND migration_state IN ('mapped','new') FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO v FROM private.fan_group_scoped_video_attempts WHERE media_id=p_media AND group_id=p_group AND author_id=p_author AND submission_id=p_submission AND sha256=p_sha FOR UPDATE;
 IF NOT FOUND OR v.state IS DISTINCT FROM p_expected THEN RETURN false; END IF;
 PERFORM 1 FROM private.fan_group_scoped_media_reservations r JOIN private.fan_group_scoped_members m ON m.group_id=r.group_id AND m.user_id=r.author_id
 JOIN public.profiles u ON u.id=r.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 JOIN private.fan_group_scoped_identity i ON i.id=r.group_id
 WHERE r.media_id=v.media_id AND r.submission_id=v.submission_id AND r.group_id=v.group_id AND r.author_id=v.author_id AND r.mime='video/mp4' AND r.byte_count=v.byte_count AND r.directory=v.directory
 AND ((v.directory='men' AND EXISTS(SELECT FROM public.teams z WHERE z.id=i.men_team_id AND z.active IS TRUE AND z.basketball_type='mens' AND z.source IS DISTINCT FROM 'womens_teams_mirror')) OR (v.directory='women' AND EXISTS(SELECT FROM public.womens_teams z WHERE z.id=i.women_team_id AND z.active IS TRUE)))
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests z WHERE z.user_id=v.author_id AND z.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions z WHERE z.submission_id=v.submission_id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=v.group_id AND z.target_id=v.submission_id AND z.source_kind='scoped' AND z.kind='post')
 FOR SHARE OF r,m,u;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE private.fan_group_scoped_video_attempts SET state=p_next,changed_at=clock_timestamp(),
 upload_id=CASE WHEN p_next='issued' THEN p_value ELSE upload_id END,
 asset_id=CASE WHEN p_next='moderation_creating' THEN p_value ELSE asset_id END,
 playback_id=CASE WHEN p_next='moderation_creating' THEN p_extra ELSE playback_id END,
 moderation_id=CASE WHEN p_next='moderation_submitted' THEN p_value ELSE moderation_id END
 WHERE media_id=v.media_id;
 RETURN true;
END $fn$;
-- Human review is not publication. Until a separate video review and playback
-- boundary is accepted, video posts cannot receive an approval.
CREATE FUNCTION private.fan_group_scoped_video_review_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF NEW.decision='approved_for_publication' AND EXISTS(SELECT FROM private.fan_group_scoped_media_reservations WHERE submission_id=NEW.submission_id AND mime='video/mp4') THEN
 RAISE EXCEPTION 'Video review and playback acceptance required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER scoped_video_review_guard BEFORE INSERT ON private.fan_group_scoped_submission_decisions FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_video_review_guard();
REVOKE ALL ON FUNCTION public.fan_group_scoped_submit_video(text,uuid,uuid,uuid,text,bigint,text),public.fan_group_scoped_video_advance(uuid,uuid,uuid,uuid,text,text,text,text,text),private.fan_group_scoped_video_review_guard() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.fan_group_scoped_video_work(p_media uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v private.fan_group_scoped_video_attempts%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT x.* INTO v FROM private.fan_group_scoped_video_attempts x
 JOIN private.fan_group_scoped_media_reservations r ON r.media_id=x.media_id AND r.submission_id=x.submission_id AND r.group_id=x.group_id AND r.author_id=x.author_id AND r.directory=x.directory AND r.mime='video/mp4' AND r.byte_count=x.byte_count
 JOIN private.fan_group_scoped_identity i ON i.id=x.group_id AND i.migration_state IN ('mapped','new')
 JOIN private.fan_group_scoped_members m ON m.group_id=x.group_id AND m.user_id=x.author_id
 JOIN public.profiles u ON u.id=x.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 WHERE x.media_id=p_media
 AND ((x.directory='men' AND EXISTS(SELECT FROM public.teams z WHERE z.id=i.men_team_id AND z.active IS TRUE AND z.basketball_type='mens' AND z.source IS DISTINCT FROM 'womens_teams_mirror'))
 OR (x.directory='women' AND EXISTS(SELECT FROM public.womens_teams z WHERE z.id=i.women_team_id AND z.active IS TRUE)))
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests z WHERE z.user_id=x.author_id AND z.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions z WHERE z.submission_id=x.submission_id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=x.group_id AND z.target_id=x.submission_id AND z.source_kind='scoped' AND z.kind='post');
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('mediaId',v.media_id,'submissionId',v.submission_id,'groupId',v.group_id,'authorId',v.author_id,'directory',v.directory,'byteCount',v.byte_count,'sha256',v.sha256,'state',v.state,'uploadId',v.upload_id,'assetId',v.asset_id,'playbackId',v.playback_id,'moderationId',v.moderation_id);
END $fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_video_work(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Private source upload ticket fence independent of Mux processing state.
ALTER TABLE private.fan_group_scoped_video_attempts ADD COLUMN source_ticket_state text NOT NULL DEFAULT 'unissued' CHECK(source_ticket_state IN ('unissued','issuing','issued')),
 ADD COLUMN source_ticket_started_at timestamptz,
 ADD CHECK((source_ticket_state='unissued')=(source_ticket_started_at IS NULL));
CREATE FUNCTION public.fan_group_scoped_video_source_proof(p_directory text,p_club uuid,p_group uuid,p_submission uuid,p_media uuid,p_sha text,p_state text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; a uuid:=auth.uid();
BEGIN
 IF p_state IS NULL OR p_state NOT IN ('unissued','issuing','issued') THEN RETURN false; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 RETURN EXISTS(SELECT FROM private.fan_group_scoped_video_attempts x
 JOIN private.fan_group_scoped_media_reservations r ON r.media_id=x.media_id AND r.submission_id=x.submission_id AND r.group_id=x.group_id AND r.author_id=x.author_id AND r.directory=x.directory AND r.byte_count=x.byte_count AND r.mime='video/mp4'
 WHERE x.group_id=g AND x.author_id=a AND x.directory=p_directory AND x.submission_id=p_submission AND x.media_id=p_media AND x.sha256=p_sha AND x.state='reserved' AND x.source_ticket_state=p_state
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions d WHERE d.submission_id=x.submission_id)
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z WHERE z.group_id=x.group_id AND z.target_id=x.submission_id AND z.source_kind='scoped' AND z.kind='post'));
END $fn$;
CREATE FUNCTION public.fan_group_scoped_video_source_ticket(p_media uuid,p_group uuid,p_author uuid,p_submission uuid,p_sha text,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('begin','issued') OR p_author IS NULL OR p_group IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_author::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=p_group FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 v:=public.fan_group_scoped_video_work(p_media);
 IF v IS NULL OR v->>'state'<>'reserved' OR (v->>'authorId')::uuid IS DISTINCT FROM p_author OR (v->>'groupId')::uuid IS DISTINCT FROM p_group OR (v->>'submissionId')::uuid IS DISTINCT FROM p_submission OR v->>'sha256' IS DISTINCT FROM p_sha THEN RETURN false; END IF;
 UPDATE private.fan_group_scoped_video_attempts SET source_ticket_state=CASE WHEN p_action='begin' THEN 'issuing' ELSE 'issued' END,
 source_ticket_started_at=CASE WHEN p_action='begin' THEN clock_timestamp() ELSE source_ticket_started_at END
 WHERE media_id=p_media AND group_id=p_group AND author_id=p_author AND submission_id=p_submission AND sha256=p_sha AND state='reserved'
 AND source_ticket_state=CASE WHEN p_action='begin' THEN 'unissued' ELSE 'issuing' END;
 RETURN FOUND;
END $fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_video_source_proof(text,uuid,uuid,uuid,uuid,text,text),public.fan_group_scoped_video_source_ticket(uuid,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.fan_group_scoped_video_source_ready(p_media uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 v:=public.fan_group_scoped_video_work(p_media);
 RETURN v IS NOT NULL AND v->>'state'='reserved' AND EXISTS(SELECT FROM private.fan_group_scoped_video_attempts WHERE media_id=p_media AND source_ticket_state='issued' AND state='reserved');
END $fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_video_source_ready(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.fan_group_scoped_discard_video(p_directory text,p_club uuid,p_group uuid,p_request uuid,p_caption text,p_bytes bigint,p_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); r jsonb; q uuid; g uuid;
BEGIN
 -- Reserve the same request if it did not arrive yet. A delayed retry
 -- then finds the tombstone instead of obtaining a new upload ticket.
 r:=public.fan_group_scoped_submit_video(p_directory,p_club,p_group,p_request,p_caption,p_bytes,p_sha);
 IF r->>'attemptState' IS DISTINCT FROM 'reserved' THEN RETURN false; END IF;
 q:=(r->>'submissionId')::uuid;
 g:=(r->>'groupId')::uuid;
 IF EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions d WHERE d.submission_id=q) THEN RETURN false; END IF;
 INSERT INTO private.fan_group_scoped_removals(group_id,kind,target_id,source_kind,removed_by)
 VALUES(g,'post',q,'scoped',a) ON CONFLICT(group_id,kind,target_id) DO NOTHING;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_discard_video(text,uuid,uuid,uuid,text,bigint,text) FROM PUBLIC,anon,authenticated,service_role;
