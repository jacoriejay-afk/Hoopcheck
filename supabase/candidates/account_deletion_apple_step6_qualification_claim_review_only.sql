-- TEST-ONLY REVIEW CANDIDATE. Requires exact installed Apple Step6 transport
-- and a real prepared synthetic request. ROLLBACK by default. No provider,
-- checkpoint, account erasure, lease extension, or ordinary/global claim.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $g$
BEGIN
 IF current_user<>'postgres' OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp()) OR
 NOT EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('public.account_deletion_apple_step6_transport(uuid,uuid,uuid,text,text,text)') AND md5(f.prosrc)='e4b02979585f4c7a56bb827580c1de80' AND pg_get_userbyid(f.proowner)='postgres' AND f.prosecdef AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres,service_role=X/postgres}') OR
 NOT EXISTS(SELECT FROM pg_class WHERE oid='hoopcheck_deletion_private.worker_state'::regclass AND relrowsecurity) OR
 NOT EXISTS(SELECT FROM pg_class WHERE oid=to_regclass('hoopcheck_deletion_private.apple_step6_preparation_permit') AND relrowsecurity AND pg_get_userbyid(relowner)='postgres') OR
 EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role) WHERE has_table_privilege(r.role,'hoopcheck_deletion_private.apple_step6_preparation_permit','SELECT,INSERT,UPDATE,DELETE')) OR
 EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role) WHERE has_table_privilege(r.role,'hoopcheck_deletion_private.worker_state','SELECT,INSERT,UPDATE,DELETE'))
 THEN RAISE EXCEPTION 'Isolated qualification claim baseline held'; END IF;
