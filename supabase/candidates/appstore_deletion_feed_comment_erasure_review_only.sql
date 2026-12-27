-- REVIEW ONLY. Requires the existing deletion worker, freeze and private-rows
-- candidates plus independently approved legal and dependency scope. No work
-- is enabled. Integrates the feed-comment erasure surface approved by the
-- owner directive of Dec 25, 2026 (hard delete, replies detach; see
-- docs/account-deletion-feed-comment-erasure-decision-2026-12-25.md).
BEGIN;
CREATE TABLE hoopcheck_deletion_private.feed_comment_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 authored_content_cleared boolean NOT NULL DEFAULT false,
 dependency_review_cleared boolean NOT NULL DEFAULT false,
 attachment_teardown_cleared boolean NOT NULL DEFAULT false,
 legal_hold_cleared boolean NOT NULL DEFAULT false
);
CREATE TABLE hoopcheck_deletion_private.feed_comment_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 feed_comments bigint NOT NULL CHECK(feed_comments>=0),
 fan_comments bigint NOT NULL CHECK(fan_comments>=0),
 replies_detached bigint NOT NULL CHECK(replies_detached>=0),
 checks_by_subject bigint NOT NULL CHECK(checks_by_subject>=0),
 checks_on_subject_comments bigint NOT NULL CHECK(checks_on_subject_comments>=0),
 inline_attachments bigint NOT NULL CHECK(inline_attachments>=0),
 journal_attachments bigint NOT NULL CHECK(journal_attachments>=0)
);
ALTER TABLE hoopcheck_deletion_private.feed_comment_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.feed_comment_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.feed_comment_approvals,hoopcheck_deletion_private.feed_comment_receipts FROM PUBLIC,anon,authenticated,service_role;

-- Drift guard (owner-residuals idiom: fail closed on drift). The erasure
-- rests on the exact reviewed comment surface: feed_post_comments carries
-- exactly (id, post_id, author_id, body, created_at, parent_id), the
-- reply-parent FK still detaches replies via ON DELETE SET NULL (parent_id)
-- -- the disposition rests on it; if it ever changes, erasure must stop,
-- not improvise -- and fan_feed_comments carries exactly
-- (id, post_id, author_id, body, created_at).
CREATE FUNCTION hoopcheck_deletion_private.feed_comment_surface_intact() RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path='' AS $guard$
DECLARE cols text;
BEGIN
 SELECT pg_catalog.string_agg(a.attname,',' ORDER BY a.attname) INTO cols
 FROM pg_catalog.pg_attribute a
 JOIN pg_catalog.pg_class c ON c.oid=a.attrelid
 JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname='feed_post_comments' AND a.attnum>0 AND NOT a.attisdropped;
 IF cols IS DISTINCT FROM 'author_id,body,created_at,id,parent_id,post_id' THEN RETURN false; END IF;
 SELECT pg_catalog.string_agg(a.attname,',' ORDER BY a.attname) INTO cols
 FROM pg_catalog.pg_attribute a
 JOIN pg_catalog.pg_class c ON c.oid=a.attrelid
 JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname='fan_feed_comments' AND a.attnum>0 AND NOT a.attisdropped;
 IF cols IS DISTINCT FROM 'author_id,body,created_at,id,post_id' THEN RETURN false; END IF;
 RETURN EXISTS(
  SELECT 1 FROM pg_catalog.pg_constraint f
  WHERE f.conrelid='public.feed_post_comments'::pg_catalog.regclass
   AND f.confrelid='public.feed_post_comments'::pg_catalog.regclass
   AND f.contype='f'
   AND pg_catalog.pg_get_constraintdef(f.oid) LIKE '%ON DELETE SET NULL (parent_id)%');
END $guard$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.feed_comment_surface_intact() FROM PUBLIC,anon,authenticated,service_role;

