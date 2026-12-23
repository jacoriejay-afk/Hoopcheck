-- HoopStories machine-moderator role remedy, 2026-12-22.
-- Standalone micro-migration containing EXACTLY the role statements of
-- 20261222120400_hoop_story_video_automated_moderation.sql (file #5 of the
-- HoopStories promotion, PR #1750) and nothing else. Prepared under the
-- isolated baseline-chain task (owner's Dec 22, 2026 authorizations:
-- isolated installation 22:57, clone execution 23:19).
-- Purpose: the isolated acceptance project (oibsppyngtbfaitlxlvl) carries
-- file #5's tables and functions from the Dec 21 reviewed-default-off
-- variant installs, but the role hoopcheck_story_machine_moderator was
-- never created there. File #5 itself can never be re-run to fix that:
-- its CREATE TABLE machine_config aborts the transaction and rolls the
-- role creation back with it. Without the role, the lane is dead: the two
-- SECURITY DEFINER scan functions have EXECUTE revoked from
-- PUBLIC/anon/authenticated/service_role, are granted to this role only,
-- and both refuse to run unless current_setting('role') is exactly
-- 'hoopcheck_story_machine_moderator'.
-- APPLY CONDITIONS (all must hold in the target; install pack
-- hoopstories-isolated-install-pack-2026-12-22.md SS3 + Appendix A4):
--  1. pg_roles confirms the role is genuinely absent in the target.
--  2. The live claim/finish function bodies gate on the exact literal
--     'hoopcheck_story_machine_moderator' (Appendix A4 prosrc check).
--     The isolated variant definitions are DB-only (no source exists in
--     this repo), so this is an install-time verification, not a source
--     fact; if the bodies gate on a different literal, do NOT apply --
--     the remedy goes back to review with the actual literal.
--  3. The target already carries file #5's other objects (machine_config,
--     machine_scans, both scan functions). In an environment where file
--     #5 ran in full (e.g. any fresh migration run), this file must NOT
--     be applied: CREATE ROLE fails and the transaction rolls back,
--     creating nothing.
-- Enables nothing: the role is NOLOGIN and machine_config stays false.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
CREATE ROLE hoopcheck_story_machine_moderator NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO hoopcheck_story_machine_moderator;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.claim_machine_story_scan(uuid),hoopcheck_story_inspection.finish_machine_story_scan(uuid,uuid,uuid,text,text,text,text,text) TO hoopcheck_story_machine_moderator;
COMMIT;
