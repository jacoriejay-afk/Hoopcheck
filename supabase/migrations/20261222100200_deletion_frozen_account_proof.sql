-- NEW MIGRATION 2026-12-22 (completion round). No candidate existed for this
-- function anywhere in supabase/candidates/ and no definition exists in the
-- Dec 14 production schema export: it is authored here for the first time.
-- The reviewed production scope (lib/server/account-deletion-production-scope.ts,
-- assertFrozen guard) calls public.verify_approved_deletion_account_frozen
-- (p_request, p_owner, p_fence, p_policy) and requires an exact boolean true;
-- without this migration that guard fails closed and no frozen step can confirm.
--
-- Semantics (general frozen proof, deliberately NOT the step-4-specific
-- session proof in hoopcheck_deletion_private.assert_frozen_session_step):
-- true only when the caller is service_role, the exact fenced worker lease is
-- live (public.assert_account_deletion_worker), the worker state's policy
-- version equals p_policy, the freeze step has been reached (next_step >= 3),
-- and the exact (owner, request) row exists in frozen_accounts. The step-3
-- receipt is intentionally NOT required: freezeAllWrites asserts the freeze
-- immediately after freeze_approved_deletion_account inserts the row, before
-- the orchestrator checkpoints step 3. Conventions follow the installed
-- family (verify_provider_catalog_erasure / owner_residual_step): private
-- SECURITY DEFINER implementation in hoopcheck_deletion_private, thin public
-- SQL wrapper, advisory lock on the owner, grants to postgres + service_role
-- only, revoked from PUBLIC (anon/authenticated receive nothing).
-- Rollback: DROP FUNCTION public.verify_approved_deletion_account_frozen(uuid,uuid,uuid,text);
-- DROP FUNCTION hoopcheck_deletion_private.verify_account_frozen(uuid,uuid,uuid,text);
-- Inert until the worker is separately enabled (worker_config.worker_enabled /
-- policy_version unchanged); this function only ever returns a proof boolean.

create or replace function hoopcheck_deletion_private.verify_account_frozen(p_request uuid, p_owner uuid, p_fence uuid, p_policy text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.jwt()->>'role' is distinct from 'service_role'
    or p_request is null or p_owner is null or p_fence is null
    or p_policy is null or length(p_policy) not between 1 and 100
  then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
  return coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
    and exists(
      select 1 from hoopcheck_deletion_private.worker_state w
      join public.account_deletion_requests r on r.id=w.request_id
      join hoopcheck_deletion_private.frozen_accounts f on f.request_id=w.request_id and f.owner_id=p_owner
      where w.request_id=p_request and r.user_id=p_owner and w.fence=p_fence
        and w.policy_version=p_policy and w.next_step>=3
    );
end $$;
revoke all on function hoopcheck_deletion_private.verify_account_frozen(uuid,uuid,uuid,text) from public;
grant execute on function hoopcheck_deletion_private.verify_account_frozen(uuid,uuid,uuid,text) to postgres, service_role;

create or replace function public.verify_approved_deletion_account_frozen(p_request uuid, p_owner uuid, p_fence uuid, p_policy text)
returns boolean language sql set search_path='' as $$
  select hoopcheck_deletion_private.verify_account_frozen(p_request,p_owner,p_fence,p_policy)
$$;
revoke all on function public.verify_approved_deletion_account_frozen(uuid,uuid,uuid,text) from public;
grant execute on function public.verify_approved_deletion_account_frozen(uuid,uuid,uuid,text) to postgres, service_role;
