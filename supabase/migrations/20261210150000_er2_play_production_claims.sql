-- ER-2: Google Play production claim tables + fulfillment RPCs.
-- Spec: docs/er2-android-acceptance-track-2026-12-10.md
-- Production counterpart of the isolated test candidate schema
-- (supabase/candidates/android_play_*.sql, schema play_billing_candidate,
-- environment 'test'). This migration is deliberately NOT a copy of the
-- test schema: environment is pinned to 'production', tables live in
-- public alongside apple_memberships, and every RPC is gated on
-- public.play_billing_config (singleton, enabled=false by default —
-- flipping it is a separate owner-authorized production step).
--
-- Exactly-once rule: a purchase token is represented only by its vault
-- fingerprint (HMAC) + sealed envelope (lib/server/play/token-vault.ts);
-- the raw token never reaches the database. The fingerprint primary key
-- means a token can be claimed exactly once. A replay by the same owner
-- and catalog returns 'already_claimed' and flows into the idempotent
-- fulfill RPC, which returns the existing receipt for the same expiry —
-- it can never produce a second grant. A claim by a different owner
-- returns 'foreign_owner'; a different product/base plan returns
-- 'catalog_conflict'. Both surface as conflicts, never as fulfillment.

create table if not exists public.play_billing_config (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  environment text not null default 'production' check (environment = 'production')
);
insert into public.play_billing_config(singleton, enabled, environment)
values (true, false, 'production') on conflict (singleton) do nothing;

