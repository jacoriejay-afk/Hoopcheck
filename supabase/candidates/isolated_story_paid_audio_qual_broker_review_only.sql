-- REVIEW ONLY: isolated public-intended Story audio qualification.
-- No production, private DM, existing permit, publication or worker change.
-- No permit is inserted, no login created, no external call. Terminal rollback.
BEGIN;
SET LOCAL statement_timeout='20s';
SET LOCAL lock_timeout='1s';
DO $pre$
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR to_regnamespace('hoopcheck_story_paid_audio_qual') IS NOT NULL
 OR EXISTS(SELECT FROM pg_roles WHERE rolname='hoopcheck_story_paid_audio_qualifier')
 OR EXISTS(SELECT FROM pg_default_acl d WHERE d.defaclrole=(SELECT oid FROM pg_roles WHERE rolname='postgres') AND d.defaclnamespace=0)
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_story_inspection.source_current(public.hoop_story_video_jobs)'))) IS DISTINCT FROM 'bf4fec75e0860fdecdec00fe94abad7a'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_story_inspection.output_current(public.hoop_story_video_jobs,hoopcheck_story_inspection.transcodes)'))) IS DISTINCT FROM 'a004b4cd954921fc3906820c5f9690bc'
 THEN RAISE EXCEPTION 'Paid Story audio qualification catalog/project drift'; END IF;
