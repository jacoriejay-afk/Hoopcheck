-- REVIEW ONLY: this function has no independent data to remove.
BEGIN;
DROP FUNCTION IF EXISTS public.hoopfeed_comment_attachment_target(uuid,uuid);
COMMIT;
