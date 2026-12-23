-- Review only: automatic cleanup of expired HoopStories media objects.
-- Not an automatic migration. Worker ships DISABLED; no live activation here.
--
-- Residue this contract owns (and nothing else):
--  * Video Stories that were published through the reviewed pipeline
--    (hoopcheck_story_inspection.publications): the quarantine source
--    object (public.hoop_story_video_jobs.object_path) and every processed
--    object under the job's own prefix
--    story-processed/<owner>/<job>/<fence>/(video.mp4|thumbnail.jpg),
--    including superseded transcode fences, which no row enumerates.
--  * Photo Stories (public.feed_posts post_kind='story', video_url IS NULL)
--    whose image_url is the exact private Story photo reference
--    hoopfeed-private-images/<author>/<uuid>.jpg with image_urls=[ref].
-- Eligibility starts only after the Story's own expires_at plus the
-- established deletion grace of 3 hours (the not_before precedent of
-- hoopfeed_media_withdrawal_journal_review_only.sql: physical deletion
-- never happens inside 3 hours of the reference lapsing; signed playback
-- URLs are capped at 60 seconds, so no live URL can outlive the grace).
-- Account erasure owns the media of any owner with an active deletion
-- request: such units are never claimed here (erasure_active), mirroring
-- the Feed withdrawal journal. The exact one-shot #1736 reservation is a
-- separate closed contract and is not referenced or reused.
-- Rows are never deleted by this contract: feed_posts, publications,
-- transcades and jobs rows remain as the audit trail; only Storage
-- objects are removed, through the worker's Storage API calls, and only
-- the exact objects a claim enumerated (id + version pinned at claim).
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF to_regclass('public.hoop_story_video_jobs') IS NULL
 OR to_regclass('hoopcheck_story_inspection.publications') IS NULL
 OR to_regclass('hoopcheck_story_inspection.transcodes') IS NULL
 OR to_regclass('public.feed_posts') IS NULL
 OR to_regclass('public.account_deletion_requests') IS NULL
 OR to_regclass('storage.objects') IS NULL
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopfeed-private-videos' AND public=false)
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopfeed-private-images' AND public=false)
 THEN RAISE EXCEPTION 'Expired Story media cleanup prerequisites missing'; END IF;
END $guard$;
CREATE SCHEMA hoopcheck_story_expiry_cleanup;
REVOKE ALL ON SCHEMA hoopcheck_story_expiry_cleanup FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_story_expiry_cleanup.config (
 singleton boolean PRIMARY KEY CHECK(singleton),
 worker_enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_story_expiry_cleanup.config VALUES(true,false);
CREATE TABLE hoopcheck_story_expiry_cleanup.objects (
 unit_key text PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('video','photo')),
 job_id uuid,
 post_id uuid,
 owner_id uuid NOT NULL,
 bucket_id text NOT NULL CHECK(bucket_id IN ('hoopfeed-private-videos','hoopfeed-private-images')),
 objects jsonb NOT NULL CHECK(jsonb_typeof(objects)='array'),
 story_expires_at timestamptz NOT NULL,
 not_before timestamptz NOT NULL CHECK(not_before>=story_expires_at+interval '3 hours'),
 state text NOT NULL CHECK(state IN ('claimed','issued','confirmed','held')),
 fence uuid, lease_until timestamptz,
 claimed_at timestamptz NOT NULL, issued_at timestamptz, confirmed_at timestamptz,
 receipt jsonb,
 CHECK((kind='video')=(job_id IS NOT NULL)),
 CHECK((state IN ('claimed','issued'))=(fence IS NOT NULL AND lease_until IS NOT NULL)),
 CHECK((fence IS NULL)=(lease_until IS NULL)),
 CHECK(state<>'issued' OR issued_at IS NOT NULL),
 CHECK((state='confirmed')=(confirmed_at IS NOT NULL AND receipt IS NOT NULL))
);
CREATE INDEX story_expiry_cleanup_claim_idx ON hoopcheck_story_expiry_cleanup.objects(state,lease_until);
ALTER TABLE hoopcheck_story_expiry_cleanup.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_expiry_cleanup.objects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_expiry_cleanup.config,hoopcheck_story_expiry_cleanup.objects FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_story_expiry_cleanup.require_service() RETURNS void
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF current_setting('request.jwt.claims',true)::jsonb->>'role' IS DISTINCT FROM 'service_role' THEN
  RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';
 END IF;
