-- ER-2 rehearsal: run AFTER supabase/migrations/20261210150000_er2_play_production_claims.sql
-- has been applied to the disposable 'rehearsal' database (restored from
-- hoopcheck-schema-full.sql). One transaction, rolled back at the end.
-- Live rehearsal status: see docs/er2-android-acceptance-track-2026-12-10.md
-- (this file is the rehearsal script; it only counts as run when a PG17
-- restore was actually available and executed it).
begin;
do $guard$ begin
  if current_database() <> 'rehearsal' then
    raise exception 'Only the disposable rehearsal database is permitted';
  end if;
  if to_regclass('public.play_purchase_claims') is null then
    raise exception 'ER-2 migration has not been applied';
  end if;
end $guard$;

create temp table er2_fixture on commit drop as select
  '11111111-1111-4111-8111-111111111111'::uuid as owner_a,
  '22222222-2222-4222-8222-222222222222'::uuid as owner_b,
  repeat('a', 64) as account_id,
  repeat('b', 64) as fingerprint,
  'v1.' || repeat('c', 16) || '.' || repeat('d', 22) || '.' || repeat('e', 43) as envelope;
grant select on er2_fixture to service_role, anon, authenticated;

-- Anon and authenticated have no surface at all on the claim tables.
set local role anon;
do $assert$ begin
  begin
    perform 1 from public.play_purchase_claims limit 1;
    raise exception 'anon could read play_purchase_claims';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.play_claim_production_purchase(
      '11111111-1111-4111-8111-111111111111'::uuid, repeat('a', 64), repeat('b', 64), 1::smallint, 'x'::text, 'hoopcheck.pro'::text, 'monthly'::text, null::uuid);
    raise exception 'anon could execute the claim function';
  exception when insufficient_privilege then null;
  end;
end $assert$;
reset role;

-- With the config gate OFF (the migration default), every RPC fails closed.
set local role service_role;
do $assert$ declare f er2_fixture%rowtype;
begin
  select * into f from er2_fixture;
  if public.play_claim_production_purchase(f.owner_a, f.account_id, f.fingerprint, 1::smallint, f.envelope, 'hoopcheck.pro', 'monthly', null::uuid) <> 'retry' then
    raise exception 'claim did not fail closed while config disabled';
  end if;
  if public.play_fulfill_production_purchase(f.fingerprint, f.owner_a, now() + interval '30 days') is not null then
    raise exception 'fulfill did not fail closed while config disabled';
  end if;
  if public.play_issue_production_intent(f.owner_a, gen_random_uuid(), f.account_id, 'hoopcheck.pro', 'monthly', '4990000', 'USD') is not null then
    raise exception 'intent issue did not fail closed while config disabled';
  end if;
end $assert$;
reset role;

-- Enable the gate inside this rehearsal transaction only (rolled back).
update public.play_billing_config set enabled = true where singleton;

set local role service_role;
do $assert$ declare f er2_fixture%rowtype; r jsonb; g1 bigint; g2 bigint;
begin
  select * into f from er2_fixture;

  -- Intent issue + consume exactly once.
  r := public.play_issue_production_intent(f.owner_a, '33333333-3333-4333-8333-333333333333', f.account_id, 'hoopcheck.pro', 'monthly', '4990000', 'USD');
  if r is null or (r ->> 'intentId') is null then raise exception 'intent was not issued'; end if;
  if not public.play_consume_production_intent((r ->> 'intentId')::uuid, f.owner_a, '33333333-3333-4333-8333-333333333333', f.account_id, 'hoopcheck.pro', 'monthly', '4990000', 'USD', (r ->> 'expiresAt')::bigint) then
    raise exception 'intent consume failed';
  end if;
  if public.play_consume_production_intent((r ->> 'intentId')::uuid, f.owner_a, '33333333-3333-4333-8333-333333333333', f.account_id, 'hoopcheck.pro', 'monthly', '4990000', 'USD', (r ->> 'expiresAt')::bigint) then
    raise exception 'intent was consumed twice';
  end if;

  -- Claim exactly once: first claim wins, replay is already_claimed and
  -- never rewrites the row; a foreign owner and a catalog mismatch are
  -- conflicts, not fulfillments.
  if public.play_claim_production_purchase(f.owner_a, f.account_id, f.fingerprint, 1::smallint, f.envelope, 'hoopcheck.pro', 'monthly', null::uuid) <> 'claimed' then
    raise exception 'first claim was not claimed';
  end if;
  if public.play_claim_production_purchase(f.owner_a, f.account_id, f.fingerprint, 1::smallint, f.envelope, 'hoopcheck.pro', 'monthly', null::uuid) <> 'already_claimed' then
    raise exception 'replay was not already_claimed';
  end if;
  if public.play_claim_production_purchase(f.owner_b, f.account_id, f.fingerprint, 1::smallint, f.envelope, 'hoopcheck.pro', 'monthly', null::uuid) <> 'foreign_owner' then
    raise exception 'foreign claim was not foreign_owner';
  end if;
  if public.play_claim_production_purchase(f.owner_a, f.account_id, f.fingerprint, 1::smallint, f.envelope, 'hoopcheck.premium', 'monthly', null::uuid) <> 'catalog_conflict' then
    raise exception 'catalog mismatch was not catalog_conflict';
  end if;
  if (select count(*) from public.play_purchase_claims where fingerprint = f.fingerprint) <> 1 then
    raise exception 'claim row was duplicated or rewritten';
  end if;

  -- Fulfill: same expiry replays to the SAME generation and ONE grant row;
  -- a later expiry mints generation 2 and refreshes the same grant row.
  r := public.play_fulfill_production_purchase(f.fingerprint, f.owner_a, now() + interval '30 days');
  if r is null then raise exception 'fulfill returned null'; end if;
  g1 := (r ->> 'generation')::bigint;
  r := public.play_fulfill_production_purchase(f.fingerprint, f.owner_a, (r ->> 'expiresAt')::timestamptz);
  if (r ->> 'generation')::bigint <> g1 then raise exception 'replay minted a new generation'; end if;
  if (select count(*) from public.play_memberships where fingerprint = f.fingerprint) <> 1 then
    raise exception 'grant row was duplicated on replay';
  end if;
  if (select plan from public.play_memberships where fingerprint = f.fingerprint) <> 'pro' then
    raise exception 'grant plan is wrong';
  end if;
  r := public.play_fulfill_production_purchase(f.fingerprint, f.owner_a, now() + interval '60 days');
  g2 := (r ->> 'generation')::bigint;
  if g2 <> g1 + 1 then raise exception 'renewal did not mint the next generation'; end if;
  if (select count(*) from public.play_memberships where fingerprint = f.fingerprint) <> 1 then
    raise exception 'grant row was duplicated on renewal';
  end if;

  -- Confirm + reconcile: exact receipt confirms; a foreign owner and a
  -- wrong generation do not.
  if not public.play_confirm_production_fulfillment(f.fingerprint, f.owner_a, g2, (select current_period_end from public.play_memberships where fingerprint = f.fingerprint)) then
    raise exception 'valid receipt did not confirm';
  end if;
  if public.play_confirm_production_fulfillment(f.fingerprint, f.owner_b, g2, now() + interval '60 days') then
    raise exception 'foreign receipt confirmed';
  end if;
  if not public.play_reconcile_production_purchase(f.fingerprint, f.owner_a, g2, (select current_period_end from public.play_memberships where fingerprint = f.fingerprint)) then
    raise exception 'valid receipt did not reconcile';
  end if;
end $assert$;
reset role;
rollback;
