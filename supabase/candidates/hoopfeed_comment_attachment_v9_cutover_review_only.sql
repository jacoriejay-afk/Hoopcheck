-- REVIEW ONLY: the separately-reviewed cutover the v5 bridge candidate
-- defers to ("Public wrapper is defined without grants. Add an
-- authenticated grant only in a separately-reviewed cutover; a request
-- never falls back to V5 after error.").
--
-- Extracted verbatim, in rehearsed order, from the acceptance rehearsal in
-- scripts/test-account-export-comment-v5-bridge-isolated.mjs: the wrapper
-- grant (formerly inline at line 102), the lane admission policies (line
-- 115) and the legacy-media / release-acceptance / media-RPC grant block
-- (lines 128-132). The rehearsal now executes THIS file section by section,
-- so the statements below are the rehearsed statements, not a copy.
--
-- Deliberately NOT extracted (fixture-only rehearsal statements, flagged in
-- the extraction report): the line-115 tweak
-- "UPDATE hoopcheck_export_private.policy SET max_attempts=2" (a retry
-- fixture; this cutover never touches the main export policy) and the
-- lines 120/124 comment_v9_worker_policy off/on toggles (the rehearsal's
-- pause/resume proof, not an activation step).
--
-- APPLY ONCE, as the final V9 step, only after every lane candidate is
-- installed in the reviewed order (inline baseline -> inline export ->
-- inline export RPC -> v5 bridge -> legacy media -> scheduler -> V9-only legacy media lane fence) and only
-- after the isolated rehearsal has produced the signed-transport and
-- client-compatibility acceptance evidence that the release-policy UPDATE
-- in section 3 records. The main export policy singleton is never touched:
-- it must stay enabled at 'owned-records-v5-comment-checks' before, during
-- and after this cutover. No scheduler, environment variable or client
-- switch is changed by this file.
--
-- Note on the media_policy UPDATE in section 3: its limits
-- (max_objects=100, max_file_bytes=1000000) are the rehearsed values, kept
-- verbatim because media_policy's CHECK forbids enabling the row while
-- either limit is NULL and no other values exist in source. They bound
-- only the pre-existing legacy media lane; the operator confirms them as
-- the intended production bounds before applying.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks')
 OR to_regclass('hoopcheck_export_private.inline_comment_policy') IS NULL
 OR to_regclass('hoopcheck_export_private.comment_v9_worker_policy') IS NULL
 OR to_regclass('hoopcheck_export_private.comment_v9_legacy_media_policy') IS NULL
 OR to_regclass('hoopcheck_export_private.comment_v9_release_policy') IS NULL
 OR to_regclass('hoopcheck_export_private.media_policy') IS NULL
 OR to_regprocedure('public.account_export_job_v9(text,uuid,bigint,text)') IS NULL
 OR to_regprocedure('public.account_export_inline_comment_manifest(uuid,uuid)') IS NULL
 OR to_regprocedure('public.account_export_inline_comment_download(uuid,uuid)') IS NULL
 OR to_regprocedure('hoopcheck_export_private.comment_v9_ready()') IS NULL
 THEN RAISE EXCEPTION 'V9 comment-media lane baseline incomplete; no cutover'; END IF;
 IF hoopcheck_export_private.comment_v9_ready()
 THEN RAISE EXCEPTION 'V9 comment-media cutover already applied; apply once'; END IF;
 -- The global original-media switch must never re-open the existing V5
 -- record-only lane. Require all four exact V9-only legacy media functions
 -- before recording the separately obtained V9 acceptance or changing flags.
 IF EXISTS (SELECT 1 FROM (VALUES
   ('hoopcheck_export_private.owner_media_manifest(uuid,uuid)','371e479d2aa7ba3d01bd467d5fd94ffc'),
   ('hoopcheck_export_private.resolve_media(uuid,uuid,uuid)','14d43b16989445205fed6cc51d5c16a4'),
   ('hoopcheck_export_private.prepare_media_inventory(uuid)','815c9499113175dd45d2e9cddf4dc134'),
   ('hoopcheck_export_private.prepare_next_media_inventory()','0214d935e6f102164535206fec454600')
 ) v(signature,expected)
 WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
   WHERE p.oid=pg_catalog.to_regprocedure(v.signature) AND pg_catalog.md5(p.prosrc)=v.expected))
 THEN RAISE EXCEPTION 'V9-only legacy media lane fence not installed'; END IF;
 -- Apply only to the exact still-dark cutover; do not overwrite a partially
 -- applied or independently configured global media policy.
 IF NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.media_policy WHERE singleton AND NOT enabled AND max_objects IS NULL AND max_file_bytes IS NULL FOR SHARE)
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled FOR SHARE)
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.comment_v9_legacy_media_policy WHERE singleton AND NOT enabled FOR SHARE)
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND NOT enabled AND max_objects IS NULL AND accepted_scope IS NULL FOR SHARE)
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled AND NOT signed_transport_accepted AND NOT client_compatibility_accepted FOR SHARE)
 OR pg_catalog.has_function_privilege('authenticated','public.account_export_job_v9(text,uuid,bigint,text)','EXECUTE')
 THEN RAISE EXCEPTION 'V9 cutover is not at its reviewed dark boundary'; END IF;
