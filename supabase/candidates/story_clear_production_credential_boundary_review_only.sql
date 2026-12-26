-- REVIEW ONLY: production-specific, additive Story credential boundary, 2026-12-25.
-- NOT a migration or authorization to install. Exact production project identity,
-- owner authorization, catalog/global ACL proof and rollback rehearsal required separately.
-- Legacy live claims, ACLs, role grants and flags are untouched.
-- This creates the new NOLOGIN executor plus seven exact aliases and internal helper.
-- ALL new operations are hard-held at a new constraint-backed disabled budget.
-- A later reviewed activation migration must establish dedicated admission provenance
-- (legacy and new channels coexist), provider policy and organization allowance;
-- do NOT release by dropping the hold constraint alone.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoopcheck_story_inspection.config,hoopcheck_story_inspection.transcode_config,hoopcheck_story_inspection.machine_config,hoopcheck_story_inspection.review_config,hoopcheck_story_inspection.publication_config,hoopcheck_story_inspection.supplemental_config IN SHARE MODE;
LOCK TABLE hoopcheck_story_inspection.supplemental_permits,hoopcheck_story_inspection.supplemental_requests IN SHARE MODE;
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.supplemental_current(uuid,uuid,uuid,text)') AND md5(p.prosrc)='8b5f62d5aedc2dd2c343733e018b4e72' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=true AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres}') THEN RAISE EXCEPTION 'Story production exact helper drift'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.output_current(public.hoop_story_video_jobs,hoopcheck_story_inspection.transcodes)') AND md5(p.prosrc)='4616fbb9311d36617461949a1522d4ad' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=false AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres}') THEN RAISE EXCEPTION 'Story production exact helper drift'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.source_current(public.hoop_story_video_jobs)') AND md5(p.prosrc)='7dd2632a77c6a530965d1c62eb060be9' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=false AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres}') THEN RAISE EXCEPTION 'Story production exact helper drift'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.claim_story_video_inspection()') AND md5(p.prosrc)='02f9e40d200ff7bd8a8a083c68ec0e04' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=true AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}') THEN RAISE EXCEPTION 'Story production exact helper drift'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.claim_story_video_transcode()') AND md5(p.prosrc)='76837afe97dfc7ebb52817d51cd17d6c' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=true AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}') THEN RAISE EXCEPTION 'Story production exact helper drift'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.begin_supplemental_attempt(uuid,uuid,uuid,text)') AND md5(p.prosrc)='6d6746d984ada1daf9ff7e6a0532fc79' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,hoopcheck_story_supplemental_executor=X/postgres}') THEN RAISE EXCEPTION 'Story clear exact reviewed contract drift (begin_supplemental_attempt)'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.check_supplemental_scan(uuid,uuid,uuid,text,text,text)') AND md5(p.prosrc)='a07ba84557d42e89cb228cc482a82017' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,hoopcheck_story_supplemental_executor=X/postgres}') THEN RAISE EXCEPTION 'Story clear exact reviewed contract drift (check_supplemental_scan)'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.reserve_supplemental_request(uuid,uuid,uuid,text,integer,text,text)') AND md5(p.prosrc)='ca2faddf95cc5efed00be5f3420ab63d' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,hoopcheck_story_supplemental_executor=X/postgres}') THEN RAISE EXCEPTION 'Story clear exact reviewed contract drift (reserve_supplemental_request)'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.settle_supplemental_request(uuid,uuid,uuid,text,integer,text,text,text,text)') AND md5(p.prosrc)='92c70354bf54c31b5d932b19e28ba17e' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,hoopcheck_story_supplemental_executor=X/postgres}') THEN RAISE EXCEPTION 'Story clear exact reviewed contract drift (settle_supplemental_request)'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.stop_supplemental_attempt(uuid,uuid,uuid,text)') AND md5(p.prosrc)='a3b2167c84f8d824c744dfaa3a82046e' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,hoopcheck_story_supplemental_stopper=X/postgres}') THEN RAISE EXCEPTION 'Story clear exact reviewed contract drift (stop_supplemental_attempt)'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_story_inspection.finish_machine_story_scan(uuid,uuid,uuid,text,text,text,text,text)') AND md5(p.prosrc)='4511106ba08fb96ff8d7896b99f5cbb5' AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,hoopcheck_story_machine_moderator=X/postgres}') THEN RAISE EXCEPTION 'Story clear exact reviewed contract drift (finish_machine_story_scan)'; END IF;
 IF NOT (SELECT enabled FROM hoopcheck_story_inspection.config WHERE singleton)
 OR NOT (SELECT enabled FROM hoopcheck_story_inspection.transcode_config WHERE singleton)
 OR NOT (SELECT enabled FROM hoopcheck_story_inspection.machine_config WHERE singleton)
 OR NOT (SELECT enabled FROM hoopcheck_story_inspection.review_config WHERE singleton)
 OR NOT (SELECT enabled FROM hoopcheck_story_inspection.publication_config WHERE singleton)
 OR (SELECT enabled FROM hoopcheck_story_inspection.supplemental_config WHERE singleton)
 OR (SELECT count(*) FROM hoopcheck_story_inspection.config)<>1
 OR (SELECT count(*) FROM hoopcheck_story_inspection.transcode_config)<>1
 OR (SELECT count(*) FROM hoopcheck_story_inspection.machine_config)<>1
 OR (SELECT count(*) FROM hoopcheck_story_inspection.review_config)<>1
 OR (SELECT count(*) FROM hoopcheck_story_inspection.publication_config)<>1
 OR (SELECT count(*) FROM hoopcheck_story_inspection.supplemental_config)<>1
 OR EXISTS (SELECT FROM hoopcheck_story_inspection.supplemental_permits)
 OR EXISTS (SELECT FROM hoopcheck_story_inspection.supplemental_requests)
 THEN RAISE EXCEPTION 'Story production switch or permit state drift'; END IF;
 IF to_regclass('hoopcheck_story_inspection.technical_budget_config') IS NOT NULL
 OR to_regclass('hoopcheck_story_inspection.technical_budget_months') IS NOT NULL
 OR EXISTS(SELECT FROM pg_roles WHERE rolname='hoopcheck_story_clear_scan_login')
 THEN RAISE EXCEPTION 'Story production credential setup already present'; END IF;
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='hoopcheck_story_clear_scan_executor')
 OR EXISTS (SELECT FROM hoopcheck_story_inspection.supplemental_permits WHERE started_at IS NOT NULL AND NOT stopped AND expires_at>clock_timestamp())
 THEN RAISE EXCEPTION 'Existing clear role or active attempt; do not install'; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='hoopcheck_story_scan_login' AND rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT rolbypassrls)
 OR (SELECT count(*) FROM pg_auth_members m JOIN pg_roles a ON a.oid=m.roleid JOIN pg_roles b ON b.oid=m.member WHERE b.rolname='hoopcheck_story_scan_login')<>3
 OR (SELECT count(*) FROM pg_auth_members m JOIN pg_roles a ON a.oid=m.roleid JOIN pg_roles b ON b.oid=m.member WHERE b.rolname='hoopcheck_story_scan_login' AND a.rolname IN ('hoopcheck_story_machine_moderator','hoopcheck_story_supplemental_executor','hoopcheck_story_supplemental_stopper') AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option)<>3
 THEN RAISE EXCEPTION 'Story production legacy login contract drift'; END IF;
