-- AT-3: Career Passport share links.
-- Spec: docs/at3-passport-sharing-spec-2026-12-10.md
-- Opaque expiring tokens; only the SHA-256 hash is stored. Public view is
-- verified-entries-only and is served exclusively by the server route
-- (service role, hash lookup). Revocation is immediate and append-only
-- logged. Ships behind HOOPCHECK_PASSPORT_SHARE_LINKS_ENABLED (server) and
-- EXPO_PUBLIC_HOOPCHECK_PASSPORT_SHARE_LINKS_ENABLED (native); both off.

create table if not exists public.passport_share_tokens (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  scope text not null default 'verified_entries' check (scope in ('verified_entries')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint passport_share_tokens_expiry_window check (
    expires_at > created_at and expires_at <= created_at + interval '90 days'
  )
);
create index if not exists passport_share_tokens_player_idx
  on public.passport_share_tokens(player_id, created_at desc);
create index if not exists passport_share_tokens_active_idx
  on public.passport_share_tokens(token_hash) where revoked_at is null;

create table if not exists public.passport_share_revocation_log (
  id uuid primary key default gen_random_uuid(),
  token_id uuid not null references public.passport_share_tokens(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  action text not null check (action in ('issued','revoked')),
  created_at timestamptz not null default now()
);
create index if not exists passport_share_revocation_log_token_idx
  on public.passport_share_revocation_log(token_id, created_at);

alter table public.passport_share_tokens enable row level security;
alter table public.passport_share_revocation_log enable row level security;

-- No anon access at all: the public resolve path is the server route only.
revoke all on public.passport_share_tokens from public, anon;
revoke all on public.passport_share_revocation_log from public, anon;
grant select, insert on public.passport_share_tokens to authenticated;
grant select on public.passport_share_revocation_log to authenticated;

drop policy if exists "passport share tokens owner read" on public.passport_share_tokens;
create policy "passport share tokens owner read"
  on public.passport_share_tokens for select to authenticated
  using (player_id = (select auth.uid()));
drop policy if exists "passport share tokens owner issue" on public.passport_share_tokens;
create policy "passport share tokens owner issue"
  on public.passport_share_tokens for insert to authenticated
  with check (
    player_id = (select auth.uid())
    and revoked_at is null
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.account_type = 'player'
        and p.moderation_status <> 'suspended'
    )
  );
-- No update/delete policy for clients: revocation goes through the
-- SECURITY DEFINER function below so it is always logged atomically.
drop policy if exists "passport share log owner read" on public.passport_share_revocation_log;
create policy "passport share log owner read"
  on public.passport_share_revocation_log for select to authenticated
  using (player_id = (select auth.uid()));

-- Issue: records the token row and the 'issued' log entry atomically.
-- The route supplies the hash of a token it generated; the raw token never
-- reaches the database.
create or replace function public.issue_passport_share_token(p_token_hash text, p_expires_at timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a uuid := auth.uid(); new_id uuid;
begin
  if a is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at is null
     or p_expires_at <= now() + interval '1 hour'
     or p_expires_at > now() + interval '90 days' then
    raise exception 'Invalid share link request' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = a and p.account_type = 'player' and p.moderation_status <> 'suspended'
  ) then
    raise exception 'Unavailable' using errcode = '42501';
  end if;
  insert into public.passport_share_tokens(player_id, token_hash, expires_at)
  values (a, p_token_hash, p_expires_at) returning id into new_id;
  insert into public.passport_share_revocation_log(token_id, player_id, action)
  values (new_id, a, 'issued');
  return new_id;
end; $$;
revoke all on function public.issue_passport_share_token(text, timestamptz) from public, anon;
grant execute on function public.issue_passport_share_token(text, timestamptz) to authenticated;

-- Revoke: immediate (the public route re-reads revoked_at on every resolve)
-- and logged in the same transaction. Idempotent for an already-revoked
-- token owned by the caller; foreign tokens are indistinguishable from
-- missing ones.
create or replace function public.revoke_passport_share_token(p_token_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare a uuid := auth.uid(); owner uuid; was_revoked timestamptz;
begin
  if a is null or p_token_id is null then
    raise exception 'Unavailable' using errcode = '42501';
  end if;
  select player_id, revoked_at into owner, was_revoked
  from public.passport_share_tokens where id = p_token_id for update;
  if not found or owner <> a then
    raise exception 'Unavailable' using errcode = '42501';
  end if;
  if was_revoked is not null then
    return true;
  end if;
  update public.passport_share_tokens set revoked_at = now() where id = p_token_id;
  insert into public.passport_share_revocation_log(token_id, player_id, action)
  values (p_token_id, a, 'revoked');
  return true;
end; $$;
revoke all on function public.revoke_passport_share_token(uuid) from public, anon;
grant execute on function public.revoke_passport_share_token(uuid) to authenticated;

-- The resolve predicate, shared by the server route's tests: a token is
-- live iff it exists, is unrevoked, and is unexpired. (The route performs
-- the hash lookup with the service role; this function is not granted to
-- anon and is never a public enumeration surface.)
create or replace function public.passport_share_token_is_live(p_token_hash text)
returns boolean language sql security definer set search_path = '' as $$
  select exists (
    select 1 from public.passport_share_tokens t
    where t.token_hash = p_token_hash
      and t.revoked_at is null
      and t.expires_at > now()
  );
$$;
revoke all on function public.passport_share_token_is_live(text) from public, anon, authenticated;
grant execute on function public.passport_share_token_is_live(text) to service_role;
