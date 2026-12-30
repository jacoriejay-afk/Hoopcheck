-- REVIEW ONLY / ROLLBACK ONLY. Production Step 8 prerequisites.
-- Preserve the two exact HoopFeed opt-out triggers; install existing reviewed
-- feed-comment and attachment teardown proofs without activating any feature.
-- No requests, approvals, provider calls, deletion effects, notification gates or scheduler changes.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF current_user<>'postgres'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_continuation_permit c
   JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=c.request_id
   JOIN hoopcheck_deletion_private.completion_delivery d ON d.request_id=c.request_id
   WHERE c.closed_at IS NULL AND c.expires_at>clock_timestamp() AND w.next_step=8
   AND w.fence IS NULL AND w.lease_until IS NULL AND d.first_attempt_at IS NULL
   AND (SELECT array_agg(step_number ORDER BY step_number) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=c.request_id)=ARRAY[1,2,3,4,5,6,7])
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid='hoopcheck_deletion_private.erase_private_preferences(uuid,uuid,uuid)'::regprocedure
   AND md5(prosrc)='883fda8afba84c5b04facb5962a6cef2' AND proowner='postgres'::regrole AND prosecdef
   AND proacl::text='{postgres=X/postgres,service_role=X/postgres}' AND proconfig=ARRAY['search_path=""'])
 OR to_regclass('hoopcheck_deletion_private.feed_comment_approvals') IS NOT NULL
 OR to_regclass('hoopcheck_deletion_private.feed_comment_receipts') IS NOT NULL
 OR to_regprocedure('hoopcheck_deletion_private.preference_optout_triggers_intact()') IS NOT NULL
 OR to_regprocedure('hoopcheck_comment_attachment_private.frozen_erasure_preflight(uuid)') IS NOT NULL
 OR to_regprocedure('hoopcheck_comment_attachment_private.purge_frozen_receipts(uuid)') IS NOT NULL
 OR to_regprocedure('public.erase_approved_deletion_feed_comments(uuid,uuid,uuid,text)') IS NOT NULL
 OR to_regprocedure('public.verify_approved_deletion_feed_comments_absent(uuid,uuid,uuid,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact Step 8 prerequisite preimage held'; END IF;
END $pre$;
LOCK TABLE hoopcheck_deletion_private.worker_state, public.account_deletion_requests, hoopcheck_deletion_private.config, hoopcheck_deletion_private.worker_config,
 public.user_preferences,public.feed_post_comments,public.fan_feed_comments IN SHARE ROW EXCLUSIVE MODE NOWAIT;

-- Match exactly the two reviewed row-level AFTER DELETE/UPDATE opt-out
-- triggers. Both functions delete only consent for OLD.user_id on DELETE.
-- All additional triggers or function/ACL drift continue to hold.
CREATE FUNCTION hoopcheck_deletion_private.preference_optout_triggers_intact()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT (SELECT count(*) FROM pg_trigger WHERE tgrelid='public.user_preferences'::regclass AND NOT tgisinternal)=2
 AND NOT EXISTS(SELECT FROM (VALUES
   ('retire_check_master_optout','hoopfeed_check_alert_private.retire_consent_on_optout()','81db91f96252b1a4c13e5ec8937e0ba2','4b578193f1c77cbd84a25e564e14a51c'),
   ('retire_comment_alert_master_optout','hoopfeed_comment_alert_private.retire_consent_on_optout()','f285bb659ade38fc4694bd5d0b7c8001','b8e8db6d889a5ffe13bb05eef7959941')
 )e(name,fn,pin,trig_pin)
 WHERE NOT EXISTS(SELECT FROM pg_trigger g JOIN pg_proc p ON p.oid=g.tgfoid
   WHERE g.tgrelid='public.user_preferences'::regclass AND NOT g.tgisinternal AND g.tgname=e.name AND g.tgfoid=to_regprocedure(e.fn)
   AND g.tgtype=25 AND g.tgenabled='O' AND g.tgnargs=0 AND g.tgconstraint=0 AND g.tgqual IS NULL
   AND md5(pg_get_triggerdef(g.oid))=e.trig_pin AND md5(p.prosrc)=e.pin AND p.prosecdef
   AND p.proowner='postgres'::regrole AND p.proacl::text='{postgres=X/postgres}' AND p.proconfig=ARRAY['search_path=""']))
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.preference_optout_triggers_intact() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.erase_private_preferences(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 tables text[]:=ARRAY['fan_feed_archives','fan_live_game_reminders','feed_post_archives','feed_post_bookmarks','user_preferences','user_watchlists'];
 t text; relation oid; remaining boolean;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 PERFORM 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT public.assert_account_deletion_worker(p_request,p_owner,p_fence)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request AND w.next_step=8)
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request AND r.step_number BETWEEN 1 AND 7)<>7
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RETURN false; END IF;
 -- Fixed allowlist only. Validate every relation and hold a lock against
 -- schema changes before starting any deletes. Fail atomically on drift.
 FOREACH t IN ARRAY tables LOOP
  relation:=to_regclass(format('public.%I',t));
  IF relation IS NULL THEN RAISE EXCEPTION 'Approved preference table missing'; END IF;
  EXECUTE format('LOCK TABLE public.%I IN SHARE ROW EXCLUSIVE MODE',t);
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c WHERE c.oid=relation AND c.relkind='r')
  OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=relation AND a.attname='user_id' AND a.atttypid='uuid'::regtype AND NOT a.attisdropped)
  OR EXISTS(SELECT 1 FROM pg_catalog.pg_constraint c WHERE c.contype='f' AND c.confrelid=relation)
  OR (CASE WHEN t='user_preferences' THEN NOT hoopcheck_deletion_private.preference_optout_triggers_intact()
       ELSE EXISTS(SELECT 1 FROM pg_catalog.pg_trigger g WHERE g.tgrelid=relation AND NOT g.tgisinternal) END)
  OR EXISTS(SELECT 1 FROM pg_catalog.pg_rewrite rw WHERE rw.ev_class=relation)
  OR EXISTS(SELECT 1 FROM pg_catalog.pg_inherits i WHERE i.inhrelid=relation OR i.inhparent=relation)
  THEN RAISE EXCEPTION 'Preference cleanup scope drift'; END IF;
 END LOOP;
 IF NOT public.assert_account_deletion_worker(p_request,p_owner,p_fence) THEN RETURN false; END IF;
 FOREACH t IN ARRAY tables LOOP
  EXECUTE format('DELETE FROM public.%I WHERE user_id=$1',t) USING p_owner;
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM public.%I WHERE user_id=$1)',t) INTO remaining USING p_owner;
  IF remaining THEN RAISE EXCEPTION 'Preference cleanup not confirmed'; END IF;
 END LOOP;
 IF NOT public.assert_account_deletion_worker(p_request,p_owner,p_fence) THEN RAISE EXCEPTION 'Preference cleanup lease expired' USING ERRCODE='42501'; END IF;
 RETURN true;
