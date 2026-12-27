-- REVIEW ONLY successor to #1699 exact journal. Dark schema/functions only.
-- All five exact CREATE TRIGGER statements are intentionally deferred to separately reviewed trigger registration. No DDL apply or active write-path change is authorized.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
SET LOCAL search_path='';
LOCK TABLE public.feed_posts,public.fan_feed_posts,public.team_fanfeed_posts,storage.objects,storage.buckets IN SHARE MODE NOWAIT;
DO $pre$ BEGIN
 IF current_user<>'postgres' OR to_regnamespace('hoopcheck_feed_media_cleanup') IS NOT NULL
 OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'hoopfeed_media_cleanup_%')
 OR EXISTS(SELECT FROM pg_trigger t WHERE t.tgname IN('feed_media_guard_storage_write','feed_media_capture_deleted','feed_media_guard_attachment','fan_feed_media_guard_attachment','team_fanfeed_media_guard_attachment'))
 OR (SELECT count(*) FROM pg_class c WHERE c.oid IN('storage.objects'::regclass,'storage.buckets'::regclass,'public.feed_posts'::regclass,'public.fan_feed_posts'::regclass,'public.team_fanfeed_posts'::regclass) AND c.relkind='r' AND c.relrowsecurity AND has_table_privilege(current_user,c.oid,'TRIGGER'))<>5
 OR (SELECT count(*) FROM storage.buckets WHERE id IN('hoopfeed-private-images','hoopfeed-private-videos') AND public IS FALSE AND versioning_status='DISABLED')<>2
 THEN RAISE EXCEPTION 'Exact fresh dark Feed journal baseline unavailable';END IF;
END $pre$;

CREATE SCHEMA hoopcheck_feed_media_cleanup;
REVOKE ALL ON SCHEMA hoopcheck_feed_media_cleanup FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_feed_media_cleanup.config (
 singleton boolean PRIMARY KEY CHECK(singleton),
 capture_enabled boolean NOT NULL DEFAULT false,
 worker_enabled boolean NOT NULL DEFAULT false,
 CHECK(NOT worker_enabled OR capture_enabled)
);
INSERT INTO hoopcheck_feed_media_cleanup.config VALUES(true,false,false);
CREATE TABLE hoopcheck_feed_media_cleanup.objects (
 reference text PRIMARY KEY,
 post_id uuid,
 source text NOT NULL DEFAULT 'withdrawal' CHECK(source IN ('withdrawal','draft')),
 owner_id uuid NOT NULL,
 bucket_id text NOT NULL CHECK(bucket_id IN ('hoopfeed-private-images','hoopfeed-private-videos')),
 object_path text NOT NULL,
 object_id uuid,
 object_version text,
 captured_at timestamptz NOT NULL,
 not_before timestamptz NOT NULL CHECK(not_before>=captured_at+interval '3 hours'),
 state text NOT NULL CHECK(state IN ('captured','held','claimed','issued','confirmed')),
 fence uuid, lease_until timestamptz, last_claim_at timestamptz, issued_at timestamptz, confirmed_at timestamptz,
 CHECK(reference=bucket_id||'/'||object_path),
 CHECK((source='withdrawal')=(post_id IS NOT NULL)),
 CHECK(state='held' OR (object_id IS NOT NULL AND object_version IS NOT NULL AND length(object_version)>0)),
 CHECK((state IN ('claimed','issued'))=(fence IS NOT NULL AND lease_until IS NOT NULL)),
 CHECK((fence IS NULL)=(lease_until IS NULL)),
 CHECK(state NOT IN ('captured','held','claimed') OR issued_at IS NULL),
 CHECK(state<>'issued' OR issued_at IS NOT NULL),
 CHECK((state='confirmed')=(confirmed_at IS NOT NULL))
);
CREATE INDEX feed_media_cleanup_owner_idx ON hoopcheck_feed_media_cleanup.objects(owner_id);
CREATE INDEX feed_media_cleanup_claim_idx ON hoopcheck_feed_media_cleanup.objects(state,not_before,last_claim_at);
ALTER TABLE hoopcheck_feed_media_cleanup.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_feed_media_cleanup.objects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_feed_media_cleanup.config,hoopcheck_feed_media_cleanup.objects FROM PUBLIC,anon,authenticated,service_role;

