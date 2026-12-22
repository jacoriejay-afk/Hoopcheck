-- PROMOTED TO MIGRATION 2026-12-22 from supabase/candidates/appstore_deletion_finalization_fence_review_only.sql
-- Candidate SHA-256: 301317283b0e306a8493d86f9e4972842b89abf161548f178a6595bcab93c6fd (verified on main e28b5e7530d8017d51084c1f6e4e58e4168ecc00).
-- Audit: the Dec 14 production schema export carries the OLD worker-state version of
-- hoopcheck_deletion_private.complete_account_deletion_worker (next_step=13 + 12 receipts only);
-- this fenced version (Auth-catalogue absence + scrubbed completion-delivery proof) is NOT installed.
-- Body below is the reviewed candidate verbatim; only this header was added.
-- Rollback: re-apply the complete_account_deletion_worker definition from
-- supabase/candidates/appstore_deletion_worker_state.sql (restores the pre-fence version).
-- Inert until the worker is separately enabled (worker_config.worker_enabled / policy_version unchanged).

-- REVIEW ONLY. Apply after worker state and completion delivery on an approved
-- isolated restore. No feature switches, permissions expansion or production
-- install. This is not the separate minimized retention writer or provider proof.

create or replace function hoopcheck_deletion_private.complete_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare pos integer;
begin
  -- Match the owner → request/state → delivery lock order of the delivery RPC.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
  select w.next_step into pos from hoopcheck_deletion_private.worker_state w join public.account_deletion_requests r on r.id=w.request_id
    where w.request_id=p_request and r.user_id=p_owner and r.status='processing' and w.fence=p_fence and w.lease_until>pg_catalog.clock_timestamp()
    for update of r,w;
  if not found or pos<>13 or not public.assert_account_deletion_worker(p_request,p_owner,p_fence) then return false; end if;
  if (select count(*) from hoopcheck_deletion_private.worker_receipts where request_id=p_request)<>12 then return false; end if;
  -- Checkpoint labels are not proof of these side effects. Deny completion
  -- if either the Auth catalogue or the independently written scrub record
  -- disagrees, even when all twelve service checkpoints exist.
  if exists(select 1 from auth.users u where u.id=p_owner)
    or exists(select 1 from auth.sessions s where s.user_id=p_owner)
    or exists(select 1 from auth.refresh_tokens t where t.user_id=p_owner::text)
  then return false; end if;
  perform 1 from hoopcheck_deletion_private.completion_delivery d
    where d.request_id=p_request and d.envelope is null and d.provider_id is null
      and d.first_attempt_at is null and d.delivered_at is not null and d.scrubbed_at>=d.delivered_at
    for update;
  if not found or not public.assert_account_deletion_worker(p_request,p_owner,p_fence) then return false; end if;
  update public.account_deletion_requests r set status='completed',completed_at=now(),updated_at=now() where r.id=p_request;
  update hoopcheck_deletion_private.worker_state w set fence=null,lease_until=null where w.request_id=p_request;
  return true;
end $$;
revoke all on function hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid) to service_role;