END $guard$;
CREATE TABLE hoopcheck_story_inspection.technical_budget_config (
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 CONSTRAINT story_production_credential_only_hold CHECK (NOT enabled),
 approved_month date,
 verified_at timestamptz,
 verified_until timestamptz,
 allowance_evidence_sha256 text CHECK(allowance_evidence_sha256 ~ '^[a-f0-9]{64}$'),
 -- App-specific conservative ceilings, NOT Supabase's actual plan quotas.
 -- Operator must set lower values within observed org-wide remaining headroom.
 max_monthly_egress_bytes bigint NOT NULL DEFAULT 0 CHECK(max_monthly_egress_bytes BETWEEN 0 AND 1000000000),
 max_lifetime_output_bytes bigint NOT NULL DEFAULT 0 CHECK(max_lifetime_output_bytes BETWEEN 0 AND 250000000),
 reserved_lifetime_output_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_lifetime_output_bytes BETWEEN 0 AND 250000000),
 CHECK (NOT enabled OR (approved_month IS NOT NULL AND verified_at IS NOT NULL AND verified_until IS NOT NULL
  AND verified_until>verified_at AND verified_until<=verified_at+interval '24 hours'
  AND allowance_evidence_sha256 IS NOT NULL AND max_monthly_egress_bytes>0 AND max_lifetime_output_bytes>0))
);
INSERT INTO hoopcheck_story_inspection.technical_budget_config(singleton) VALUES(true);
CREATE TABLE hoopcheck_story_inspection.technical_budget_months(
 month date PRIMARY KEY CHECK(EXTRACT(day FROM month)=1),
 reserved_egress_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_egress_bytes BETWEEN 0 AND 1000000000)
);
ALTER TABLE hoopcheck_story_inspection.technical_budget_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.technical_budget_months ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.technical_budget_config,hoopcheck_story_inspection.technical_budget_months FROM PUBLIC,anon,authenticated,service_role;
CREATE ROLE hoopcheck_story_clear_scan_executor NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO hoopcheck_story_clear_scan_executor;
CREATE FUNCTION hoopcheck_story_inspection.read_clear_scan_admission(p_job uuid,p_permit uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_story_inspection.supplemental_permits%ROWTYPE; s hoopcheck_story_inspection.machine_scans%ROWTYPE; j public.hoop_story_video_jobs%ROWTYPE; required integer;
BEGIN
 -- Credential-only production install: no callable work, including legacy permits.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND enabled) THEN RETURN NULL;END IF;
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_clear_scan_executor' OR p_job IS NULL OR p_permit IS NULL THEN RETURN NULL; END IF;
 -- Read the permit identity first without changing it, then use the audited
 -- currentness function's standard lock ordering (config, job, transcode,
 -- scan, permit). No new one-shot claim is ever created by this reader.
 SELECT * INTO p FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=p_permit AND job_id=p_job AND enabled AND NOT stopped AND started_at IS NULL;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.supplemental_current(p.permit_id,p.job_id,p.scan_id,p.video_sha256) THEN RETURN NULL; END IF;
 -- Currentness already holds row locks and verifies exact source/output
 -- IDs, versions, hashes and both expiry fences. Recheck one-use admission.
 SELECT * INTO p FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=p_permit AND job_id=p_job AND enabled AND NOT stopped AND started_at IS NULL;
 IF NOT FOUND OR p.expires_at<=clock_timestamp() THEN RETURN NULL; END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p.scan_id AND decision='claimed';
 IF NOT FOUND OR s.expires_at<=clock_timestamp() OR s.audio THEN RETURN NULL; END IF;
 -- The actual shipped runner has no transcript source, so audio-bearing
 -- claims do not spend an OpenAI request or consume the permit begin.
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job;
 IF NOT FOUND OR j.inspected_duration_ms IS NULL OR j.inspected_duration_ms NOT BETWEEN 1 AND 60000 THEN RETURN NULL; END IF;
 -- Reserve enough authorized inputs to cover all silent frames at the
 -- existing 4fps density (including inspector rounding tolerance) + thumbnail.
 required:=least(240,ceil((j.inspected_duration_ms+250)::numeric/250)::integer)+1;
 IF p.max_requests<required OR p.max_requests>481 THEN RETURN NULL; END IF;
 RETURN jsonb_build_object(
 'permit_id',p.permit_id,'permit_expires_at',p.expires_at,'max_requests',p.max_requests,
 'claim',jsonb_build_object('state','claimed','job_id',j.id,'scan_id',s.scan_id,'fence',s.transcode_fence,
 'source_sha256',s.source_sha256,'video_id',s.video_id,'video_version',s.video_version,'video_sha256',s.video_sha256,
 'thumbnail_id',s.thumbnail_id,'thumbnail_version',s.thumbnail_version,'thumbnail_sha256',s.thumbnail_sha256,
 'video_path','story-processed/'||j.owner_id||'/'||j.id||'/'||s.transcode_fence||'/video.mp4',
 'thumbnail_path','story-processed/'||j.owner_id||'/'||j.id||'/'||s.transcode_fence||'/thumbnail.jpg',
 'audio',s.audio,'duration_ms',j.inspected_duration_ms,'expires_at',s.expires_at));
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.begin_clear_scan_internal(p_permit uuid,p_job uuid,p_scan uuid,p_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 -- Credential-only production install: no callable work, including legacy permits.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND enabled) THEN RETURN false;END IF;
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_clear_scan_executor'
 OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p_scan AND video_sha256=p_sha AND NOT audio)
 OR NOT hoopcheck_story_inspection.supplemental_current(p_permit,p_job,p_scan,p_sha) THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.supplemental_permits SET started_at=clock_timestamp()
 WHERE permit_id=p_permit AND started_at IS NULL;
 RETURN FOUND;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.begin_clear_scan_budgeted(p_permit uuid,p_job uuid,p_scan uuid,p_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.technical_budget_config%ROWTYPE; mo date; t timestamptz; used bigint;
 -- One bounded read of source-output MP4 (50 MiB) and thumbnail (1 MiB).
 -- App admission envelope, not an org-wide provider invoice guarantee.
 egress CONSTANT bigint:=53477376;
BEGIN
 -- Credential-only production install: no callable work, including legacy permits.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND enabled) THEN RETURN false;END IF;
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_clear_scan_executor' THEN RETURN false; END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 t:=clock_timestamp();mo:=(date_trunc('month',t AT TIME ZONE 'UTC'))::date;
 IF (date_trunc('month',(t+interval '15 minutes') AT TIME ZONE 'UTC'))::date<>mo
 OR NOT cfg.enabled OR cfg.approved_month IS DISTINCT FROM mo OR cfg.verified_at IS NULL OR cfg.verified_at>t
 OR cfg.verified_until IS NULL OR cfg.verified_until<t+interval '10 minutes'
 OR cfg.verified_until>cfg.verified_at+interval '24 hours' OR cfg.allowance_evidence_sha256 IS NULL THEN RETURN false; END IF;
 INSERT INTO hoopcheck_story_inspection.technical_budget_months(month) VALUES(mo) ON CONFLICT DO NOTHING;
 SELECT reserved_egress_bytes INTO STRICT used FROM hoopcheck_story_inspection.technical_budget_months WHERE month=mo FOR UPDATE;
 IF used+egress>cfg.max_monthly_egress_bytes THEN RETURN false; END IF;
 -- The original atomic begin acquires its independently reviewed locks and
 -- refuses duplicate/missing/expired/foreign permits. Same transaction as
 -- budget admission, no reservation for a failed begin. No output allocation.
 IF NOT hoopcheck_story_inspection.begin_clear_scan_internal(p_permit,p_job,p_scan,p_sha) THEN RETURN false; END IF;
 -- This runner is silent-only; roll back begin if the current scan contradicts it.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p_scan AND NOT audio) THEN
  RAISE EXCEPTION 'Unapproved supplemental audio; rollback admission';
 END IF;
 UPDATE hoopcheck_story_inspection.technical_budget_months SET reserved_egress_bytes=reserved_egress_bytes+egress WHERE month=mo;
 RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.check_clear_scan(p_job uuid,p_scan uuid,p_fence uuid,p_video_sha text,p_thumbnail_sha text,p_source_sha text,p_permit uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE j public.hoop_story_video_jobs%ROWTYPE;t hoopcheck_story_inspection.transcodes%ROWTYPE;s hoopcheck_story_inspection.machine_scans%ROWTYPE;
BEGIN
 -- Credential-only production install: no callable work, including legacy permits.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND enabled) THEN RETURN false;END IF;
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_clear_scan_executor' THEN RETURN false;END IF;
 PERFORM FROM hoopcheck_story_inspection.supplemental_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND state='awaiting_moderation' AND inspection_state='verified' FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO t FROM hoopcheck_story_inspection.transcodes WHERE job_id=j.id AND state='ready' FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.output_current(j,t) THEN RETURN false;END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=j.id AND scan_id=p_scan AND decision='claimed' FOR UPDATE;
 IF NOT FOUND OR s.audio OR s.expires_at<=clock_timestamp()
 OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=p_permit AND job_id=p_job AND scan_id=p_scan AND video_sha256=p_video_sha AND enabled AND expires_at>clock_timestamp())
 OR (s.transcode_fence,s.video_sha256,s.thumbnail_sha256,s.source_sha256) IS DISTINCT FROM (p_fence,p_video_sha,p_thumbnail_sha,p_source_sha)
 OR (s.transcode_fence,s.source_id,s.source_version,s.source_sha256,s.video_id,s.video_version,s.video_sha256,s.thumbnail_id,s.thumbnail_version,s.thumbnail_sha256,s.audio)
 IS DISTINCT FROM (t.fence,j.inspected_object,j.inspected_version,j.inspected_sha256,t.video_id,t.video_version,t.video_sha256,t.thumbnail_id,t.thumbnail_version,t.thumbnail_sha256,j.inspected_audio)
 THEN RETURN false;END IF;
 RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.reserve_clear_scan_request(p_permit uuid,p_job uuid,p_scan uuid,p_sha text,p_seq integer,p_input_sha text,p_input_type text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE n integer;pending boolean;cap integer;
BEGIN
 -- Credential-only production install: no callable work, including legacy permits.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND enabled) THEN RETURN false;END IF;
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_clear_scan_executor'
 OR p_seq IS NULL OR p_seq<1 OR p_input_sha IS NULL OR p_input_sha!~'^[0-9a-f]{64}$' OR p_input_type IS NULL OR p_input_type IS DISTINCT FROM 'image_url'
 OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p_scan AND video_sha256=p_sha AND NOT audio)
 OR NOT hoopcheck_story_inspection.supplemental_current(p_permit,p_job,p_scan,p_sha) THEN RETURN false;END IF;
 SELECT max_requests INTO cap FROM hoopcheck_story_inspection.supplemental_permits WHERE permit_id=p_permit AND started_at IS NOT NULL;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT count(*)::integer,coalesce(bool_or(result IS NULL OR result='review'),false) INTO n,pending FROM hoopcheck_story_inspection.supplemental_requests WHERE permit_id=p_permit;
 IF pending OR p_seq<>n+1 OR p_seq>cap THEN RETURN false;END IF;
 INSERT INTO hoopcheck_story_inspection.supplemental_requests(permit_id,seq,input_sha256,input_type) VALUES(p_permit,p_seq,p_input_sha,p_input_type) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.settle_clear_scan_request(p_permit uuid,p_job uuid,p_scan uuid,p_sha text,p_seq integer,p_input_sha text,p_input_type text,p_result text,p_receipt_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 -- Credential-only production install: no callable work, including legacy permits.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND enabled) THEN RETURN false;END IF;
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_clear_scan_executor'
 OR p_input_type IS DISTINCT FROM 'image_url' OR p_result IS NULL OR p_result NOT IN('no_signal','review') OR p_receipt_sha IS NULL OR p_receipt_sha!~'^[0-9a-f]{64}$'
 OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p_scan AND video_sha256=p_sha AND NOT audio)
 OR NOT hoopcheck_story_inspection.supplemental_current(p_permit,p_job,p_scan,p_sha) THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.supplemental_requests SET result=p_result,receipt_sha256=p_receipt_sha,settled_at=clock_timestamp()
 WHERE permit_id=p_permit AND seq=p_seq AND input_sha256=p_input_sha AND input_type=p_input_type AND result IS NULL;
 IF NOT FOUND THEN RETURN false;END IF;
 IF p_result='review' THEN UPDATE hoopcheck_story_inspection.supplemental_permits SET stopped=true,stopped_at=clock_timestamp() WHERE permit_id=p_permit;END IF;
 RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.stop_clear_scan_attempt(p_permit uuid,p_job uuid,p_scan uuid,p_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 -- Credential-only production install: no callable work, including legacy permits.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND enabled) THEN RETURN false;END IF;
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_clear_scan_executor' THEN RETURN false;END IF;
 UPDATE hoopcheck_story_inspection.supplemental_permits SET stopped=true,stopped_at=coalesce(stopped_at,clock_timestamp())
 WHERE permit_id=p_permit AND job_id=p_job AND scan_id=p_scan AND video_sha256=p_sha AND started_at IS NOT NULL
 AND EXISTS(SELECT FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p_scan AND video_sha256=p_sha AND NOT audio);
 RETURN FOUND;
