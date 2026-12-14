-- REVIEW ONLY. Pause affected workers first; never run during active cleanup.
BEGIN;
DROP FUNCTION IF EXISTS public.read_approved_deletion_storage(uuid,uuid,uuid,text,text,text);
DROP FUNCTION IF EXISTS hoopcheck_deletion_private.read_approved_deletion_storage(uuid,uuid,uuid,text,text,text);
DROP FUNCTION IF EXISTS hoopcheck_deletion_private.legacy_group_attachment_owner(uuid,text,uuid);
-- Preserve any matching approvals for audit and explicit policy disposition.
COMMIT;
