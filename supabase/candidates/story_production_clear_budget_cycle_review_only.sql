-- Review only, production exact preimages from 2026-12-28. No activation.
-- Keep the credential-only hard constraint and all roles/permits unchanged.
BEGIN;
LOCK TABLE hoopcheck_story_inspection.technical_budget_config,
 hoopcheck_story_inspection.technical_budget_months IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass
 AND conname='story_production_credential_only_hold' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((NOT enabled))')
 OR NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND NOT enabled
 AND approved_month IS NULL AND verified_at IS NULL AND verified_until IS NULL AND allowance_evidence_sha256 IS NULL
 AND provider_cycle_start_at IS NULL AND provider_cycle_end_at IS NULL
 AND max_monthly_egress_bytes=0 AND max_lifetime_output_bytes=0 AND reserved_lifetime_output_bytes=0)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_months)
 THEN RAISE EXCEPTION 'Story production hard hold drift'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid='hoopcheck_story_inspection.begin_clear_scan_budgeted(uuid,uuid,uuid,text)'::regprocedure
 AND md5(prosrc)='571b0719e64dd571d160f45899a4b43f' AND prosecdef AND pg_get_userbyid(proowner)='postgres'
 AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,hoopcheck_story_clear_scan_executor=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid='hoopcheck_story_inspection.begin_clear_scan_internal(uuid,uuid,uuid,text)'::regprocedure
 AND md5(prosrc)='46b4787f6230f9a898250a403bf80406' AND prosecdef AND pg_get_userbyid(proowner)='postgres'
 AND proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid='hoopcheck_story_inspection.technical_budget_window_ok(date,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz)'::regprocedure
 AND md5(prosrc)='42d7b62bcf009ae6ea326f5136a6fc5d' AND NOT prosecdef AND pg_get_userbyid(proowner)='postgres' AND proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid='hoopcheck_story_inspection.technical_budget_capacity_ok(numeric,numeric,numeric,numeric,numeric,numeric)'::regprocedure
 AND md5(prosrc)='ae645853f3981598f85f1e1a490bd1f3' AND NOT prosecdef AND pg_get_userbyid(proowner)='postgres' AND proacl::text='{postgres=X/postgres}')
 THEN RAISE EXCEPTION 'Story production exact function drift'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION hoopcheck_story_inspection.begin_clear_scan_budgeted(p_permit uuid,p_job uuid,p_scan uuid,p_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.technical_budget_config%ROWTYPE; mo date; t timestamptz; used numeric;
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
 -- Same non-renewing, provider-cycle window and cumulative ledger used by
 -- the already installed technical claim guard. Never reset at UTC rollover.
 IF NOT cfg.enabled OR cfg.allowance_evidence_sha256 IS NULL OR NOT
 hoopcheck_story_inspection.technical_budget_window_ok(cfg.approved_month,cfg.provider_cycle_start_at,
 cfg.provider_cycle_end_at,cfg.verified_at,cfg.verified_until,t)
 THEN RETURN false; END IF;
 SELECT coalesce(sum(reserved_egress_bytes),0) INTO used FROM hoopcheck_story_inspection.technical_budget_months;
 IF NOT hoopcheck_story_inspection.technical_budget_capacity_ok(used,egress,cfg.reserved_lifetime_output_bytes,0,
 cfg.max_monthly_egress_bytes,cfg.max_lifetime_output_bytes)
 THEN RETURN false; END IF;
 -- The original atomic begin acquires its independently reviewed locks and
 -- refuses duplicate/missing/expired/foreign permits. Same transaction as
 -- budget admission, no reservation for a failed begin. No output allocation.
 IF NOT hoopcheck_story_inspection.begin_clear_scan_internal(p_permit,p_job,p_scan,p_sha) THEN RETURN false; END IF;
 -- This runner is silent-only; roll back begin if the current scan contradicts it.
 IF NOT EXISTS(SELECT FROM hoopcheck_story_inspection.machine_scans WHERE job_id=p_job AND scan_id=p_scan AND NOT audio) THEN
  RAISE EXCEPTION 'Unapproved supplemental audio; rollback admission';
 END IF;
 INSERT INTO hoopcheck_story_inspection.technical_budget_months AS ledger(month,reserved_egress_bytes) VALUES(mo,egress)
 ON CONFLICT(month) DO UPDATE SET reserved_egress_bytes=ledger.reserved_egress_bytes+EXCLUDED.reserved_egress_bytes;
 RETURN true;
END $f$;

DO $post$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid='hoopcheck_story_inspection.begin_clear_scan_budgeted(uuid,uuid,uuid,text)'::regprocedure
 AND prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""']
 AND proacl::text='{postgres=X/postgres,hoopcheck_story_clear_scan_executor=X/postgres}')
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_months)
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass
 AND conname='story_production_credential_only_hold' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((NOT enabled))')
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_config WHERE enabled)
 THEN RAISE EXCEPTION 'Story production hold or ACL changed'; END IF;
END $post$;
ROLLBACK;
