-- REVIEW ONLY. Separate scope approval is required for venue attendance erasure.
-- Preserve detached replay reservations; never treat this as full account erasure.
BEGIN;
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_arena_replay.reservations') IS NULL
 OR to_regclass('public.native2_arena_attendance_decisions') IS NULL
 OR to_regclass('public.native2_arena_attestations') IS NULL
 OR to_regclass('public.native2_arena_checkins') IS NULL
 OR to_regclass('hoopcheck_deletion_private.arena_erasure_receipts') IS NULL
 THEN RAISE EXCEPTION 'Venue erasure prerequisites absent'; END IF;
END $guard$;
CREATE TABLE hoopcheck_deletion_private.arena_venue_erasure_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 legal_hold_cleared boolean NOT NULL DEFAULT false,
 replay_retention_approved boolean NOT NULL DEFAULT false
);
CREATE TABLE hoopcheck_deletion_private.arena_venue_erasure_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL,
 removed_checkins bigint NOT NULL CHECK(removed_checkins>=0),
 removed_attestations bigint NOT NULL CHECK(removed_attestations>=0),
 removed_decisions bigint NOT NULL CHECK(removed_decisions>=0),
 cleared_reviewer_links bigint NOT NULL CHECK(cleared_reviewer_links>=0)
);
ALTER TABLE hoopcheck_deletion_private.arena_venue_erasure_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.arena_venue_erasure_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.arena_venue_erasure_approvals,hoopcheck_deletion_private.arena_venue_erasure_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.erase_approved_arena_venue(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $erase$
DECLARE version text; prior hoopcheck_deletion_private.arena_venue_erasure_receipts%ROWTYPE;
 c bigint; a bigint; d bigint; r bigint;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests q ON q.id=w.request_id
 WHERE q.id=p_request AND q.user_id=p_owner AND w.fence=p_fence AND w.next_step=8 FOR UPDATE OF q,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.arena_erasure_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 THEN RAISE EXCEPTION 'Frozen approved worker and unverified erasure required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,771));
 IF EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs j WHERE j.owner_id=p_owner)
 THEN RAISE EXCEPTION 'Export copies remain'; END IF;
 -- Freeze the reviewed evidence set through validation and mutation; no new
 -- operator/import permission is granted. Actual-schema concurrency is required.
 LOCK TABLE public.native2_arena_checkins,public.native2_arena_attestations,public.native2_arena_attendance_decisions IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE hoopcheck_arena_replay.reservations IN SHARE MODE;
 SELECT * INTO prior FROM hoopcheck_deletion_private.arena_venue_erasure_receipts WHERE request_id=p_request;
 IF FOUND THEN
  IF prior.policy_version IS DISTINCT FROM version
  OR EXISTS(SELECT 1 FROM public.native2_arena_checkins WHERE user_id=p_owner)
  OR EXISTS(SELECT 1 FROM public.native2_arena_attestations WHERE user_id=p_owner)
  OR EXISTS(SELECT 1 FROM public.native2_arena_attendance_decisions WHERE reviewer_id=p_owner)
  THEN RAISE EXCEPTION 'Venue erasure receipt inconsistent'; END IF;
  RETURN jsonb_build_object('ok',true,'removed_checkins',prior.removed_checkins,'removed_attestations',prior.removed_attestations,'removed_decisions',prior.removed_decisions,'cleared_reviewer_links',prior.cleared_reviewer_links,'replay_registry_preserved',true);
 END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.arena_venue_erasure_approvals e WHERE e.request_id=p_request AND e.policy_version=version AND e.legal_hold_cleared AND e.replay_retention_approved FOR UPDATE;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Venue erasure not approved' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.native2_arena_attestations e WHERE e.user_id=p_owner AND NOT EXISTS(
 SELECT 1 FROM hoopcheck_arena_replay.reservations t
 WHERE t.event_key=pg_catalog.sha256(pg_catalog.convert_to('arena-event-v1:'||e.id::text,'UTF8'))
 AND t.issuer_digest_key=pg_catalog.sha256(pg_catalog.convert_to('arena-issuer-digest-v1:'||e.issuer_id::text||':'||e.event_digest,'UTF8'))))
 THEN RAISE EXCEPTION 'Replay reservation missing'; END IF;
 -- Refuse corrupt cross-owner relationships rather than cascade into another account.
 IF EXISTS(SELECT 1 FROM public.native2_arena_attendance_decisions x
 JOIN public.native2_arena_checkins v ON v.id=x.checkin_id
 JOIN public.native2_arena_attestations e ON e.id=x.attestation_id
 WHERE (v.user_id=p_owner OR e.user_id=p_owner) AND v.user_id IS DISTINCT FROM e.user_id)
 THEN RAISE EXCEPTION 'Cross-owner evidence relationship'; END IF;
 DELETE FROM public.native2_arena_attendance_decisions x USING public.native2_arena_checkins v
 WHERE x.checkin_id=v.id AND v.user_id=p_owner;
 GET DIAGNOSTICS d=ROW_COUNT;
 -- Other attendees keep their decision; only the erased reviewer link is cleared.
 UPDATE public.native2_arena_attendance_decisions SET reviewer_id=NULL WHERE reviewer_id=p_owner;
 GET DIAGNOSTICS r=ROW_COUNT;
 DELETE FROM public.native2_arena_attestations WHERE user_id=p_owner;
 GET DIAGNOSTICS a=ROW_COUNT;
 DELETE FROM public.native2_arena_checkins WHERE user_id=p_owner;
 GET DIAGNOSTICS c=ROW_COUNT;
 IF EXISTS(SELECT 1 FROM public.native2_arena_checkins WHERE user_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.native2_arena_attestations WHERE user_id=p_owner)
 OR EXISTS(SELECT 1 FROM public.native2_arena_attendance_decisions WHERE reviewer_id=p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Venue erasure not confirmed'; END IF;
 INSERT INTO hoopcheck_deletion_private.arena_venue_erasure_receipts VALUES(p_request,version,c,a,d,r);
 DELETE FROM hoopcheck_deletion_private.arena_venue_erasure_approvals WHERE request_id=p_request;
 RETURN jsonb_build_object('ok',true,'removed_checkins',c,'removed_attestations',a,'removed_decisions',d,'cleared_reviewer_links',r,'replay_registry_preserved',true);
END $erase$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.erase_approved_arena_venue(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.erase_approved_arena_venue(uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.erase_approved_deletion_arena_venue(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_deletion_private.erase_approved_arena_venue(p_request,p_owner,p_fence)
$wrapper$;
REVOKE ALL ON FUNCTION public.erase_approved_deletion_arena_venue(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.erase_approved_deletion_arena_venue(uuid,uuid,uuid) TO service_role;
COMMIT;
-- No schedule, approval rows or full deletion checkpoint. Before activation,
-- prove actual FK/trigger scope, reviewer freeze races, replay registry integrity,
-- retention policy and all account-deletion worker steps.
