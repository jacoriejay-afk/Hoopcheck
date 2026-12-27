-- Review-only exact function replacement; no deletion, scope approval, or flag activation.
BEGIN;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.feed_comments_absent(p_request uuid,p_owner uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path='' AS $f$
BEGIN
 IF EXISTS(SELECT FROM public.feed_post_comments WHERE author_id=p_owner) THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM public.fan_feed_comments WHERE author_id=p_owner) THEN RETURN false; END IF;
 IF pg_catalog.to_regclass('hoopcheck_comment_checks_private.hoopfeed_checks') IS NOT NULL THEN
  IF EXISTS(SELECT FROM hoopcheck_comment_checks_private.hoopfeed_checks WHERE actor_id=p_owner) THEN RETURN false; END IF;
 END IF;
 IF pg_catalog.to_regclass('hoopcheck_comment_attachment_private.inline_media') IS NOT NULL THEN
  IF EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media im
  JOIN public.feed_post_comments c ON c.id=im.comment_id WHERE c.author_id=p_owner) THEN RETURN false; END IF;
 END IF;
 IF pg_catalog.to_regclass('hoopcheck_comment_attachment_private.journal') IS NOT NULL THEN
  IF EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal WHERE owner=p_owner) THEN RETURN false; END IF;
 END IF;
 RETURN true;
END $f$;

COMMIT;
