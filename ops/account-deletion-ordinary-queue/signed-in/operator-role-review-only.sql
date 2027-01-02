-- Review only. Requires a separately authorized, installed signed-queue permit.
-- psql variables: mode, run_id, source_sha, operator_id, reviewed_origin, expected_email.
-- Default rollback. Never commit a grant without an independent exact revocation plan.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='2s';
CREATE TEMP TABLE hc_operator_inputs (
  mode text NOT NULL, run_id text NOT NULL, source_sha text NOT NULL,
  operator_id uuid NOT NULL, reviewed_origin text NOT NULL, expected_email text NOT NULL
) ON COMMIT DROP;
INSERT INTO pg_temp.hc_operator_inputs VALUES
  (:'mode', :'run_id', :'source_sha', :'operator_id'::uuid, :'reviewed_origin', :'expected_email');
DO $guard$
DECLARE
  i record;
  p hoopcheck_deletion_private.signed_queue_qualification_permit%ROWTYPE;
  grant_xid text;
  affected integer;
BEGIN
  SELECT * INTO STRICT i FROM pg_temp.hc_operator_inputs;
  IF current_user <> 'postgres'
     OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) <> '7720368535670470033'
     OR i.mode NOT IN ('grant','revoke')
     OR i.run_id !~ '^[1-9][0-9]{5,}$'
     OR i.source_sha !~ '^[a-f0-9]{40}$'
     OR i.reviewed_origin !~ '^https://[a-z0-9-]+\.vercel\.app$'
  THEN RAISE EXCEPTION 'Operator role scope held'; END IF;

  SELECT * INTO STRICT p FROM hoopcheck_deletion_private.signed_queue_qualification_permit
    WHERE run_id=i.run_id AND sha=i.source_sha AND operator_id=i.operator_id
      AND browser_origin=i.reviewed_origin FOR UPDATE NOWAIT;
  LOCK TABLE public.admin_roles IN SHARE ROW EXCLUSIVE MODE NOWAIT;

  IF i.mode='grant' THEN
    PERFORM 1 FROM auth.users WHERE id=i.operator_id FOR SHARE NOWAIT;
    IF NOT FOUND THEN RAISE EXCEPTION 'Operator unavailable'; END IF;
    IF btrim(i.expected_email)='' OR p.state <> 'armed' OR p.role_grant_xid IS NOT NULL OR p.role_revoked_at IS NOT NULL
       OR p.expires_utc <= clock_timestamp() OR p.expires_utc > clock_timestamp()+interval '5 minutes'
       OR EXISTS(SELECT FROM public.admin_roles)
       OR (SELECT count(*) FROM auth.users WHERE lower(btrim(email))=lower(btrim(i.expected_email))) <> 1
       OR NOT EXISTS(SELECT FROM auth.users WHERE id=i.operator_id
         AND lower(btrim(email))=lower(btrim(i.expected_email)) AND role='authenticated'
         AND email_confirmed_at IS NOT NULL AND deleted_at IS NULL
         AND (banned_until IS NULL OR banned_until<=clock_timestamp()))
       OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND NOT request_enabled)
       OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled
          AND policy_version='hoopcheck-deletion-v1-owner-approved')
       OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
       OR EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_test_qualification_permit WHERE closed_at IS NULL AND expires_at>clock_timestamp())
       OR EXISTS(SELECT FROM hoopcheck_app_review_private.lease_keys WHERE revoked_at IS NULL)
       OR EXISTS(SELECT FROM hoopcheck_app_review_qualification.permit WHERE expires_at>clock_timestamp() AND restored_at IS NULL)
       OR EXISTS(SELECT FROM hoopcheck_v10_qualification_private.permit WHERE expires_at>clock_timestamp() AND finished_at IS NULL)
       OR EXISTS(SELECT FROM hoopcheck_group_signed_fixture.permit WHERE expires_at>clock_timestamp() AND finished_at IS NULL)
       OR EXISTS(SELECT FROM hoopcheck_notification_qualification_private.permit WHERE expires_at>clock_timestamp() AND NOT proof_complete)
       OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE expires_at>clock_timestamp())
       OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE expires_at>clock_timestamp())
       OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_mux_launch_permit WHERE expires_at>clock_timestamp() AND spent_at IS NULL)
       OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_permits WHERE expires_at>clock_timestamp() AND stopped_at IS NULL)
       OR EXISTS(SELECT FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND datname=current_database() AND xact_start IS NOT NULL)
    THEN RAISE EXCEPTION 'Temporary grant held'; END IF;
    INSERT INTO public.admin_roles(user_id,role) VALUES(i.operator_id,'admin')
      RETURNING xmin::text INTO grant_xid;
    UPDATE hoopcheck_deletion_private.signed_queue_qualification_permit
      SET role_grant_xid=grant_xid WHERE run_id=p.run_id;
  ELSE
    -- A running permit requires exact fixture recovery before revocation.
    IF p.state NOT IN ('armed','held','cleaned') OR p.role_grant_xid IS NULL OR p.role_revoked_at IS NOT NULL
    THEN RAISE EXCEPTION 'Temporary revocation held'; END IF;
    DELETE FROM public.admin_roles WHERE user_id=i.operator_id AND role='admin' AND xmin::text=p.role_grant_xid;
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected<>1 THEN RAISE EXCEPTION 'Exact role row unavailable; investigate'; END IF;
    UPDATE hoopcheck_deletion_private.signed_queue_qualification_permit
      SET role_revoked_at=clock_timestamp() WHERE run_id=p.run_id;
  END IF;
END $guard$;
ROLLBACK;