END $f$;
CREATE FUNCTION hoopcheck_story_inspection.finish_clear_scan_receipt(p_job uuid,p_scan uuid,p_fence uuid,p_video_sha text,p_thumbnail_sha text,p_evidence_sha text,p_visual text,p_audio text,p_permit uuid,p_source_sha text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE j public.hoop_story_video_jobs%ROWTYPE;t hoopcheck_story_inspection.transcodes%ROWTYPE;s hoopcheck_story_inspection.machine_scans%ROWTYPE;next_decision text; p hoopcheck_story_inspection.supplemental_permits%ROWTYPE; n integer; any_review boolean; all_clear boolean;
BEGIN
 -- Credential-only production install: no callable work, including legacy permits.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND enabled) THEN RETURN false;END IF;
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_clear_scan_executor' OR p_evidence_sha IS NULL OR p_evidence_sha!~'^[a-f0-9]{64}$'
 OR p_visual IS NULL OR p_visual NOT IN ('clear','flagged','incomplete') OR p_audio IS DISTINCT FROM 'no_audio' THEN RETURN false;END IF;
 PERFORM FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO j FROM public.hoop_story_video_jobs WHERE id=p_job AND state='awaiting_moderation' AND inspection_state='verified' FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO t FROM hoopcheck_story_inspection.transcodes WHERE job_id=j.id AND state='ready' FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_story_inspection.output_current(j,t) THEN RETURN false;END IF;
 SELECT * INTO s FROM hoopcheck_story_inspection.machine_scans WHERE job_id=j.id AND scan_id=p_scan AND decision='claimed' FOR UPDATE;
 IF NOT FOUND OR s.audio OR s.source_sha256 IS DISTINCT FROM p_source_sha OR s.expires_at<=clock_timestamp() OR (s.transcode_fence,s.video_sha256,s.thumbnail_sha256) IS DISTINCT FROM (p_fence,p_video_sha,p_thumbnail_sha)
 OR (s.transcode_fence,s.source_id,s.source_version,s.source_sha256,s.video_id,s.video_version,s.video_sha256,s.thumbnail_id,s.thumbnail_version,s.thumbnail_sha256,s.audio)
 IS DISTINCT FROM (t.fence,j.inspected_object,j.inspected_version,j.inspected_sha256,t.video_id,t.video_version,t.video_sha256,t.thumbnail_id,t.thumbnail_version,t.thumbnail_sha256,j.inspected_audio)
 OR (p_audio='no_audio') IS DISTINCT FROM (NOT s.audio) THEN RETURN false;END IF;
 SELECT * INTO p FROM hoopcheck_story_inspection.supplemental_permits
 WHERE permit_id=p_permit AND job_id=p_job AND scan_id=p_scan AND video_sha256=p_video_sha
 AND enabled AND started_at IS NOT NULL AND stopped AND stopped_at>=started_at AND expires_at>clock_timestamp()
 AND caption_reserved_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT count(*)::integer,coalesce(bool_or(result='review'),false),coalesce(bool_and(input_type='image_url' AND result IS NOT DISTINCT FROM 'no_signal'),false)
 INTO n,any_review,all_clear FROM hoopcheck_story_inspection.supplemental_requests WHERE permit_id=p_permit;
 -- This is an independent receipt-count fence, not a provider authenticity
 -- claim. The reviewed worker still validates exact bytes and full frame coverage.
 IF n<1 OR n>p.max_requests OR
 (p_visual='clear' AND (NOT all_clear OR n<greatest(1,ceil((j.inspected_duration_ms-250)::numeric/250)::integer)+1 OR n>least(240,ceil((j.inspected_duration_ms+250)::numeric/250)::integer)+1)) OR
 (p_visual='flagged' AND NOT any_review) THEN RETURN false; END IF;
 next_decision:=CASE WHEN p_visual='flagged' OR p_audio='flagged' THEN 'flagged'
 WHEN p_visual='clear' AND p_audio IN ('clear','no_audio') THEN 'clean_candidate' ELSE 'held' END;
 UPDATE hoopcheck_story_inspection.machine_scans m SET decision=next_decision,evidence_sha256=p_evidence_sha,finished_at=clock_timestamp() WHERE m.job_id=p_job AND m.scan_id=p_scan AND m.decision='claimed';
 RETURN FOUND;
