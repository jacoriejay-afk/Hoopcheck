-- REVIEW ONLY. Default-dark durable ledger for existing Story signed upload route.
-- No ticket, Storage operation, deletion, backfill, or live writer activation.
BEGIN;SET LOCAL search_path='';SET LOCAL lock_timeout='4s';
LOCK TABLE public.hoop_story_video_jobs IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL OR to_regclass('auth.sessions') IS NULL
 OR NOT EXISTS(SELECT FROM pg_class c WHERE c.oid='public.hoop_story_video_jobs'::regclass AND c.relkind='r' AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres')
 OR NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='public.hoop_story_video_jobs'::regclass AND c.confrelid='auth.users'::regclass AND c.contype='f' AND c.convalidated AND c.confdeltype='r' AND pg_get_constraintdef(c.oid)='FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE RESTRICT')
 OR EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='public.hoop_story_video_jobs'::regclass AND NOT t.tgisinternal AND (t.tgtype & 6)=6)
 OR has_table_privilege('authenticated','public.hoop_story_video_jobs','INSERT') OR has_table_privilege('anon','public.hoop_story_video_jobs','INSERT')
 THEN RAISE EXCEPTION 'Exact Story staging baseline unavailable';END IF;
END $guard$;
CREATE TABLE hoopcheck_story_inspection.upload_ticket_epoch(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false,
 epoch uuid UNIQUE,project_ref text CHECK(project_ref~'^[a-z0-9]{20}$'),activated_at timestamptz,
 -- No affirmative forward-epoch proof until independently reviewed legacy writer drain.
 legacy_boundary_sha256 text CHECK(legacy_boundary_sha256~'^[a-f0-9]{64}$'),legacy_drain_verified_at timestamptz,
 CHECK(NOT enabled OR (epoch IS NOT NULL AND project_ref IS NOT NULL AND activated_at IS NOT NULL)),
 CHECK((legacy_boundary_sha256 IS NULL)=(legacy_drain_verified_at IS NULL))
);
INSERT INTO hoopcheck_story_inspection.upload_ticket_epoch(singleton) VALUES(true);
CREATE TABLE hoopcheck_story_inspection.upload_ticket_jobs(
 job_id uuid PRIMARY KEY REFERENCES public.hoop_story_video_jobs(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
 owner_id uuid NOT NULL,epoch uuid NOT NULL,allocated_at timestamptz,
 allocation_secret_hash text CHECK(allocation_secret_hash~'^[a-f0-9]{64}$'),
 CHECK((allocated_at IS NULL)=(allocation_secret_hash IS NOT NULL))
);
CREATE TABLE hoopcheck_story_inspection.upload_ticket_attempts(
 job_id uuid PRIMARY KEY REFERENCES hoopcheck_story_inspection.upload_ticket_jobs(job_id) ON DELETE RESTRICT,
 attempt_id uuid NOT NULL UNIQUE,session_id uuid NOT NULL, reserved_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN('reserved','issued','held')),
 settled_at timestamptz,possible_expiry timestamptz,
 CHECK((state='reserved' AND settled_at IS NULL AND possible_expiry IS NULL) OR
       (state='held' AND settled_at IS NOT NULL AND possible_expiry IS NULL) OR
       (state='issued' AND settled_at IS NOT NULL AND possible_expiry>settled_at AND possible_expiry<=settled_at+interval '125 minutes')),
 CHECK(settled_at IS NULL OR settled_at>=reserved_at)
);
ALTER TABLE hoopcheck_story_inspection.upload_ticket_epoch ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.upload_ticket_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.upload_ticket_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.upload_ticket_epoch,hoopcheck_story_inspection.upload_ticket_jobs,hoopcheck_story_inspection.upload_ticket_attempts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_story_inspection.ticket_storage_policy_intact()
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM storage.buckets WHERE id='hoopfeed-private-videos' AND public IS FALSE)
 AND EXISTS(SELECT FROM pg_class WHERE oid='storage.objects'::regclass AND relrowsecurity)
 AND (SELECT count(*) FROM pg_policy p WHERE p.polrelid='storage.objects'::regclass AND NOT p.polpermissive AND p.polcmd='*'
 AND ARRAY['anon'::regrole::oid,'authenticated'::regrole::oid]<@p.polroles
 AND ((p.polname='story_quarantine_no_client_objects' AND pg_get_expr(p.polqual,p.polrelid)='(NOT ((bucket_id = ''hoopfeed-private-videos''::text) AND (name ~~ ''story-quarantine/%''::text)))')
 OR (p.polname='story_processed_no_client_objects' AND pg_get_expr(p.polqual,p.polrelid)='(NOT ((bucket_id = ''hoopfeed-private-videos''::text) AND (name ~~ ''story-processed/%''::text)))'))
 AND pg_get_expr(p.polwithcheck,p.polrelid)=pg_get_expr(p.polqual,p.polrelid))=2