-- Absence proof for the comment surface. The optional checks and attachment
-- schemas are guarded: in a project where a generation was never installed
-- its term is vacuous. Journal metadata is part of absence: the erase purges
-- it, so any surviving owned journal row means erasure did not complete.
CREATE FUNCTION hoopcheck_deletion_private.feed_comments_absent(p_request uuid,p_owner uuid) RETURNS boolean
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
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.feed_comments_absent(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.feed_comment_step(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_verify boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE version text; feed_count bigint; fan_count bigint; detached bigint; checks_by bigint; checks_on bigint; inline_count bigint; journal_count bigint; preflight jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_verify IS NULL OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=(CASE WHEN p_verify THEN 10 ELSE 8 END)
 FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.feed_comment_receipts e WHERE e.request_id=p_request AND e.policy_version=version) THEN
  RETURN hoopcheck_deletion_private.feed_comments_absent(p_request,p_owner)
    AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
 END IF;
 IF p_verify THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.feed_comment_approvals a WHERE a.request_id=p_request AND a.policy_version=version
 AND a.authored_content_cleared AND a.dependency_review_cleared AND a.attachment_teardown_cleared AND a.legal_hold_cleared FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF NOT hoopcheck_deletion_private.feed_comment_surface_intact()
 THEN RAISE EXCEPTION 'Reviewed feed comment dependency drift'; END IF;
 -- Attachment stage first: journal objects must already be settled through
 -- the step-7 storage catalog removal (claim/settle stay the attachment
 -- system's own functions; the catalog removal produces the proof settle
 -- requires). Unsettled owned journal rows refuse the erase, exactly as an
 -- unresolved provider cleanup refuses step 7. Settled metadata is purged
 -- so journal rows cannot outlive the comments they describe.
 journal_count:=0;
 IF pg_catalog.to_regclass('hoopcheck_comment_attachment_private.journal') IS NOT NULL THEN
  preflight:=hoopcheck_comment_attachment_private.frozen_erasure_preflight(p_owner);
  IF (preflight->>'unresolved_objects')::bigint IS DISTINCT FROM 0 THEN RETURN false; END IF;
  journal_count:=hoopcheck_comment_attachment_private.purge_frozen_receipts(p_owner);
 END IF;
 -- Pre-delete counts for the receipt: counts only, never bodies, comment
 -- ids or counterpart user ids. Other users' replies to the subject's
 -- comments are counted as they detach; they are never in the delete set.
 SELECT count(*) INTO detached FROM public.feed_post_comments c
 WHERE c.author_id<>p_owner AND c.parent_id IN (SELECT id FROM public.feed_post_comments WHERE author_id=p_owner);
 checks_on:=0; inline_count:=0;
 IF pg_catalog.to_regclass('hoopcheck_comment_checks_private.hoopfeed_checks') IS NOT NULL THEN
  SELECT count(*) INTO checks_on FROM hoopcheck_comment_checks_private.hoopfeed_checks h
  JOIN public.feed_post_comments c ON c.id=h.comment_id WHERE c.author_id=p_owner;
 END IF;
 IF pg_catalog.to_regclass('hoopcheck_comment_attachment_private.inline_media') IS NOT NULL THEN
  SELECT count(*) INTO inline_count FROM hoopcheck_comment_attachment_private.inline_media im
  JOIN public.feed_post_comments c ON c.id=im.comment_id WHERE c.author_id=p_owner;
 END IF;
 -- Checks by the subject on other users' comments are the subject's own
 -- interaction data; checks on the subject's comments cascade with them.
 checks_by:=0;
 IF pg_catalog.to_regclass('hoopcheck_comment_checks_private.hoopfeed_checks') IS NOT NULL THEN
  DELETE FROM hoopcheck_comment_checks_private.hoopfeed_checks WHERE actor_id=p_owner;
  GET DIAGNOSTICS checks_by=ROW_COUNT;
 END IF;
 -- Hard delete by author, before the residual sweep and the profile delete:
 -- the parent FK detaches other users' replies to top-level on the same
 -- post (the platform's own comment-delete semantics), the post FK is
 -- untouched, and other users' comments are never selected.
 DELETE FROM public.feed_post_comments WHERE author_id=p_owner;
 GET DIAGNOSTICS feed_count=ROW_COUNT;
 DELETE FROM public.fan_feed_comments WHERE author_id=p_owner;
 GET DIAGNOSTICS fan_count=ROW_COUNT;
 IF NOT hoopcheck_deletion_private.feed_comments_absent(p_request,p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Feed comment erasure not verified'; END IF;
 INSERT INTO hoopcheck_deletion_private.feed_comment_receipts VALUES(p_request,version,feed_count,fan_count,detached,checks_by,checks_on,inline_count,journal_count);
 DELETE FROM hoopcheck_deletion_private.feed_comment_approvals WHERE request_id=p_request;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.feed_comment_step(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.feed_comment_step(uuid,uuid,uuid,text,boolean) TO service_role;
CREATE FUNCTION public.erase_approved_deletion_feed_comments(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.feed_comment_step(p_request,p_owner,p_fence,p_policy,false)
$f$;
CREATE FUNCTION public.verify_approved_deletion_feed_comments_absent(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.feed_comment_step(p_request,p_owner,p_fence,p_policy,true)
$f$;
REVOKE ALL ON FUNCTION public.erase_approved_deletion_feed_comments(uuid,uuid,uuid,text),public.verify_approved_deletion_feed_comments_absent(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.erase_approved_deletion_feed_comments(uuid,uuid,uuid,text),public.verify_approved_deletion_feed_comments_absent(uuid,uuid,uuid,text) TO service_role;
COMMIT;