END $guard$;
-- ==== CUTOVER SECTION 1: public wrapper grant ====
GRANT EXECUTE ON FUNCTION public.account_export_job_v9(text,uuid,bigint,text) TO authenticated;
-- ==== CUTOVER SECTION 2: lane admission policies ====
UPDATE hoopcheck_export_private.comment_v9_worker_policy SET enabled=true;
UPDATE hoopcheck_export_private.inline_comment_policy SET enabled=true,accepted_scope='owned-records-v9-comment-media',max_objects=200;
-- ==== CUTOVER SECTION 3: legacy media, release acceptance, media RPC grants ====
UPDATE hoopcheck_export_private.comment_v9_legacy_media_policy SET enabled=true;
UPDATE hoopcheck_export_private.media_policy SET enabled=true,max_objects=100,max_file_bytes=1000000;
UPDATE hoopcheck_export_private.comment_v9_release_policy SET enabled=true,signed_transport_accepted=true,client_compatibility_accepted=true;
GRANT EXECUTE ON FUNCTION public.account_export_inline_comment_manifest(uuid,uuid),public.account_export_inline_comment_download(uuid,uuid) TO authenticated;
DO $postflight$
BEGIN
 IF NOT hoopcheck_export_private.comment_v9_ready()
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks')
 THEN RAISE EXCEPTION 'V9 cutover readiness or V5 preservation proof failed'; END IF;
END $postflight$;
COMMIT;
-- READBACK (run after COMMIT; every result must match the expectation):
-- SELECT hoopcheck_export_private.comment_v9_ready(); -- true
-- SELECT singleton,enabled,scope_version FROM hoopcheck_export_private.policy;
--   -- true, true, 'owned-records-v5-comment-checks' (unchanged by this file)
-- SELECT singleton,enabled,signed_transport_accepted,client_compatibility_accepted
--   FROM hoopcheck_export_private.comment_v9_release_policy; -- all true
-- SELECT singleton,enabled FROM hoopcheck_export_private.comment_v9_worker_policy; -- true
-- SELECT singleton,enabled FROM hoopcheck_export_private.comment_v9_legacy_media_policy; -- true
-- SELECT singleton,enabled,accepted_scope,max_objects
--   FROM hoopcheck_export_private.inline_comment_policy;
--   -- true, true, 'owned-records-v9-comment-media', 200
-- SELECT singleton,enabled,max_objects,max_file_bytes
--   FROM hoopcheck_export_private.media_policy; -- true, true, 100, 1000000
-- SELECT pg_catalog.has_function_privilege('authenticated','public.account_export_job_v9(text,uuid,bigint,text)','EXECUTE'),
--        pg_catalog.has_function_privilege('authenticated','public.account_export_inline_comment_manifest(uuid,uuid)','EXECUTE'),
--        pg_catalog.has_function_privilege('authenticated','public.account_export_inline_comment_download(uuid,uuid)','EXECUTE');
--   -- true, true, true
