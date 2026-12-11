-- ER-2 H1/H2 rehearsal: run AFTER migrations 20261210150000 and
-- 20261211120000 have been applied to the disposable 'h2rehearsal'
-- database (restored from hoopcheck-schema-full.sql). One transaction,
-- rolled back at the end. This file only counts as run when a PG17
-- restore was actually available and executed it — see
-- docs/er2-android-acceptance-track-2026-12-10.md.
begin;
do $guard$ begin
  if current_database() <> 'h2rehearsal' then
    raise exception 'Only the disposable h2rehearsal database is permitted';
  end if;
  if to_regclass('public.play_account_regions') is null
     or to_regclass('public.play_token_supersessions') is null then
    raise exception 'ER-2 H1/H2 migration has not been applied';
  end if;
end $guard$;

create temp table er2_h2_fixture on commit drop as select
  '11111111-1111-4111-8111-111111111111'::uuid as owner_a,
  '22222222-2222-4222-8222-222222222222'::uuid as owner_b,
  repeat('a', 64) as account_id,
  repeat('b', 64) as prev_fp,
  repeat('f', 64) as succ_fp,
  repeat('9', 64) as fork_fp,
  repeat('7', 64) as foreign_prev_fp,
  repeat('8', 64) as foreign_succ_fp,
  'v1.' || repeat('c', 16) || '.' || repeat('d', 22) || '.' || repeat('e', 43) as envelope;
grant select on er2_h2_fixture to service_role, anon, authenticated;

-- Object inventory: the 8-argument issue function exists, the
-- 7-argument one is gone, and the region column is present.
do $assert$ begin
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'play_issue_production_intent') <> 1 then
    raise exception 'expected exactly one play_issue_production_intent';
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'play_issue_production_intent'
        and p.pronargs = 8) then
    raise exception 'the 8-argument issue function is missing';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'play_issue_production_intent'
        and p.pronargs = 7) then
    raise exception 'the 7-argument issue function still exists';
  end if;
  if not exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'play_purchase_intents'
        and column_name = 'region_code') then
    raise exception 'region_code column missing';
  end if;
end $assert$;

-- Anon and authenticated have no surface on the new tables or RPCs.
set local role anon;
do $assert$ begin
  begin
    perform 1 from public.play_account_regions limit 1;
    raise exception 'anon could read play_account_regions';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.play_record_region_of_record(
      '11111111-1111-4111-8111-111111111111'::uuid, 'DE');
    raise exception 'anon could execute play_record_region_of_record';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.play_fulfill_production_replacement(
      '11111111-1111-4111-8111-111111111111'::uuid, repeat('a', 64), repeat('f', 64),
      1::smallint, 'x'::text, 'hoopcheck.premium'::text, 'monthly'::text,
      repeat('b', 64), now());
    raise exception 'anon could execute play_fulfill_production_replacement';
  exception when insufficient_privilege then null;
  end;
end $assert$;
reset role;
set local role authenticated;
do $assert$ begin
  begin
    perform 1 from public.play_token_supersessions limit 1;
    raise exception 'authenticated could read play_token_supersessions';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.play_region_of_record('11111111-1111-4111-8111-111111111111'::uuid);
    raise exception 'authenticated could execute play_region_of_record';
  exception when insufficient_privilege then null;
  end;
end $assert$;
reset role;

-- With the config gate OFF (the migration default), every new RPC
-- fails closed.
set local role service_role;
do $assert$ declare f er2_h2_fixture%rowtype; r jsonb;
begin
  select * into f from er2_h2_fixture;
  if public.play_record_region_of_record(f.owner_a, 'DE') then
    raise exception 'region record did not fail closed while config disabled';
  end if;
  if public.play_region_of_record(f.owner_a) is not null then
    raise exception 'region read did not fail closed while config disabled';
  end if;
  if public.play_issue_production_intent(f.owner_a, gen_random_uuid(), f.account_id,
      'hoopcheck.pro', 'monthly', '4990000', 'USD', 'DE') is not null then
    raise exception '8-arg intent issue did not fail closed while config disabled';
  end if;
  r := public.play_fulfill_production_replacement(f.owner_a, f.account_id, f.succ_fp,
    1::smallint, f.envelope, 'hoopcheck.premium', 'monthly', f.prev_fp, now() + interval '30 days');
  if (r ->> 'outcome') <> 'retry' then
    raise exception 'replacement did not fail closed while config disabled';
  end if;