END $f$;
-- Account erasure owns an owner's media while a deletion request is live.
CREATE FUNCTION hoopcheck_story_expiry_cleanup.erasure_active(p_owner uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.user_id=p_owner AND r.status IN ('pending','processing','failed'))
$f$;
CREATE FUNCTION hoopcheck_story_expiry_cleanup.armed() RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_story_expiry_cleanup.config WHERE singleton AND worker_enabled)
$f$;
-- A reference is live if any row that is not itself an expired-past-grace
-- Story still names it. Expired Story rows naming their own media never
-- block their own cleanup; permanent posts, fan/team posts and unexpired
-- Stories always block.
CREATE FUNCTION hoopcheck_story_expiry_cleanup.live_reference(p_ref text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.feed_posts p WHERE (p.image_url=p_ref OR p.video_url=p_ref OR p.image_urls @> jsonb_build_array(p_ref))
   AND NOT (p.post_kind='story' AND p.expires_at IS NOT NULL AND p.expires_at+interval '3 hours'<=clock_timestamp()))
 OR EXISTS(SELECT FROM public.fan_feed_posts p WHERE p.image_url=p_ref OR p.video_url=p_ref)
 OR EXISTS(SELECT FROM public.team_fanfeed_posts p WHERE p.image_url=p_ref)
$f$;
-- Exact catalog state for a claimed object set in one bucket:
--  'absent'  — no catalog row exists for any claimed path;
--  'present' — every claimed path has exactly one clean catalog row, each
--              present row matches its pinned id + version, at least one
--              object is present (paths already absent are tolerated);
--  'unknown' — anything else (duplicates, id/version drift, archived,
--              delete-marker or versioned rows). Unknown never deletes.
CREATE FUNCTION hoopcheck_story_expiry_cleanup.catalog_state(p_bucket text,p_objects jsonb) RETURNS text
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE item jsonb; n integer; exact integer; present integer:=0;
BEGIN
 IF NOT EXISTS(SELECT FROM storage.buckets b WHERE b.id=p_bucket AND b.public IS FALSE AND b.versioning_status='DISABLED') THEN RETURN 'unknown'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_objects) LOOP
  SELECT count(*),count(*) FILTER(WHERE x.id=(item->>'object_id')::uuid AND x.version=item->>'version' AND x.archived_at IS NULL AND x.is_delete_marker IS FALSE AND x.is_versioned IS FALSE)
  INTO n,exact FROM storage.objects x WHERE x.bucket_id=p_bucket AND x.name=item->>'path';
  IF n>1 OR (n=1 AND exact<>1) THEN RETURN 'unknown'; END IF;
  present:=present+exact;
 END LOOP;
 IF present=0 THEN RETURN 'absent'; END IF;
 RETURN 'present';
END $f$;
-- Full scope re-verification for a journal row: grace lapsed, no live
-- reference to any claimed object, and no competing erasure. An 'issued'
-- row may still settle after an erasure starts (its single delete was
-- already dispatched; settling only records proven absence), mirroring
-- the Feed withdrawal journal's safe_scope.
CREATE FUNCTION hoopcheck_story_expiry_cleanup.scope_ok(o hoopcheck_story_expiry_cleanup.objects) RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE item jsonb;
BEGIN
 IF o.unit_key IS NULL OR o.not_before>clock_timestamp() THEN RETURN false; END IF;
 IF o.state<>'issued' AND hoopcheck_story_expiry_cleanup.erasure_active(o.owner_id) THEN RETURN false; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(o.objects) LOOP
  IF hoopcheck_story_expiry_cleanup.live_reference(o.bucket_id||'/'||(item->>'path')) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $f$;
