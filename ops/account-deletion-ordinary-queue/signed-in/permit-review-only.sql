-- This is a disconnected review candidate, NOT an install command.
BEGIN;
SET LOCAL search_path='';
DO $guard$ BEGIN
  IF current_user <> 'postgres'
     OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) <> '7720368535670470033'
     OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND NOT request_enabled)
     OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config
                   WHERE singleton AND NOT worker_enabled AND policy_version='hoopcheck-deletion-v1-owner-approved')
     OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
     OR EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_test_qualification_permit
               WHERE closed_at IS NULL AND expires_at>clock_timestamp())
  THEN RAISE EXCEPTION 'Exact Test scope held'; END IF;
END $guard$;
CREATE TABLE hoopcheck_deletion_private.signed_queue_qualification_permit(
  run_id text PRIMARY KEY CHECK(run_id ~ '^[1-9][0-9]{5,}$'),
  sha text NOT NULL CHECK(sha ~ '^[a-f0-9]{40}$'),
  browser_origin text NOT NULL CHECK(browser_origin ~ '^https://[a-z0-9-]+\.vercel\.app$'),
  fixture_id uuid NOT NULL UNIQUE,
  owner_id uuid NOT NULL UNIQUE,
  request_id uuid NOT NULL UNIQUE,
  operator_id uuid NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_utc timestamptz NOT NULL,
  claimed_at timestamptz,
  claimed_session_id uuid,
  finished_at timestamptz,
  state text NOT NULL DEFAULT 'armed' CHECK(state IN ('armed','running','held','cleaned')),
  CHECK(expires_utc>issued_at AND expires_utc<=issued_at+interval '5 minutes'),
  CHECK(fixture_id<>owner_id AND fixture_id<>request_id AND fixture_id<>operator_id
     AND owner_id<>request_id AND owner_id<>operator_id AND request_id<>operator_id),
  CHECK((state='armed' AND claimed_at IS NULL AND claimed_session_id IS NULL AND finished_at IS NULL)
     OR (state IN ('running','held') AND claimed_at IS NOT NULL AND claimed_session_id IS NOT NULL AND finished_at IS NULL)
     OR (state='cleaned' AND claimed_at IS NOT NULL AND claimed_session_id IS NOT NULL AND finished_at IS NOT NULL))
);
-- A held or indeterminate attempt blocks arming any new permit until independent
-- exact recovery. No public or service-role API can arm, claim, or read it.
CREATE UNIQUE INDEX signed_queue_single_active ON hoopcheck_deletion_private.signed_queue_qualification_permit((true))
 WHERE state IN ('armed','running','held');
ALTER TABLE hoopcheck_deletion_private.signed_queue_qualification_permit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.signed_queue_qualification_permit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.signed_queue_qualification_permit FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
