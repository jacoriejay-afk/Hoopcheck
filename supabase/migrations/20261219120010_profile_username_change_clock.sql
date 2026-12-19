-- Username policy applies to every profile writer, not just one app/RPC.
-- Existing handles have no reliable last-rename date; only successful renames
-- after installation create a cooldown. Initial assignment is not a rename.
begin;

create table private.profile_username_change_clock (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  changed_at timestamptz not null
);
alter table private.profile_username_change_clock enable row level security;
revoke all on table private.profile_username_change_clock from public, anon, authenticated, service_role;

-- Only the installed database owner runs this trigger. Actor authority still
-- comes from the signed Supabase subject + server-managed admin_roles table.
create function private.enforce_profile_username_change_clock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_handle text := nullif(lower(btrim(old.username)), '');
  new_handle text := nullif(lower(btrim(new.username)), '');
  actor uuid := (select auth.uid());
  admin_exempt boolean := false;
  rename_at timestamptz := clock_timestamp();
begin
  if old_handle is null or old_handle is not distinct from new_handle then
    return null;
  end if;
  -- A populated username cannot be cleared to circumvent initial setup.
  if new_handle is null then
    raise exception 'Choose a username before saving.' using errcode = '22023';
  end if;
  if actor is not null and (select auth.role()) = 'authenticated' then
    select exists (
      select 1 from public.admin_roles r
      where r.user_id = actor and trim(lower(r.role)) = 'admin'
    ) into admin_exempt;
  end if;

  insert into private.profile_username_change_clock as existing (profile_id, changed_at)
  values (new.id, rename_at)
  on conflict (profile_id) do update
    set changed_at = excluded.changed_at
    where admin_exempt or existing.changed_at <= excluded.changed_at - interval '1440 hours';
  if not found then
    raise exception 'You can change your username once every 60 days.' using errcode = 'HC060';
  end if;
  return null;
end;
$$;
revoke all on function private.enforce_profile_username_change_clock() from public, anon, authenticated, service_role;

create trigger profile_username_change_clock
after update on public.profiles
for each row
when (old.username is distinct from new.username)
execute function private.enforce_profile_username_change_clock();

commit;

