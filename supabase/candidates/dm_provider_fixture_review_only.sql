-- REVIEW ONLY; rollback-only. Separate private synthetic bucket; no DM/app changes.
-- Setup is separately owner-authorized: use Storage API to create exact bucket
-- with private, DISABLED, 69-byte limit/image/png. No catalog DML.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
DO $g$
BEGIN
 IF NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof')
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='storage.objects'::regclass AND relrowsecurity)
 THEN RAISE EXCEPTION 'provider-only baseline changed'; END IF;
END $g$;
CREATE SCHEMA hoopcheck_dm_provider_fixture_private;
REVOKE ALL ON SCHEMA hoopcheck_dm_provider_fixture_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_dm_provider_fixture_private.permit(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 permit_id uuid NOT NULL UNIQUE,
 run_id text NOT NULL CHECK(run_id ~ '^[1-9][0-9]{0,19}$'),
 revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{40}$'),
 owner_id uuid NOT NULL,peer_id uuid NOT NULL CHECK(peer_id<>owner_id),
 owner_session_id uuid NOT NULL,peer_session_id uuid NOT NULL CHECK(peer_session_id<>owner_session_id),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '5 minutes'),
 phase text NOT NULL DEFAULT 'prepared' CHECK(phase IN('prepared','upload_ready','a_written','a_observed','replace_ready','b_written','b_observed','delete_ready','deleted','absence_observed','finished','retired')),
 a_id uuid,a_version text,b_id uuid,b_version text,
 CHECK((a_id IS NULL)=(a_version IS NULL)),CHECK((b_id IS NULL)=(b_version IS NULL))
);
ALTER TABLE hoopcheck_dm_provider_fixture_private.permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_dm_provider_fixture_private.permit FROM PUBLIC,anon,authenticated,service_role;
-- Empty on installation; exact single fixture pin by owner-approved protected setup.
-- No reset, recycle or general grant. Owner-only maintenance outside active run.
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.permit_monotonic()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'fixture permit cannot be reset'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.phase<>'prepared' OR NEW.a_id IS NOT NULL OR NEW.b_id IS NOT NULL OR NEW.issued_at>clock_timestamp() OR NEW.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'fixture permit must start prepared/current'; END IF;
  RETURN NEW;
 END IF;
 IF (OLD.singleton,OLD.permit_id,OLD.run_id,OLD.revision,OLD.owner_id,OLD.peer_id,OLD.owner_session_id,OLD.peer_session_id,OLD.issued_at,OLD.expires_at)
 IS DISTINCT FROM (NEW.singleton,NEW.permit_id,NEW.run_id,NEW.revision,NEW.owner_id,NEW.peer_id,NEW.owner_session_id,NEW.peer_session_id,NEW.issued_at,NEW.expires_at)
 OR OLD.a_id IS NOT NULL AND (OLD.a_id,OLD.a_version) IS DISTINCT FROM (NEW.a_id,NEW.a_version)
 OR OLD.b_id IS NOT NULL AND (OLD.b_id,OLD.b_version) IS DISTINCT FROM (NEW.b_id,NEW.b_version)
 OR NEW.phase<>'a_written' AND OLD.a_id IS NULL AND NEW.a_id IS NOT NULL
 OR NEW.phase<>'b_written' AND OLD.b_id IS NULL AND NEW.b_id IS NOT NULL
 OR NEW.phase='a_written' AND NEW.a_id IS NULL OR NEW.phase='b_written' AND (NEW.b_id IS NULL OR NEW.a_version=NEW.b_version)
 OR NOT ((OLD.phase,NEW.phase) IN (('prepared','upload_ready'),('upload_ready','a_written'),('a_written','a_observed'),('a_observed','replace_ready'),('replace_ready','b_written'),('b_written','b_observed'),('b_observed','delete_ready'),('delete_ready','deleted'),('deleted','absence_observed'),('absence_observed','finished'))
 OR OLD.phase NOT IN('finished','retired') AND NEW.phase='retired')
 THEN RAISE EXCEPTION 'fixture permit nonmonotonic'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER dm_provider_fixture_permit_monotonic BEFORE INSERT OR UPDATE OR DELETE ON hoopcheck_dm_provider_fixture_private.permit FOR EACH ROW EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.permit_monotonic();
