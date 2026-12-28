BEGIN READ ONLY;SET LOCAL search_path='';
SELECT (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.v9_provision_recovery_exact(uuid,text,text,text,text,text,text)'))='7342d10fd857147853ebfb2165583e7c'
 AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text)'))='6f4cb8893b924aa24243720092c15e25'
 AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.release_scheduler_fence(uuid,text,text,text)'))='6b15bfb0211d3dcd6f90dfc56788ace9'
 AND to_regprocedure('hoopcheck_v9_provision_private.recovery_revision_authorized(hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval)') IS NULL
 AND NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid=to_regclass('hoopcheck_v9_provision_private.cleanup_approval') AND attname LIKE 'successor_%' AND NOT attisdropped)
 AND NOT EXISTS(SELECT FROM hoopcheck_v9_provision_private.cleanup_approval)
 AND EXISTS(SELECT FROM hoopcheck_v9_provision_private.permit WHERE id='e5c72cbe-8417-4750-92d1-d41579854827' AND run_id='52283184173' AND revision='7436756eca65e06b6a357b1f05f89adcb8d17a0e' AND state='reserved' AND owner_id IS NULL AND observer_id IS NULL AND post_id IS NULL)
 AND EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id='e5c72cbe-8417-4750-92d1-d41579854827' AND run_id='52283184173' AND revision='7436756eca65e06b6a357b1f05f89adcb8d17a0e') AS exact_successor_rollback_absent;
ROLLBACK;