-- All attachment strings, but do not coerce non-string JSON elements into paths.
CREATE FUNCTION hoopcheck_feed_media_cleanup.references_of(row_data jsonb)
 RETURNS TABLE(reference text) LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT DISTINCT r FROM (
   SELECT row_data->>'image_url' AS r WHERE jsonb_typeof(row_data->'image_url')='string'
   UNION ALL
   SELECT row_data->>'video_url' WHERE jsonb_typeof(row_data->'video_url')='string'
   UNION ALL
   SELECT x#>>'{}' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(row_data->'image_urls')='array' THEN row_data->'image_urls' ELSE '[]'::jsonb END) AS item(x)
   WHERE jsonb_typeof(x)='string'
 ) AS refs WHERE r IS NOT NULL AND length(r) BETWEEN 1 AND 240
$f$;

CREATE FUNCTION hoopcheck_feed_media_cleanup.ordinary_owned_ref(p_ref text,p_owner uuid)
 RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT p_owner IS NOT NULL AND (
  p_ref ~ ('^hoopfeed-private-images/'||p_owner::text||'/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$')
  OR p_ref ~ ('^hoopfeed-private-videos/'||p_owner::text||'/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|webm|mov)$')
 )
$f$;

CREATE FUNCTION hoopcheck_feed_media_cleanup.capture_deleted()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE ref text; b text; p text; obj uuid; ver text; captured timestamptz:=clock_timestamp();
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.config WHERE singleton AND capture_enabled)
   OR OLD.shared_post_id IS NOT NULL OR OLD.author_id IS NULL OR OLD.post_kind IS NULL
   OR OLD.post_kind NOT IN ('discussion','news') THEN RETURN OLD; END IF;
 -- Match account-erasure request ordering before taking any object lock.
 PERFORM pg_advisory_xact_lock(hashtextextended(OLD.author_id::text,17001));
 FOR ref IN SELECT reference FROM hoopcheck_feed_media_cleanup.references_of(to_jsonb(OLD))
     WHERE hoopcheck_feed_media_cleanup.ordinary_owned_ref(reference,OLD.author_id) ORDER BY reference
 LOOP
   PERFORM pg_advisory_xact_lock(hashtextextended(ref,18892));
   b:=split_part(ref,'/',1); p:=substring(ref from length(b)+2);
   obj:=NULL; ver:=NULL;
   -- Read exact provider metadata only. Disabled versioning and one current object required.
   SELECT o.id,o.version INTO obj,ver FROM storage.objects o
     JOIN storage.buckets s ON s.id=o.bucket_id
     WHERE o.bucket_id=b AND o.name=p AND s.public IS FALSE AND s.versioning_status='DISABLED'
       AND o.archived_at IS NULL AND o.is_delete_marker IS FALSE AND o.is_versioned IS FALSE
       AND o.version IS NOT NULL AND length(o.version)>0
       AND (SELECT count(*) FROM storage.objects x WHERE x.bucket_id=b AND x.name=p)=1;
   INSERT INTO hoopcheck_feed_media_cleanup.objects(reference,post_id,owner_id,bucket_id,object_path,object_id,object_version,captured_at,not_before,state)
   VALUES(ref,OLD.id,OLD.author_id,b,p,obj,ver,captured,captured+interval '3 hours',CASE WHEN obj IS NULL THEN 'held' ELSE 'captured' END)
   ON CONFLICT(reference) DO NOTHING;
 END LOOP;
 RETURN OLD;
END $f$;

-- Prevent a new reference to a journaled path, including copied/reshared refs.
-- Existing refs and harmless metadata-only updates remain valid. No access is granted.
-- An eventual worker MUST lock the same ref and prove references are absent.
CREATE FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE ref text; old_row jsonb:='{}'::jsonb;
BEGIN
 IF TG_OP='UPDATE' THEN old_row:=to_jsonb(OLD); END IF;
 FOR ref IN SELECT n.reference FROM hoopcheck_feed_media_cleanup.references_of(to_jsonb(NEW)) n
   WHERE n.reference ~ '^hoopfeed-private-(images|videos)/[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]+$'
   AND NOT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.references_of(old_row) o WHERE o.reference=n.reference)
   ORDER BY n.reference
 LOOP
   -- This lock is acquired even when capture is disabled: a concurrent enable or withdrawal cannot be bypassed.
   PERFORM pg_advisory_xact_lock(hashtextextended(ref,18892));
   IF EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects WHERE reference=ref) THEN
     RAISE EXCEPTION 'Withdrawn attachment cannot be republished' USING ERRCODE='42501';
   END IF;
 END LOOP;
 RETURN NEW;