-- Owner lookup kept separate so lock_row can take the shared account
-- erasure owner lock (seed 17001, as in the Feed withdrawal journal)
-- before the unit lock.
CREATE FUNCTION hoopcheck_story_expiry_cleanup.o_owner(p_unit_key text) RETURNS uuid
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT owner_id FROM hoopcheck_story_expiry_cleanup.objects WHERE unit_key=p_unit_key
$f$;
CREATE FUNCTION hoopcheck_story_expiry_cleanup.lock_row(p_unit_key text,p_fence uuid)
 RETURNS hoopcheck_story_expiry_cleanup.objects LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE o hoopcheck_story_expiry_cleanup.objects%ROWTYPE; owner uuid;
BEGIN
 IF p_unit_key IS NULL OR p_fence IS NULL THEN RETURN NULL; END IF;
 owner:=hoopcheck_story_expiry_cleanup.o_owner(p_unit_key);
 IF owner IS NULL THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(owner::text,17001));
 PERFORM pg_advisory_xact_lock(hashtextextended(p_unit_key,18931));
 SELECT * INTO o FROM hoopcheck_story_expiry_cleanup.objects x WHERE x.unit_key=p_unit_key AND x.fence=p_fence
  AND x.state IN ('claimed','issued') AND x.lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN o;
END $f$;
-- Enumerate the exact live objects of one expired published video job:
-- the pinned quarantine source plus every processed object under the
-- job's own fence grammar (current and superseded transcode fences).
-- Returns NULL when any candidate object is ambiguous (duplicate,
-- drifted pin, archived/delete-marker/versioned, or an object under the
-- prefix outside the exact grammar): the unit is skipped, never guessed.
CREATE FUNCTION hoopcheck_story_expiry_cleanup.video_objects(j public.hoop_story_video_jobs)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE src storage.objects%ROWTYPE; found integer; matched integer; result jsonb;
BEGIN
 SELECT count(*) INTO found FROM storage.objects x WHERE x.bucket_id='hoopfeed-private-videos' AND x.name=j.object_path;
 IF found>1 THEN RETURN NULL; END IF;
 IF found=1 THEN
  SELECT * INTO src FROM storage.objects x WHERE x.bucket_id='hoopfeed-private-videos' AND x.name=j.object_path;
  IF src.id IS DISTINCT FROM j.inspected_object OR src.version IS DISTINCT FROM j.inspected_version
   OR src.archived_at IS NOT NULL OR src.is_delete_marker OR src.is_versioned OR src.version IS NULL THEN RETURN NULL; END IF;
 END IF;
 SELECT count(*),count(*) FILTER(WHERE x.name ~ ('^story-processed/'||j.owner_id::text||'/'||j.id::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(video[.]mp4|thumbnail[.]jpg)$'))
 INTO found,matched FROM storage.objects x WHERE x.bucket_id='hoopfeed-private-videos'
  AND x.name LIKE 'story-processed/'||j.owner_id::text||'/'||j.id::text||'/%';
 IF found<>matched THEN RETURN NULL; END IF;
 IF EXISTS(SELECT FROM storage.objects x WHERE x.bucket_id='hoopfeed-private-videos'
   AND x.name LIKE 'story-processed/'||j.owner_id::text||'/'||j.id::text||'/%'
   AND (x.archived_at IS NOT NULL OR x.is_delete_marker OR x.is_versioned OR x.version IS NULL)) THEN RETURN NULL; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('path',x.name,'object_id',x.id,'version',x.version) ORDER BY x.name),'[]'::jsonb)
 INTO result FROM storage.objects x WHERE x.bucket_id='hoopfeed-private-videos'
  AND (x.name=j.object_path OR x.name LIKE 'story-processed/'||j.owner_id::text||'/'||j.id::text||'/%');
 RETURN result;
