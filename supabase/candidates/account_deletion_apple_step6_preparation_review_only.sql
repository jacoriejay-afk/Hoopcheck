-- REVIEW ONLY / Test oibsppyngtbfaitlxlvl only. Always ROLLBACK.
-- One synthetic intake and one exact preparatory claim; never global claim.
-- Actual owner/operator pins the exact reviewed first-attempt run and revision.
-- The historical permit is one-shot. Do not reset/retry after uncertain effects.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
DO $preflight$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.claim_account_deletion_worker()')
  AND md5(p.prosrc)='3e2790c106144b251e00c30b69087df4' AND p.prosecdef
  AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""']
  AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.checkpoint_account_deletion_worker(uuid,uuid,uuid,text,text)')
  AND md5(p.prosrc)='09358a51ec32ff651a440022ebebda2f' AND p.prosecdef
  AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""']
  AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)')
  AND md5(p.prosrc)='d7f86e9e4d6240bee08ccc56ad319d8d' AND p.prosecdef
  AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""']
  AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 THEN RAISE EXCEPTION 'Exact preparation worker prerequisite held'; END IF;
END $preflight$;
CREATE TABLE hoopcheck_deletion_private.apple_step6_preparation_permit(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 permit uuid UNIQUE NOT NULL,
 intake_run text NOT NULL CHECK(intake_run ~ '^[1-9][0-9]{0,19}$'),
 intake_revision text NOT NULL CHECK(intake_revision ~ '^[a-f0-9]{40}$'),
 intake_expires timestamptz NOT NULL,
 intake_reserved_at timestamptz,
 owner_id uuid, request_id uuid, sealed_at timestamptz,
 prep_run text CHECK(prep_run ~ '^[1-9][0-9]{0,19}$'),
 prep_revision text CHECK(prep_revision ~ '^[a-f0-9]{40}$'),
 prep_expires timestamptz,
 prep_claimed_at timestamptz, prep_fence uuid,
 CHECK((owner_id IS NULL)=(request_id IS NULL) AND (owner_id IS NULL)=(sealed_at IS NULL)),
 CHECK(sealed_at IS NULL OR intake_reserved_at IS NOT NULL),
 CHECK((prep_run IS NULL)=(prep_revision IS NULL) AND (prep_run IS NULL)=(prep_expires IS NULL)),
 CHECK(prep_run IS NULL OR (sealed_at IS NOT NULL AND prep_run<>intake_run)),
 CHECK((prep_claimed_at IS NULL)=(prep_fence IS NULL)),
 CHECK(prep_claimed_at IS NULL OR prep_run IS NOT NULL)
);
ALTER TABLE hoopcheck_deletion_private.apple_step6_preparation_permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.apple_step6_preparation_permit FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.apple_step6_prep_intake(p_permit uuid,p_run text,p_revision text,p_mode text,p_owner uuid,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE v hoopcheck_deletion_private.apple_step6_preparation_permit%ROWTYPE;
 e text; now_at timestamptz:=clock_timestamp();
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' OR p_mode IS NULL OR p_mode NOT IN('reserve','seal') THEN RETURN NULL; END IF;
 SELECT * INTO v FROM hoopcheck_deletion_private.apple_step6_preparation_permit p
 WHERE p.singleton AND p.permit=p_permit AND p.intake_run=p_run AND p.intake_revision=p_revision
 AND p.intake_expires>now_at AND p.intake_expires<=now_at+interval '10 minutes' FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 e:='d5-step6-'||v.permit::text||'@example.invalid';
 IF p_mode='reserve' THEN
  LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF p_owner IS NOT NULL OR p_request IS NOT NULL OR v.intake_reserved_at IS NOT NULL OR v.sealed_at IS NOT NULL
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id WHERE r.status IN('pending','processing','failed') OR w.lease_until>now_at)
   OR EXISTS(SELECT FROM auth.users u WHERE lower(u.email)=e)
  THEN RETURN NULL; END IF;
  UPDATE hoopcheck_deletion_private.apple_step6_preparation_permit SET intake_reserved_at=now_at WHERE singleton;
  RETURN jsonb_build_object('state','reserved','email',e);
 END IF;
 IF v.intake_reserved_at IS NULL OR v.sealed_at IS NOT NULL OR p_owner IS NULL OR p_request IS NULL
  OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND lower(u.email)=e AND u.email_confirmed_at IS NOT NULL AND u.role='authenticated' AND u.created_at>=v.intake_reserved_at)
  OR NOT EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.id=p_request AND r.user_id=p_owner AND r.status='pending' AND r.scheduled_for<=now_at AND r.created_at>=v.intake_reserved_at)
  OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=p_owner)
  OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id=p_owner::text)
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request)
 THEN RETURN NULL; END IF;
 UPDATE hoopcheck_deletion_private.apple_step6_preparation_permit SET owner_id=p_owner,request_id=p_request,sealed_at=now_at WHERE singleton;
 RETURN jsonb_build_object('state','sealed','owner_id',p_owner,'request_id',p_request);