CREATE TRIGGER dm_provider_fixture_permit_no_truncate BEFORE TRUNCATE ON hoopcheck_dm_provider_fixture_private.permit FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.permit_monotonic();
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.participant_eligible(p_user uuid,p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id WHERE s.id=p_session AND s.user_id=p_user
 AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>clock_timestamp())
 AND u.role='authenticated' AND u.aud='authenticated' AND u.is_anonymous IS FALSE AND u.confirmed_at IS NOT NULL
 AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp()) AND u.deleted_at IS NULL
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_user))
$f$;
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.valid_actor(p hoopcheck_dm_provider_fixture_private.permit)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.uid()=p.owner_id AND auth.jwt()->>'role'='authenticated' AND auth.jwt()->>'aud'='authenticated'
 AND auth.jwt()->>'iss'='https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1' AND auth.jwt()->>'aal'='aal2'
 AND auth.jwt()->>'is_anonymous'='false' AND auth.jwt()->>'sub'=p.owner_id::text
 AND auth.jwt()->>'session_id'=p.owner_session_id::text
 AND CASE WHEN auth.jwt()->>'exp' ~ '^[0-9]{1,18}$' THEN (auth.jwt()->>'exp')::numeric>=extract(epoch FROM p.expires_at) ELSE false END
 AND hoopcheck_dm_provider_fixture_private.participant_eligible(p.owner_id,p.owner_session_id)
 AND hoopcheck_dm_provider_fixture_private.participant_eligible(p.peer_id,p.peer_session_id)
 AND p.issued_at<=clock_timestamp() AND p.expires_at>clock_timestamp(),false)