END $f$;
CREATE FUNCTION hoopcheck_story_expiry_cleanup.photo_object(f public.feed_posts)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE path text; n integer; exact integer;
BEGIN
 path:=substring(f.image_url from length('hoopfeed-private-images/')+1);
 SELECT count(*),count(*) FILTER(WHERE x.archived_at IS NULL AND x.is_delete_marker IS FALSE AND x.is_versioned IS FALSE AND x.version IS NOT NULL)
 INTO n,exact FROM storage.objects x WHERE x.bucket_id='hoopfeed-private-images' AND x.name=path;
 IF n>1 OR (n=1 AND exact<>1) THEN RETURN NULL; END IF;
 IF n=0 THEN RETURN '[]'::jsonb; END IF;
 RETURN (SELECT jsonb_build_array(jsonb_build_object('path',x.name,'object_id',x.id,'version',x.version))
  FROM storage.objects x WHERE x.bucket_id='hoopfeed-private-images' AND x.name=path);
END $f$;
CREATE FUNCTION hoopcheck_story_expiry_cleanup.payload(o hoopcheck_story_expiry_cleanup.objects)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT jsonb_build_object('unitKey',o.unit_key,'kind',o.kind,'jobId',o.job_id,'postId',o.post_id,'ownerId',o.owner_id,
  'bucket',o.bucket_id,'objects',o.objects,'fence',o.fence,'state',o.state,
  'storyExpiresAt',o.story_expires_at,'notBefore',o.not_before)
$f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_story_expiry_cleanup FROM PUBLIC,anon,authenticated,service_role;

-- Claim one expired Story unit. Order: re-verify and re-present an
-- expired-lease journal row first (an 'issued' row is only ever settled
-- against proven absence, never re-deleted), then the oldest newly
-- eligible publication, then the oldest newly eligible photo Story.
CREATE FUNCTION public.expired_story_media_cleanup_claim() RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE o hoopcheck_story_expiry_cleanup.objects%ROWTYPE; fresh uuid; objs jsonb;
 p hoopcheck_story_inspection.publications%ROWTYPE; j public.hoop_story_video_jobs%ROWTYPE;
 f public.feed_posts%ROWTYPE; unit text;
