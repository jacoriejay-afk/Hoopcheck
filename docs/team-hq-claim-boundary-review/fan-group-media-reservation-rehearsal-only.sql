-- Rollback-only provider-independent group media lifecycle. No application grants.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_reply_intents') IS NULL
 THEN RAISE EXCEPTION 'Only isolated media reservation rehearsal permitted'; END IF;
END $guard$;
ALTER TABLE private.fan_group_scoped_submissions ADD UNIQUE(id,group_id,kind,author_id);
CREATE TABLE private.fan_group_scoped_media_reservations(
 submission_id uuid PRIMARY KEY, group_id uuid NOT NULL, author_id uuid NOT NULL,
 content_kind text GENERATED ALWAYS AS ('post'::text) STORED,
 media_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp','video/mp4')),
 byte_count bigint NOT NULL CHECK(byte_count>0 AND byte_count<=CASE WHEN mime='video/mp4' THEN 52428800 ELSE 4194304 END),
 directory text NOT NULL CHECK(directory IN ('men','women')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(submission_id,group_id,content_kind,author_id) REFERENCES private.fan_group_scoped_submissions(id,group_id,kind,author_id) ON DELETE CASCADE
);
CREATE INDEX fan_group_scoped_media_reservation_actor_idx ON private.fan_group_scoped_media_reservations(author_id,created_at);
-- A durable cleanup locator is not proof of provider object deletion.
CREATE TABLE private.fan_group_scoped_media_cleanup(
 media_id uuid PRIMARY KEY, directory text NOT NULL CHECK(directory IN ('men','women')),
 group_id uuid NOT NULL, author_id uuid NOT NULL, submission_id uuid NOT NULL, mime text NOT NULL,
 queued_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX fan_group_scoped_media_cleanup_author_idx ON private.fan_group_scoped_media_cleanup(author_id);
CREATE FUNCTION private.fan_group_scoped_media_cleanup_enqueue()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 INSERT INTO private.fan_group_scoped_media_cleanup(media_id,directory,group_id,author_id,submission_id,mime)
 VALUES(OLD.media_id,OLD.directory,OLD.group_id,OLD.author_id,OLD.submission_id,OLD.mime) ON CONFLICT(media_id) DO NOTHING;
 RETURN OLD;
END $fn$;
CREATE TRIGGER scoped_media_cleanup_enqueue AFTER DELETE ON private.fan_group_scoped_media_reservations FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_media_cleanup_enqueue();
CREATE FUNCTION private.fan_group_scoped_reserve_media(p_directory text,p_club uuid,p_group uuid,p_submission uuid,p_mime text,p_bytes bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); g uuid; r private.fan_group_scoped_media_reservations%ROWTYPE;
BEGIN
 IF p_submission IS NULL OR p_mime IS NULL OR p_mime NOT IN ('image/jpeg','image/png','image/webp','video/mp4') OR p_bytes IS NULL OR p_bytes<1 OR p_bytes>(CASE WHEN p_mime='video/mp4' THEN 52428800 ELSE 4194304 END)
 THEN RAISE EXCEPTION 'Invalid media' USING ERRCODE='22023'; END IF;
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,17001));
 PERFORM 1 FROM private.fan_group_scoped_identity WHERE id=g FOR UPDATE;
 IF NOT FOUND OR private.fan_group_scoped_history_group(p_directory,p_club,p_group) IS DISTINCT FROM g THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM private.fan_group_scoped_submissions WHERE id=p_submission AND group_id=g AND author_id=a AND kind='post' FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions WHERE submission_id=p_submission) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM private.fan_group_scoped_media_reservations WHERE submission_id=p_submission;
 IF FOUND THEN
  IF r.mime IS DISTINCT FROM p_mime OR r.byte_count IS DISTINCT FROM p_bytes OR r.directory IS DISTINCT FROM p_directory THEN RAISE EXCEPTION 'Media request conflict' USING ERRCODE='22023'; END IF;
 ELSE
  IF (SELECT count(*) FROM private.fan_group_scoped_media_reservations WHERE author_id=a AND created_at>=clock_timestamp()-interval '1 hour')>=4 THEN RAISE EXCEPTION 'Media limit reached' USING ERRCODE='54000'; END IF;
  INSERT INTO private.fan_group_scoped_media_reservations(submission_id,group_id,author_id,mime,byte_count,directory)
  VALUES(p_submission,g,a,p_mime,p_bytes,p_directory) RETURNING * INTO r;
 END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',a,'submissionId',p_submission,'mediaId',r.media_id,'status','reserved');
END $fn$;
-- Until actual storage, media moderation and playback are accepted, every
-- reserved-media post fails closed at the publication boundary.
CREATE FUNCTION private.fan_group_scoped_media_publication_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF EXISTS(SELECT FROM private.fan_group_scoped_media_reservations WHERE submission_id=NEW.submission_id) THEN
  RAISE EXCEPTION 'Media provider and moderation acceptance required' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER scoped_media_publication_guard BEFORE INSERT ON private.fan_group_scoped_publications FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_media_publication_guard();
DO $acl$ DECLARE rel text; BEGIN
 FOREACH rel IN ARRAY ARRAY['fan_group_scoped_media_reservations','fan_group_scoped_media_cleanup'] LOOP
 EXECUTE format('ALTER TABLE private.%I ENABLE ROW LEVEL SECURITY',rel);
 EXECUTE format('ALTER TABLE private.%I FORCE ROW LEVEL SECURITY',rel);
 EXECUTE format('REVOKE ALL ON private.%I FROM PUBLIC,anon,authenticated,service_role',rel);
 END LOOP;
END $acl$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_reserve_media(text,uuid,uuid,uuid,text,bigint),private.fan_group_scoped_media_cleanup_enqueue(),private.fan_group_scoped_media_publication_guard() FROM PUBLIC,anon,authenticated,service_role;