END $f$;

CREATE FUNCTION hoopcheck_feed_media_cleanup.referenced(p_ref text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.feed_posts p WHERE p.image_url=p_ref OR p.video_url=p_ref OR p.image_urls @> jsonb_build_array(p_ref))
 OR EXISTS(SELECT FROM public.fan_feed_posts p WHERE p.image_url=p_ref OR p.video_url=p_ref)
 OR EXISTS(SELECT FROM public.team_fanfeed_posts p WHERE p.image_url=p_ref)
$f$;

-- Service-only durable broker. A provider adapter must independently prove the
-- same exact ordinary nonversioned object before the single issued request.
CREATE FUNCTION hoopcheck_feed_media_cleanup.require_service() RETURNS void
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN
   RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';
 END IF;
END $f$;
CREATE FUNCTION hoopcheck_feed_media_cleanup.erasure_active(p_owner uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.user_id=p_owner AND r.status IN ('pending','processing','failed'))
$f$;
CREATE FUNCTION hoopcheck_feed_media_cleanup.catalog_state(o hoopcheck_feed_media_cleanup.objects) RETURNS text
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE n integer; exact integer;
BEGIN
 IF NOT EXISTS(SELECT FROM storage.buckets b WHERE b.id=o.bucket_id AND b.public IS FALSE AND b.versioning_status='DISABLED') THEN RETURN 'unknown'; END IF;
 SELECT count(*),count(*) FILTER(WHERE x.id=o.object_id AND x.version=o.object_version AND x.archived_at IS NULL AND x.is_delete_marker IS FALSE AND x.is_versioned IS FALSE)
 INTO n,exact FROM storage.objects x WHERE x.bucket_id=o.bucket_id AND x.name=o.object_path;
 IF n=0 THEN RETURN 'absent'; ELSIF n=1 AND exact=1 THEN RETURN 'present'; ELSE RETURN 'unknown'; END IF;
END $f$;
-- Review-only Feed Storage final-write fence. No catalog DML and no grants.
-- Install only alongside the ordinary Feed journal after schema/role review.
CREATE FUNCTION hoopcheck_feed_media_cleanup.guard_storage_write()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $guard$
DECLARE old_ref text; new_ref text; ref text;
BEGIN
 IF TG_OP='UPDATE' THEN old_ref:=OLD.bucket_id||'/'||OLD.name; END IF;
 new_ref:=NEW.bucket_id||'/'||NEW.name;
 FOR ref IN
  SELECT DISTINCT x FROM unnest(ARRAY[old_ref,new_ref]) AS a(x)
   WHERE x ~ '^hoopfeed-private-(images/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)|videos/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|webm|mov))$'
   ORDER BY x
 LOOP
  -- At the provider's final metadata write, coordinate with capture and cleanup.
  -- Do not wait on an application lock while the provider might hold a row lock.
  IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
    OR NOT pg_try_advisory_xact_lock(hashtextextended(ref,18892)) THEN
   RAISE EXCEPTION 'Attachment cannot be stored right now' USING ERRCODE='55P03';
  END IF;
  IF EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects j WHERE j.reference=ref) THEN
   RAISE EXCEPTION 'Attachment is no longer writable' USING ERRCODE='42501';
  END IF;
 END LOOP;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION hoopcheck_feed_media_cleanup.guard_storage_write() FROM PUBLIC,anon,authenticated,service_role;