BEGIN
 PERFORM hoopcheck_story_expiry_cleanup.require_service();
 IF NOT hoopcheck_story_expiry_cleanup.armed() THEN RETURN jsonb_build_object('state','disabled'); END IF;
 FOR o IN SELECT * FROM hoopcheck_story_expiry_cleanup.objects x
   WHERE x.state IN ('claimed','issued') AND x.lease_until<=clock_timestamp()
   ORDER BY x.story_expires_at,x.unit_key LIMIT 16 LOOP
  IF NOT pg_try_advisory_xact_lock(hashtextextended(o.owner_id::text,17001)) THEN CONTINUE; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended(o.unit_key,18931)) THEN CONTINUE; END IF;
  SELECT * INTO o FROM hoopcheck_story_expiry_cleanup.objects x WHERE x.unit_key=o.unit_key
   AND x.state IN ('claimed','issued') AND x.lease_until<=clock_timestamp() FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN CONTINUE; END IF;
  IF NOT hoopcheck_story_expiry_cleanup.scope_ok(o) THEN
   UPDATE hoopcheck_story_expiry_cleanup.objects SET state='held',fence=NULL,lease_until=NULL WHERE unit_key=o.unit_key;
   CONTINUE;
  END IF;
  fresh:=gen_random_uuid();
  UPDATE hoopcheck_story_expiry_cleanup.objects x SET fence=fresh,lease_until=clock_timestamp()+interval '5 minutes'
   WHERE x.unit_key=o.unit_key RETURNING * INTO o;
  RETURN hoopcheck_story_expiry_cleanup.payload(o);
 END LOOP;
 -- New video units: published through the reviewed pipeline, expired
 -- past the grace, never journaled, no competing erasure.
 FOR p IN SELECT * FROM hoopcheck_story_inspection.publications x
   WHERE x.expires_at+interval '3 hours'<=clock_timestamp()
   AND NOT EXISTS(SELECT FROM hoopcheck_story_expiry_cleanup.objects c WHERE c.unit_key='video:'||x.job_id::text)
   ORDER BY x.expires_at,x.job_id LIMIT 16 LOOP
  SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p.job_id;
  IF NOT FOUND OR hoopcheck_story_expiry_cleanup.erasure_active(j.owner_id) THEN CONTINUE; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended(j.owner_id::text,17001)) THEN CONTINUE; END IF;
  unit:='video:'||j.id::text;
  IF NOT pg_try_advisory_xact_lock(hashtextextended(unit,18931)) THEN CONTINUE; END IF;
  IF EXISTS(SELECT FROM hoopcheck_story_expiry_cleanup.objects c WHERE c.unit_key=unit) THEN CONTINUE; END IF;
  objs:=hoopcheck_story_expiry_cleanup.video_objects(j);
  IF objs IS NULL THEN CONTINUE; END IF;
  fresh:=gen_random_uuid();
  INSERT INTO hoopcheck_story_expiry_cleanup.objects(unit_key,kind,job_id,post_id,owner_id,bucket_id,objects,story_expires_at,not_before,state,fence,lease_until,claimed_at)
  VALUES(unit,'video',j.id,p.post_id,j.owner_id,'hoopfeed-private-videos',objs,p.expires_at,p.expires_at+interval '3 hours','claimed',fresh,clock_timestamp()+interval '5 minutes',clock_timestamp())
  RETURNING * INTO o;
  IF NOT hoopcheck_story_expiry_cleanup.scope_ok(o) THEN
   UPDATE hoopcheck_story_expiry_cleanup.objects SET state='held',fence=NULL,lease_until=NULL WHERE unit_key=unit;
   CONTINUE;
  END IF;
  RETURN hoopcheck_story_expiry_cleanup.payload(o);
 END LOOP;
 -- New photo units: expired Story rows whose exact private photo object
 -- is referenced by nothing live. The shared images bucket also holds
 -- permanent feed photos under the same path grammar, so selection is
 -- strictly reference-driven from the expired Story row itself.
 FOR f IN SELECT * FROM public.feed_posts x
   WHERE x.post_kind='story' AND x.video_url IS NULL AND x.shared_post_id IS NULL
   AND x.expires_at IS NOT NULL AND x.expires_at+interval '3 hours'<=clock_timestamp()
   AND x.image_url ~* ('^hoopfeed-private-images/'||x.author_id::text||'/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$')
   AND x.image_urls=jsonb_build_array(x.image_url)
   AND NOT EXISTS(SELECT FROM hoopcheck_story_expiry_cleanup.objects c WHERE c.unit_key='photo:'||x.id::text)
   ORDER BY x.expires_at,x.id LIMIT 16 LOOP
  IF hoopcheck_story_expiry_cleanup.erasure_active(f.author_id) THEN CONTINUE; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended(f.author_id::text,17001)) THEN CONTINUE; END IF;
  unit:='photo:'||f.id::text;
  IF NOT pg_try_advisory_xact_lock(hashtextextended(unit,18931)) THEN CONTINUE; END IF;
  IF EXISTS(SELECT FROM hoopcheck_story_expiry_cleanup.objects c WHERE c.unit_key=unit) THEN CONTINUE; END IF;
  objs:=hoopcheck_story_expiry_cleanup.photo_object(f);
  IF objs IS NULL THEN CONTINUE; END IF;
  fresh:=gen_random_uuid();
  INSERT INTO hoopcheck_story_expiry_cleanup.objects(unit_key,kind,job_id,post_id,owner_id,bucket_id,objects,story_expires_at,not_before,state,fence,lease_until,claimed_at)
  VALUES(unit,'photo',NULL,f.id,f.author_id,'hoopfeed-private-images',objs,f.expires_at,f.expires_at+interval '3 hours','claimed',fresh,clock_timestamp()+interval '5 minutes',clock_timestamp())
  RETURNING * INTO o;
  IF NOT hoopcheck_story_expiry_cleanup.scope_ok(o) THEN
   UPDATE hoopcheck_story_expiry_cleanup.objects SET state='held',fence=NULL,lease_until=NULL WHERE unit_key=unit;
   CONTINUE;
  END IF;
  RETURN hoopcheck_story_expiry_cleanup.payload(o);
 END LOOP;
 RETURN jsonb_build_object('state','idle');
