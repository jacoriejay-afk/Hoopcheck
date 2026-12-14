-- REVIEW ONLY. Pause affected workers before removing the proof.
BEGIN;
DROP FUNCTION IF EXISTS public.verify_approved_deletion_provider_catalog_absent(uuid,uuid,uuid,text);
DROP FUNCTION IF EXISTS hoopcheck_deletion_private.verify_provider_catalog_erasure(uuid,uuid,uuid,text);
COMMIT;