create table if not exists public.play_purchase_claims (
  environment text not null check (environment = 'production'),
  package_name text not null check (package_name = 'online.hoopcheck.app'),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  owner_id uuid not null,
  account_id text not null check (account_id ~ '^[0-9a-f]{64}$'),
  credential_version smallint not null check (credential_version = 1),
  credential_envelope text not null check (
    length(credential_envelope) between 55 and 5600
    and credential_envelope ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$'
  ),
  product_id text not null check (product_id in ('hoopcheck.pro','hoopcheck.premium')),
  base_plan_id text not null check (base_plan_id in ('monthly','six-month','annual')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (environment, package_name, fingerprint)
);

create table if not exists public.play_purchase_intents (
  intent_id uuid primary key,
  owner_id uuid not null,
  session_id uuid not null,
  account_id text not null check (account_id ~ '^[0-9a-f]{64}$'),
  product_id text not null check (product_id in ('hoopcheck.pro','hoopcheck.premium')),
  base_plan_id text not null check (base_plan_id in ('monthly','six-month','annual')),
  price_micros text not null check (price_micros ~ '^[1-9][0-9]{0,15}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  issued_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > issued_at and expires_at <= issued_at + interval '60 seconds'),
  consumed_at timestamptz check (consumed_at >= issued_at and consumed_at < expires_at)
);
create index if not exists play_production_intent_owner_time
  on public.play_purchase_intents(owner_id, issued_at desc);

create table if not exists public.play_purchase_replacements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  intent_id uuid not null unique references public.play_purchase_intents(intent_id),
  previous_fingerprint text not null check (previous_fingerprint ~ '^[0-9a-f]{64}$'),
  successor_fingerprint text check (successor_fingerprint ~ '^[0-9a-f]{64}$'),
  mode text not null check (mode in ('charge_full_price','without_proration')),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (environment, package_name, previous_fingerprint)
    references public.play_purchase_claims(environment, package_name, fingerprint),
  environment text not null default 'production' check (environment = 'production'),
  package_name text not null default 'online.hoopcheck.app' check (package_name = 'online.hoopcheck.app'),
  unique (intent_id)
);
create unique index if not exists play_production_replacement_successor
  on public.play_purchase_replacements(successor_fingerprint)
  where successor_fingerprint is not null;

create table if not exists public.play_fulfillments (
  environment text not null check (environment = 'production'),
  package_name text not null check (package_name = 'online.hoopcheck.app'),
  fingerprint text not null,
  generation bigint not null check (generation > 0),
  owner_id uuid not null,
  product_id text not null check (product_id in ('hoopcheck.pro','hoopcheck.premium')),
  base_plan_id text not null check (base_plan_id in ('monthly','six-month','annual')),
  expires_at timestamptz not null check (isfinite(expires_at)),
  committed_at timestamptz not null default clock_timestamp(),
  primary key (environment, package_name, fingerprint, generation),
  foreign key (environment, package_name, fingerprint)
    references public.play_purchase_claims(environment, package_name, fingerprint)
);

-- Durable Play membership source rows (the apple_memberships analogue).
-- Written only by play_fulfill_production_purchase, in the same
-- transaction as the immutable fulfillment receipt.
create table if not exists public.play_memberships (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique check (fingerprint ~ '^[0-9a-f]{64}$'),
  user_id uuid not null,
  product_id text not null check (product_id in ('hoopcheck.pro','hoopcheck.premium')),
  plan text not null check (plan in ('pro','premium')),
  status text not null check (status in ('active','trialing')),
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  billing_interval text not null check (billing_interval in ('month','6_month','year')),
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists play_memberships_user_idx
  on public.play_memberships(user_id, current_period_end desc);

alter table public.play_billing_config enable row level security;
alter table public.play_billing_config force row level security;
alter table public.play_purchase_claims enable row level security;
alter table public.play_purchase_claims force row level security;
alter table public.play_purchase_intents enable row level security;
alter table public.play_purchase_intents force row level security;
alter table public.play_purchase_replacements enable row level security;
alter table public.play_purchase_replacements force row level security;
alter table public.play_fulfillments enable row level security;
alter table public.play_fulfillments force row level security;
alter table public.play_memberships enable row level security;
alter table public.play_memberships force row level security;

-- No client access at all: anon/authenticated get nothing, not even via
-- RLS policies. The trusted server (service role) is the only reader or
-- writer, mirroring the candidate schema's posture.
revoke all on public.play_billing_config, public.play_purchase_claims,
  public.play_purchase_intents, public.play_purchase_replacements,
  public.play_fulfillments, public.play_memberships
  from public, anon, authenticated, service_role;
grant select on public.play_billing_config to service_role;
grant select, insert on public.play_purchase_claims to service_role;
grant select, insert on public.play_purchase_intents to service_role;
grant update(consumed_at) on public.play_purchase_intents to service_role;
grant select, insert on public.play_purchase_replacements to service_role;
grant update(successor_fingerprint) on public.play_purchase_replacements to service_role;
grant select, insert on public.play_fulfillments to service_role;
grant select, insert on public.play_memberships to service_role;
grant update(plan, product_id, status, current_period_end, cancel_at_period_end, billing_interval, verified_at, updated_at)
  on public.play_memberships to service_role;

drop policy if exists play_config_server_read on public.play_billing_config;
create policy play_config_server_read on public.play_billing_config
  for select to service_role using (true);
drop policy if exists play_claims_server_read on public.play_purchase_claims;
create policy play_claims_server_read on public.play_purchase_claims
  for select to service_role using (true);
drop policy if exists play_claims_server_insert on public.play_purchase_claims;
create policy play_claims_server_insert on public.play_purchase_claims
  for insert to service_role
  with check (environment = 'production' and package_name = 'online.hoopcheck.app');
drop policy if exists play_intents_server_read on public.play_purchase_intents;
create policy play_intents_server_read on public.play_purchase_intents
  for select to service_role using (true);
drop policy if exists play_intents_server_insert on public.play_purchase_intents;
create policy play_intents_server_insert on public.play_purchase_intents
  for insert to service_role with check (true);
drop policy if exists play_intents_server_consume on public.play_purchase_intents;
create policy play_intents_server_consume on public.play_purchase_intents
  for update to service_role using (consumed_at is null) with check (consumed_at is not null);
drop policy if exists play_replacements_server_read on public.play_purchase_replacements;
create policy play_replacements_server_read on public.play_purchase_replacements
  for select to service_role using (true);
drop policy if exists play_replacements_server_insert on public.play_purchase_replacements;
create policy play_replacements_server_insert on public.play_purchase_replacements
  for insert to service_role with check (environment = 'production');
drop policy if exists play_replacements_server_link on public.play_purchase_replacements;
create policy play_replacements_server_link on public.play_purchase_replacements
  for update to service_role using (successor_fingerprint is null) with check (successor_fingerprint is not null);
drop policy if exists play_fulfillments_server_read on public.play_fulfillments;
create policy play_fulfillments_server_read on public.play_fulfillments
  for select to service_role using (true);
drop policy if exists play_fulfillments_server_insert on public.play_fulfillments;
create policy play_fulfillments_server_insert on public.play_fulfillments
  for insert to service_role with check (environment = 'production');
drop policy if exists play_memberships_server_read on public.play_memberships;
create policy play_memberships_server_read on public.play_memberships
  for select to service_role using (true);
drop policy if exists play_memberships_server_insert on public.play_memberships;
create policy play_memberships_server_insert on public.play_memberships
  for insert to service_role with check (true);
drop policy if exists play_memberships_server_update on public.play_memberships;
create policy play_memberships_server_update on public.play_memberships
  for update to service_role using (true) with check (true);

create or replace function public.play_production_billing_enabled()
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.play_billing_config
    where singleton and enabled and environment = 'production'
  );
$$;
revoke all on function public.play_production_billing_enabled() from public, anon, authenticated, service_role;
grant execute on function public.play_production_billing_enabled() to service_role;

-- Intent issuance: serialized per owner, at most 5 intents in 10 minutes.
-- The caller (route) must already have established verified Auth session,
-- MFA, role, deletion freeze and server-derived account ID.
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

create or replace function public.play_consume_production_intent(
  p_id uuid, p_owner uuid, p_session uuid, p_account text, p_product text, p_plan text, p_price text, p_currency text, p_expiry_ms bigint
) returns boolean language plpgsql volatile security invoker set search_path = '' as $body$
declare affected integer;
begin
  if not public.play_production_billing_enabled() then return false; end if;
  update public.play_purchase_intents set consumed_at = clock_timestamp()
  where intent_id = p_id and owner_id = p_owner and session_id = p_session and account_id = p_account
    and product_id = p_product and base_plan_id = p_plan and price_micros = p_price and currency = p_currency
    and floor(extract(epoch from expires_at) * 1000)::bigint = p_expiry_ms
    and consumed_at is null and expires_at > clock_timestamp();
  get diagnostics affected = row_count; return affected = 1;
exception when check_violation then return false;
end $body$;

-- The claim: insert-or-conflict only. ON CONFLICT never rewrites the
-- existing claim, so the first verified owner/catalog wins permanently.
create or replace function public.play_claim_production_purchase(
  p_owner uuid, p_account text, p_fingerprint text, p_version smallint,
  p_envelope text, p_product text, p_plan text, p_intent uuid
) returns text language plpgsql volatile security invoker set search_path = '' as $claim$
declare
  existing_owner uuid; existing_product text; existing_plan text; inserted integer;
begin
  if not public.play_production_billing_enabled() then return 'retry'; end if;
  if p_intent is not null and not exists (
    select 1 from public.play_purchase_intents
    where intent_id = p_intent and owner_id = p_owner and account_id = p_account
  ) then return 'retry'; end if;
  insert into public.play_purchase_claims
    (environment, package_name, fingerprint, owner_id, account_id, credential_version, credential_envelope, product_id, base_plan_id)
  values ('production', 'online.hoopcheck.app', p_fingerprint, p_owner, p_account, p_version, p_envelope, p_product, p_plan)
  on conflict (environment, package_name, fingerprint) do nothing;
  get diagnostics inserted = row_count;
  if inserted = 1 then
    if p_intent is not null then
      update public.play_purchase_replacements
      set successor_fingerprint = p_fingerprint
      where intent_id = p_intent and owner_id = p_owner and successor_fingerprint is null;
    end if;
    return 'claimed';
  end if;
  select owner_id, product_id, base_plan_id
    into existing_owner, existing_product, existing_plan
    from public.play_purchase_claims
    where environment = 'production' and package_name = 'online.hoopcheck.app' and fingerprint = p_fingerprint;
  if not found then return 'retry'; end if;
  if existing_owner is distinct from p_owner then return 'foreign_owner'; end if;
  if existing_product is distinct from p_product or existing_plan is distinct from p_plan
    then return 'catalog_conflict'; end if;
  return 'already_claimed';
end $claim$;

-- Fulfillment: one transaction commits the immutable receipt for the
-- current generation AND the play_memberships grant against the claim.
-- Same fingerprint + same expiry returns the existing receipt unchanged
-- (idempotent replay); a later expiry mints the next generation.
create or replace function public.play_fulfill_production_purchase(
  p_fingerprint text, p_owner uuid, p_expires_at timestamptz
) returns jsonb language plpgsql volatile security invoker set search_path = '' as $body$
declare
  claim_product text; claim_plan text; gen bigint; existing_gen bigint;
begin
  if not public.play_production_billing_enabled() then return null; end if;
  -- Serialize fulfillment per fingerprint without an UPDATE grant on the
  -- immutable claims table (service role holds select/insert only there).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hoopcheck-play-production-fulfill:' || p_fingerprint, 0));
  select product_id, base_plan_id into claim_product, claim_plan
  from public.play_purchase_claims
  where environment = 'production' and package_name = 'online.hoopcheck.app'
    and fingerprint = p_fingerprint and owner_id = p_owner;
  if not found then return null; end if;
  select generation into existing_gen from public.play_fulfillments
  where environment = 'production' and package_name = 'online.hoopcheck.app'
    and fingerprint = p_fingerprint and owner_id = p_owner and expires_at = p_expires_at;
  if found then
    return jsonb_build_object('owner', p_owner, 'fingerprint', p_fingerprint,
      'productId', claim_product, 'basePlanId', claim_plan,
      'generation', existing_gen, 'expiresAt', p_expires_at);
  end if;
  select coalesce(max(generation), 0) + 1 into gen from public.play_fulfillments
  where environment = 'production' and package_name = 'online.hoopcheck.app' and fingerprint = p_fingerprint;
  insert into public.play_fulfillments(environment, package_name, fingerprint, generation, owner_id, product_id, base_plan_id, expires_at)
  values ('production', 'online.hoopcheck.app', p_fingerprint, gen, p_owner, claim_product, claim_plan, p_expires_at);
  insert into public.play_memberships(fingerprint, user_id, product_id, plan, status, current_period_end, billing_interval, verified_at, updated_at)
  values (p_fingerprint, p_owner, claim_product,
    case claim_product when 'hoopcheck.premium' then 'premium' else 'pro' end,
    'active', p_expires_at,
    case claim_plan when 'monthly' then 'month' when 'six-month' then '6_month' else 'year' end,
    now(), now())
  on conflict (fingerprint) do update
    set product_id = excluded.product_id, plan = excluded.plan, status = 'active',
        current_period_end = excluded.current_period_end, billing_interval = excluded.billing_interval,
        verified_at = now(), updated_at = now()
    where public.play_memberships.user_id = excluded.user_id;
  if not found then return null; end if;
  return jsonb_build_object('owner', p_owner, 'fingerprint', p_fingerprint,
    'productId', claim_product, 'basePlanId', claim_plan,
    'generation', gen, 'expiresAt', p_expires_at);
end $body$;

create or replace function public.play_confirm_production_fulfillment(
  p_fingerprint text, p_owner uuid, p_generation bigint, p_expires_at timestamptz
) returns boolean language sql volatile security invoker set search_path = '' as $body$
  select public.play_production_billing_enabled() and exists (
    select 1 from public.play_fulfillments f
    join public.play_purchase_claims c using (environment, package_name, fingerprint)
    where f.environment = 'production' and f.package_name = 'online.hoopcheck.app'
      and f.fingerprint = p_fingerprint and f.owner_id = p_owner and c.owner_id = p_owner
      and f.product_id = c.product_id and f.base_plan_id = c.base_plan_id
      and f.generation = p_generation and f.expires_at = p_expires_at
      and f.expires_at > clock_timestamp()
  );
$body$;

-- Reconciliation: the durable receipt must still confirm, then the grant's
-- verified_at refreshes (the membership_sources freshness window below).
create or replace function public.play_reconcile_production_purchase(
  p_fingerprint text, p_owner uuid, p_generation bigint, p_expires_at timestamptz
) returns boolean language plpgsql volatile security invoker set search_path = '' as $body$
begin
  if not public.play_confirm_production_fulfillment(p_fingerprint, p_owner, p_generation, p_expires_at) then
    return false;
  end if;
  update public.play_memberships
  set verified_at = now(), updated_at = now()
  where fingerprint = p_fingerprint and user_id = p_owner and current_period_end = p_expires_at;
  return found;
end $body$;

-- Replacement reservation: the old token must already be claimed by this
-- owner, and the new intent must be a live, unconsumed intent for a
-- different product. Mode mirrors the coordinator's replacement rules.
create or replace function public.play_reserve_production_replacement(
  p_owner uuid, p_session uuid, p_intent uuid, p_previous text, p_account text
) returns text language plpgsql volatile security invoker set search_path = '' as $body$
declare old_product text; new_product text; mode text;
begin
  if not public.play_production_billing_enabled() then return null; end if;
  select product_id into old_product from public.play_purchase_claims
  where environment = 'production' and package_name = 'online.hoopcheck.app'
    and fingerprint = p_previous and owner_id = p_owner and account_id = p_account;
  if not found then return null; end if;
  select product_id into new_product from public.play_purchase_intents
  where intent_id = p_intent and owner_id = p_owner and session_id = p_session
    and account_id = p_account and consumed_at is null and expires_at > clock_timestamp();
  if not found or new_product = old_product then return null; end if;
  mode := case
    when old_product = 'hoopcheck.pro' and new_product = 'hoopcheck.premium' then 'charge_full_price'
    when old_product = 'hoopcheck.premium' and new_product = 'hoopcheck.pro' then 'without_proration'
    else null end;
  if mode is null then return null; end if;
  insert into public.play_purchase_replacements(owner_id, intent_id, previous_fingerprint, mode)
  values (p_owner, p_intent, p_previous, mode)
  on conflict (intent_id) do nothing;
  select r.mode into mode from public.play_purchase_replacements r
  where r.intent_id = p_intent and r.owner_id = p_owner and r.previous_fingerprint = p_previous;
  return mode;
end $body$;

revoke all on function public.play_issue_production_intent(uuid, uuid, text, text, text, text, text),
  public.play_consume_production_intent(uuid, uuid, uuid, text, text, text, text, text, bigint),
  public.play_claim_production_purchase(uuid, text, text, smallint, text, text, text, uuid),
  public.play_fulfill_production_purchase(text, uuid, timestamptz),
  public.play_confirm_production_fulfillment(text, uuid, bigint, timestamptz),
  public.play_reconcile_production_purchase(text, uuid, bigint, timestamptz),
  public.play_reserve_production_replacement(uuid, uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.play_issue_production_intent(uuid, uuid, text, text, text, text, text),
  public.play_consume_production_intent(uuid, uuid, uuid, text, text, text, text, text, bigint),
  public.play_claim_production_purchase(uuid, text, text, smallint, text, text, text, uuid),
  public.play_fulfill_production_purchase(text, uuid, timestamptz),
  public.play_confirm_production_fulfillment(text, uuid, bigint, timestamptz),
  public.play_reconcile_production_purchase(text, uuid, bigint, timestamptz),
  public.play_reserve_production_replacement(uuid, uuid, uuid, text, text)
  to service_role;

-- Entitlement wiring: extend membership_sources with the Play branch,
-- mirroring the Apple branch exactly (freshness window 36h, config gate).
-- Existing Stripe/manual and Apple branches are reproduced verbatim from
-- the production schema export (hoopcheck-schema-full.sql). While
-- play_billing_config.enabled is false the Play branch yields only
-- 'expired'/'free' rows, so this changes no live entitlement until the
-- owner enables Play billing.
create or replace view public.membership_sources with (security_invoker = true) as
  select s.id, s.user_id, s.plan, s.status, s.access_status, s.current_period_end,
    s.cancel_at_period_end, s.billing_interval,
    case when s.stripe_subscription_id is null then 'manual'::text else 'stripe'::text end as provider
  from public.subscriptions s
  union all
  select a.id, a.user_id, a.plan,
    case when a.status = any (array['active','trialing']) and a.current_period_end > now()
      and a.verified_at > (now() - interval '36:00:00') and c.enabled then a.status else 'expired'::text end,
    case when a.status = any (array['active','trialing']) and a.current_period_end > now()
      and a.verified_at > (now() - interval '36:00:00') and c.enabled then a.plan else 'free'::text end,
    a.current_period_end, a.cancel_at_period_end, a.billing_interval, 'apple'::text as provider
  from public.apple_memberships a
  join public.apple_billing_config c on c.singleton and c.environment = a.environment
  union all
  select pm.id, pm.user_id, pm.plan,
    case when pm.status = any (array['active','trialing']) and pm.current_period_end > now()
      and pm.verified_at > (now() - interval '36:00:00') and pc.enabled then pm.status else 'expired'::text end,
    case when pm.status = any (array['active','trialing']) and pm.current_period_end > now()
      and pm.verified_at > (now() - interval '36:00:00') and pc.enabled then pm.plan else 'free'::text end,
    pm.current_period_end, pm.cancel_at_period_end, pm.billing_interval, 'google_play'::text as provider
  from public.play_memberships pm
  join public.play_billing_config pc on pc.singleton and pc.environment = 'production';
