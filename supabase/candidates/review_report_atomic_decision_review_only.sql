-- REVIEW ONLY: adopt into the approved target's forward migration ledger only
-- after schema/role rehearsal and explicit owner authority. Never run on import.
begin;

create function public.decide_review_report_with_audit(
  p_report_id uuid,
  p_actor_id uuid,
  p_status text
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  decided_status text;
  audit_id uuid;
begin
  if p_report_id is null or p_actor_id is null or p_status is null
     or p_status not in ('resolved', 'dismissed') then
    raise exception 'Invalid review report decision.' using errcode = '22023';
  end if;

  -- A racing UPDATE waits for the winner and must recheck status, so only
  -- the winner can leave an audit entry. Keep existing authorization at the
  -- application boundary; this RPC is not executable by client roles.
  update public.review_reports r
     set status = p_status
   where r.id = p_report_id and r.status = 'open'
  returning r.status into decided_status;

  if not found then
    if exists (select 1 from public.review_reports r where r.id = p_report_id) then
      return 'conflict';
    end if;
    return 'missing';
  end if;

  if decided_status is distinct from p_status then
    raise exception 'Review report decision not stored as requested.';
  end if;

  insert into public.review_moderation_events
    (report_id, actor_id, entity_type, from_status, to_status)
  values
    (p_report_id, p_actor_id, 'report', 'open', decided_status)
  returning id into audit_id;

  if audit_id is null then
    raise exception 'Review report audit was not stored.';
  end if;

  return 'decided';
  -- Do not catch audit errors: the enclosing RPC transaction must roll back
  -- the report update on every failed or suppressed audit INSERT.
end;
$$;

revoke all on function public.decide_review_report_with_audit(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.decide_review_report_with_audit(uuid, uuid, text)
  to service_role;

commit;