END $pre$;
CREATE ROLE hoopcheck_story_paid_audio_qualifier NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA hoopcheck_story_paid_audio_qual AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA hoopcheck_story_paid_audio_qual FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA hoopcheck_story_paid_audio_qual TO hoopcheck_story_paid_audio_qualifier;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA hoopcheck_story_paid_audio_qual REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
-- This is one qualification, not a renewable operating allowance. The singleton
-- permit is separately created by the reviewed operator only after explicit
-- Test handoff, exact synthetic fixture verification, owner authorization and
-- current provider tariff/project/tier evidence. No issuer or reset RPC.
CREATE TABLE hoopcheck_story_paid_audio_qual.permit(
 singleton boolean PRIMARY KEY CHECK(singleton),
 permit_id uuid UNIQUE NOT NULL,
 job_id uuid NOT NULL, scan_id uuid NOT NULL, fence uuid NOT NULL, owner_id uuid NOT NULL,
 source_sha256 text NOT NULL CHECK(source_sha256~'^[0-9a-f]{64}$'),
 video_id uuid NOT NULL, video_version text NOT NULL CHECK(length(video_version) BETWEEN 1 AND 1024),
 video_sha256 text NOT NULL CHECK(video_sha256~'^[0-9a-f]{64}$'),
 thumbnail_sha256 text NOT NULL CHECK(thumbnail_sha256~'^[0-9a-f]{64}$'),
 duration_ms integer NOT NULL CHECK(duration_ms BETWEEN 1 AND 10000),
 channels integer NOT NULL CHECK(channels IN (1,2)),
 model text NOT NULL CHECK(model='gpt-6.3-astra'),
 authorization_sha256 text NOT NULL CHECK(authorization_sha256~'^[0-9a-f]{64}$'),
 provider_budget_sha256 text NOT NULL CHECK(provider_budget_sha256~'^[0-9a-f]{64}$'),
 fixture_evidence_sha256 text NOT NULL CHECK(fixture_evidence_sha256~'^[0-9a-f]{64}$'),
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes'),
 stopped_at timestamptz
);
CREATE TABLE hoopcheck_story_paid_audio_qual.request(
 permit_id uuid NOT NULL REFERENCES hoopcheck_story_paid_audio_qual.permit(permit_id),
 seq integer NOT NULL CHECK(seq IN(1,2)),
 input_sha256 text NOT NULL CHECK(input_sha256~'^[0-9a-f]{64}$'),
 samples integer NOT NULL CHECK(samples BETWEEN 1 AND 492000),
 sample_rate integer NOT NULL CHECK(sample_rate=48000),
 reserved_usd_micros integer NOT NULL DEFAULT 500000 CHECK(reserved_usd_micros=500000),
 reserved_at timestamptz NOT NULL,
 state text CHECK(state IN('audio_candidate','flagged','held')),
 receipt_sha256 text CHECK(receipt_sha256~'^[0-9a-f]{64}$'),
 transcript_sha256 text CHECK(transcript_sha256~'^[0-9a-f]{64}$'),
 usage_input_tokens integer CHECK(usage_input_tokens BETWEEN 1 AND 3000),
 usage_output_tokens integer CHECK(usage_output_tokens BETWEEN 1 AND 4096),
 settled_at timestamptz,
 PRIMARY KEY(permit_id,seq),
 CHECK(transcript_sha256 IS NULL OR state='audio_candidate'),
 CHECK((state IS NULL AND transcript_sha256 IS NULL AND receipt_sha256 IS NULL AND usage_input_tokens IS NULL AND usage_output_tokens IS NULL AND settled_at IS NULL)
    OR (state IS NOT NULL AND receipt_sha256 IS NOT NULL AND usage_input_tokens IS NOT NULL AND usage_output_tokens IS NOT NULL AND settled_at IS NOT NULL))
);
CREATE TABLE hoopcheck_story_paid_audio_qual.transcript_request(
 permit_id uuid NOT NULL,seq integer NOT NULL,
 input_sha256 text NOT NULL CHECK(input_sha256~'^[0-9a-f]{64}$'),
 audio_receipt_sha256 text NOT NULL CHECK(audio_receipt_sha256~'^[0-9a-f]{64}$'),
 reserved_at timestamptz NOT NULL,
 state text CHECK(state IN('no_signal','review')),
 receipt_sha256 text CHECK(receipt_sha256~'^[0-9a-f]{64}$'),
 settled_at timestamptz,
 PRIMARY KEY(permit_id,seq),
 FOREIGN KEY(permit_id,seq) REFERENCES hoopcheck_story_paid_audio_qual.request(permit_id,seq),
 CHECK((state IS NULL AND receipt_sha256 IS NULL AND settled_at IS NULL)
 OR (state IS NOT NULL AND receipt_sha256 IS NOT NULL AND settled_at IS NOT NULL))
);
ALTER TABLE hoopcheck_story_paid_audio_qual.transcript_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_paid_audio_qual.permit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_paid_audio_qual.request ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_story_paid_audio_qual FROM PUBLIC, anon, authenticated,service_role,hoopcheck_story_paid_audio_qualifier;
-- Exact existing Story chain, not a private-DM/media generic reader. Lock
-- ordering mirrors the audited machine scope, then the separate paid permit.
-- Only an independently reviewed synthetic fixture can qualify; absence of
-- evidence or a changed owner, media object, scan lease or profile holds.
CREATE FUNCTION hoopcheck_story_paid_audio_qual.current_bound(
 p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_source_sha text,
 p_video_id uuid,p_video_version text,p_video_sha text,p_thumb_sha text,
 p_auth_sha text,p_budget_sha text,p_fixture_sha text,p_duration integer,p_channels integer,p_expiry timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $f$
DECLARE j public.hoop_story_video_jobs%ROWTYPE;
 t hoopcheck_story_inspection.transcodes%ROWTYPE;
 s hoopcheck_story_inspection.machine_scans%ROWTYPE;
 p hoopcheck_story_paid_audio_qual.permit%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_paid_audio_qualifier' THEN RETURN false; END IF;
 PERFORM FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND state='awaiting_moderation' AND inspection_state='verified'
 AND inspected_audio AND inspected_duration_ms BETWEEN 1 AND 10000 FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO t FROM hoopcheck_story_inspection.transcodes WHERE job_id=j.id AND state='ready' FOR SHARE;
 IF NOT FOUND OR hoopcheck_story_inspection.output_current(j,t) IS DISTINCT FROM true THEN RETURN false; END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=j.id AND scan_id=p_scan AND decision='claimed' FOR UPDATE;
 IF NOT FOUND OR s.expires_at<=clock_timestamp()
 OR (s.transcode_fence,s.source_id,s.source_version,s.source_sha256,s.video_id,s.video_version,s.video_sha256,s.thumbnail_id,s.thumbnail_version,s.thumbnail_sha256,s.audio)
 IS DISTINCT FROM (t.fence,j.inspected_object,j.inspected_version,j.inspected_sha256,t.video_id,t.video_version,t.video_sha256,t.thumbnail_id,t.thumbnail_version,t.thumbnail_sha256,true)
 OR (s.transcode_fence,s.source_sha256,s.video_id,s.video_version,s.video_sha256,s.thumbnail_sha256)
 IS DISTINCT FROM (p_fence,p_source_sha,p_video_id,p_video_version,p_video_sha,p_thumb_sha)
 THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_story_paid_audio_qual.permit WHERE singleton AND permit_id=p_permit FOR UPDATE;
 IF NOT FOUND OR p.stopped_at IS NOT NULL OR p.issued_at>clock_timestamp() OR p.expires_at<=clock_timestamp() OR p.expires_at>s.expires_at
 OR (p.duration_ms,p.channels,p.expires_at) IS DISTINCT FROM (p_duration,p_channels,p_expiry)
 OR (p.job_id,p.scan_id,p.fence,p.owner_id,p.source_sha256,p.video_id,p.video_version,p.video_sha256,p.thumbnail_sha256,p.duration_ms,
     p.authorization_sha256,p.provider_budget_sha256,p.fixture_evidence_sha256)
 IS DISTINCT FROM (p_job,p_scan,p_fence,j.owner_id,p_source_sha,p_video_id,p_video_version,p_video_sha,p_thumb_sha,j.inspected_duration_ms,
     p_auth_sha,p_budget_sha,p_fixture_sha)
 OR NOT EXISTS (SELECT FROM auth.users u JOIN public.profiles pr ON pr.id=u.id
                WHERE u.id=p.owner_id AND lower(u.email) LIKE '%@example.invalid' AND u.email_confirmed_at IS NOT NULL
                  AND pr.display_name~*'(synthetic|fixture|test)' AND pr.moderation_status='normal')
 OR EXISTS (SELECT FROM hoopcheck_story_inspection.publications pub WHERE pub.job_id=j.id)
 THEN RETURN false; END IF;
 RETURN true;
END $f$;
-- Reserve in advance and never refund ambiguous/failed calls. At most one
-- reservation per channel, in sequence, with no second call after a held or
-- flagged first response. Under the singleton row lock: at most $1 charged
-- against the internal qualification envelope, not a provider billing claim.
CREATE FUNCTION hoopcheck_story_paid_audio_qual.reserve_bound(
 p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_source_sha text,
 p_video_id uuid,p_video_version text,p_video_sha text,p_thumb_sha text,
 p_auth_sha text,p_budget_sha text,p_fixture_sha text,p_duration integer,p_channels integer,p_expiry timestamptz,
 p_seq integer,p_input_sha text,p_samples integer,p_rate integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $f$
DECLARE p hoopcheck_story_paid_audio_qual.permit%ROWTYPE;
BEGIN
 IF hoopcheck_story_paid_audio_qual.current_bound(p_permit,p_job,p_scan,p_fence,p_source_sha,p_video_id,p_video_version,p_video_sha,p_thumb_sha,p_auth_sha,p_budget_sha,p_fixture_sha,p_duration,p_channels,p_expiry) IS DISTINCT FROM true THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_story_paid_audio_qual.permit WHERE singleton AND permit_id=p_permit FOR UPDATE;
 IF p_seq IS NULL OR p_seq<1 OR p_seq>p.channels OR p_input_sha IS NULL OR p_input_sha!~'^[0-9a-f]{64}$'
 OR p_rate IS DISTINCT FROM 48000 OR p_samples IS NULL OR p_samples NOT BETWEEN 1 AND 492000
 OR abs(p_samples::numeric/48-p.duration_ms)>250
 OR EXISTS(SELECT FROM hoopcheck_story_paid_audio_qual.request WHERE permit_id=p_permit AND seq=p_seq)
 OR (p_seq=2 AND NOT EXISTS(SELECT FROM hoopcheck_story_paid_audio_qual.request a WHERE a.permit_id=p_permit AND a.seq=1 AND a.state='audio_candidate' AND a.settled_at IS NOT NULL AND (a.transcript_sha256 IS NULL OR EXISTS(SELECT FROM hoopcheck_story_paid_audio_qual.transcript_request t WHERE t.permit_id=a.permit_id AND t.seq=a.seq AND t.input_sha256=a.transcript_sha256 AND t.audio_receipt_sha256=a.receipt_sha256 AND t.state='no_signal' AND t.settled_at IS NOT NULL))))
 OR coalesce((SELECT sum(reserved_usd_micros) FROM hoopcheck_story_paid_audio_qual.request WHERE permit_id=p_permit),0)+500000>1000000
 THEN RETURN false; END IF;
 INSERT INTO hoopcheck_story_paid_audio_qual.request(permit_id,seq,input_sha256,samples,sample_rate,reserved_at)
 VALUES(p_permit,p_seq,p_input_sha,p_samples,p_rate,clock_timestamp());
 RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_story_paid_audio_qual.settle_bound(
 p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_source_sha text,
 p_video_id uuid,p_video_version text,p_video_sha text,p_thumb_sha text,
 p_auth_sha text,p_budget_sha text,p_fixture_sha text,p_duration integer,p_channels integer,p_expiry timestamptz,
 p_seq integer,p_input_sha text,p_samples integer,p_rate integer,
 p_state text,p_receipt text,p_input_tokens integer,p_output_tokens integer,p_transcript_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $f$
BEGIN
 IF hoopcheck_story_paid_audio_qual.current_bound(p_permit,p_job,p_scan,p_fence,p_source_sha,p_video_id,p_video_version,p_video_sha,p_thumb_sha,p_auth_sha,p_budget_sha,p_fixture_sha,p_duration,p_channels,p_expiry) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF p_state IS NULL OR p_state NOT IN('audio_candidate','flagged','held') OR p_receipt IS NULL OR p_receipt!~'^[0-9a-f]{64}$'
 OR p_input_tokens IS NULL OR p_input_tokens NOT BETWEEN 1 AND 3000 OR p_output_tokens IS NULL OR p_output_tokens NOT BETWEEN 1 AND 4096
 OR (p_transcript_sha IS NOT NULL AND (p_state<>'audio_candidate' OR p_transcript_sha!~'^[0-9a-f]{64}$'))
 THEN RETURN false; END IF;
 UPDATE hoopcheck_story_paid_audio_qual.request SET state=p_state,receipt_sha256=p_receipt,transcript_sha256=p_transcript_sha,
 usage_input_tokens=p_input_tokens,usage_output_tokens=p_output_tokens,settled_at=clock_timestamp()
 WHERE permit_id=p_permit AND seq=p_seq AND input_sha256=p_input_sha AND samples=p_samples AND sample_rate=p_rate AND settled_at IS NULL;
 RETURN FOUND;
END $f$;
-- Exact already issued permit, not a claim or grant writer.
CREATE FUNCTION hoopcheck_story_paid_audio_qual.read_bound_admission(
 p_permit uuid,p_job uuid,p_scan uuid,p_auth_sha text,p_budget_sha text,p_fixture_sha text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $f$
DECLARE p hoopcheck_story_paid_audio_qual.permit%ROWTYPE;
 s hoopcheck_story_inspection.machine_scans%ROWTYPE;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_paid_audio_qualifier' THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoopcheck_story_paid_audio_qual.permit WHERE singleton AND permit_id=p_permit AND job_id=p_job AND scan_id=p_scan;
 IF NOT FOUND OR hoopcheck_story_paid_audio_qual.current_bound(p.permit_id,p.job_id,p.scan_id,p.fence,p.source_sha256,p.video_id,p.video_version,p.video_sha256,p.thumbnail_sha256,p_auth_sha,p_budget_sha,p_fixture_sha,p.duration_ms,p.channels,p.expires_at) IS DISTINCT FROM true
 OR EXISTS(SELECT FROM hoopcheck_story_paid_audio_qual.request a WHERE a.permit_id=p_permit)
 THEN RETURN NULL; END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p_scan;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('claim',jsonb_build_object('state','claimed','job_id',p.job_id,'scan_id',p.scan_id,'fence',p.fence,'source_sha256',p.source_sha256,'video_id',p.video_id,'video_version',p.video_version,'video_sha256',p.video_sha256,'thumbnail_id',s.thumbnail_id,'thumbnail_version',s.thumbnail_version,'thumbnail_sha256',p.thumbnail_sha256,'audio',true,'duration_ms',p.duration_ms,'expires_at',s.expires_at,
 'video_path','story-processed/'||p.owner_id||'/'||p.job_id||'/'||p.fence||'/video.mp4','thumbnail_path','story-processed/'||p.owner_id||'/'||p.job_id||'/'||p.fence||'/thumbnail.jpg'),
 'approval',jsonb_build_object('scope','story-paid-audio-review','qualification_only',true,'permit_id',p.permit_id,'job_id',p.job_id,'scan_id',p.scan_id,'fence',p.fence,'source_sha256',p.source_sha256,'video_version',p.video_version,'video_sha256',p.video_sha256,'model',p.model,'authorization_sha256',p.authorization_sha256,'provider_budget_sha256',p.provider_budget_sha256,'fixture_evidence_sha256',p.fixture_evidence_sha256,'max_requests',p.channels,'expires_at',p.expires_at));
END $f$;
-- Exact one zero-charge transcript review per already-settled audio channel.
CREATE FUNCTION hoopcheck_story_paid_audio_qual.reserve_transcript_bound(
 p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_source_sha text,
 p_video_id uuid,p_video_version text,p_video_sha text,p_thumb_sha text,
 p_auth_sha text,p_budget_sha text,p_fixture_sha text,p_duration integer,p_channels integer,p_expiry timestamptz,p_seq integer,p_audio_receipt text,p_input_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $f$
BEGIN
 IF hoopcheck_story_paid_audio_qual.current_bound(p_permit,p_job,p_scan,p_fence,p_source_sha,p_video_id,p_video_version,p_video_sha,p_thumb_sha,p_auth_sha,p_budget_sha,p_fixture_sha,p_duration,p_channels,p_expiry) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_story_paid_audio_qual.request a WHERE permit_id=p_permit AND seq=p_seq AND state='audio_candidate' AND settled_at IS NOT NULL AND receipt_sha256=p_audio_receipt AND transcript_sha256=p_input_sha)
 OR EXISTS(SELECT FROM hoopcheck_story_paid_audio_qual.transcript_request t WHERE permit_id=p_permit AND seq=p_seq)
 THEN RETURN false;END IF;
 INSERT INTO hoopcheck_story_paid_audio_qual.transcript_request(permit_id,seq,input_sha256,audio_receipt_sha256,reserved_at) VALUES(p_permit,p_seq,p_input_sha,p_audio_receipt,clock_timestamp());
 RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_story_paid_audio_qual.settle_transcript_bound(
 p_permit uuid,p_job uuid,p_scan uuid,p_fence uuid,p_source_sha text,
 p_video_id uuid,p_video_version text,p_video_sha text,p_thumb_sha text,
 p_auth_sha text,p_budget_sha text,p_fixture_sha text,p_duration integer,p_channels integer,p_expiry timestamptz,p_seq integer,p_audio_receipt text,p_input_sha text,p_state text,p_receipt text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $f$
BEGIN
 IF hoopcheck_story_paid_audio_qual.current_bound(p_permit,p_job,p_scan,p_fence,p_source_sha,p_video_id,p_video_version,p_video_sha,p_thumb_sha,p_auth_sha,p_budget_sha,p_fixture_sha,p_duration,p_channels,p_expiry) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF p_state IS NULL OR p_state NOT IN('no_signal','review') OR p_receipt IS NULL OR p_receipt!~'^[0-9a-f]{64}$' THEN RETURN false;END IF;
 UPDATE hoopcheck_story_paid_audio_qual.transcript_request SET state=p_state,receipt_sha256=p_receipt,settled_at=clock_timestamp()
 WHERE permit_id=p_permit AND seq=p_seq AND audio_receipt_sha256=p_audio_receipt AND input_sha256=p_input_sha AND settled_at IS NULL;
 RETURN FOUND;
END $f$;
-- Permit stop is available to the distinct qualifier even after lease expiry,
-- bound to the exact authorization and fixture evidence. No reset/unreserve.
CREATE FUNCTION hoopcheck_story_paid_audio_qual.stop_bound(
 p_permit uuid,p_auth_sha text,p_budget_sha text,p_fixture_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $f$
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_paid_audio_qualifier' THEN RETURN false; END IF;
 UPDATE hoopcheck_story_paid_audio_qual.permit SET stopped_at=clock_timestamp()
 WHERE singleton AND permit_id=p_permit AND authorization_sha256=p_auth_sha AND provider_budget_sha256=p_budget_sha AND fixture_evidence_sha256=p_fixture_sha AND stopped_at IS NULL;
 RETURN FOUND;
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_story_paid_audio_qual FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA hoopcheck_story_paid_audio_qual TO hoopcheck_story_paid_audio_qualifier;
DO $post$
BEGIN
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_story_paid_audio_qual')<>7
 OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_story_paid_audio_qual'
 AND (NOT p.prosecdef OR pg_get_userbyid(p.proowner)<>'postgres' OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[]
 OR has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE')))
 OR EXISTS(SELECT FROM hoopcheck_story_paid_audio_qual.permit)
 OR EXISTS(SELECT FROM hoopcheck_story_paid_audio_qual.request)
 OR EXISTS(SELECT FROM hoopcheck_story_paid_audio_qual.transcript_request)
 OR EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid OR r.oid=m.member WHERE r.rolname='hoopcheck_story_paid_audio_qualifier')
 THEN RAISE EXCEPTION 'Paid Story audio review postimage refused'; END IF;
END $post$;
ROLLBACK;
