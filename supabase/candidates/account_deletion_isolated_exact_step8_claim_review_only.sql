-- Review only. Requires reviewed isolated_restricted_remaining_permit and its helpers.
-- Never install in production; no runtime grant seeded. One known synthetic Step8 only.
BEGIN;
SET LOCAL search_path=''; SET LOCAL lock_timeout='4s';
CREATE TABLE hoopcheck_deletion_private.isolated_exact_step8_grant(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 grant_id uuid UNIQUE NOT NULL,request_id uuid NOT NULL,owner_id uuid NOT NULL,post_id uuid NOT NULL,
 run_id text NOT NULL CHECK(run_id~'^[1-9][0-9]{0,29}$'),revision text NOT NULL CHECK(revision~'^[a-f0-9]{40}$'),
 expires_at timestamptz NOT NULL,claimed_at timestamptz,fence uuid,checkpointed_at timestamptz,
 CHECK((claimed_at IS NULL)=(fence IS NULL)),CHECK(claimed_at IS NULL OR claimed_at<expires_at),
 CHECK(checkpointed_at IS NULL OR (claimed_at IS NOT NULL AND checkpointed_at>=claimed_at AND checkpointed_at<expires_at))
);
DO $guard$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.claim_account_deletion_worker()')) IS DISTINCT FROM '3e2790c106144b251e00c30b69087df4'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.checkpoint_account_deletion_worker(uuid,uuid,uuid,text,text)')) IS DISTINCT FROM '09358a51ec32ff651a440022ebebda2f'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)')) IS DISTINCT FROM 'd7f86e9e4d6240bee08ccc56ad319d8d'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.step_names()')) IS DISTINCT FROM 'd2fba4ea86154566a68dc3aad037e50f' THEN RAISE EXCEPTION 'Exact worker preimage held';END IF;
END $guard$;
ALTER TABLE hoopcheck_deletion_private.isolated_exact_step8_grant ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.isolated_exact_step8_grant FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.isolated_exact_step8_claim(p_grant uuid,p_run text,p_revision text)
RETURNS TABLE(request_id uuid,owner_id uuid,fence uuid,policy_version text,completed text[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE g hoopcheck_deletion_private.isolated_exact_step8_grant%ROWTYPE; f uuid; started timestamptz;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN;END IF;
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO g FROM hoopcheck_deletion_private.isolated_exact_step8_grant x WHERE x.singleton AND x.grant_id=p_grant AND x.run_id=p_run AND x.revision=p_revision FOR UPDATE;
 IF NOT FOUND OR g.claimed_at IS NOT NULL OR g.expires_at<=clock_timestamp() OR g.expires_at>clock_timestamp()+interval '10 minutes' THEN RETURN;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.worker_config c WHERE c.singleton AND c.worker_enabled AND c.policy_version='hoopcheck-deletion-v1-owner-approved' FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.lease_until>clock_timestamp()) THEN RETURN;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.isolated_restricted_remaining_permit p WHERE p.singleton AND p.request_id=g.request_id AND p.owner_id=g.owner_id AND p.post_id=g.post_id AND p.erased_at IS NULL AND p.expires_at>=g.expires_at FOR SHARE;
 IF NOT FOUND THEN RETURN;END IF;
 PERFORM 1 FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE r.id=g.request_id AND r.user_id=g.owner_id AND r.status IN('processing','failed') AND r.scheduled_for<=clock_timestamp()
 AND w.policy_version='hoopcheck-deletion-v1-owner-approved' AND w.next_step=8 AND w.retry_after<=clock_timestamp() AND (w.lease_until IS NULL OR w.lease_until<=clock_timestamp()) FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts z WHERE z.request_id=g.request_id AND z.owner_id=g.owner_id) THEN RETURN;END IF;
 IF (SELECT array_agg(v.receipt ORDER BY v.step_number) FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=g.request_id) IS DISTINCT FROM ARRAY['approved_full_deletion_scope','completion_contact_captured','full_account_write_freeze_verified','auth_sessions_absent_and_login_blocked','lawful_billing_retention_proof_verified','apple_revocations_verified','approved_storage_and_provider_media_absent']::text[]
 OR (SELECT array_agg(v.step_number ORDER BY v.step_number) FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=g.request_id) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7] THEN RETURN;END IF;
 started:=clock_timestamp();
 IF g.expires_at<started+interval '5 minutes' THEN RETURN;END IF;
 f:=gen_random_uuid();
 UPDATE hoopcheck_deletion_private.worker_state w SET fence=f,lease_until=started+interval '5 minutes',failure_code=null WHERE w.request_id=g.request_id;
 UPDATE public.account_deletion_requests r SET status='processing',updated_at=now() WHERE r.id=g.request_id;
 IF NOT coalesce(public.assert_account_deletion_worker(g.request_id,g.owner_id,f),false) THEN RAISE EXCEPTION 'Exact Step8 claim held';END IF;
 UPDATE hoopcheck_deletion_private.isolated_exact_step8_grant x SET claimed_at=clock_timestamp(),fence=f WHERE x.singleton AND x.claimed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact Step8 claim held';END IF;
 RETURN QUERY SELECT g.request_id,g.owner_id,f,'hoopcheck-deletion-v1-owner-approved'::text,(hoopcheck_deletion_private.step_names())[1:7];
