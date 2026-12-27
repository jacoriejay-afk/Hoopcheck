-- REVIEW ONLY; isolated rollback rehearsal and exact live catalog review
-- required before installation. No provider calls, no changes to existing receipts.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $g$
BEGIN
 IF current_user<>'postgres' OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR to_regprocedure('hoopcheck_deletion_private.assert_apple_revocation_step(uuid,uuid,uuid)') IS NULL
 OR to_regprocedure('hoopcheck_deletion_private.list_apple_revocations(uuid,uuid,uuid)') IS NULL
 OR to_regprocedure('public.verify_approved_deletion_account_frozen(uuid,uuid,uuid,text)') IS NULL
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='hoopcheck_deletion_private.worker_state'::regclass AND relrowsecurity)
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role) WHERE has_table_privilege(r.role,'hoopcheck_deletion_private.worker_state','SELECT,INSERT,UPDATE,DELETE'))
 THEN RAISE EXCEPTION 'Apple Step6 baseline held'; END IF;
END $g$;
ALTER TABLE hoopcheck_deletion_private.worker_state
 ADD COLUMN apple_step6_transport_hash text CHECK(apple_step6_transport_hash ~ '^[a-f0-9]{64}$'),
 ADD COLUMN apple_step6_transport_consumed boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT apple_step6_transport_scope CHECK((apple_step6_transport_hash IS NULL AND NOT apple_step6_transport_consumed) OR (apple_step6_transport_hash IS NOT NULL AND next_step=6 AND fence IS NOT NULL));
-- These nonpersonal ephemeral fields clear when the lease changes or the
-- checkpoint advances; no new retention relation or old receipt mutation.
CREATE FUNCTION hoopcheck_deletion_private.apple_step6_transport_clear()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF OLD.fence IS DISTINCT FROM NEW.fence OR OLD.next_step IS DISTINCT FROM NEW.next_step THEN
 NEW.apple_step6_transport_hash=NULL;NEW.apple_step6_transport_consumed=false;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER apple_step6_transport_clear BEFORE UPDATE ON hoopcheck_deletion_private.worker_state FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.apple_step6_transport_clear();
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.apple_step6_transport_clear() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.account_deletion_apple_step6_transport(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_hash text,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE w hoopcheck_deletion_private.worker_state;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM (VALUES
 ('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)','d7f86e9e4d6240bee08ccc56ad319d8d',true),
 ('public.assert_account_deletion_worker(uuid,uuid,uuid)','1a4af172611feb3ea11e8bd2547100de',false),
 ('hoopcheck_deletion_private.assert_apple_revocation_step(uuid,uuid,uuid)','28976a48017be0ffdc9968c29a8b568f',false),
 ('hoopcheck_deletion_private.list_apple_revocations(uuid,uuid,uuid)','48a655a8ce4c0b50a1063a17bce000a5',true),
 ('hoopcheck_deletion_private.ack_apple_revocation(uuid,uuid,uuid,text,text)','1cb8f20cebf6acd53b55b0e45f7b4320',true),
 ('hoopcheck_deletion_private.verify_account_frozen(uuid,uuid,uuid,text)','116d31592914f8d1307e00f998dad2e0',true),
 ('public.verify_approved_deletion_account_frozen(uuid,uuid,uuid,text)','b5c5f7260939593481065563eabfa4e4',false)
 ) x(sig,h,definer) LEFT JOIN pg_proc f ON f.oid=to_regprocedure(x.sig)
 WHERE f.oid IS NULL OR md5(f.prosrc) IS DISTINCT FROM x.h OR pg_get_userbyid(f.proowner)<>'postgres' OR f.prosecdef IS DISTINCT FROM x.definer)
 THEN RETURN false; END IF;
 IF p_action='ready' THEN RETURN p_request IS NULL AND p_owner IS NULL AND p_fence IS NULL AND p_policy IS NULL AND p_hash IS NULL; END IF;
 IF p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved' OR NOT coalesce(p_hash ~ '^[a-f0-9]{64}$',false) THEN RETURN false; END IF;
 -- Match existing frozen/Apple receipt owner advisory-lock order, then row lock.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO w FROM hoopcheck_deletion_private.worker_state WHERE request_id=p_request AND policy_version=p_policy AND fence=p_fence AND next_step=6 FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 -- The existing exact Step6 gate proves five receipts, live lease and no
 -- active Auth session. Existing independent frozen proof is also required.
 PERFORM hoopcheck_deletion_private.assert_apple_revocation_step(p_request,p_owner,p_fence);
 IF public.verify_approved_deletion_account_frozen(p_request,p_owner,p_fence,p_policy) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF p_action='reserve' AND w.apple_step6_transport_hash IS NULL THEN
 UPDATE hoopcheck_deletion_private.worker_state SET apple_step6_transport_hash=p_hash WHERE request_id=p_request;
 RETURN true;
 ELSIF p_action='consume' AND w.apple_step6_transport_hash=p_hash AND NOT w.apple_step6_transport_consumed THEN
 UPDATE hoopcheck_deletion_private.worker_state SET apple_step6_transport_consumed=true WHERE request_id=p_request;
 RETURN true;
 ELSIF p_action='verify' AND w.apple_step6_transport_hash=p_hash AND w.apple_step6_transport_consumed THEN
 RETURN NOT EXISTS(SELECT FROM hoopcheck_deletion_private.list_apple_revocations(p_request,p_owner,p_fence));
 END IF;
 RETURN false;
END $f$;
REVOKE ALL ON FUNCTION public.account_deletion_apple_step6_transport(uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.account_deletion_apple_step6_transport(uuid,uuid,uuid,text,text,text) TO service_role;
ROLLBACK;
