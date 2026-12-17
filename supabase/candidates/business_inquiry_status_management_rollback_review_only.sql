-- Revert the application before this rollback. Preserve recorded status and
-- versions, along with all inquiry content. The original inbox RPC stays live.
-- To re-enable, restore the 3 function definitions/privileges from the forward
-- migration (without re-running the ADD COLUMN statements).
BEGIN;
DROP FUNCTION IF EXISTS public.admin_set_public_business_inquiry_status(uuid,integer,text);
DROP FUNCTION IF EXISTS public.admin_list_public_business_inquiries_v2(text,integer);
DROP FUNCTION IF EXISTS hoopcheck_security.require_business_inquiry_owner();
COMMIT;
