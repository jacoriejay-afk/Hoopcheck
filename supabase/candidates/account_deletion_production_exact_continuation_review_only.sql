-- REVIEW ONLY / ROLLBACK ONLY. Exact continuation of the closed ordinary production fixture.
-- The original permit, verified intake, request and six durable receipts are immutable.
-- No new intake, account, worker/intake flag, provider operation or continuation grant is created by this file.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF current_user<>'postgres'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 OR to_regclass('hoopcheck_deletion_private.production_ordinary_continuation_permit') IS NOT NULL
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR hoopcheck_deletion_private.production_fixture_open()
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%deletion%' OR command ILIKE '%account_deletion%'))
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit p
   JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=p.request_id
   JOIN public.account_deletion_requests r ON r.id=p.request_id AND r.user_id=p.owner_id
   WHERE p.singleton AND p.closed_at IS NOT NULL AND p.expires_at<=p.closed_at
   AND p.intake_evidence_sha256 IS NOT NULL AND w.next_step=7 AND w.fence IS NULL AND w.lease_until IS NULL
   AND r.status='failed')
 OR EXISTS(SELECT FROM (VALUES
   ('hoopcheck_deletion_private.production_fixture_open()','36da4434e93b6f78d5caaaa8616ef4d1',false,'{postgres=X/postgres}'),
   ('hoopcheck_deletion_private.production_fixture_worker_ok(uuid,uuid)','72f2cb384fa8ac48061c2e7900f04db7',false,'{postgres=X/postgres}'),
   ('hoopcheck_deletion_private.production_fixture_claim_scope()','ad0eaad389060b9db80401191d8ffa32',false,'{postgres=X/postgres}'),
   ('hoopcheck_deletion_private.production_fixture_intake_ok(uuid,jsonb)','53ff6a99582738042cccdfd4619ca41d',false,'{postgres=X/postgres}'),
   ('hoopcheck_deletion_private.production_fixture_permit_guard()','7db2896a67f07afca4a19d9133f92846',false,'{postgres=X/postgres}'),
   ('hoopcheck_deletion_private.claim_account_deletion_worker()','63a2268845915ce5e4e1d5931fc0e9aa',true,'{postgres=X/postgres,service_role=X/postgres}'),
   ('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)','c376a13b3918338177b429cd08d29920',true,'{postgres=X/postgres,service_role=X/postgres}'),
   ('hoopcheck_deletion_private.record_request(text,text)','72fcfe094cdb6b0d515bb12445148c07',true,'{postgres=X/postgres,authenticated=X/postgres}'),
   ('hoopcheck_deletion_private.verify_request_owner()','1b811b050646e079c25185d36897386c',false,'{postgres=X/postgres}'),
   ('hoopcheck_deletion_private.production_fixture_settings_ok()','c9e37024efea5fc890505dbfe7d5b15f',false,'{postgres=X/postgres}'),
   ('hoopcheck_deletion_private.production_fixture_owner_ok(uuid,uuid)','9588e8b6fdf7fd115b8f9b0ad427db61',false,'{postgres=X/postgres}')
 )g(sig,pin,definer,acl)
 WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(g.sig)
  AND md5(p.prosrc)=g.pin AND p.proowner='postgres'::regrole AND p.prosecdef=g.definer
  AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text=g.acl))
 THEN RAISE EXCEPTION 'Exact continuation preimage held'; END IF;
END $pre$;
LOCK TABLE public.account_deletion_requests,hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_receipts,
 hoopcheck_deletion_private.frozen_accounts,hoopcheck_deletion_private.config,hoopcheck_deletion_private.worker_config,
 hoopcheck_deletion_private.production_ordinary_qualification_permit
 IN SHARE ROW EXCLUSIVE MODE NOWAIT;