-- Defensive inventory for the separate trigger-registration stage. None of
-- the five exact hooks may be missing, disabled, changed or duplicated.
CREATE FUNCTION hoopcheck_feed_media_cleanup.hooks_intact() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 WITH expected(rel_name,trigger_name,fn_name,trigger_type,columns,body_md5) AS (VALUES
 ('storage.objects','feed_media_guard_storage_write','hoopcheck_feed_media_cleanup.guard_storage_write()',23,ARRAY[]::text[],'2714daea30aab6824c10126ad3b14291'),
 ('public.feed_posts','feed_media_capture_deleted','hoopcheck_feed_media_cleanup.capture_deleted()',9,ARRAY[]::text[],'d166272ac3273d253455c4b11ac9d2ff'),
 ('public.feed_posts','feed_media_guard_attachment','hoopcheck_feed_media_cleanup.guard_new_attachment()',23,ARRAY['image_url','image_urls','video_url']::text[],'b31e30499f45b72f752da751cc2014ee'),
 ('public.fan_feed_posts','fan_feed_media_guard_attachment','hoopcheck_feed_media_cleanup.guard_new_attachment()',23,ARRAY['image_url','video_url']::text[],'b31e30499f45b72f752da751cc2014ee'),
 ('public.team_fanfeed_posts','team_fanfeed_media_guard_attachment','hoopcheck_feed_media_cleanup.guard_new_attachment()',23,ARRAY['image_url']::text[],'b31e30499f45b72f752da751cc2014ee')
 ), match AS (
 SELECT e.trigger_name FROM expected e
 JOIN pg_catalog.pg_class c ON c.oid=pg_catalog.to_regclass(e.rel_name) AND c.relkind='r' AND c.relrowsecurity
 JOIN pg_catalog.pg_trigger t ON t.tgrelid=c.oid AND t.tgname=e.trigger_name AND t.tgfoid=pg_catalog.to_regprocedure(e.fn_name)
 JOIN pg_catalog.pg_proc p ON p.oid=t.tgfoid
 WHERE NOT t.tgisinternal AND t.tgenabled='O' AND t.tgtype=e.trigger_type AND NOT t.tgdeferrable AND NOT t.tginitdeferred
 AND t.tgnargs=0 AND t.tgqual IS NULL
 AND t.tgattr::text=COALESCE((SELECT string_agg(a.attnum::text,' ' ORDER BY v.ord) FROM unnest(e.columns) WITH ORDINALITY v(name,ord) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attname=v.name AND NOT a.attisdropped),'')
 AND (SELECT count(*) FROM unnest(e.columns) v(name) JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attname=v.name AND NOT a.attisdropped)=cardinality(e.columns)
 AND p.prorettype='pg_catalog.trigger'::regtype AND p.prosecdef AND p.provolatile='v' AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
 AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl=ARRAY['postgres=X/postgres'::aclitem] AND pg_catalog.md5(p.prosrc)=e.body_md5
 )
 SELECT (SELECT count(*) FROM match)=5
 AND (SELECT count(*) FROM pg_catalog.pg_trigger t WHERE t.tgfoid IN (SELECT DISTINCT pg_catalog.to_regprocedure(fn_name) FROM expected))=5
 AND (SELECT count(*) FROM storage.buckets b WHERE b.id IN('hoopfeed-private-images','hoopfeed-private-videos') AND b.public IS FALSE AND b.versioning_status='DISABLED')=2
$f$;
CREATE FUNCTION hoopcheck_feed_media_cleanup.capture_ready() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.config WHERE singleton AND capture_enabled)
 AND hoopcheck_feed_media_cleanup.hooks_intact()
$f$;
CREATE FUNCTION hoopcheck_feed_media_cleanup.armed() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.config WHERE singleton AND worker_enabled)
 AND hoopcheck_feed_media_cleanup.capture_ready()
$f$;
-- Acquire the same owner lock used by account deletion requests before the
-- reference lock used by all publication guards. No provider call runs in SQL.
CREATE FUNCTION hoopcheck_feed_media_cleanup.lock_object(p_reference text,p_fence uuid)
 RETURNS hoopcheck_feed_media_cleanup.objects LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE o hoopcheck_feed_media_cleanup.objects%ROWTYPE; owner uuid;