END $g$;
-- Operator-only exact synthetic permit, one row per approved request and run.
-- No service role insertion, reset, deletion, or direct row visibility.
-- Retain spent minimal synthetic tombstone until separately reviewed closeout.
CREATE TABLE hoopcheck_deletion_private.apple_step6_qualification_permits(
 request_id uuid PRIMARY KEY,
 owner_id uuid NOT NULL,
 policy_version text NOT NULL CHECK(policy_version='hoopcheck-deletion-v1-owner-approved'),
 prep_permit uuid NOT NULL UNIQUE,
 intake_run_id text NOT NULL CHECK(intake_run_id ~ '^[1-9][0-9]{0,19}$'),
 intake_revision text NOT NULL CHECK(intake_revision ~ '^[a-f0-9]{40}$'),
 prep_run_id text NOT NULL CHECK(prep_run_id ~ '^[1-9][0-9]{0,19}$' AND prep_run_id<>intake_run_id),
 prep_revision text NOT NULL CHECK(prep_revision ~ '^[a-f0-9]{40}$'),
 prep_fence uuid NOT NULL,
 future_fence uuid NOT NULL UNIQUE CHECK(future_fence::text ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' AND future_fence<>prep_fence),
 run_id text NOT NULL UNIQUE CHECK(run_id ~ '^[1-9][0-9]{0,19}$' AND run_id<>prep_run_id AND run_id<>intake_run_id),
 revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{40}$'),
 immutable_origin text NOT NULL CHECK(immutable_origin ~ '^https://hoopcheck-apple-sandbox-[a-z0-9]{9}-hoopcheck[.]vercel[.]app$'),
 deployment_id text NOT NULL CHECK(deployment_id ~ '^dpl_[A-Za-z0-9]+$'),
 target text NOT NULL CHECK(target='apple-step6-qualification'),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '10 minutes'),
 consumed_at timestamptz,
 transport_hash text CHECK(transport_hash ~ '^[a-f0-9]{64}$'),
 CHECK((consumed_at IS NULL AND transport_hash IS NULL) OR (consumed_at IS NOT NULL AND consumed_at>=issued_at AND consumed_at<expires_at AND transport_hash IS NOT NULL))
);
ALTER TABLE hoopcheck_deletion_private.apple_step6_qualification_permits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.apple_step6_qualification_permits FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.guard_apple_step6_qualification_permit()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Qualification permit is immutable'; END IF;
 IF OLD.consumed_at IS NOT NULL OR OLD.transport_hash IS NOT NULL OR NEW.consumed_at IS NULL OR NEW.transport_hash IS NULL
 OR (to_jsonb(NEW)-'consumed_at'-'transport_hash') IS DISTINCT FROM (to_jsonb(OLD)-'consumed_at'-'transport_hash')
 THEN RAISE EXCEPTION 'Qualification permit is immutable'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER guard_apple_step6_qualification_permit BEFORE UPDATE OR DELETE ON hoopcheck_deletion_private.apple_step6_qualification_permits
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_apple_step6_qualification_permit();
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.guard_apple_step6_qualification_permit() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.claim_exact_apple_step6_qualification(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_hash text,p_run_id text,p_revision text,p_origin text,p_deployment_id text,p_target text,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopcheck_deletion_private.apple_step6_qualification_permits; w hoopcheck_deletion_private.worker_state; now_at timestamptz;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false; END IF;
 IF p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR NOT coalesce(p_hash ~ '^[a-f0-9]{64}$',false) OR NOT coalesce(p_run_id ~ '^[1-9][0-9]{0,19}$',false)
 OR NOT coalesce(p_revision ~ '^[a-f0-9]{40}$',false) OR NOT coalesce(p_origin ~ '^https://hoopcheck-apple-sandbox-[a-z0-9]{9}-hoopcheck[.]vercel[.]app$',false)
 OR NOT coalesce(p_deployment_id ~ '^dpl_[A-Za-z0-9]+$',false) OR p_target IS DISTINCT FROM 'apple-step6-qualification'
 OR p_action IS NULL OR p_action NOT IN ('ready','claim_and_reserve') THEN RETURN false; END IF;
 -- Reuse exact installed transport readiness/proof pins; refuse drift.
 IF NOT EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('public.account_deletion_apple_step6_transport(uuid,uuid,uuid,text,text,text)') AND md5(f.prosrc)='e4b02979585f4c7a56bb827580c1de80' AND pg_get_userbyid(f.proowner)='postgres' AND f.prosecdef AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR public.account_deletion_apple_step6_transport(NULL,NULL,NULL,NULL,NULL,'ready') IS DISTINCT FROM true
 OR EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_qualification_permits'),('hoopcheck_deletion_private.apple_step6_preparation_permit'),('hoopcheck_deletion_private.worker_state')) x(rel)
   LEFT JOIN pg_class c ON c.oid=to_regclass(x.rel) WHERE c.oid IS NULL OR NOT c.relrowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role)
  CROSS JOIN (VALUES('hoopcheck_deletion_private.apple_step6_qualification_permits'),('hoopcheck_deletion_private.apple_step6_preparation_permit'),('hoopcheck_deletion_private.worker_state')) x(rel)
  WHERE has_table_privilege(r.role,x.rel,'SELECT,INSERT,UPDATE,DELETE')) THEN RETURN false; END IF;
 -- Same owner advisory lock before row locks as frozen/Apple transport.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 -- Prevent any concurrent worker-state writer during this exact transaction.
 -- The external exclusive Test hold remains mandatory afterwards.
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO q FROM hoopcheck_deletion_private.apple_step6_qualification_permits WHERE request_id=p_request AND owner_id=p_owner AND policy_version=p_policy AND future_fence=p_fence
 AND run_id=p_run_id AND revision=p_revision AND immutable_origin=p_origin AND deployment_id=p_deployment_id AND target=p_target FOR UPDATE NOWAIT;
 IF NOT FOUND OR q.consumed_at IS NOT NULL OR q.transport_hash IS NOT NULL THEN RETURN false; END IF;
 -- Exact sealed and consumed preparatory operator permit, never changed here.
 PERFORM 1 FROM hoopcheck_deletion_private.apple_step6_preparation_permit prep WHERE prep.singleton AND prep.permit=q.prep_permit AND prep.owner_id=p_owner AND prep.request_id=p_request
 AND prep.intake_run=q.intake_run_id AND prep.intake_revision=q.intake_revision AND prep.intake_reserved_at IS NOT NULL
 AND prep.sealed_at>=prep.intake_reserved_at AND prep.sealed_at<prep.intake_expires AND prep.prep_claimed_at>=prep.sealed_at AND prep.prep_claimed_at<prep.prep_expires
 AND q.issued_at>=prep.prep_claimed_at AND prep.prep_fence=q.prep_fence AND prep.prep_run=q.prep_run_id AND prep.prep_revision=q.prep_revision FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT w0.* INTO w FROM hoopcheck_deletion_private.worker_state w0 JOIN public.account_deletion_requests r ON r.id=w0.request_id
 WHERE w0.request_id=p_request AND r.user_id=p_owner AND r.status='processing' AND r.scheduled_for<=clock_timestamp() AND w0.policy_version=p_policy AND w0.next_step=6
 AND w0.fence=q.prep_fence AND w0.lease_until IS NOT NULL AND w0.lease_until<=clock_timestamp() AND w0.retry_after<=clock_timestamp()
 AND w0.apple_step6_transport_hash IS NULL AND NOT w0.apple_step6_transport_consumed
 FOR UPDATE OF w0,r NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.worker_config c WHERE c.singleton AND c.worker_enabled AND c.policy_version=p_policy FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 now_at:=clock_timestamp();
 IF q.issued_at>now_at OR q.expires_at<=now_at OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state other WHERE other.request_id<>p_request AND other.lease_until>now_at)
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request)<>5
 OR EXISTS(SELECT FROM (VALUES(1,'approved_full_deletion_scope'),(2,'completion_contact_captured'),(3,'full_account_write_freeze_verified'),(4,'auth_sessions_absent_and_login_blocked'),(5,'lawful_billing_retention_proof_verified')) expected(step,receipt)
 WHERE NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request AND r.step_number=expected.step AND r.receipt=expected.receipt))
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=p_owner AND (s.not_after IS NULL OR s.not_after>now_at))
 OR EXISTS(SELECT FROM auth.identities i WHERE i.user_id=p_owner AND i.provider='apple')
 OR EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault a WHERE a.owner_id=p_owner)
 THEN RETURN false; END IF;
 IF p_action='ready' THEN RETURN true; END IF;
 -- Start ordinary five-minute lease only now, after protected preflight.
 -- The existing fence-change trigger clears any old transport fields.
 UPDATE hoopcheck_deletion_private.worker_state SET fence=p_fence,lease_until=now_at+interval '5 minutes',failure_code=NULL WHERE request_id=p_request AND fence=q.prep_fence;
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification lease held'; END IF;
 -- Existing function repeats real live lease, exact Step6, five receipts,
 -- frozen-account and no-session gates. Any false/exception rolls back all.
 IF public.account_deletion_apple_step6_transport(p_request,p_owner,p_fence,p_policy,p_hash,'reserve') IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Qualification reservation held'; END IF;
 IF q.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Qualification permit expired'; END IF;
 UPDATE hoopcheck_deletion_private.apple_step6_qualification_permits SET consumed_at=clock_timestamp(),transport_hash=p_hash
 WHERE request_id=p_request AND consumed_at IS NULL AND transport_hash IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification permit held'; END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION public.claim_exact_apple_step6_qualification(uuid,uuid,uuid,text,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_exact_apple_step6_qualification(uuid,uuid,uuid,text,text,text,text,text,text,text,text) TO service_role;
ROLLBACK;
