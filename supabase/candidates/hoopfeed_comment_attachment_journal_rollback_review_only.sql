-- REVIEW ONLY: stop admission and sealing without losing any metadata needed
-- to reconcile a private object. Any authorised cleanup job may continue.
BEGIN;
UPDATE hoopcheck_comment_attachment_private.policy SET enabled=false WHERE singleton;
REVOKE EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_admit(uuid,uuid,uuid,text),public.hoopfeed_comment_attachment_seal_receipt(uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_claim_review(uuid,uuid,text,text,text,uuid),
 public.hoopfeed_comment_attachment_record_storage(uuid,uuid,uuid,text,text) FROM service_role;
COMMIT;