CREATE TABLE hoopcheck_deletion_private.production_ordinary_continuation_permit(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 continuation_id uuid NOT NULL UNIQUE,
 parent_permit_id uuid NOT NULL UNIQUE,
 owner_id uuid NOT NULL UNIQUE,
 request_id uuid NOT NULL UNIQUE,
 intake_evidence_sha256 text NOT NULL CHECK(intake_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 owner_approval_sha256 text NOT NULL CHECK(owner_approval_sha256 ~ '^[0-9a-f]{64}$'),
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 closed_at timestamptz,
 CHECK(continuation_id<>parent_permit_id),
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '2 hours'),
 CHECK(closed_at IS NULL OR closed_at>=issued_at)
);
ALTER TABLE hoopcheck_deletion_private.production_ordinary_continuation_permit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.production_ordinary_continuation_permit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.production_ordinary_continuation_permit FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.production_continuation_permit_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF current_user<>'postgres' OR TG_OP='DELETE' THEN RAISE EXCEPTION 'Exact continuation grant immutable'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.closed_at IS NOT NULL OR NEW.closed_at IS NULL OR NEW.closed_at>clock_timestamp()
   OR (to_jsonb(OLD)-'closed_at') IS DISTINCT FROM (to_jsonb(NEW)-'closed_at')
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND request_enabled)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND worker_enabled)
  THEN RAISE EXCEPTION 'Exact continuation close held'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.closed_at IS NOT NULL OR NEW.issued_at>clock_timestamp() OR NEW.expires_at<=clock_timestamp()
 OR NEW.issued_at<clock_timestamp()-interval '2 minutes'
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_continuation_permit)
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit p
   WHERE p.singleton AND p.permit_id=NEW.parent_permit_id AND p.owner_id=NEW.owner_id AND p.request_id=NEW.request_id
   AND p.intake_evidence_sha256=NEW.intake_evidence_sha256 AND p.closed_at IS NOT NULL AND p.expires_at<=p.closed_at)
 OR NOT hoopcheck_deletion_private.production_fixture_owner_ok(NEW.owner_id,NEW.parent_permit_id)
 OR NOT hoopcheck_deletion_private.zero_financial_subject_clear(NEW.owner_id)
 OR NOT hoopcheck_deletion_private.ordinary_zero_arena_subject_clear(NEW.owner_id,'ucbdceaieyenljcwlhnj')
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_subject_clear(NEW.owner_id,'ucbdceaieyenljcwlhnj')
 OR NOT hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(NEW.owner_id,false)
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE id<>NEW.request_id)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE request_id<>NEW.request_id OR lease_until>clock_timestamp())
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE request_id<>NEW.request_id OR owner_id<>NEW.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts WHERE request_id<>NEW.request_id)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.completion_delivery WHERE request_id<>NEW.request_id)
 OR NOT EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
   JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=r.id AND f.owner_id=r.user_id
   WHERE r.id=NEW.request_id AND r.user_id=NEW.owner_id AND r.status='failed'
   AND w.next_step=7 AND w.approved_at IS NOT NULL AND w.fence IS NULL AND w.lease_until IS NULL
   AND w.retry_after<=clock_timestamp() AND w.policy_version='hoopcheck-deletion-v1-owner-approved')
 OR (SELECT array_agg(step_number ORDER BY step_number) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=NEW.request_id)
  IS DISTINCT FROM ARRAY[1,2,3,4,5,6]
 OR (SELECT array_agg(receipt ORDER BY step_number) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=NEW.request_id)
  IS DISTINCT FROM ARRAY['approved_full_deletion_scope','completion_contact_captured','full_account_write_freeze_verified',
    'auth_sessions_absent_and_login_blocked','lawful_billing_retention_proof_verified','apple_revocations_verified']
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.reel_erasure_approvals
   WHERE request_id=NEW.request_id AND policy_version='hoopcheck-deletion-v1-owner-approved' AND legal_hold_cleared AND provider_retention_cleared)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.completion_delivery d WHERE d.request_id=NEW.request_id
   AND d.first_attempt_at IS NULL AND d.provider_id IS NULL AND d.delivered_at IS NULL AND d.delivery_event_sha256 IS NULL)
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id=NEW.owner_id)
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=NEW.owner_id::text)
 OR EXISTS(SELECT FROM hoopcheck_push_private.devices WHERE owner_id=NEW.owner_id)
 OR NOT EXISTS(SELECT FROM auth.users WHERE id=NEW.owner_id AND banned_until>now()+interval '7 days')
 THEN RAISE EXCEPTION 'Exact six-checkpoint continuation not authorized'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER production_continuation_permit_guard BEFORE INSERT OR UPDATE OR DELETE ON hoopcheck_deletion_private.production_ordinary_continuation_permit
FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.production_continuation_permit_guard();
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.production_continuation_permit_guard() FROM PUBLIC,anon,authenticated,service_role;

-- The expired grant remains open for global-mode fencing until it is explicitly closed.
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.production_fixture_open()
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit WHERE singleton AND closed_at IS NULL)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_continuation_permit WHERE singleton AND closed_at IS NULL)
$f$;