$f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.ticket_storage_policy_intact() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_story_inspection.ticket_session_active(p_owner uuid,p_session uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
 WHERE s.id=p_session AND s.user_id=p_owner AND (s.not_after IS NULL OR s.not_after>clock_timestamp())
 AND u.role='authenticated' AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS FALSE AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp()))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.ticket_session_active(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- A stale/ordinary direct upsert cannot make a tracked job mintable, even if mode is later paused.
-- Before insert runs for ON CONFLICT DO NOTHING as well. The allocation secret is private,
-- generated inside the same transaction, never returned, and removed immediately after INSERT.
CREATE FUNCTION hoopcheck_story_inspection.guard_upload_ticket_job_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE c hoopcheck_story_inspection.upload_ticket_epoch%ROWTYPE;j hoopcheck_story_inspection.upload_ticket_jobs%ROWTYPE;marker text;
BEGIN
 SELECT * INTO c FROM hoopcheck_story_inspection.upload_ticket_epoch WHERE singleton FOR SHARE;
 SELECT * INTO j FROM hoopcheck_story_inspection.upload_ticket_jobs WHERE job_id=NEW.id;
 IF NOT FOUND AND NOT coalesce(c.enabled,false) THEN RETURN NEW;END IF;
 marker:=current_setting('hoopcheck_story.ticket_allocation',true);
 IF NOT coalesce(c.enabled,false) OR j.job_id IS NULL OR j.owner_id IS DISTINCT FROM NEW.owner_id OR j.epoch IS DISTINCT FROM c.epoch OR j.allocated_at IS NOT NULL
 OR marker IS NULL OR marker !~ '^[a-f0-9-]{36}$' OR j.allocation_secret_hash IS DISTINCT FROM encode(sha256(convert_to(marker,'UTF8')),'hex')
 THEN RAISE EXCEPTION 'Story ticket epoch allocation held' USING ERRCODE='42501';END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.guard_upload_ticket_job_insert() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hoopcheck_story_ticket_job_insert BEFORE INSERT ON public.hoop_story_video_jobs FOR EACH ROW EXECUTE FUNCTION hoopcheck_story_inspection.guard_upload_ticket_job_insert();
CREATE FUNCTION hoopcheck_story_inspection.prepare_upload_ticket_job(p_owner uuid,p_session uuid,p_job uuid,p_type text,p_size bigint,p_duration integer)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE c hoopcheck_story_inspection.upload_ticket_epoch%ROWTYPE;j public.hoop_story_video_jobs%ROWTYPE;marker text;expected_path text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL OR p_session IS NULL OR p_job IS NULL OR p_type IS NULL OR p_type NOT IN('video/mp4','video/webm','video/quicktime') OR p_size IS NULL OR p_size NOT BETWEEN 1 AND 52428800 OR p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 60000 THEN RETURN 'held';END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended(p_owner::text,17001)) THEN RETURN 'held';END IF;
 LOCK TABLE public.hoop_story_video_jobs IN ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO c FROM hoopcheck_story_inspection.upload_ticket_epoch WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND OR auth.jwt()->>'ref' IS DISTINCT FROM c.project_ref OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' OR NOT hoopcheck_story_inspection.ticket_storage_policy_intact() OR NOT hoopcheck_story_inspection.ticket_session_active(p_owner,p_session) THEN RETURN 'held';END IF;
 expected_path:='story-quarantine/'||p_owner::text||'/'||p_job::text||'.'||CASE p_type WHEN 'video/mp4' THEN 'mp4' WHEN 'video/webm' THEN 'webm' ELSE 'mov' END;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job FOR UPDATE;
 IF FOUND THEN
  IF (j.owner_id,j.object_path,j.content_type,j.size_bytes,j.declared_duration_ms) IS DISTINCT FROM (p_owner,expected_path,p_type,p_size,p_duration) THEN RETURN 'held';END IF;
  IF EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_jobs e WHERE e.job_id=p_job AND e.owner_id=p_owner AND e.epoch=c.epoch AND e.allocated_at IS NOT NULL AND e.allocation_secret_hash IS NULL) THEN RETURN 'tracked';END IF;
  -- Existing untracked legacy job may reconcile already-present bytes only. Never enroll or mint for it.
  IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_jobs e WHERE e.job_id=p_job) THEN RETURN 'legacy_readonly';END IF;
  RETURN 'held';
 END IF;
 -- Never backfill existing legacy jobs. Refuse a previously enrolled ID or present object.
 IF EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_jobs WHERE job_id=p_job)
 OR EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id='hoopfeed-private-videos' AND o.name=expected_path) THEN RETURN 'held';END IF;
 marker:=gen_random_uuid()::text;
 INSERT INTO hoopcheck_story_inspection.upload_ticket_jobs(job_id,owner_id,epoch,allocation_secret_hash) VALUES(p_job,p_owner,c.epoch,encode(sha256(convert_to(marker,'UTF8')),'hex'));
 PERFORM set_config('hoopcheck_story.ticket_allocation',marker,true);
 INSERT INTO public.hoop_story_video_jobs(id,owner_id,object_path,content_type,size_bytes,declared_duration_ms) VALUES(p_job,p_owner,expected_path,p_type,p_size,p_duration);
 PERFORM set_config('hoopcheck_story.ticket_allocation','',true);
 UPDATE hoopcheck_story_inspection.upload_ticket_jobs SET allocated_at=clock_timestamp(),allocation_secret_hash=NULL WHERE job_id=p_job AND allocated_at IS NULL;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.ticket_session_active(p_owner,p_session) THEN RAISE EXCEPTION 'Story ticket allocation held';END IF;
 RETURN 'tracked';
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.reserve_upload_ticket_attempt(p_owner uuid,p_session uuid,p_job uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE c hoopcheck_story_inspection.upload_ticket_epoch%ROWTYPE;j public.hoop_story_video_jobs%ROWTYPE;a uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL OR p_session IS NULL OR p_job IS NULL OR NOT pg_try_advisory_xact_lock(hashtextextended(p_owner::text,17001)) THEN RETURN NULL;END IF;
 LOCK TABLE public.hoop_story_video_jobs IN ROW SHARE MODE NOWAIT;
 SELECT * INTO c FROM hoopcheck_story_inspection.upload_ticket_epoch WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND OR auth.jwt()->>'ref' IS DISTINCT FROM c.project_ref OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' OR NOT hoopcheck_story_inspection.ticket_storage_policy_intact() OR NOT hoopcheck_story_inspection.ticket_session_active(p_owner,p_session) THEN RETURN NULL;END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND owner_id=p_owner AND state='awaiting_upload' AND uploaded_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_jobs e WHERE e.job_id=p_job AND e.owner_id=p_owner AND e.epoch=c.epoch AND e.allocated_at IS NOT NULL AND e.allocation_secret_hash IS NULL)
 OR EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id='hoopfeed-private-videos' AND o.name=j.object_path)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_attempts WHERE job_id=p_job) THEN RETURN NULL;END IF;
 -- One exact provider-mint attempt per job; any ambiguous or possibly disclosed prior ticket stays held.
 a:=gen_random_uuid();INSERT INTO hoopcheck_story_inspection.upload_ticket_attempts(job_id,attempt_id,session_id,reserved_at) VALUES(p_job,a,p_session,clock_timestamp());
 RETURN a;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.settle_upload_ticket_attempt(p_owner uuid,p_session uuid,p_job uuid,p_attempt uuid,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE c hoopcheck_story_inspection.upload_ticket_epoch%ROWTYPE;j public.hoop_story_video_jobs%ROWTYPE; at_time timestamptz; allow_issue boolean;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL OR p_session IS NULL OR p_job IS NULL OR p_attempt IS NULL OR p_action IS NULL OR p_action NOT IN('issued','unknown') OR NOT pg_try_advisory_xact_lock(hashtextextended(p_owner::text,17001)) THEN RETURN false;END IF;
 LOCK TABLE public.hoop_story_video_jobs IN ROW SHARE MODE NOWAIT;
 SELECT * INTO c FROM hoopcheck_story_inspection.upload_ticket_epoch WHERE singleton FOR SHARE;
 IF NOT FOUND OR auth.jwt()->>'ref' IS DISTINCT FROM c.project_ref OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false;END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND owner_id=p_owner FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_jobs e WHERE e.job_id=p_job AND e.owner_id=p_owner AND e.allocated_at IS NOT NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_attempts a WHERE a.job_id=p_job AND a.attempt_id=p_attempt AND a.session_id=p_session AND a.state='reserved') THEN RETURN false;END IF;
 at_time:=clock_timestamp();
 allow_issue:=p_action='issued' AND c.enabled AND hoopcheck_story_inspection.ticket_storage_policy_intact() AND j.state='awaiting_upload' AND j.uploaded_at IS NULL AND hoopcheck_story_inspection.ticket_session_active(p_owner,p_session)
 AND EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_jobs e WHERE e.job_id=p_job AND e.epoch=c.epoch)
 AND NOT EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id='hoopfeed-private-videos' AND o.name=j.object_path);
 -- Acknowledged provider mint still might not be disclosed if route response is lost.
 -- The bound is conservative from DB acknowledgement + documented 2h + 5m skew,
 -- not a provider completion/drain assertion. No token or raw capability is stored.
 UPDATE hoopcheck_story_inspection.upload_ticket_attempts SET state=CASE WHEN allow_issue THEN 'issued' ELSE 'held' END,settled_at=at_time,possible_expiry=CASE WHEN allow_issue THEN at_time+interval '125 minutes' ELSE NULL END WHERE job_id=p_job AND attempt_id=p_attempt AND state='reserved';
 RETURN FOUND AND allow_issue;
