-- AT-3 rehearsal: run AFTER supabase/migrations/20261210140000_at3_passport_share_tokens.sql
-- has been applied to the disposable 'rehearsal' database. One transaction,
-- rolled back at the end.
begin;
do $guard$ begin
  if current_database() <> 'rehearsal' then
    raise exception 'Only the disposable rehearsal database is permitted';
  end if;
  if to_regclass('public.passport_share_tokens') is null then
    raise exception 'AT-3 migration has not been applied';
  end if;
end $guard$;

-- Fixture-only platform grants the schema export does not carry.
grant execute on function auth.uid() to authenticated, anon;
grant execute on function auth.jwt() to authenticated, anon;

insert into auth.users(id, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111',
   '{"birthdate":"1990-01-01","gender":"prefer_not_to_say","username":"passport_owner","account_type":"player","position":"PG","agreed_to_terms":"true","terms_accepted_at":"2026-01-01T00:00:00Z","terms_version":"1"}'::jsonb),
  ('22222222-2222-4222-8222-222222222222',
   '{"birthdate":"1990-01-01","gender":"prefer_not_to_say","username":"passport_other","account_type":"player","position":"SG","agreed_to_terms":"true","terms_accepted_at":"2026-01-01T00:00:00Z","terms_version":"1"}'::jsonb)
on conflict (id) do nothing;
update auth.users set role = 'authenticated'
  where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');

create temp table at3_fixture on commit drop as select
  repeat('a', 64) as token_hash,
  repeat('b', 64) as expired_hash,
  gen_random_uuid() as token_id;
grant select, update on at3_fixture to authenticated, anon;

-- Anon cannot read the token table at all (no enumeration surface).
set local role anon;
do $assert$ begin
  begin
    perform 1 from public.passport_share_tokens limit 1;
    raise exception 'anon could read passport_share_tokens';
  exception when insufficient_privilege then null;
  end;
end $assert$;
reset role;

-- Owner issues a token through the function; the log gains 'issued'.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
do $assert$ declare h text; new_id uuid;
begin
  select token_hash into h from at3_fixture;
  new_id := public.issue_passport_share_token(h, now() + interval '30 days');
  update at3_fixture set token_id = new_id;
  if not exists (select 1 from public.passport_share_revocation_log
    where token_id = new_id and action = 'issued') then
    raise exception 'issue was not logged';
  end if;
  -- expiry beyond 90 days is refused by the function
  begin
    perform public.issue_passport_share_token(repeat('c', 64), now() + interval '91 days');
    raise exception 'over-long expiry was accepted';
  exception when data_exception then null;
  end;
end $assert$;
reset role;
do $assert$ declare h text;
begin
  select token_hash into h from at3_fixture;
  if not public.passport_share_token_is_live(h) then
    raise exception 'fresh token is not live';
  end if;
end $assert$;

-- A different player cannot revoke the owner's token, and cannot even see it.
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1"}';
do $assert$ declare tid uuid;
begin
  select token_id into tid from at3_fixture;
  if exists (select 1 from public.passport_share_tokens where id = tid) then
    raise exception 'non-owner could see the token row';
  end if;
  begin
    perform public.revoke_passport_share_token(tid);
    raise exception 'non-owner revoke was allowed';
  exception when insufficient_privilege then null;
  end;
end $assert$;
reset role;

-- Owner revokes: immediate (live predicate flips in the same transaction)
-- and the append-only log gains 'revoked'. A second revoke is idempotent.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1"}';
do $assert$ declare h text; tid uuid;
begin
  select token_hash, token_id into h, tid from at3_fixture;
  if public.revoke_passport_share_token(tid) is not true then
    raise exception 'revoke did not confirm';
  end if;
  if public.revoke_passport_share_token(tid) is not true then
    raise exception 'second revoke was not idempotent';
  end if;
  if (select count(*) from public.passport_share_revocation_log
      where token_id = tid and action = 'revoked') <> 1 then
    raise exception 'revocation was not logged exactly once';
  end if;
  -- The log is append-only for clients: no update/delete grants exist.
  begin
    update public.passport_share_revocation_log set action = 'issued' where token_id = tid;
    raise exception 'revocation log update was allowed';
  exception when insufficient_privilege then null;
  end;
end $assert$;
reset role;
do $assert$ declare h text;
begin
  select token_hash into h from at3_fixture;
  if public.passport_share_token_is_live(h) then
    raise exception 'revoked token is still live';
  end if;
end $assert$;

-- Expired tokens are dead by the same predicate (inserted as owner role).
insert into public.passport_share_tokens(player_id, token_hash, expires_at, created_at)
select '11111111-1111-4111-8111-111111111111', expired_hash,
       now() - interval '1 minute', now() - interval '2 days'
from at3_fixture;
do $assert$ declare h text;
begin
  select expired_hash into h from at3_fixture;
  if public.passport_share_token_is_live(h) then
    raise exception 'expired token is live';
  end if;
end $assert$;

rollback;