$f$;
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.exact_path(p hoopcheck_dm_provider_fixture_private.permit)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $f$ SELECT p.owner_id::text||'/'||p.permit_id::text||'/tiny.png' $f$;
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.bucket_ok(p hoopcheck_dm_provider_fixture_private.permit)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 AND NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof' AND name IS DISTINCT FROM hoopcheck_dm_provider_fixture_private.exact_path(p))
 AND (SELECT count(*) FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof' AND name=hoopcheck_dm_provider_fixture_private.exact_path(p))<=1
$f$;
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.allowed(p_name text,p_owner text,p_cmd text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit p WHERE p.singleton
 AND hoopcheck_dm_provider_fixture_private.valid_actor(p)
 AND hoopcheck_dm_provider_fixture_private.bucket_ok(p)
 AND p_name=hoopcheck_dm_provider_fixture_private.exact_path(p) AND p_owner=p.owner_id::text
 AND CASE p_cmd WHEN 'insert' THEN p.phase IN('upload_ready','replace_ready') AND storage.allow_any_operation(ARRAY['storage.object.upload'])
 WHEN 'update' THEN p.phase='replace_ready' AND storage.allow_any_operation(ARRAY['storage.object.upload'])
 WHEN 'delete' THEN p.phase='delete_ready' AND storage.allow_any_operation(ARRAY['storage.object.delete'])
 WHEN 'select' THEN (p.phase IN('a_written','a_observed','b_written','b_observed','delete_ready','deleted','absence_observed')
  AND storage.allow_any_operation(ARRAY['storage.object.get_authenticated','storage.object.get_authenticated_info']))
 OR (p.phase IN('upload_ready','replace_ready') AND storage.allow_any_operation(ARRAY['storage.object.upload']))
 OR (p.phase='delete_ready' AND storage.allow_any_operation(ARRAY['storage.object.delete']))
 ELSE false END)
$f$;
-- Restrictive layers deny broad existing policies on synthetic bucket. Ordinary
-- policies outside this exact bucket are untouched; anon never satisfies helper.
CREATE POLICY dm_provider_fixture_restrict_select ON storage.objects AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(bucket_id IS DISTINCT FROM 'hoopcheck-dm-version-proof' OR hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'select'));
CREATE POLICY dm_provider_fixture_restrict_insert ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(bucket_id IS DISTINCT FROM 'hoopcheck-dm-version-proof' OR hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'insert'));
CREATE POLICY dm_provider_fixture_restrict_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING(bucket_id IS DISTINCT FROM 'hoopcheck-dm-version-proof' OR hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'update')) WITH CHECK(bucket_id IS DISTINCT FROM 'hoopcheck-dm-version-proof' OR hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'update'));
CREATE POLICY dm_provider_fixture_restrict_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO anon,authenticated USING(bucket_id IS DISTINCT FROM 'hoopcheck-dm-version-proof' OR hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'delete'));
CREATE POLICY dm_provider_fixture_select ON storage.objects FOR SELECT TO authenticated USING(bucket_id='hoopcheck-dm-version-proof' AND hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'select'));
CREATE POLICY dm_provider_fixture_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='hoopcheck-dm-version-proof' AND hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'insert'));
CREATE POLICY dm_provider_fixture_update ON storage.objects FOR UPDATE TO authenticated USING(bucket_id='hoopcheck-dm-version-proof' AND hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'update')) WITH CHECK(bucket_id='hoopcheck-dm-version-proof' AND hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'update'));
CREATE POLICY dm_provider_fixture_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='hoopcheck-dm-version-proof' AND hoopcheck_dm_provider_fixture_private.allowed(name,owner_id,'delete'));
-- Only actual committed catalog mutation burns authorization, not RLS probes.
-- Provider may use multi-statement internals; if hosted implementation differs,
-- trigger refuses and fixture stays held. Never weaken or direct-write objects.
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.consume_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_dm_provider_fixture_private.permit;
BEGIN
 IF TG_OP='UPDATE' AND OLD.bucket_id IS DISTINCT FROM NEW.bucket_id AND (OLD.bucket_id='hoopcheck-dm-version-proof' OR NEW.bucket_id='hoopcheck-dm-version-proof') THEN RAISE EXCEPTION 'fixture bucket change denied'; END IF;
 IF (CASE WHEN TG_OP='DELETE' THEN OLD.bucket_id ELSE NEW.bucket_id END) IS DISTINCT FROM 'hoopcheck-dm-version-proof' THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoopcheck_dm_provider_fixture_private.permit WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_dm_provider_fixture_private.valid_actor(p) THEN RAISE EXCEPTION 'fixture write not authorized'; END IF;
 PERFORM FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[] FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_dm_provider_fixture_private.bucket_ok(p) THEN RAISE EXCEPTION 'fixture bucket changed'; END IF;
 IF TG_OP='DELETE' THEN
  IF storage.allow_any_operation(ARRAY['storage.object.delete']) IS NOT TRUE OR p.phase<>'delete_ready' OR OLD.name IS DISTINCT FROM hoopcheck_dm_provider_fixture_private.exact_path(p) OR OLD.owner_id IS DISTINCT FROM p.owner_id::text OR OLD.id IS DISTINCT FROM p.b_id OR OLD.version IS DISTINCT FROM p.b_version THEN RAISE EXCEPTION 'fixture delete not exact'; END IF;
  UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='deleted' WHERE singleton;
 ELSE
  IF storage.allow_any_operation(ARRAY['storage.object.upload']) IS NOT TRUE OR NEW.name IS DISTINCT FROM hoopcheck_dm_provider_fixture_private.exact_path(p) OR NEW.owner_id IS DISTINCT FROM p.owner_id::text OR NEW.version IS NULL OR NEW.version !~ '^[A-Za-z0-9._:-]+$' OR length(NEW.version)>256 OR NEW.archived_at IS NOT NULL OR NEW.is_delete_marker IS DISTINCT FROM false OR NEW.is_versioned IS DISTINCT FROM false OR NEW.metadata->>'size' IS DISTINCT FROM '69' OR NEW.metadata->>'mimetype' IS DISTINCT FROM 'image/png' OR NOT coalesce(length(NEW.metadata->>'eTag') BETWEEN 1 AND 256,false) THEN RAISE EXCEPTION 'fixture metadata not exact'; END IF;
  IF TG_OP='INSERT' AND p.phase='upload_ready' THEN UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='a_written',a_id=NEW.id,a_version=NEW.version WHERE singleton;
  ELSIF TG_OP='UPDATE' AND p.phase='replace_ready' AND (OLD.id,OLD.version,OLD.name,OLD.owner_id)=(p.a_id,p.a_version,NEW.name,NEW.owner_id) AND NEW.version<>OLD.version THEN UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='b_written',b_id=NEW.id,b_version=NEW.version WHERE singleton;
  ELSE RAISE EXCEPTION 'fixture write replay/shape denied'; END IF;
 END IF;
 RETURN NULL;