END $f$;
-- Every callable alias is explicit. No claim, caption or original direct
-- begin/finish grant, no table reads/writes, no role memberships.
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.read_clear_scan_admission(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper,hoopcheck_story_machine_moderator,hoopcheck_story_clear_scan_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.read_clear_scan_admission(uuid,uuid) TO hoopcheck_story_clear_scan_executor;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.begin_clear_scan_internal(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper,hoopcheck_story_machine_moderator,hoopcheck_story_clear_scan_executor;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.begin_clear_scan_budgeted(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper,hoopcheck_story_machine_moderator,hoopcheck_story_clear_scan_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.begin_clear_scan_budgeted(uuid,uuid,uuid,text) TO hoopcheck_story_clear_scan_executor;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.check_clear_scan(uuid,uuid,uuid,text,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper,hoopcheck_story_machine_moderator,hoopcheck_story_clear_scan_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.check_clear_scan(uuid,uuid,uuid,text,text,text,uuid) TO hoopcheck_story_clear_scan_executor;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.reserve_clear_scan_request(uuid,uuid,uuid,text,integer,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper,hoopcheck_story_machine_moderator,hoopcheck_story_clear_scan_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.reserve_clear_scan_request(uuid,uuid,uuid,text,integer,text,text) TO hoopcheck_story_clear_scan_executor;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.settle_clear_scan_request(uuid,uuid,uuid,text,integer,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper,hoopcheck_story_machine_moderator,hoopcheck_story_clear_scan_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.settle_clear_scan_request(uuid,uuid,uuid,text,integer,text,text,text,text) TO hoopcheck_story_clear_scan_executor;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.stop_clear_scan_attempt(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper,hoopcheck_story_machine_moderator,hoopcheck_story_clear_scan_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.stop_clear_scan_attempt(uuid,uuid,uuid,text) TO hoopcheck_story_clear_scan_executor;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.finish_clear_scan_receipt(uuid,uuid,uuid,text,text,text,text,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_supplemental_executor,hoopcheck_story_supplemental_stopper,hoopcheck_story_machine_moderator,hoopcheck_story_clear_scan_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.finish_clear_scan_receipt(uuid,uuid,uuid,text,text,text,text,text,uuid,text) TO hoopcheck_story_clear_scan_executor;

COMMIT;
