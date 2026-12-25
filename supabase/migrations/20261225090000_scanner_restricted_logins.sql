-- Scanner restricted logins, 2026-12-25.
-- Completes the machine-role design of the DM media scanner
-- (20261223120000) and the Story machine/supplemental lanes
-- (20261222120400 / 20261222120500 / 20261222121000). Those migrations
-- created the worker roles as NOLOGIN NOINHERIT roles holding only
-- schema USAGE and EXECUTE on the exact claim/finish/supplemental
-- functions, with the functions themselves refusing to run unless
-- current_setting('role') names the role. NOINHERIT means a login
-- granted membership receives nothing until it SET ROLEs -- the design
-- assumes a minimally privileged LOGIN whose only power is assuming
-- the machine role(s). No such login was ever created, so the hosted
-- runners (scripts/run-dm-media-machine-scan.mjs,
-- scripts/run-story-video-machine-scan.mjs,
-- scripts/run-story-supplemental-clear-scan.mjs) had to authenticate
-- as the project postgres superuser, and their DB URL validators
-- pinned that user. SET LOCAL ROLE still restricted each transaction,
-- but the credential in the worker secret was the project's master
-- database password and the NOINHERIT boundary was never exercised.
-- This migration creates the two restricted logins:
--   hoopcheck_dm_scan_login    LOGIN, member of
--                              hoopcheck_dm_machine_moderator only.
--   hoopcheck_story_scan_login LOGIN, member of
--                              hoopcheck_story_machine_moderator,
--                              hoopcheck_story_supplemental_executor and
--                              hoopcheck_story_supplemental_stopper
--                              (the clear runner assumes all three; the
--                              machine-scan runner assumes the first --
--                              membership alone grants nothing under
--                              NOINHERIT, and each runner only ever
--                              SET ROLEs to its own allowlisted roles).
-- PASSWORDS ARE DELIBERATELY NOT SET HERE: a password in a migration
-- would be a secret in source. A LOGIN role with no password cannot
-- authenticate (fail-closed). Each project's login password is set
-- out-of-band by the operator (ALTER ROLE ... PASSWORD) at the moment
-- the matching GitHub environment DB_URL secret is configured with
-- the restricted-login URL, so the password exists only in the
-- database and in that secret. Install this migration in a project
-- BEFORE switching that project's scanner DB_URL secrets to the
-- restricted-login form; the runners fail closed on any mismatch.
-- Enables nothing: no config flag is touched and no worker runs
-- differently until its environment secret is switched.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $role$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'hoopcheck_dm_scan_login') THEN
  CREATE ROLE hoopcheck_dm_scan_login
   LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
 END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'hoopcheck_story_scan_login') THEN
  CREATE ROLE hoopcheck_story_scan_login
   LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
 END IF;
END $role$;
GRANT hoopcheck_dm_machine_moderator TO hoopcheck_dm_scan_login;
GRANT hoopcheck_story_machine_moderator TO hoopcheck_story_scan_login;
GRANT hoopcheck_story_supplemental_executor TO hoopcheck_story_scan_login;
GRANT hoopcheck_story_supplemental_stopper TO hoopcheck_story_scan_login;
COMMIT;