BEGIN
 IF p_reference IS NULL OR p_fence IS NULL THEN RETURN NULL; END IF;
 SELECT x.owner_id INTO owner FROM hoopcheck_feed_media_cleanup.objects x WHERE x.reference=p_reference;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(owner::text,17001));
 PERFORM pg_advisory_xact_lock(hashtextextended(p_reference,18892));
 SELECT * INTO o FROM hoopcheck_feed_media_cleanup.objects x WHERE x.reference=p_reference AND x.owner_id=owner
  AND x.fence=p_fence AND x.state IN ('claimed','issued') AND x.lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN o;
END $f$;
CREATE FUNCTION hoopcheck_feed_media_cleanup.safe_scope(o hoopcheck_feed_media_cleanup.objects) RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(o.reference IS NOT NULL AND hoopcheck_feed_media_cleanup.ordinary_owned_ref(o.reference,o.owner_id)
  AND o.reference=o.bucket_id||'/'||o.object_path AND o.not_before<=clock_timestamp()
  AND NOT hoopcheck_feed_media_cleanup.referenced(o.reference)
  AND (o.state='issued' OR NOT hoopcheck_feed_media_cleanup.erasure_active(o.owner_id)),false)
$f$;
-- Preserve regular uploads: this endpoint only queues an owner-scoped failed
-- video path that existing server authentication has already authorized.
-- Do not synchronously delete a potentially still-writable signed upload.
CREATE FUNCTION public.hoopfeed_media_cleanup_queue_draft(p_owner uuid,p_ref text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE o hoopcheck_feed_media_cleanup.objects%ROWTYPE; obj uuid; ver text; path text; tick timestamptz:=clock_timestamp();
BEGIN
 PERFORM hoopcheck_feed_media_cleanup.require_service();
 IF p_owner IS NULL OR p_ref IS NULL OR p_ref NOT LIKE 'hoopfeed-private-videos/%'
    OR NOT hoopcheck_feed_media_cleanup.ordinary_owned_ref(p_ref,p_owner) THEN
  RAISE EXCEPTION 'Invalid cleanup scope' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.config WHERE singleton AND capture_enabled) THEN RETURN jsonb_build_object('state','disabled'); END IF;
 IF NOT hoopcheck_feed_media_cleanup.hooks_intact() THEN RETURN jsonb_build_object('state','held'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 PERFORM pg_advisory_xact_lock(hashtextextended(p_ref,18892));
 IF hoopcheck_feed_media_cleanup.referenced(p_ref) THEN RETURN jsonb_build_object('state','referenced'); END IF;
 SELECT * INTO o FROM hoopcheck_feed_media_cleanup.objects WHERE reference=p_ref;
 IF FOUND THEN RETURN jsonb_build_object('state','already_queued'); END IF;
 IF hoopcheck_feed_media_cleanup.erasure_active(p_owner) THEN RETURN jsonb_build_object('state','held'); END IF;
 path:=substring(p_ref from length('hoopfeed-private-videos/')+1);
 SELECT s.id,s.version INTO obj,ver FROM storage.objects s JOIN storage.buckets b ON b.id=s.bucket_id
  WHERE s.bucket_id='hoopfeed-private-videos' AND s.name=path AND b.public IS FALSE AND b.versioning_status='DISABLED'
   AND s.archived_at IS NULL AND s.is_delete_marker IS FALSE AND s.is_versioned IS FALSE AND s.version IS NOT NULL
   AND length(s.version)>0 AND (SELECT count(*) FROM storage.objects x WHERE x.bucket_id=s.bucket_id AND x.name=path)=1;
 INSERT INTO hoopcheck_feed_media_cleanup.objects(reference,post_id,source,owner_id,bucket_id,object_path,object_id,object_version,captured_at,not_before,state)
 VALUES(p_ref,NULL,'draft',p_owner,'hoopfeed-private-videos',path,obj,ver,tick,tick+interval '3 hours',CASE WHEN obj IS NULL THEN 'held' ELSE 'captured' END);
 RETURN jsonb_build_object('state',CASE WHEN obj IS NULL THEN 'held' ELSE 'queued' END);
END $f$;
CREATE FUNCTION public.hoopfeed_media_cleanup_claim() RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE c record; o hoopcheck_feed_media_cleanup.objects%ROWTYPE; fresh uuid;
BEGIN
 PERFORM hoopcheck_feed_media_cleanup.require_service();
 IF NOT hoopcheck_feed_media_cleanup.armed() THEN RETURN NULL; END IF;
 FOR c IN SELECT x.reference,x.owner_id FROM hoopcheck_feed_media_cleanup.objects x
  WHERE x.not_before<=clock_timestamp() AND (x.state='captured' OR (x.state IN ('claimed','issued') AND x.lease_until<=clock_timestamp()))
   AND (x.state='issued' OR NOT hoopcheck_feed_media_cleanup.erasure_active(x.owner_id))
   AND NOT hoopcheck_feed_media_cleanup.referenced(x.reference)
  ORDER BY x.last_claim_at NULLS FIRST,x.captured_at,x.reference LIMIT 16
 LOOP
  IF NOT pg_try_advisory_xact_lock(hashtextextended(c.owner_id::text,17001)) THEN CONTINUE; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended(c.reference,18892)) THEN CONTINUE; END IF;
  SELECT * INTO o FROM hoopcheck_feed_media_cleanup.objects x WHERE x.reference=c.reference AND x.owner_id=c.owner_id
   AND (x.state='captured' OR (x.state IN ('claimed','issued') AND x.lease_until<=clock_timestamp())) FOR UPDATE SKIP LOCKED;
  IF NOT FOUND OR NOT hoopcheck_feed_media_cleanup.safe_scope(o) THEN CONTINUE; END IF;
  fresh:=gen_random_uuid();
  UPDATE hoopcheck_feed_media_cleanup.objects x SET fence=fresh, lease_until=clock_timestamp()+interval '5 minutes',last_claim_at=clock_timestamp(),
   state=CASE WHEN o.state='issued' THEN 'issued' ELSE 'claimed' END WHERE x.reference=o.reference RETURNING * INTO o;
  RETURN jsonb_build_object('reference',o.reference,'bucket',o.bucket_id,'path',o.object_path,'ownerId',o.owner_id,'objectId',o.object_id,'version',o.object_version,
   'fence',o.fence,'state',o.state,'capturedAt',o.captured_at,'notBefore',o.not_before);
 END LOOP;
 RETURN NULL;
