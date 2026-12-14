-- ER-2 H1/H2 — EXACT ROLLBACK for migration
-- 20261211120000_er2_play_policy_h1_h2.sql (rehearsal artifact).
--
-- The forward migration layers on 20261210150000 without modifying it:
-- it adds two tables (play_account_regions, play_token_supersessions),
-- one column (play_purchase_intents.region_code), four new functions,
-- and replaces the 7-argument play_issue_production_intent with an
-- 8-argument region-binding version (dropping the 7-argument one).
-- This rollback reverses exactly that delta and nothing else:
--   1. drop the four new functions and the 8-argument issue function;
--   2. recreate the 7-argument issue function VERBATIM from
--      20261210150000, with its original revoke/grant;
--   3. drop the region_code column;
--   4. drop the two new tables (their policies and grants go with them).
-- Verified by schema-fingerprint equality in the PG17 restore rehearsal
-- (see docs/er2-android-acceptance-track-2026-12-10.md). Rehearsal /
-- owner-authorized use only — never run against production without the
-- separate production authorization that governs the forward migration.

drop function if exists public.play_fulfill_production_replacement(uuid, text, text, smallint, text, text, text, text, timestamptz);
drop function if exists public.play_get_production_intent_region(uuid, uuid);
drop function if exists public.play_region_of_record(uuid);
drop function if exists public.play_record_region_of_record(uuid, text);
drop function if exists public.play_issue_production_intent(uuid, uuid, text, text, text, text, text, text);

create or replace function public.play_issue_production_intent(
  p_owner uuid, p_session uuid, p_account text, p_product text, p_plan text, p_price text, p_currency text
) returns jsonb language plpgsql volatile security invoker set search_path = '' as $body$
declare id uuid; t timestamptz; result jsonb;
begin
  if not public.play_production_billing_enabled() then return null; end if;
  if p_owner is null or p_session is null then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hoopcheck-play-production-intent:' || p_owner::text, 0));
  t := clock_timestamp();
  if (select count(*) from public.play_purchase_intents
      where owner_id = p_owner and issued_at >= t - interval '10 minutes') >= 5 then return null; end if;
  id := gen_random_uuid();
  insert into public.play_purchase_intents(intent_id, owner_id, session_id, account_id, product_id, base_plan_id, price_micros, currency, issued_at, expires_at)
  values (id, p_owner, p_session, p_account, p_product, p_plan, p_price, p_currency, t, t + interval '60 seconds');
  select jsonb_build_object('intentId', intent_id, 'expiresAt', floor(extract(epoch from expires_at) * 1000)::bigint)
  into result from public.play_purchase_intents where intent_id = id and owner_id = p_owner and session_id = p_session;
  return result;
end $body$;

revoke all on function public.play_issue_production_intent(uuid, uuid, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.play_issue_production_intent(uuid, uuid, text, text, text, text, text)
  to service_role;

alter table public.play_purchase_intents drop column if exists region_code;

drop table if exists public.play_token_supersessions;
drop table if exists public.play_account_regions;