END $f$;
CREATE FUNCTION public.apple_step6_prep_intake(p_permit uuid,p_run text,p_revision text,p_mode text,p_owner uuid,p_request uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.apple_step6_prep_intake(p_permit,p_run,p_revision,p_mode,p_owner,p_request)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.apple_step6_prep_intake(uuid,text,text,text,uuid,uuid),public.apple_step6_prep_intake(uuid,text,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.apple_step6_prep_intake(uuid,text,text,text,uuid,uuid),public.apple_step6_prep_intake(uuid,text,text,text,uuid,uuid) TO service_role;

-- Claim the exact independently approved, already signed request only.
-- Same worker_config, natural eligibility, receipt and lease semantics.
CREATE FUNCTION hoopcheck_deletion_private.claim_exact_apple_step6_preparation(p_permit uuid,p_run text,p_revision text,p_request uuid,p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE v hoopcheck_deletion_private.apple_step6_preparation_permit%ROWTYPE;
 f uuid; version text; now_at timestamptz:=clock_timestamp();
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN NULL; END IF;
 SELECT * INTO v FROM hoopcheck_deletion_private.apple_step6_preparation_permit p WHERE p.singleton AND p.permit=p_permit AND p.prep_run=p_run AND p.prep_revision=p_revision
 AND p.prep_expires>now_at AND p.prep_expires<=now_at+interval '10 minutes' AND p.owner_id=p_owner AND p.request_id=p_request AND p.sealed_at IS NOT NULL AND p.prep_claimed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id WHERE w.request_id<>p_request AND (r.status IN('pending','processing','failed') OR w.lease_until>now_at))
  OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=p_owner)
  OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id=p_owner::text)
  OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND lower(u.email)='d5-step6-'||v.permit::text||'@example.invalid' AND u.email_confirmed_at IS NOT NULL AND u.created_at>=v.intake_reserved_at)
 THEN RETURN NULL; END IF;
 SELECT w.policy_version INTO version FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 JOIN hoopcheck_deletion_private.worker_config c ON c.singleton AND c.worker_enabled AND c.policy_version=w.policy_version
 WHERE r.id=p_request AND r.user_id=p_owner AND r.status='pending' AND r.scheduled_for<=now_at AND w.policy_version='hoopcheck-deletion-v1-owner-approved'
 AND w.approved_at>=v.sealed_at AND w.next_step=1 AND w.retry_after<=now_at AND w.fence IS NULL AND w.lease_until IS NULL
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts x WHERE x.request_id=p_request)
 FOR UPDATE OF r,w;
 IF NOT FOUND THEN RETURN NULL; END IF;
 f:=gen_random_uuid();
 UPDATE hoopcheck_deletion_private.worker_state SET fence=f,lease_until=clock_timestamp()+interval '5 minutes',failure_code=NULL WHERE request_id=p_request;
 UPDATE public.account_deletion_requests SET status='processing',updated_at=now() WHERE id=p_request;
 UPDATE hoopcheck_deletion_private.apple_step6_preparation_permit SET prep_claimed_at=now_at,prep_fence=f WHERE singleton;
 RETURN jsonb_build_object('requestId',p_request,'ownerId',p_owner,'fence',f,'policyVersion',version,'completed',jsonb_build_array());
END $f$;
CREATE FUNCTION public.claim_exact_apple_step6_preparation(p_permit uuid,p_run text,p_revision text,p_request uuid,p_owner uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.claim_exact_apple_step6_preparation(p_permit,p_run,p_revision,p_request,p_owner)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.claim_exact_apple_step6_preparation(uuid,text,text,uuid,uuid),public.claim_exact_apple_step6_preparation(uuid,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.claim_exact_apple_step6_preparation(uuid,text,text,uuid,uuid),public.claim_exact_apple_step6_preparation(uuid,text,text,uuid,uuid) TO service_role;

CREATE FUNCTION hoopcheck_deletion_private.read_exact_apple_step6_preparation(p_permit uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT jsonb_build_object('next_step',w.next_step,'lease_until',w.lease_until,'receipts',coalesce((SELECT jsonb_agg(jsonb_build_object('step',a.step_number,'receipt',a.receipt) ORDER BY a.step_number) FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=p_request),'[]'::jsonb))
 FROM hoopcheck_deletion_private.apple_step6_preparation_permit p JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=p.request_id
 WHERE auth.jwt()->>'role'='service_role' AND auth.jwt()->>'ref'='oibsppyngtbfaitlxlvl' AND auth.jwt()->>'iss'='supabase' AND p.singleton AND p.permit=p_permit AND p.prep_run=p_run AND p.prep_revision=p_revision AND p.prep_expires>clock_timestamp()
 AND p.request_id=p_request AND p.owner_id=p_owner AND p.prep_fence=p_fence AND p.prep_claimed_at IS NOT NULL
 AND w.next_step BETWEEN 1 AND 6 AND public.assert_account_deletion_worker(p_request,p_owner,p_fence)
$f$;
CREATE FUNCTION public.read_exact_apple_step6_preparation(p_permit uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.read_exact_apple_step6_preparation(p_permit,p_run,p_revision,p_request,p_owner,p_fence)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.read_exact_apple_step6_preparation(uuid,text,text,uuid,uuid,uuid),public.read_exact_apple_step6_preparation(uuid,text,text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.read_exact_apple_step6_preparation(uuid,text,text,uuid,uuid,uuid),public.read_exact_apple_step6_preparation(uuid,text,text,uuid,uuid,uuid) TO service_role;
-- No permits created by installation. Operator arms reserved run/revision,
-- and only after signed seal approves worker_state and independently pins prep.
ROLLBACK;
