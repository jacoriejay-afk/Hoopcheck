-- Rollback-only atomic caption + photo reservation and one-shot worker proof.
-- No grants, publication enablement, or actual storage writes.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_media_reservations') IS NULL
 THEN RAISE EXCEPTION 'Only isolated photo attempt rehearsal permitted'; END IF;
END $guard$;
-- Keep the minimal attempt record even when the content or account is erased.
-- A separate reviewed cleanup worker must reconcile uncertain storage writes
-- and physically verify absence before removing this record.
CREATE TABLE private.fan_group_scoped_photo_attempts(
 media_id uuid PRIMARY KEY,submission_id uuid NOT NULL UNIQUE,group_id uuid NOT NULL,author_id uuid NOT NULL,
 directory text NOT NULL CHECK(directory IN ('men','women')),
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')),
 byte_count bigint NOT NULL CHECK(byte_count BETWEEN 12 AND 4194304),
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','staging','staged_verified')),
 started_at timestamptz,staged_at timestamptz,
 CHECK((state='reserved')=(started_at IS NULL)),
 CHECK((state='staged_verified')=(staged_at IS NOT NULL))
);
ALTER TABLE private.fan_group_scoped_photo_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_photo_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_photo_attempts FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX fan_group_scoped_photo_attempts_author_idx ON private.fan_group_scoped_photo_attempts(author_id);
CREATE FUNCTION public.fan_group_scoped_submit_photo(p_directory text,p_club uuid,p_group uuid,p_request uuid,p_caption text,p_mime text,p_bytes bigint,p_sha text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); g uuid; old_id uuid; sub jsonb; res jsonb; q uuid; m uuid; proof private.fan_group_scoped_photo_attempts%ROWTYPE;
BEGIN
 IF p_mime IS NULL OR p_mime NOT IN ('image/jpeg','image/png','image/webp') OR p_bytes IS NULL OR p_bytes NOT BETWEEN 12 AND 4194304
 OR p_sha IS NULL OR p_sha !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid photo' USING ERRCODE='22023'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=g FOR UPDATE;
 IF NOT FOUND OR private.fan_group_scoped_history_group(p_directory,p_club,p_group) IS DISTINCT FROM g THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT id INTO old_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND author_id=a AND request_id=p_request;
 IF old_id IS NOT NULL AND NOT EXISTS(SELECT FROM private.fan_group_scoped_photo_attempts WHERE submission_id=old_id AND group_id=g AND author_id=a)
 THEN RAISE EXCEPTION 'Request already used' USING ERRCODE='22023'; END IF;
 sub:=private.fan_group_scoped_submit_text(p_directory,p_club,g,'post',NULL,p_request,p_caption);
 q:=(sub->>'submissionId')::uuid;
 res:=private.fan_group_scoped_reserve_media(p_directory,p_club,g,q,p_mime,p_bytes);
 m:=(res->>'mediaId')::uuid;
 INSERT INTO private.fan_group_scoped_photo_attempts(media_id,submission_id,group_id,author_id,directory,mime,byte_count,sha256)
 VALUES(m,q,g,a,p_directory,p_mime,p_bytes,p_sha) ON CONFLICT(media_id) DO NOTHING;
 SELECT * INTO STRICT proof FROM private.fan_group_scoped_photo_attempts WHERE media_id=m;
 IF proof.submission_id IS DISTINCT FROM q OR proof.group_id IS DISTINCT FROM g OR proof.author_id IS DISTINCT FROM a
 OR proof.directory IS DISTINCT FROM p_directory OR proof.mime IS DISTINCT FROM p_mime OR proof.byte_count IS DISTINCT FROM p_bytes OR proof.sha256 IS DISTINCT FROM p_sha
 THEN RAISE EXCEPTION 'Photo request conflict' USING ERRCODE='22023'; END IF;
 RETURN res||jsonb_build_object('requestId',p_request,'mime',p_mime,'byteCount',p_bytes,'sha256',p_sha,'attemptState',proof.state);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_assert_photo_upload(p_directory text,p_club uuid,p_group uuid,p_submission uuid,p_media uuid,p_sha text,p_state text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; a uuid:=auth.uid();
BEGIN
 IF p_state IS NULL OR p_state NOT IN ('reserved','staging') THEN RETURN false; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 RETURN EXISTS(SELECT FROM private.fan_group_scoped_photo_attempts x
 JOIN private.fan_group_scoped_media_reservations r ON r.media_id=x.media_id AND r.submission_id=x.submission_id AND r.group_id=x.group_id AND r.author_id=x.author_id AND r.mime=x.mime AND r.byte_count=x.byte_count AND r.directory=x.directory
 WHERE x.group_id=g AND x.author_id=a AND x.submission_id=p_submission AND x.media_id=p_media AND x.sha256=p_sha AND x.state=p_state
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions d WHERE d.submission_id=x.submission_id));
END $fn$;
-- Only a future separately granted, trusted server worker can consume or
-- acknowledge an attempt. The worker cannot assign a new object path/digest.
CREATE FUNCTION public.fan_group_scoped_photo_worker(p_media uuid,p_group uuid,p_author uuid,p_submission uuid,p_sha text,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE x private.fan_group_scoped_photo_attempts%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_action IS NULL OR p_action NOT IN ('begin','assert','staged')
 OR p_media IS NULL OR p_group IS NULL OR p_author IS NULL OR p_submission IS NULL OR p_sha IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_author::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=p_group AND migration_state IN ('mapped','new') FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO x FROM private.fan_group_scoped_photo_attempts WHERE media_id=p_media AND group_id=p_group AND author_id=p_author AND submission_id=p_submission AND sha256=p_sha FOR UPDATE;
 IF NOT FOUND OR x.state<>(CASE WHEN p_action='begin' THEN 'reserved' ELSE 'staging' END) THEN RETURN false; END IF;
 PERFORM 1 FROM private.fan_group_scoped_media_reservations r JOIN private.fan_group_scoped_members m ON m.group_id=r.group_id AND m.user_id=r.author_id
 JOIN public.profiles u ON u.id=r.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 JOIN private.fan_group_scoped_identity i ON i.id=r.group_id
 WHERE r.media_id=x.media_id AND r.submission_id=x.submission_id AND r.group_id=x.group_id AND r.author_id=x.author_id AND r.mime=x.mime AND r.byte_count=x.byte_count AND r.directory=x.directory
 AND ((x.directory='men' AND i.men_team_id IS NOT NULL AND EXISTS(SELECT FROM public.teams t WHERE t.id=i.men_team_id AND t.active IS TRUE AND t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror'))
 OR (x.directory='women' AND i.women_team_id IS NOT NULL AND EXISTS(SELECT FROM public.womens_teams t WHERE t.id=i.women_team_id AND t.active IS TRUE)))
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=x.author_id AND d.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions d WHERE d.submission_id=x.submission_id)
 FOR SHARE OF r,m,u;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_action='begin' THEN UPDATE private.fan_group_scoped_photo_attempts SET state='staging',started_at=clock_timestamp() WHERE media_id=x.media_id;
 ELSIF p_action='staged' THEN UPDATE private.fan_group_scoped_photo_attempts SET state='staged_verified',staged_at=clock_timestamp() WHERE media_id=x.media_id; END IF;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_submit_photo(text,uuid,uuid,uuid,text,text,bigint,text),public.fan_group_scoped_assert_photo_upload(text,uuid,uuid,uuid,uuid,text,text),public.fan_group_scoped_photo_worker(uuid,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