END $f$;
CREATE FUNCTION public.hoopfeed_media_cleanup_check(p_reference text,p_fence uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE o hoopcheck_feed_media_cleanup.objects%ROWTYPE;
BEGIN
 PERFORM hoopcheck_feed_media_cleanup.require_service();
 IF NOT hoopcheck_feed_media_cleanup.armed() THEN RETURN jsonb_build_object('ok',false,'catalogState','unknown'); END IF;
 o:=hoopcheck_feed_media_cleanup.lock_object(p_reference,p_fence);
 IF NOT hoopcheck_feed_media_cleanup.safe_scope(o) THEN RETURN jsonb_build_object('ok',false,'catalogState','unknown'); END IF;
 RETURN jsonb_build_object('ok',true,'catalogState',hoopcheck_feed_media_cleanup.catalog_state(o));
END $f$;
CREATE FUNCTION public.hoopfeed_media_cleanup_issue(p_reference text,p_fence uuid) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE o hoopcheck_feed_media_cleanup.objects%ROWTYPE;
BEGIN
 PERFORM hoopcheck_feed_media_cleanup.require_service();
 IF NOT hoopcheck_feed_media_cleanup.armed() THEN RETURN false; END IF;
 o:=hoopcheck_feed_media_cleanup.lock_object(p_reference,p_fence);
 IF NOT hoopcheck_feed_media_cleanup.safe_scope(o) OR o.state IS DISTINCT FROM 'claimed'
    OR hoopcheck_feed_media_cleanup.catalog_state(o) IS DISTINCT FROM 'present' THEN RETURN false; END IF;
 UPDATE hoopcheck_feed_media_cleanup.objects SET state='issued',issued_at=clock_timestamp(),lease_until=clock_timestamp()+interval '5 minutes'
   WHERE reference=o.reference AND fence=p_fence AND state='claimed';
 RETURN FOUND;
END $f$;
-- Only the reviewed worker may call this after independent exact provider
-- absence evidence. The database additionally insists the exact catalog is absent.
CREATE FUNCTION public.hoopfeed_media_cleanup_settle(p_reference text,p_fence uuid) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE o hoopcheck_feed_media_cleanup.objects%ROWTYPE;
BEGIN
 PERFORM hoopcheck_feed_media_cleanup.require_service();
 IF NOT hoopcheck_feed_media_cleanup.armed() THEN RETURN false; END IF;
 o:=hoopcheck_feed_media_cleanup.lock_object(p_reference,p_fence);
 IF NOT hoopcheck_feed_media_cleanup.safe_scope(o) OR hoopcheck_feed_media_cleanup.catalog_state(o) IS DISTINCT FROM 'absent' THEN RETURN false; END IF;
 UPDATE hoopcheck_feed_media_cleanup.objects SET state='confirmed',confirmed_at=clock_timestamp(),fence=NULL,lease_until=NULL
   WHERE reference=o.reference AND fence=p_fence AND state IN ('claimed','issued');
 RETURN FOUND;
END $f$;
-- Account-erasure provider cleanup must not overtake an unresolved issued Feed
-- delete. It shares the owner lock; new issues are barred by an active request.
CREATE FUNCTION public.hoopfeed_media_cleanup_erasure_ready(p_owner uuid) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 PERFORM hoopcheck_feed_media_cleanup.require_service();
 IF p_owner IS NULL OR NOT hoopcheck_feed_media_cleanup.capture_ready() THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 IF NOT hoopcheck_feed_media_cleanup.erasure_active(p_owner) THEN RETURN false; END IF;
 RETURN NOT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects WHERE owner_id=p_owner AND state='issued');
