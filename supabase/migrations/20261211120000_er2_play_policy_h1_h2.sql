-- ER-2 policy completion: H1 region of record + intent region binding, and
-- H2 linked-token replacement supersession ledger + atomic replacement
-- fulfillment. Owner decisions adopted 2026-12-11
-- (docs: hoopcheck-er2-operational-decisions-2026-12-11.md):
--  - H1: the region whose Play regional catalog prices a user's quotes is
--    (primary) the region of record from the user's most recent
--    server-verified Play purchase — Google's regionCode, written by the
--    fulfillment path only — with (fallback, new purchasers) the
--    BillingClient storefront country used for quoting only; fulfillment
--    requires the verified token's regionCode to equal the region bound
--    to the intent, and any absence/conflict fails closed (held).
--  - H2: a linked-token chain auto-reconciles only under the five-rule
--    classifier (same-account chain, provider-attested link, allowed
--    replacement pair, exactly-once atomic supersession, state sanity);
--    everything else is held_review — no grant, and the predecessor's
--    live entitlement is never revoked on an unproven successor.
-- This migration layers on 20261210150000 (which stays byte-identical in
-- the sealed lineage): it adds the regions table, the supersessions
-- ledger, a region_code column + region-aware issue function for
-- intents, and the atomic replacement fulfillment function. Every object
-- is gated on public.play_billing_config (enabled=false by default —
-- flipping it remains a separate owner-authorized production step).