END $f$;
CREATE FUNCTION hoopcheck_deletion_private.isolated_exact_step8_checkpoint(p_grant uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE g hoopcheck_deletion_private.isolated_exact_step8_grant%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false;END IF;
 SELECT * INTO g FROM hoopcheck_deletion_private.isolated_exact_step8_grant x WHERE x.singleton AND x.grant_id=p_grant AND x.run_id=p_run AND x.revision=p_revision AND x.request_id=p_request AND x.owner_id=p_owner AND x.fence=p_fence FOR UPDATE;
 IF NOT FOUND OR g.claimed_at IS NULL OR g.checkpointed_at IS NOT NULL OR g.expires_at<=clock_timestamp() THEN RETURN false;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.isolated_restricted_remaining_permit p WHERE p.singleton AND p.request_id=g.request_id AND p.owner_id=g.owner_id AND p.post_id=g.post_id AND p.erased_at IS NOT NULL FOR SHARE;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false) OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request AND w.next_step=8 AND w.policy_version='hoopcheck-deletion-v1-owner-approved') THEN RETURN false;END IF;
 IF NOT coalesce(public.checkpoint_account_deletion_worker(p_request,p_owner,p_fence,'remove_or_anonymize_user_data','arena_and_approved_relational_erasure_verified'),false) THEN RAISE EXCEPTION 'Exact Step8 checkpoint held';END IF;
 IF g.expires_at<=clock_timestamp() OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request AND w.next_step=9 AND w.fence=p_fence) OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=p_request AND v.step_number=8 AND v.receipt='arena_and_approved_relational_erasure_verified') THEN RAISE EXCEPTION 'Exact Step8 checkpoint held';END IF;
 UPDATE hoopcheck_deletion_private.isolated_exact_step8_grant x SET checkpointed_at=clock_timestamp() WHERE x.singleton AND x.checkpointed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact Step8 checkpoint held';END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.isolated_exact_step8_claim(uuid,text,text),hoopcheck_deletion_private.isolated_exact_step8_checkpoint(uuid,text,text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.isolated_exact_step8_claim(uuid,text,text),hoopcheck_deletion_private.isolated_exact_step8_checkpoint(uuid,text,text,uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.claim_isolated_exact_step8(p_grant uuid,p_run text,p_revision text) RETURNS TABLE(request_id uuid,owner_id uuid,fence uuid,policy_version text,completed text[]) LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT * FROM hoopcheck_deletion_private.isolated_exact_step8_claim(p_grant,p_run,p_revision) $f$;
CREATE FUNCTION public.checkpoint_isolated_exact_step8(p_grant uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.isolated_exact_step8_checkpoint(p_grant,p_run,p_revision,p_request,p_owner,p_fence) $f$;
REVOKE ALL ON FUNCTION public.claim_isolated_exact_step8(uuid,text,text),public.checkpoint_isolated_exact_step8(uuid,text,text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_isolated_exact_step8(uuid,text,text),public.checkpoint_isolated_exact_step8(uuid,text,text,uuid,uuid,uuid) TO service_role;
-- Read-only readiness avoids an arm/approved-job startup race. No lease or
-- permit consumption, no row identifiers or other data returned.
CREATE FUNCTION hoopcheck_deletion_private.isolated_exact_step8_ready(p_grant uuid,p_run text,p_revision text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.jwt()->>'role'='service_role' AND auth.jwt()->>'ref'='oibsppyngtbfaitlxlvl' AND auth.jwt()->>'iss'='supabase',false)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.isolated_exact_step8_grant x WHERE x.singleton AND x.grant_id=p_grant AND x.run_id=p_run AND x.revision=p_revision AND x.claimed_at IS NULL AND x.expires_at>=clock_timestamp()+interval '5 minutes' AND x.expires_at<=clock_timestamp()+interval '10 minutes')
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.isolated_exact_step8_ready(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.isolated_exact_step8_ready(uuid,text,text) TO service_role;
CREATE FUNCTION public.ready_isolated_exact_step8(p_grant uuid,p_run text,p_revision text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.isolated_exact_step8_ready(p_grant,p_run,p_revision) $f$;
REVOKE ALL ON FUNCTION public.ready_isolated_exact_step8(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ready_isolated_exact_step8(uuid,text,text) TO service_role;
ROLLBACK;