END $f$;
-- Private, never-granted, no-effect proof. Only newly enrolled jobs in the active reviewed epoch
-- with zero attempt rows. A legacy drain digest is a separate operator-reviewed prerequisite,
-- not inferred from elapsed time. This is not a Storage absence or deletion authorization.
CREATE FUNCTION hoopcheck_story_inspection.story_ticket_never_attempted(p_owner uuid,p_job uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_jobs e JOIN public.hoop_story_video_jobs j ON j.id=e.job_id JOIN hoopcheck_story_inspection.upload_ticket_epoch c ON c.singleton AND c.enabled AND c.epoch=e.epoch
 WHERE e.job_id=p_job AND e.owner_id=p_owner AND j.owner_id=p_owner AND e.allocated_at>=c.activated_at AND e.allocated_at>=c.legacy_drain_verified_at AND e.allocation_secret_hash IS NULL AND c.legacy_boundary_sha256 IS NOT NULL AND c.legacy_drain_verified_at>=c.activated_at AND c.legacy_drain_verified_at<=clock_timestamp()
 AND hoopcheck_story_inspection.ticket_storage_policy_intact() AND j.state='awaiting_upload' AND j.uploaded_at IS NULL AND NOT EXISTS(SELECT FROM hoopcheck_story_inspection.upload_ticket_attempts a WHERE a.job_id=e.job_id)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner))
