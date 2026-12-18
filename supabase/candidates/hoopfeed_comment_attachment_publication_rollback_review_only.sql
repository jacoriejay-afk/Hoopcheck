-- REVIEW ONLY. Preserve journal/objects for separately authorised teardown.
BEGIN;
UPDATE hoopcheck_comment_attachment_private.policy SET lifecycle_accepted=false,enabled=false WHERE singleton;
REVOKE EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_publish(uuid,uuid,uuid,text,text),
 public.hoopfeed_comment_attachment_presence(uuid,uuid[]),public.hoopfeed_comment_attachment_receipt_status(uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_worker_locator(uuid,uuid),public.hoopfeed_comment_attachment_committed_locator(uuid,uuid),
 public.hoopfeed_comment_attachment_record_text(uuid,uuid,uuid,text) FROM service_role;
COMMIT;