END $f$;
-- Called only from the verified final account-erasure absence stage. Remove
-- owner journal metadata only when Auth is gone and no matching objects or
-- ambiguous external delete receipts remain. No storage.objects mutations.
CREATE FUNCTION public.hoopfeed_media_cleanup_erasure_finalize(p_owner uuid) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 PERFORM hoopcheck_feed_media_cleanup.require_service();
 IF p_owner IS NULL OR NOT hoopcheck_feed_media_cleanup.capture_ready() THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 IF NOT EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=p_owner AND status='processing')
  OR EXISTS(SELECT FROM auth.users WHERE id=p_owner)
  OR EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.objects o WHERE o.owner_id=p_owner AND
     (o.state='issued' OR hoopcheck_feed_media_cleanup.catalog_state(o)<>'absent' OR hoopcheck_feed_media_cleanup.referenced(o.reference))) THEN RETURN false; END IF;
 DELETE FROM hoopcheck_feed_media_cleanup.objects WHERE owner_id=p_owner;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION public.hoopfeed_media_cleanup_queue_draft(uuid,text),public.hoopfeed_media_cleanup_claim(),public.hoopfeed_media_cleanup_check(text,uuid),public.hoopfeed_media_cleanup_issue(text,uuid),public.hoopfeed_media_cleanup_settle(text,uuid),public.hoopfeed_media_cleanup_erasure_ready(uuid),public.hoopfeed_media_cleanup_erasure_finalize(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_media_cleanup_queue_draft(uuid,text),public.hoopfeed_media_cleanup_claim(),public.hoopfeed_media_cleanup_check(text,uuid),public.hoopfeed_media_cleanup_issue(text,uuid),public.hoopfeed_media_cleanup_settle(text,uuid),public.hoopfeed_media_cleanup_erasure_ready(uuid),public.hoopfeed_media_cleanup_erasure_finalize(uuid) TO service_role;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_feed_media_cleanup FROM PUBLIC,anon,authenticated,service_role;




DO $dark$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_feed_media_cleanup.config WHERE singleton AND NOT capture_enabled AND NOT worker_enabled)<>1
 OR hoopcheck_feed_media_cleanup.hooks_intact() IS DISTINCT FROM false OR hoopcheck_feed_media_cleanup.capture_ready() IS DISTINCT FROM false OR hoopcheck_feed_media_cleanup.armed() IS DISTINCT FROM false
 OR EXISTS(SELECT FROM pg_trigger t WHERE t.tgname IN('feed_media_guard_storage_write','feed_media_capture_deleted','feed_media_guard_attachment','fan_feed_media_guard_attachment','team_fanfeed_media_guard_attachment'))
 THEN RAISE EXCEPTION 'Feed journal dark install held';END IF;
END $dark$;
ROLLBACK;
