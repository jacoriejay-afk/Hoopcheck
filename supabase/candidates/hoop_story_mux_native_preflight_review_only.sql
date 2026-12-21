-- REVIEW ONLY: isolated Test no-spend capability. No provider/Storage call.
BEGIN;
CREATE ROLE hoopcheck_story_mux_preflight NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB;
GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO hoopcheck_story_mux_preflight;
CREATE FUNCTION hoopcheck_story_inspection.read_story_mux_held_preflight()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'hoopcheck_story_mux_preflight' OR current_setting('transaction_read_only') IS DISTINCT FROM 'on' THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('state','story_mux_held_no_spend',
  'noJobs',NOT EXISTS(SELECT FROM public.hoop_story_video_jobs) AND NOT EXISTS(SELECT FROM hoopcheck_story_inspection.machine_scans),
  'noPermits',NOT EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_permits),
  'noBurns',NOT EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_burns),
  'noCleanupAuthorizations',NOT EXISTS(SELECT FROM hoopcheck_story_inspection.mux_cleanup_authorizations),
  'allOff',EXISTS(SELECT FROM hoopcheck_story_inspection.config WHERE singleton AND NOT enabled)
   AND EXISTS(SELECT FROM hoopcheck_story_inspection.transcode_config WHERE singleton AND NOT enabled)
   AND EXISTS(SELECT FROM hoopcheck_story_inspection.review_config WHERE singleton AND NOT enabled)
   AND EXISTS(SELECT FROM hoopcheck_story_inspection.machine_config WHERE singleton AND NOT enabled)
   AND EXISTS(SELECT FROM hoopcheck_story_inspection.mux_cleanup_config WHERE singleton AND NOT enabled)
   AND EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_config WHERE singleton AND NOT enabled AND lifetime_max=0 AND lifetime_used=0 AND max_us_cents=0),
  'rolesSafe',(SELECT count(*)=6 AND bool_and(NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolinherit) FROM pg_roles WHERE rolname IN ('hoopcheck_story_mux_test_admitter','hoopcheck_story_mux_test_executor','hoopcheck_story_mux_test_stopper','hoopcheck_story_mux_cleanup_witness','hoopcheck_story_mux_cleanup_executor','hoopcheck_story_mux_preflight')),
  'privilegesSafe',NOT has_function_privilege('hoopcheck_story_mux_preflight','hoopcheck_story_inspection.arm_mux_test_permit(uuid,uuid,uuid,text,text,text,text,text,integer)','EXECUTE')
   AND NOT has_function_privilege('hoopcheck_story_mux_preflight','hoopcheck_story_inspection.reserve_mux_test_mutation(uuid,uuid,uuid,uuid,text,text,text,text,integer,text,text,text,text)','EXECUTE')
   AND NOT has_function_privilege('hoopcheck_story_mux_preflight','hoopcheck_story_inspection.stop_mux_test_permit(uuid,text,text)','EXECUTE')
   AND NOT has_function_privilege('hoopcheck_story_mux_preflight','hoopcheck_story_inspection.authorize_mux_cleanup(uuid,text,text,text,text,text,text,text,timestamptz)','EXECUTE')
   AND NOT has_function_privilege('hoopcheck_story_mux_preflight','hoopcheck_story_inspection.reserve_mux_cleanup(uuid,uuid,text,text,text,uuid,uuid,text,text,text,text)','EXECUTE')
   AND NOT has_table_privilege('hoopcheck_story_mux_preflight','hoopcheck_story_inspection.mux_test_permits','SELECT,INSERT,UPDATE,DELETE')
   AND NOT has_table_privilege('hoopcheck_story_mux_preflight','hoopcheck_story_inspection.mux_cleanup_authorizations','SELECT,INSERT,UPDATE,DELETE'));
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.read_story_mux_held_preflight() FROM PUBLIC,anon,authenticated,service_role,hoopcheck_story_mux_test_admitter,hoopcheck_story_mux_test_executor,hoopcheck_story_mux_test_stopper,hoopcheck_story_mux_cleanup_witness,hoopcheck_story_mux_cleanup_executor;
GRANT EXECUTE ON FUNCTION hoopcheck_story_inspection.read_story_mux_held_preflight() TO hoopcheck_story_mux_preflight;
COMMIT;