END $f$;
CREATE TRIGGER dm_provider_fixture_consume AFTER INSERT OR UPDATE OR DELETE ON storage.objects FOR EACH ROW EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.consume_write();
-- Exact signed owner/session one-shot state and independently server-read catalog.
CREATE FUNCTION public.dm_provider_fixture_advance(p_permit uuid,p_run text,p_revision text,p_phase text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_dm_provider_fixture_private.permit; o storage.objects; n integer; other integer; info jsonb; is_dark boolean;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 SELECT * INTO p FROM hoopcheck_dm_provider_fixture_private.permit WHERE singleton AND permit_id=p_permit AND run_id=p_run AND revision=p_revision FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_dm_provider_fixture_private.valid_actor(p) THEN RETURN NULL; END IF;
 IF p_phase='retired' AND p.phase NOT IN('finished','retired') THEN UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='retired' WHERE singleton; RETURN jsonb_build_object('phase','retired'); END IF;
 IF NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[]) THEN RETURN NULL; END IF;
 SELECT count(*) FILTER(WHERE name=hoopcheck_dm_provider_fixture_private.exact_path(p)),count(*) FILTER(WHERE name IS DISTINCT FROM hoopcheck_dm_provider_fixture_private.exact_path(p)) INTO n,other FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof';
 IF other<>0 OR n>1 THEN RETURN NULL; END IF;
 IF n=1 THEN
 SELECT * INTO o FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof' AND name=hoopcheck_dm_provider_fixture_private.exact_path(p);
 IF o.owner_id IS DISTINCT FROM p.owner_id::text OR o.version IS NULL OR o.version !~ '^[A-Za-z0-9._:-]+$' OR length(o.version)>256 OR o.archived_at IS NOT NULL OR o.is_delete_marker IS DISTINCT FROM false OR o.is_versioned IS DISTINCT FROM false OR o.metadata->>'size' IS DISTINCT FROM '69' OR o.metadata->>'mimetype' IS DISTINCT FROM 'image/png' OR NOT coalesce(length(o.metadata->>'eTag') BETWEEN 1 AND 256,false) THEN RETURN NULL; END IF;
 info:=jsonb_build_object('id',o.id,'version',o.version,'owner_id',o.owner_id,'path',o.name,'size',69,'mime','image/png','etag',o.metadata->>'eTag','archived_at',o.archived_at,'is_delete_marker',o.is_delete_marker,'is_versioned',o.is_versioned);
 END IF;
 IF NOT ((p.phase='prepared' AND p_phase='upload_ready' AND n=0)
 OR (p.phase='a_written' AND p_phase='a_observed' AND n=1 AND (o.id,o.version)=(p.a_id,p.a_version))
 OR (p.phase='a_observed' AND p_phase='replace_ready' AND n=1 AND (o.id,o.version)=(p.a_id,p.a_version))
 OR (p.phase='b_written' AND p_phase='b_observed' AND n=1 AND (o.id,o.version)=(p.b_id,p.b_version) AND p.a_version<>p.b_version)
 OR (p.phase='b_observed' AND p_phase='delete_ready' AND n=1 AND (o.id,o.version)=(p.b_id,p.b_version))
 OR (p.phase='deleted' AND p_phase='absence_observed' AND n=0)
 OR (p.phase='absence_observed' AND p_phase='finished' AND n=0)) THEN RETURN NULL; END IF;
 UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase=p_phase WHERE singleton;
 RETURN jsonb_build_object('permit_id',p.permit_id,'run_id',p.run_id,'revision',p.revision,'phase',p_phase,'project_ref','oibsppyngtbfaitlxlvl','bucket','hoopcheck-dm-version-proof','owner_id',p.owner_id,'peer_id',p.peer_id,'owner_session_id',p.owner_session_id,'peer_session_id',p.peer_session_id,'path',hoopcheck_dm_provider_fixture_private.exact_path(p),'issued_at',floor(extract(epoch FROM p.issued_at)*1000)::bigint,'expires_at',floor(extract(epoch FROM p.expires_at)*1000)::bigint,'private',true,'versioning_status','DISABLED','other_count',other,'object',info,'writers_fenced',p_phase IN('delete_ready','absence_observed','finished'),'all_versions_absent',n=0);
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_dm_provider_fixture_private FROM PUBLIC,anon,authenticated,service_role;
-- Policy expressions need exact helper execution; no private schema USAGE or
-- direct REST exposure granted. Helper returns Boolean, no scope details.
GRANT EXECUTE ON FUNCTION hoopcheck_dm_provider_fixture_private.allowed(text,text,text) TO anon,authenticated;
REVOKE ALL ON FUNCTION public.dm_provider_fixture_advance(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.dm_provider_fixture_advance(uuid,text,text,text) TO authenticated;
ROLLBACK;