create table if not exists public.play_account_regions (
  owner_id uuid primary key,
  region_code text not null check (region_code ~ '^[A-Z]{2}$'),
  source text not null default 'verified_purchase' check (source = 'verified_purchase'),
  updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.play_token_supersessions (
  environment text not null default 'production' check (environment = 'production'),
  package_name text not null default 'online.hoopcheck.app' check (package_name = 'online.hoopcheck.app'),
  previous_fingerprint text not null check (previous_fingerprint ~ '^[0-9a-f]{64}$'),
  successor_fingerprint text not null check (successor_fingerprint ~ '^[0-9a-f]{64}$'),
  owner_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (environment, package_name, previous_fingerprint),
  unique (environment, package_name, successor_fingerprint),
  foreign key (environment, package_name, previous_fingerprint)
    references public.play_purchase_claims(environment, package_name, fingerprint),
  foreign key (environment, package_name, successor_fingerprint)
    references public.play_purchase_claims(environment, package_name, fingerprint),
  check (previous_fingerprint <> successor_fingerprint)
);

alter table public.play_account_regions enable row level security;
alter table public.play_account_regions force row level security;
alter table public.play_token_supersessions enable row level security;
alter table public.play_token_supersessions force row level security;

revoke all on public.play_account_regions, public.play_token_supersessions
  from public, anon, authenticated, service_role;
grant select, insert, update on public.play_account_regions to service_role;
grant select, insert on public.play_token_supersessions to service_role;

drop policy if exists play_regions_server_read on public.play_account_regions;
create policy play_regions_server_read on public.play_account_regions
  for select to service_role using (true);
drop policy if exists play_regions_server_write on public.play_account_regions;
create policy play_regions_server_write on public.play_account_regions
  for insert to service_role with check (true);
drop policy if exists play_regions_server_update on public.play_account_regions;
create policy play_regions_server_update on public.play_account_regions
  for update to service_role using (true) with check (true);
drop policy if exists play_supersessions_server_read on public.play_token_supersessions;
create policy play_supersessions_server_read on public.play_token_supersessions
  for select to service_role using (true);
drop policy if exists play_supersessions_server_insert on public.play_token_supersessions;
create policy play_supersessions_server_insert on public.play_token_supersessions
  for insert to service_role with check (environment = 'production');

-- H1: region of record. Written only by the fulfillment path after a
-- server-verified purchase (source is pinned to 'verified_purchase');
-- read by the catalog adapter's approvedRegion resolver. Both functions
-- are inert while play_billing_config is disabled.
create or replace function public.play_record_region_of_record(
  p_owner uuid, p_region text
) returns boolean language plpgsql volatile security invoker set search_path = '' as $body$
begin
  if not public.play_production_billing_enabled() then return false; end if;
  if p_owner is null or p_region is null or p_region !~ '^[A-Z]{2}$' then return false; end if;
  insert into public.play_account_regions(owner_id, region_code, source, updated_at)
  values (p_owner, p_region, 'verified_purchase', clock_timestamp())
  on conflict (owner_id) do update
    set region_code = excluded.region_code, updated_at = clock_timestamp();
  return true;
end $body$;

create or replace function public.play_region_of_record(
  p_owner uuid
) returns text language sql stable security invoker set search_path = '' as $body$
  select case when public.play_production_billing_enabled() then (
    select region_code from public.play_account_regions where owner_id = p_owner
  ) else null end;
$body$;

-- H1: bind the resolved quote region to the intent, so fulfillment can
-- require the verified token's regionCode to equal it. The 8-argument
-- issue function supersedes the 7-argument one from 20261210150000
-- (dropped below so no caller can issue an unbound intent).
alter table public.play_purchase_intents
  add column if not exists region_code text check (region_code ~ '^[A-Z]{2}$');

create or replace function public.play_issue_production_intent(
  p_owner uuid, p_session uuid, p_account text, p_product text, p_plan text, p_price text, p_currency text, p_region text
) returns jsonb language plpgsql volatile security invoker set search_path = '' as $body$
declare id uuid; t timestamptz; result jsonb;
begin
  if not public.play_production_billing_enabled() then return null; end if;
  if p_owner is null or p_session is null then return null; end if;
  if p_region is null or p_region !~ '^[A-Z]{2}$' then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hoopcheck-play-production-intent:' || p_owner::text, 0));
  t := clock_timestamp();
  if (select count(*) from public.play_purchase_intents
      where owner_id = p_owner and issued_at >= t - interval '10 minutes') >= 5 then return null; end if;
  id := gen_random_uuid();
  insert into public.play_purchase_intents(intent_id, owner_id, session_id, account_id, product_id, base_plan_id, price_micros, currency, region_code, issued_at, expires_at)
  values (id, p_owner, p_session, p_account, p_product, p_plan, p_price, p_currency, p_region, t, t + interval '60 seconds');
  select jsonb_build_object('intentId', intent_id, 'expiresAt', floor(extract(epoch from expires_at) * 1000)::bigint)
  into result from public.play_purchase_intents where intent_id = id and owner_id = p_owner and session_id = p_session;
  return result;
end $body$;

drop function if exists public.play_issue_production_intent(uuid, uuid, text, text, text, text, text);

create or replace function public.play_get_production_intent_region(
  p_intent uuid, p_owner uuid
) returns text language sql stable security invoker set search_path = '' as $body$
  select case when public.play_production_billing_enabled() then (
    select region_code from public.play_purchase_intents
    where intent_id = p_intent and owner_id = p_owner
  ) else null end;
$body$;

-- H2: atomic replacement fulfillment. ONE transaction performs, in order:
-- fork checks against the supersession ledger, the exactly-once claim of
-- the successor token, the successor's immutable fulfillment receipt +
-- play_memberships grant, retirement of the predecessor's membership row
-- (its period ends at supersession time — Google terminates the replaced
-- subscription when the replacement starts), and the supersession record.
-- Any conflict returns a conflict outcome and writes nothing: the
-- predecessor's entitlement is never touched by a failed or held chain.
create or replace function public.play_fulfill_production_replacement(
  p_owner uuid, p_account text, p_new_fingerprint text, p_version smallint,
  p_envelope text, p_product text, p_plan text, p_previous_fingerprint text,
  p_expires_at timestamptz
) returns jsonb language plpgsql volatile security invoker set search_path = '' as $body$
declare
  old_owner uuid; old_account text;
  prior_successor text; prior_previous text;
  inserted integer; claim_owner uuid; claim_product text; claim_plan text;
  gen bigint; existing_gen bigint;
begin
  if not public.play_production_billing_enabled() then
    return jsonb_build_object('outcome', 'retry');
  end if;
  if p_new_fingerprint = p_previous_fingerprint then
    return jsonb_build_object('outcome', 'catalog_conflict');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hoopcheck-play-production-replace:' || p_previous_fingerprint, 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hoopcheck-play-production-replace:' || p_new_fingerprint, 0));
  -- Rule 1 at the durable layer: the predecessor must be claimed by this
  -- owner and this server-derived account.
  select owner_id, account_id into old_owner, old_account
  from public.play_purchase_claims
  where environment = 'production' and package_name = 'online.hoopcheck.app'
    and fingerprint = p_previous_fingerprint;
  if not found or old_owner is distinct from p_owner or old_account is distinct from p_account then
    return jsonb_build_object('outcome', 'predecessor_not_claimable');
  end if;
  -- Rule 4, fork checks: the predecessor may be superseded exactly once,
  -- and the successor may supersede exactly one predecessor.
  select successor_fingerprint into prior_successor
  from public.play_token_supersessions
  where environment = 'production' and package_name = 'online.hoopcheck.app'
    and previous_fingerprint = p_previous_fingerprint;
  if found and prior_successor is distinct from p_new_fingerprint then
    return jsonb_build_object('outcome', 'fork_conflict');
  end if;
  select previous_fingerprint into prior_previous
  from public.play_token_supersessions
  where environment = 'production' and package_name = 'online.hoopcheck.app'
    and successor_fingerprint = p_new_fingerprint;
  if found and prior_previous is distinct from p_previous_fingerprint then
    return jsonb_build_object('outcome', 'fork_conflict');
  end if;
  -- Exactly-once claim of the successor (same insert-or-conflict
  -- semantics as play_claim_production_purchase; a reservation made by
  -- the intent flow for this same chain is linked, as there).
  insert into public.play_purchase_claims
    (environment, package_name, fingerprint, owner_id, account_id, credential_version, credential_envelope, product_id, base_plan_id)
  values ('production', 'online.hoopcheck.app', p_new_fingerprint, p_owner, p_account, p_version, p_envelope, p_product, p_plan)
  on conflict (environment, package_name, fingerprint) do nothing;
  get diagnostics inserted = row_count;
  if inserted = 0 then
    select owner_id, product_id, base_plan_id into claim_owner, claim_product, claim_plan
    from public.play_purchase_claims
    where environment = 'production' and package_name = 'online.hoopcheck.app' and fingerprint = p_new_fingerprint;
    if not found then return jsonb_build_object('outcome', 'retry'); end if;
    if claim_owner is distinct from p_owner then
      return jsonb_build_object('outcome', 'foreign_owner');
    end if;
    if claim_product is distinct from p_product or claim_plan is distinct from p_plan then
      return jsonb_build_object('outcome', 'catalog_conflict');
    end if;
  else
    update public.play_purchase_replacements
    set successor_fingerprint = p_new_fingerprint
    where owner_id = p_owner and previous_fingerprint = p_previous_fingerprint
      and successor_fingerprint is null;
  end if;
  -- Fulfillment receipt + grant for the successor (idempotent per
  -- fingerprint + expiry, exactly as play_fulfill_production_purchase).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hoopcheck-play-production-fulfill:' || p_new_fingerprint, 0));
  select generation into existing_gen from public.play_fulfillments
  where environment = 'production' and package_name = 'online.hoopcheck.app'
    and fingerprint = p_new_fingerprint and owner_id = p_owner and expires_at = p_expires_at;
  if not found then
    select coalesce(max(generation), 0) + 1 into gen from public.play_fulfillments
    where environment = 'production' and package_name = 'online.hoopcheck.app' and fingerprint = p_new_fingerprint;
    insert into public.play_fulfillments(environment, package_name, fingerprint, generation, owner_id, product_id, base_plan_id, expires_at)
    values ('production', 'online.hoopcheck.app', p_new_fingerprint, gen, p_owner, p_product, p_plan, p_expires_at);
    insert into public.play_memberships(fingerprint, user_id, product_id, plan, status, current_period_end, billing_interval, verified_at, updated_at)
    values (p_new_fingerprint, p_owner, p_product,
      case p_product when 'hoopcheck.premium' then 'premium' else 'pro' end,
      'active', p_expires_at,
      case p_plan when 'monthly' then 'month' when 'six-month' then '6_month' else 'year' end,
      now(), now())
    on conflict (fingerprint) do update
      set product_id = excluded.product_id, plan = excluded.plan, status = 'active',
          current_period_end = excluded.current_period_end, billing_interval = excluded.billing_interval,
          verified_at = now(), updated_at = now()
      where public.play_memberships.user_id = excluded.user_id;
    if not found then return jsonb_build_object('outcome', 'retry'); end if;
  else
    gen := existing_gen;
  end if;
  -- Supersession takes effect: the predecessor's membership row stops
  -- conferring access (its period ends now), and the ledger records the
  -- pair. A replay of the same pair finds the row already ended and the
  -- ledger row already present (insert is skipped) — no second effect.
  update public.play_memberships
  set current_period_end = least(current_period_end, clock_timestamp()),
      cancel_at_period_end = true, verified_at = now(), updated_at = now()
  where fingerprint = p_previous_fingerprint and user_id = p_owner;
  insert into public.play_token_supersessions(environment, package_name, previous_fingerprint, successor_fingerprint, owner_id)
  values ('production', 'online.hoopcheck.app', p_previous_fingerprint, p_new_fingerprint, p_owner)
  on conflict (environment, package_name, previous_fingerprint) do nothing;
  get diagnostics inserted = row_count;
  return jsonb_build_object('outcome', case when prior_successor is not null or inserted = 0 then 'already_fulfilled' else 'fulfilled' end,
    'receipt', jsonb_build_object('owner', p_owner, 'fingerprint', p_new_fingerprint,
      'productId', p_product, 'basePlanId', p_plan,
      'generation', gen, 'expiresAt', p_expires_at));
end $body$;

revoke all on function public.play_record_region_of_record(uuid, text),
  public.play_region_of_record(uuid),
  public.play_issue_production_intent(uuid, uuid, text, text, text, text, text, text),
  public.play_get_production_intent_region(uuid, uuid),
  public.play_fulfill_production_replacement(uuid, text, text, smallint, text, text, text, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.play_record_region_of_record(uuid, text),
  public.play_region_of_record(uuid),
  public.play_issue_production_intent(uuid, uuid, text, text, text, text, text, text),
  public.play_get_production_intent_region(uuid, uuid),
  public.play_fulfill_production_replacement(uuid, text, text, smallint, text, text, text, text, timestamptz)
  to service_role;