END $f$;
CREATE FUNCTION public.expired_story_media_cleanup_check(p_unit_key text,p_fence uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE o hoopcheck_story_expiry_cleanup.objects%ROWTYPE;
BEGIN
 PERFORM hoopcheck_story_expiry_cleanup.require_service();
 IF NOT hoopcheck_story_expiry_cleanup.armed() THEN RETURN jsonb_build_object('ok',false,'catalogState','unknown'); END IF;
 o:=hoopcheck_story_expiry_cleanup.lock_row(p_unit_key,p_fence);
 IF NOT hoopcheck_story_expiry_cleanup.scope_ok(o) THEN RETURN jsonb_build_object('ok',false,'catalogState','unknown'); END IF;
 RETURN jsonb_build_object('ok',true,'catalogState',hoopcheck_story_expiry_cleanup.catalog_state(o.bucket_id,o.objects));
END $f$;
CREATE FUNCTION public.expired_story_media_cleanup_issue(p_unit_key text,p_fence uuid) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE o hoopcheck_story_expiry_cleanup.objects%ROWTYPE;
BEGIN
 PERFORM hoopcheck_story_expiry_cleanup.require_service();
 IF NOT hoopcheck_story_expiry_cleanup.armed() THEN RETURN false; END IF;
 o:=hoopcheck_story_expiry_cleanup.lock_row(p_unit_key,p_fence);
 IF NOT hoopcheck_story_expiry_cleanup.scope_ok(o) OR o.state IS DISTINCT FROM 'claimed'
    OR hoopcheck_story_expiry_cleanup.catalog_state(o.bucket_id,o.objects) IS DISTINCT FROM 'present' THEN RETURN false; END IF;
 UPDATE hoopcheck_story_expiry_cleanup.objects SET state='issued',issued_at=clock_timestamp(),lease_until=clock_timestamp()+interval '5 minutes'
  WHERE unit_key=o.unit_key AND fence=p_fence AND state='claimed';
 RETURN FOUND;
END $f$;
-- Settle only against independently proven absence: the database itself
-- insists the exact claimed catalog set is absent, and the worker's
-- absence receipt is stored verbatim on the journal row.
CREATE FUNCTION public.expired_story_media_cleanup_settle(p_unit_key text,p_fence uuid,p_receipt jsonb) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE o hoopcheck_story_expiry_cleanup.objects%ROWTYPE;
BEGIN
 PERFORM hoopcheck_story_expiry_cleanup.require_service();
 IF NOT hoopcheck_story_expiry_cleanup.armed() THEN RETURN false; END IF;
 IF p_receipt IS NULL OR jsonb_typeof(p_receipt)<>'object' OR p_receipt->>'receipt' IS DISTINCT FROM 'media_verified'
    OR p_receipt->>'unit_key' IS DISTINCT FROM p_unit_key THEN RETURN false; END IF;
 o:=hoopcheck_story_expiry_cleanup.lock_row(p_unit_key,p_fence);
 IF NOT hoopcheck_story_expiry_cleanup.scope_ok(o)
    OR hoopcheck_story_expiry_cleanup.catalog_state(o.bucket_id,o.objects) IS DISTINCT FROM 'absent' THEN RETURN false; END IF;
 UPDATE hoopcheck_story_expiry_cleanup.objects SET state='confirmed',confirmed_at=clock_timestamp(),fence=NULL,lease_until=NULL,receipt=p_receipt
  WHERE unit_key=o.unit_key AND fence=p_fence AND state IN ('claimed','issued');
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION public.expired_story_media_cleanup_claim(),public.expired_story_media_cleanup_check(text,uuid),public.expired_story_media_cleanup_issue(text,uuid),public.expired_story_media_cleanup_settle(text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.expired_story_media_cleanup_claim(),public.expired_story_media_cleanup_check(text,uuid),public.expired_story_media_cleanup_issue(text,uuid),public.expired_story_media_cleanup_settle(text,uuid,jsonb) TO service_role;
COMMIT;
