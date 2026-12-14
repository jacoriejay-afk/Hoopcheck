-- REVIEW ONLY. Requires the approved worker, freeze and retained-data policy.
-- No defaults, registration, data writes on install, or complete-erasure claim.
BEGIN;
CREATE TABLE hoopcheck_deletion_private.owner_residual_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 owner_residuals_cleared boolean NOT NULL DEFAULT false,
 dependency_review_cleared boolean NOT NULL DEFAULT false,
 related_writes_frozen boolean NOT NULL DEFAULT false,
 legal_hold_cleared boolean NOT NULL DEFAULT false
);
CREATE TABLE hoopcheck_deletion_private.owner_residual_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 travel_preferences bigint NOT NULL CHECK(travel_preferences>=0),
 live_presence bigint NOT NULL CHECK(live_presence>=0),
 own_live_chat_controls bigint NOT NULL CHECK(own_live_chat_controls>=0)
);
ALTER TABLE hoopcheck_deletion_private.owner_residual_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.owner_residual_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.owner_residual_approvals,hoopcheck_deletion_private.owner_residual_receipts FROM PUBLIC,anon,authenticated,service_role;

-- Read only. Names and UUID columns are fixed below, never accepted from a caller.
CREATE FUNCTION hoopcheck_deletion_private.bound_owner_row_exists(ns text,tab text,col text,p_owner uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE rel oid; found_row boolean;
BEGIN
 rel := to_regclass(format('%I.%I',ns,tab));
 IF rel IS NULL OR NOT EXISTS(SELECT FROM pg_catalog.pg_class c WHERE c.oid=rel AND c.relkind='r')
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid=rel AND a.attname=col AND a.atttypid='uuid'::regtype AND NOT a.attisdropped)
 THEN RAISE EXCEPTION 'Expected erasure review relation unavailable'; END IF;
 EXECUTE format('SELECT EXISTS(SELECT FROM %I.%I WHERE %I=$1)',ns,tab,col) INTO found_row USING p_owner;
 RETURN found_row;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.bound_owner_row_exists(text,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.known_shared_cascade_clear(p_owner uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE link record;
BEGIN
 -- Read these known cross-user/provider relationships before Auth deletion.
 -- A row needs a separate reviewed treatment. Never delete another person's
 -- block/mute, conversation, support evidence or verification receipt here.
 FOR link IN SELECT * FROM (VALUES
  ('feed_posts','author_id'),
  ('fan_feed_posts','author_id'),
  ('hoop_group_posts','author_id'),
  ('player_contact_requests','requester_id'),
  ('player_contact_requests','player_id'),
  ('player_contact_messages','sender_id'),
  ('support_tickets','requester_id'),
  ('identity_verification_sessions','user_id'),
  ('native2_highlight_assets','owner_id'),
  ('native2_verification_video_assets','owner_id'),
  ('fan_live_chat_user_controls','target_user_id'),
  ('user_blocks','blocked_id'),
  ('user_blocks','blocker_id')
 ) AS t(tab,col)
 LOOP
  IF hoopcheck_deletion_private.bound_owner_row_exists('public',link.tab,link.col,p_owner) THEN RETURN false; END IF;
 END LOOP;
 IF to_regnamespace('hoopcheck_private_group') IS NOT NULL THEN
  FOR link IN SELECT * FROM (VALUES ('groups','creator_id'),('members','user_id'),('invites','user_id'),('invites','inviter_id'),('messages','sender_id')) AS t(tab,col)
  LOOP
   IF hoopcheck_deletion_private.bound_owner_row_exists('hoopcheck_private_group',link.tab,link.col,p_owner) THEN RETURN false; END IF;
  END LOOP;
  IF to_regclass('hoopcheck_private_group.media') IS NOT NULL
  AND hoopcheck_deletion_private.bound_owner_row_exists('hoopcheck_private_group','media','owner_id',p_owner)
  THEN RETURN false; END IF;
 END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.known_shared_cascade_clear(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.owner_residual_step(
 p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_step integer
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE version text; tab text; rel oid; n bigint; counters bigint[]:=ARRAY[]::bigint[]; previous boolean;
tables text[]:=ARRAY['native2_travel_preferences','fan_live_chat_presence','fan_live_chat_user_controls'];
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100
 OR p_step IS NULL OR p_step NOT IN (8,9,10) THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=p_step FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.owner_residual_approvals a
 WHERE a.request_id=p_request AND a.policy_version=version AND a.owner_residuals_cleared AND a.dependency_review_cleared
 AND a.related_writes_frozen AND a.legal_hold_cleared FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 previous:=EXISTS(SELECT FROM hoopcheck_deletion_private.owner_residual_receipts r WHERE r.request_id=p_request AND r.policy_version=version);
 IF p_step<>8 OR previous THEN
  IF NOT previous THEN RETURN false; END IF;
  FOREACH tab IN ARRAY tables LOOP
   IF hoopcheck_deletion_private.bound_owner_row_exists('public',tab,'user_id',p_owner) THEN RETURN false; END IF;
  END LOOP;
  -- Check known relationships before AND after Auth deletion. A clean result
  -- is only a sub-proof; residual coverage and provider retention stay separate.
  IF p_step<>8 AND NOT hoopcheck_deletion_private.known_shared_cascade_clear(p_owner) THEN RETURN false; END IF;
  RETURN coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
 END IF;
 FOREACH tab IN ARRAY tables LOOP
  rel:=to_regclass(format('public.%I',tab));
  IF rel IS NULL THEN RAISE EXCEPTION 'Reviewed owner-only table missing'; END IF;
  EXECUTE format('LOCK TABLE public.%I IN SHARE ROW EXCLUSIVE MODE',tab);
  IF NOT EXISTS(SELECT FROM pg_catalog.pg_class c WHERE c.oid=rel AND c.relkind='r' AND c.relrowsecurity)
  OR NOT EXISTS(SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid=rel AND a.attname='user_id' AND a.atttypid='uuid'::regtype AND a.attnotnull AND NOT a.attisdropped)
  OR EXISTS(SELECT FROM pg_catalog.pg_constraint c WHERE c.confrelid=rel AND c.contype='f')
  OR EXISTS(SELECT FROM pg_catalog.pg_trigger g WHERE g.tgrelid=rel AND NOT g.tgisinternal)
  OR EXISTS(SELECT FROM pg_catalog.pg_rewrite rw WHERE rw.ev_class=rel)
  OR EXISTS(SELECT FROM pg_catalog.pg_inherits i WHERE i.inhrelid=rel OR i.inhparent=rel)
  THEN RAISE EXCEPTION 'Reviewed owner-only dependency drift'; END IF;
 END LOOP;
 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false) THEN RETURN false; END IF;
 FOREACH tab IN ARRAY tables LOOP
  EXECUTE format('DELETE FROM public.%I WHERE user_id=$1',tab) USING p_owner;
  GET DIAGNOSTICS n=ROW_COUNT;
  counters:=array_append(counters,n);
  IF hoopcheck_deletion_private.bound_owner_row_exists('public',tab,'user_id',p_owner) THEN RAISE EXCEPTION 'Owner residual rows remain'; END IF;
 END LOOP;
 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false) THEN RAISE EXCEPTION 'Owner residual lease expired'; END IF;
 INSERT INTO hoopcheck_deletion_private.owner_residual_receipts VALUES(p_request,version,counters[1],counters[2],counters[3]);
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.owner_residual_step(uuid,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.owner_residual_step(uuid,uuid,uuid,text,integer) TO service_role;
CREATE FUNCTION public.erase_approved_deletion_owner_residuals(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.owner_residual_step(p_request,p_owner,p_fence,p_policy,8)
$f$;
CREATE FUNCTION public.verify_approved_deletion_owner_residuals_before_auth(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.owner_residual_step(p_request,p_owner,p_fence,p_policy,9)
$f$;
CREATE FUNCTION public.verify_approved_deletion_owner_residuals_absent(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.owner_residual_step(p_request,p_owner,p_fence,p_policy,10)
$f$;
REVOKE ALL ON FUNCTION public.erase_approved_deletion_owner_residuals(uuid,uuid,uuid,text),
 public.verify_approved_deletion_owner_residuals_before_auth(uuid,uuid,uuid,text),
 public.verify_approved_deletion_owner_residuals_absent(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.erase_approved_deletion_owner_residuals(uuid,uuid,uuid,text),
 public.verify_approved_deletion_owner_residuals_before_auth(uuid,uuid,uuid,text),
 public.verify_approved_deletion_owner_residuals_absent(uuid,uuid,uuid,text) TO service_role;
COMMIT;