END $function$;


-- Exact existing reviewed teardown helpers, extracted without changes from
-- supabase/candidates/hoopfeed_comment_attachment_privacy_review_only.sql.
CREATE FUNCTION hoopcheck_comment_attachment_private.frozen_erasure_preflight(p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE pending bigint; ready bigint;
BEGIN
 IF p_owner IS NULL THEN RAISE EXCEPTION 'Frozen owner required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
 THEN RAISE EXCEPTION 'Frozen owner required' USING ERRCODE='42501'; END IF;
 SELECT count(*) FILTER(WHERE NOT complete),count(*) FILTER(WHERE complete) INTO pending,ready
 FROM (SELECT
   (j.stage='admitted' AND j.review_proof IS NULL AND j.canonical_sha IS NULL AND j.storage_version IS NULL
    AND (to_jsonb(j)->>'comment_id') IS NULL AND j.media_type IS NULL AND j.storage_fence IS NULL AND j.cleanup_lease IS NULL AND j.cleanup_proof IS NULL)
   OR (j.stage='removed' AND j.storage_version IS NOT NULL AND j.storage_fence IS NOT NULL
    AND j.cleanup_lease IS NOT NULL AND j.cleanup_proof IS NOT NULL) AS complete
  FROM hoopcheck_comment_attachment_private.journal j WHERE j.owner=p_owner) q;
 RETURN jsonb_build_object('unresolved_objects',pending,'purgeable_receipts',ready);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.frozen_erasure_preflight(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_comment_attachment_private.purge_frozen_receipts(p_owner uuid)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE report jsonb; n bigint;
BEGIN
 report:=hoopcheck_comment_attachment_private.frozen_erasure_preflight(p_owner);
 IF report->>'unresolved_objects' IS DISTINCT FROM '0'
 THEN RAISE EXCEPTION 'Comment attachment provider cleanup incomplete' USING ERRCODE='55000'; END IF;
 DELETE FROM hoopcheck_comment_attachment_private.journal j WHERE j.owner=p_owner;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.purge_frozen_receipts(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Exact existing reviewed feed comment worker candidate, from
-- supabase/candidates/appstore_deletion_feed_comment_erasure_review_only.sql,
-- with only its enclosing transaction replaced by this guarded transaction.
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

DO $post$
DECLARE o uuid; r uuid;
BEGIN
 SELECT owner_id,request_id INTO o,r FROM hoopcheck_deletion_private.production_ordinary_continuation_permit WHERE singleton AND closed_at IS NULL;
 IF o IS NULL OR r IS NULL OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR NOT hoopcheck_deletion_private.preference_optout_triggers_intact()
 OR NOT hoopcheck_deletion_private.feed_comment_surface_intact()
 OR NOT hoopcheck_deletion_private.feed_comments_absent(r,o)
 OR EXISTS(SELECT FROM hoopcheck_comment_checks_private.fanfeed_checks WHERE actor_id=o)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media WHERE owner=o)
 OR (hoopcheck_comment_attachment_private.frozen_erasure_preflight(o)->>'unresolved_objects') IS DISTINCT FROM '0'
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.feed_comment_approvals)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.feed_comment_receipts)
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) v(role)
   WHERE has_table_privilege(v.role,'hoopcheck_deletion_private.feed_comment_approvals','SELECT,INSERT,UPDATE,DELETE')
   OR has_table_privilege(v.role,'hoopcheck_deletion_private.feed_comment_receipts','SELECT,INSERT,UPDATE,DELETE')
   OR has_function_privilege(v.role,'hoopcheck_deletion_private.preference_optout_triggers_intact()','EXECUTE')
   OR has_function_privilege(v.role,'hoopcheck_comment_attachment_private.purge_frozen_receipts(uuid)','EXECUTE')
   OR has_function_privilege(v.role,'hoopcheck_comment_attachment_private.frozen_erasure_preflight(uuid)','EXECUTE'))
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated')) v(role)
   WHERE has_function_privilege(v.role,'public.erase_approved_deletion_feed_comments(uuid,uuid,uuid,text)','EXECUTE')
    OR has_function_privilege(v.role,'public.verify_approved_deletion_feed_comments_absent(uuid,uuid,uuid,text)','EXECUTE'))
 THEN RAISE EXCEPTION 'Exact Step 8 prerequisite postimage held'; END IF;
END $post$;
ROLLBACK;