$f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.story_ticket_never_attempted(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.prepare_upload_ticket_job(uuid,uuid,uuid,text,bigint,integer),hoopcheck_story_inspection.reserve_upload_ticket_attempt(uuid,uuid,uuid),hoopcheck_story_inspection.settle_upload_ticket_attempt(uuid,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
-- Public wrappers execute a narrow service-only definer, avoiding broad story-schema grants.
CREATE FUNCTION public.prepare_story_upload_ticket_job(p_owner uuid,p_session uuid,p_job uuid,p_type text,p_size bigint,p_duration integer) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$ SELECT hoopcheck_story_inspection.prepare_upload_ticket_job(p_owner,p_session,p_job,p_type,p_size,p_duration) $f$;
CREATE FUNCTION public.reserve_story_upload_ticket_attempt(p_owner uuid,p_session uuid,p_job uuid) RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$ SELECT hoopcheck_story_inspection.reserve_upload_ticket_attempt(p_owner,p_session,p_job) $f$;
CREATE FUNCTION public.settle_story_upload_ticket_attempt(p_owner uuid,p_session uuid,p_job uuid,p_attempt uuid,p_action text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$ SELECT hoopcheck_story_inspection.settle_upload_ticket_attempt(p_owner,p_session,p_job,p_attempt,p_action) $f$;
REVOKE ALL ON FUNCTION public.prepare_story_upload_ticket_job(uuid,uuid,uuid,text,bigint,integer),public.reserve_story_upload_ticket_attempt(uuid,uuid,uuid),public.settle_story_upload_ticket_attempt(uuid,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.prepare_story_upload_ticket_job(uuid,uuid,uuid,text,bigint,integer),public.reserve_story_upload_ticket_attempt(uuid,uuid,uuid),public.settle_story_upload_ticket_attempt(uuid,uuid,uuid,uuid,text) TO service_role;
ROLLBACK;