-- Preserve the original branch unchanged; continuation is a distinct child
-- of the closed original record, exclusively for the already-approved request.
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.production_fixture_worker_ok(p_request uuid,p_owner uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE p hoopcheck_deletion_private.production_ordinary_qualification_permit%rowtype; min_step integer:=1;
BEGIN
 IF p_request IS NULL OR p_owner IS NULL OR NOT hoopcheck_deletion_private.production_fixture_settings_ok() THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_deletion_private.production_ordinary_qualification_permit
 WHERE singleton AND request_id=p_request AND owner_id=p_owner AND intake_evidence_sha256 IS NOT NULL AND closed_at IS NULL AND expires_at>clock_timestamp() FOR SHARE NOWAIT;
 IF NOT FOUND THEN
  SELECT parent.* INTO p FROM hoopcheck_deletion_private.production_ordinary_qualification_permit parent
   JOIN hoopcheck_deletion_private.production_ordinary_continuation_permit k
   ON k.parent_permit_id=parent.permit_id AND k.owner_id=parent.owner_id AND k.request_id=parent.request_id
   AND k.intake_evidence_sha256=parent.intake_evidence_sha256
  WHERE parent.singleton AND parent.closed_at IS NOT NULL AND parent.expires_at<=parent.closed_at
   AND k.singleton AND k.request_id=p_request AND k.owner_id=p_owner AND k.closed_at IS NULL AND k.expires_at>clock_timestamp()
  FOR SHARE OF parent,k NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  min_step:=7;
 END IF;
 RETURN NOT EXISTS(SELECT FROM public.account_deletion_requests WHERE id<>p_request)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE request_id<>p_request)
 AND EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
  WHERE r.id=p_request AND r.user_id=p_owner AND r.status IN ('pending','processing','failed')
  AND w.next_step BETWEEN min_step AND 13 AND w.approved_at IS NOT NULL AND w.policy_version='hoopcheck-deletion-v1-owner-approved');
END $f$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.production_fixture_claim_scope()
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE p hoopcheck_deletion_private.production_ordinary_qualification_permit%rowtype;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'ucbdceaieyenljcwlhnj'
 OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoopcheck_deletion_private.production_ordinary_qualification_permit
 WHERE singleton AND closed_at IS NULL AND expires_at>clock_timestamp() FOR SHARE NOWAIT;
 IF NOT FOUND THEN
  SELECT parent.* INTO p FROM hoopcheck_deletion_private.production_ordinary_qualification_permit parent
   JOIN hoopcheck_deletion_private.production_ordinary_continuation_permit k
   ON k.parent_permit_id=parent.permit_id AND k.owner_id=parent.owner_id AND k.request_id=parent.request_id
   AND k.intake_evidence_sha256=parent.intake_evidence_sha256
  WHERE parent.singleton AND parent.closed_at IS NOT NULL AND parent.expires_at<=parent.closed_at
   AND k.singleton AND k.closed_at IS NULL AND k.expires_at>clock_timestamp()
  FOR SHARE OF parent,k NOWAIT;
  IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 IF NOT hoopcheck_deletion_private.production_fixture_worker_ok(p.request_id,p.owner_id) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p.request_id
  AND (w.next_step>=10 OR hoopcheck_deletion_private.production_fixture_owner_ok(p.owner_id,p.permit_id))) THEN RETURN NULL; END IF;
 RETURN p.request_id;
END $f$;

REVOKE ALL ON FUNCTION hoopcheck_deletion_private.production_fixture_open(),hoopcheck_deletion_private.production_fixture_worker_ok(uuid,uuid),
 hoopcheck_deletion_private.production_fixture_claim_scope() FROM PUBLIC,anon,authenticated,service_role;

DO $post$
BEGIN
 IF hoopcheck_deletion_private.production_fixture_open()
 OR NOT hoopcheck_deletion_private.production_fixture_settings_ok()
 OR hoopcheck_deletion_private.production_fixture_worker_ok(NULL,NULL)
 OR hoopcheck_deletion_private.production_fixture_intake_ok(NULL,'{}'::jsonb)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_continuation_permit)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.production_ordinary_qualification_permit
   WHERE hoopcheck_deletion_private.production_fixture_worker_ok(request_id,owner_id))
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role)
 WHERE has_table_privilege(r.role,'hoopcheck_deletion_private.production_ordinary_continuation_permit','SELECT,INSERT,UPDATE,DELETE')
 OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_continuation_permit_guard()','EXECUTE')
 OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_fixture_claim_scope()','EXECUTE')
 OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_fixture_worker_ok(uuid,uuid)','EXECUTE')
 OR has_function_privilege(r.role,'hoopcheck_deletion_private.production_fixture_intake_ok(uuid,jsonb)','EXECUTE'))
 THEN RAISE EXCEPTION 'Exact continuation dormant postimage held'; END IF;
END $post$;
ROLLBACK;