end $assert$;
reset role;

-- Enable the gate inside this rehearsal transaction only (rolled back).
update public.play_billing_config set enabled = true where singleton;

set local role service_role;
do $assert$ declare f er2_h2_fixture%rowtype; r jsonb; end_before timestamptz;
begin
  select * into f from er2_h2_fixture;

  -- H1: region of record roundtrip; malformed regions rejected.
  if not public.play_record_region_of_record(f.owner_a, 'DE') then
    raise exception 'region record failed';
  end if;
  if public.play_region_of_record(f.owner_a) <> 'DE' then
    raise exception 'region read mismatch';
  end if;
  if public.play_record_region_of_record(f.owner_a, 'de') then
    raise exception 'lowercase region was accepted';
  end if;
  if public.play_record_region_of_record(f.owner_a, 'DEU') then
    raise exception 'three-letter region was accepted';
  end if;
  if public.play_region_of_record(f.owner_b) is not null then
    raise exception 'unknown owner has a region of record';
  end if;

  -- H1: the 8-argument issue binds the region to the intent.
  r := public.play_issue_production_intent(f.owner_a,
    '33333333-3333-4333-8333-333333333333', f.account_id,
    'hoopcheck.pro', 'monthly', '4990000', 'USD', 'DE');
  if r is null or (r ->> 'intentId') is null then
    raise exception '8-arg intent was not issued';
  end if;
  if public.play_get_production_intent_region((r ->> 'intentId')::uuid, f.owner_a) <> 'DE' then
    raise exception 'intent region binding mismatch';
  end if;
  if public.play_get_production_intent_region((r ->> 'intentId')::uuid, f.owner_b) is not null then
    raise exception 'intent region leaked to a foreign owner';
  end if;
  if public.play_issue_production_intent(f.owner_a,
      '33333333-3333-4333-8333-333333333333', f.account_id,
      'hoopcheck.pro', 'monthly', '4990000', 'USD', null) is not null then
    raise exception 'regionless intent was issued by the 8-arg function';
  end if;

  -- H2 setup: predecessor claimed and fulfilled (pro, monthly).
  if public.play_claim_production_purchase(f.owner_a, f.account_id, f.prev_fp,
      1::smallint, f.envelope, 'hoopcheck.pro', 'monthly', null::uuid) <> 'claimed' then
    raise exception 'predecessor claim failed';
  end if;
  r := public.play_fulfill_production_purchase(f.prev_fp, f.owner_a, now() + interval '30 days');
  if r is null then raise exception 'predecessor fulfill failed'; end if;
  select current_period_end into end_before from public.play_memberships
    where fingerprint = f.prev_fp;
  if end_before is null or end_before < now() + interval '29 days' then
    raise exception 'predecessor membership not active before replacement';
  end if;

  -- H2 happy path: atomic supersession fulfills the successor, retires
  -- the predecessor, and records the pair exactly once.
  r := public.play_fulfill_production_replacement(f.owner_a, f.account_id, f.succ_fp,
    1::smallint, f.envelope, 'hoopcheck.premium', 'monthly', f.prev_fp, now() + interval '30 days');
  if (r ->> 'outcome') <> 'fulfilled' then
    raise exception 'replacement outcome was %', r ->> 'outcome';
  end if;
  if (select count(*) from public.play_token_supersessions
      where previous_fingerprint = f.prev_fp and successor_fingerprint = f.succ_fp) <> 1 then
    raise exception 'supersession ledger row missing or duplicated';
  end if;
  if (select plan from public.play_memberships where fingerprint = f.succ_fp) <> 'premium' then
    raise exception 'successor grant is not premium';
  end if;
  if (select current_period_end from public.play_memberships where fingerprint = f.prev_fp)
      > clock_timestamp() + interval '1 minute' then
    raise exception 'predecessor membership was not retired at supersession';
  end if;
  if not (select cancel_at_period_end from public.play_memberships where fingerprint = f.prev_fp) then
    raise exception 'predecessor membership not marked cancel_at_period_end';
  end if;

  -- Replay of the same pair is idempotent: already_fulfilled, no new
  -- generation, no second ledger row, no second grant.
  r := public.play_fulfill_production_replacement(f.owner_a, f.account_id, f.succ_fp,
    1::smallint, f.envelope, 'hoopcheck.premium', 'monthly', f.prev_fp, now() + interval '30 days');
  if (r ->> 'outcome') <> 'already_fulfilled' then
    raise exception 'replay outcome was %', r ->> 'outcome';
  end if;
  if (select count(*) from public.play_token_supersessions
      where previous_fingerprint = f.prev_fp) <> 1 then
    raise exception 'replay wrote a second supersession row';
  end if;
  if (select count(*) from public.play_memberships where fingerprint = f.succ_fp) <> 1 then
    raise exception 'replay duplicated the successor grant';
  end if;

  -- Fork: the same predecessor with a different successor is refused
  -- and writes nothing (no claim, no grant, no ledger row).
  r := public.play_fulfill_production_replacement(f.owner_a, f.account_id, f.fork_fp,
    1::smallint, f.envelope, 'hoopcheck.premium', 'monthly', f.prev_fp, now() + interval '30 days');
  if (r ->> 'outcome') <> 'fork_conflict' then
    raise exception 'fork outcome was %', r ->> 'outcome';
  end if;
  if exists (select 1 from public.play_purchase_claims where fingerprint = f.fork_fp) then
    raise exception 'fork wrote a successor claim';
  end if;
  if exists (select 1 from public.play_memberships where fingerprint = f.fork_fp) then
    raise exception 'fork wrote a successor grant';
  end if;

  -- Foreign predecessor: owner_b's claim cannot be superseded by
  -- owner_a, and the attempt writes nothing.
  if public.play_claim_production_purchase(f.owner_b, f.account_id, f.foreign_prev_fp,
      1::smallint, f.envelope, 'hoopcheck.pro', 'monthly', null::uuid) <> 'claimed' then
    raise exception 'foreign predecessor claim failed';
  end if;
  r := public.play_fulfill_production_replacement(f.owner_a, f.account_id, f.foreign_succ_fp,
    1::smallint, f.envelope, 'hoopcheck.premium', 'monthly', f.foreign_prev_fp, now() + interval '30 days');
  if (r ->> 'outcome') <> 'predecessor_not_claimable' then
    raise exception 'foreign predecessor outcome was %', r ->> 'outcome';
  end if;
  if exists (select 1 from public.play_purchase_claims where fingerprint = f.foreign_succ_fp) then
    raise exception 'foreign attempt wrote a successor claim';
  end if;

  -- Unclaimed predecessor and self-replacement fail closed.
  r := public.play_fulfill_production_replacement(f.owner_a, f.account_id, f.fork_fp,
    1::smallint, f.envelope, 'hoopcheck.premium', 'monthly', repeat('5', 64), now() + interval '30 days');
  if (r ->> 'outcome') <> 'predecessor_not_claimable' then
    raise exception 'unclaimed predecessor outcome was %', r ->> 'outcome';
  end if;
  r := public.play_fulfill_production_replacement(f.owner_a, f.account_id, f.prev_fp,
    1::smallint, f.envelope, 'hoopcheck.premium', 'monthly', f.prev_fp, now() + interval '30 days');
  if (r ->> 'outcome') <> 'catalog_conflict' then
    raise exception 'self-replacement outcome was %', r ->> 'outcome';
  end if;
end $assert$;
reset role;

rollback;
