-- F5 direct-content successor: review-only, rollback-only, no production installation.
-- This package deliberately does NOT assert comprehensive indirect-record coverage,
-- independent financial/provider evidence, counsel approval, or cross-step writer fencing.
-- Preserve existing Test history and current production policy. Never flip release flags
-- or use a proof from this package as authorization for account erasure.
-- Review-only, non-mutating, service-only inventory at the existing billing step.
-- This is deliberately NOT a lawful retention receipt or a provider absence proof.
-- Counts exclude indirect provider/event payload relationships; a zero result is
-- never authorization to delete, cancel a subscription or detach financial data.
BEGIN;
-- Direct-record content snapshot only; not indirect evidence, provider authenticity,
-- writer epoch, or counsel/accounting approval. Raw financial references never leave DB.
-- Exact allowlist: do not read raw provider payload, credential envelopes or audit details.
CREATE FUNCTION hoopcheck_deletion_private.billing_direct_snapshot(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $snapshot$
DECLARE result text; n bigint;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Billing snapshot scope unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=r.id AND f.owner_id=r.user_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=5 AND w.policy_version=p_policy
 FOR SHARE OF w,r,f NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'Billing snapshot lease unavailable' USING ERRCODE='42501'; END IF;
 LOCK TABLE hoopcheck_billing.apple_owners,hoopcheck_billing.apple_transactions,hoopcheck_billing.payment_history,hoopcheck_billing.purchase_intents,hoopcheck_billing.trial_claims,public.ambassador_attributions,public.ambassador_commissions,public.ambassador_grants,public.ambassador_owner_audit,public.ambassador_payouts,public.apple_memberships,public.play_account_regions,public.play_fulfillments,public.play_memberships,public.play_purchase_claims,public.play_purchase_intents,public.play_purchase_replacements,public.play_token_supersessions,public.stripe_trial_claims,public.subscriptions IN SHARE MODE NOWAIT;
 -- Each row is hashed under a request/fence domain; sorted multiset preserves multiplicity and distinguishes record kinds.
 -- xmin supplements the content snapshot to hold ordinary same-value UPDATEs, but is not a durable writer epoch.
 WITH row_hashes AS (
 SELECT 'stripe.subscriptions'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'stripe.subscriptions',r.xmin::text,r.id,r.user_id,r.stripe_customer_id,r.stripe_subscription_id,r.stripe_price_id,r.plan,r.status,r.access_status,r.current_period_end,r.cancel_at_period_end,r.billing_interval,r.created_at,r.updated_at)::text,'UTF8')),'hex') AS h FROM public.subscriptions r WHERE r.user_id=p_owner
 UNION ALL
 SELECT 'stripe.trial_claims'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'stripe.trial_claims',r.xmin::text,r.user_id,r.state,r.checkout_session_id,r.reserved_at,r.redeemed_at)::text,'UTF8')),'hex') AS h FROM public.stripe_trial_claims r WHERE r.user_id=p_owner
 UNION ALL
 SELECT 'apple.memberships'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'apple.memberships',r.xmin::text,r.id,r.environment,r.original_transaction_id,r.user_id,r.product_id,r.plan,r.status,r.current_period_end,r.cancel_at_period_end,r.billing_interval,r.signed_at,r.verified_at,r.updated_at)::text,'UTF8')),'hex') AS h FROM public.apple_memberships r WHERE r.user_id=p_owner
 UNION ALL
 SELECT 'apple.owners'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'apple.owners',r.xmin::text,r.environment,r.original_transaction_id,r.user_id,r.created_at)::text,'UTF8')),'hex') AS h FROM hoopcheck_billing.apple_owners r WHERE r.user_id=p_owner
 UNION ALL
 SELECT 'apple.transactions'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'apple.transactions',r.xmin::text,r.environment,r.transaction_id,r.original_transaction_id,r.user_id,r.product_id,r.purchased_at,r.signed_at,r.revoked_at,r.is_trial,r.price_milli,r.currency)::text,'UTF8')),'hex') AS h FROM hoopcheck_billing.apple_transactions r WHERE r.user_id=p_owner
 UNION ALL
 SELECT 'apple.intents'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'apple.intents',r.xmin::text,r.id,r.user_id,r.created_at)::text,'UTF8')),'hex') AS h FROM hoopcheck_billing.purchase_intents r WHERE r.user_id=p_owner
 UNION ALL
 SELECT 'apple.trials'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'apple.trials',r.xmin::text,r.id,r.user_id,r.app_transaction_id,r.consumed_at,r.original_transaction_id,r.trial_transaction_id,r.created_at)::text,'UTF8')),'hex') AS h FROM hoopcheck_billing.trial_claims r WHERE r.user_id=p_owner
 UNION ALL
 SELECT 'apple.payment_history'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'apple.payment_history',r.xmin::text,r.user_id,r.first_paid_at)::text,'UTF8')),'hex') AS h FROM hoopcheck_billing.payment_history r WHERE r.user_id=p_owner
 UNION ALL
 SELECT 'play.memberships'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'play.memberships',r.xmin::text,r.id,r.fingerprint,r.user_id,r.product_id,r.plan,r.status,r.current_period_end,r.cancel_at_period_end,r.billing_interval,r.verified_at,r.updated_at)::text,'UTF8')),'hex') AS h FROM public.play_memberships r WHERE r.user_id=p_owner
 UNION ALL
 SELECT 'play.claims'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'play.claims',r.xmin::text,r.environment,r.package_name,r.fingerprint,r.owner_id,r.account_id,r.credential_version,r.product_id,r.base_plan_id,r.created_at)::text,'UTF8')),'hex') AS h FROM public.play_purchase_claims r WHERE r.owner_id=p_owner
 UNION ALL
 SELECT 'play.intents'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'play.intents',r.xmin::text,r.intent_id,r.owner_id,r.session_id,r.account_id,r.product_id,r.base_plan_id,r.price_micros,r.currency,r.issued_at,r.expires_at,r.consumed_at)::text,'UTF8')),'hex') AS h FROM public.play_purchase_intents r WHERE r.owner_id=p_owner
 UNION ALL
 SELECT 'play.replacements'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'play.replacements',r.xmin::text,r.id,r.owner_id,r.intent_id,r.previous_fingerprint,r.successor_fingerprint,r.mode,r.created_at,r.environment,r.package_name)::text,'UTF8')),'hex') AS h FROM public.play_purchase_replacements r WHERE r.owner_id=p_owner
 UNION ALL
 SELECT 'play.fulfillments'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'play.fulfillments',r.xmin::text,r.environment,r.package_name,r.fingerprint,r.generation,r.owner_id,r.product_id,r.base_plan_id,r.expires_at,r.committed_at)::text,'UTF8')),'hex') AS h FROM public.play_fulfillments r WHERE r.owner_id=p_owner
 UNION ALL
 SELECT 'play.supersessions'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'play.supersessions',r.xmin::text,r.environment,r.package_name,r.previous_fingerprint,r.successor_fingerprint,r.owner_id,r.created_at)::text,'UTF8')),'hex') AS h FROM public.play_token_supersessions r WHERE r.owner_id=p_owner
 UNION ALL
 SELECT 'play.regions'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'play.regions',r.xmin::text,r.owner_id,r.region_code,r.source,r.updated_at)::text,'UTF8')),'hex') AS h FROM public.play_account_regions r WHERE r.owner_id=p_owner
 UNION ALL
 SELECT 'ambassador.grants'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'ambassador.grants',r.xmin::text,r.id,r.user_id,r.status,r.commission_rate_bps,r.agreement_signed_at,r.activated_at,r.created_at,r.first_rate_bps,r.agreement_reference,r.payout_terms_reference,r.approved_by,r.ends_at)::text,'UTF8')),'hex') AS h FROM public.ambassador_grants r WHERE r.user_id=p_owner OR r.approved_by=p_owner
 UNION ALL
 SELECT 'ambassador.attributions'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'ambassador.attributions',r.xmin::text,r.id,r.ambassador_id,r.referred_user_id,r.captured_at,r.first_paid_at,r.stripe_customer_id,r.stripe_subscription_id,r.created_at,r.first_rate_bps,r.renewal_rate_bps,r.stripe_status,r.disqualified_at,r.disqualification_reason)::text,'UTF8')),'hex') AS h FROM public.ambassador_attributions r WHERE r.referred_user_id=p_owner OR r.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner)
 UNION ALL
 SELECT 'ambassador.commissions'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'ambassador.commissions',r.xmin::text,r.id,r.ambassador_id,r.attribution_id,r.stripe_invoice_id,r.currency,r.gross_minor,r.net_minor,r.commission_rate_bps,r.commission_minor,r.status,r.paid_invoice_at,r.created_at,r.subscription_plan,r.tax_minor,r.fee_minor,r.discount_minor,r.adjustment_minor,r.stripe_charge_id,r.source_checked_at)::text,'UTF8')),'hex') AS h FROM public.ambassador_commissions r WHERE r.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner) OR r.attribution_id IN (SELECT a.id FROM public.ambassador_attributions a WHERE a.referred_user_id=p_owner)
 UNION ALL
 SELECT 'ambassador.payouts'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'ambassador.payouts',r.xmin::text,r.id,r.ambassador_id,r.currency,r.amount_minor,r.status,r.approved_at,r.paid_at,r.external_reference,r.created_at,r.approved_by,r.settled_by)::text,'UTF8')),'hex') AS h FROM public.ambassador_payouts r WHERE r.approved_by=p_owner OR r.settled_by=p_owner OR r.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner)
 UNION ALL
 SELECT 'ambassador.audit'::text AS kind, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,'ambassador.audit',r.xmin::text,r.id,r.actor_id,r.ambassador_id,r.action,r.created_at)::text,'UTF8')),'hex') AS h FROM public.ambassador_owner_audit r WHERE r.actor_id=p_owner OR r.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner)
 ), bounded AS (SELECT kind,h FROM row_hashes LIMIT 10001)
 SELECT count(*),pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-direct-v1',p_request,p_owner,p_policy,coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(kind,h) ORDER BY kind,h),'[]'::jsonb))::text,'UTF8')),'hex') INTO n,result FROM bounded;
 IF n>10000 OR result IS NULL OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Billing snapshot held' USING ERRCODE='42501'; END IF;
 RETURN pg_catalog.jsonb_build_object('content_digest',result,'snapshot_digest',pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array('f5-evidence-v1',p_request,p_owner,p_fence,p_policy,result)::text,'UTF8')),'hex'));
END $snapshot$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.billing_direct_snapshot(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.deletion_billing_inventory(
 p_request uuid,p_owner uuid,p_fence uuid,p_policy text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $inventory$
DECLARE result jsonb; snapshot jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=r.id AND f.owner_id=r.user_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=5 AND w.policy_version=p_policy)
 THEN RAISE EXCEPTION 'Billing inventory scope unavailable' USING ERRCODE='42501'; END IF;
 snapshot := hoopcheck_deletion_private.billing_direct_snapshot(p_request,p_owner,p_fence,p_policy);
 SELECT jsonb_build_object(
 'snapshot_digest',snapshot->>'snapshot_digest',
 'content_digest',snapshot->>'content_digest',
 'stripe',jsonb_build_object(
 'subscriptions',(SELECT count(*) FROM public.subscriptions WHERE user_id=p_owner),
 'trial_claims',(SELECT count(*) FROM public.stripe_trial_claims WHERE user_id=p_owner)),
 'apple',jsonb_build_object(
 'memberships',(SELECT count(*) FROM public.apple_memberships WHERE user_id=p_owner),
 'owners',(SELECT count(*) FROM hoopcheck_billing.apple_owners WHERE user_id=p_owner),
 'transactions',(SELECT count(*) FROM hoopcheck_billing.apple_transactions WHERE user_id=p_owner),
 'intents',(SELECT count(*) FROM hoopcheck_billing.purchase_intents WHERE user_id=p_owner),
 'trials',(SELECT count(*) FROM hoopcheck_billing.trial_claims WHERE user_id=p_owner),
 'payment_history',(SELECT count(*) FROM hoopcheck_billing.payment_history WHERE user_id=p_owner)),
 'play',jsonb_build_object(
 'memberships',(SELECT count(*) FROM public.play_memberships WHERE user_id=p_owner),
 'claims',(SELECT count(*) FROM public.play_purchase_claims WHERE owner_id=p_owner),
 'intents',(SELECT count(*) FROM public.play_purchase_intents WHERE owner_id=p_owner),
 'replacements',(SELECT count(*) FROM public.play_purchase_replacements WHERE owner_id=p_owner),
 'fulfillments',(SELECT count(*) FROM public.play_fulfillments WHERE owner_id=p_owner),
 'supersessions',(SELECT count(*) FROM public.play_token_supersessions WHERE owner_id=p_owner),
 'regions',(SELECT count(*) FROM public.play_account_regions WHERE owner_id=p_owner)),
 'ambassador',jsonb_build_object(
 'grants',(SELECT count(*) FROM public.ambassador_grants WHERE user_id=p_owner OR approved_by=p_owner),
 'attributions',(SELECT count(*) FROM public.ambassador_attributions a WHERE a.referred_user_id=p_owner OR a.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner)),
 'commissions',(SELECT count(*) FROM public.ambassador_commissions c WHERE c.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner) OR c.attribution_id IN (SELECT a.id FROM public.ambassador_attributions a WHERE a.referred_user_id=p_owner)),
 'payouts',(SELECT count(*) FROM public.ambassador_payouts p WHERE p.approved_by=p_owner OR p.settled_by=p_owner OR p.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner)),
 'audit',(SELECT count(*) FROM public.ambassador_owner_audit a WHERE a.actor_id=p_owner OR a.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner))),
 'complete_retention_proof',false,
 'provider_reconciliation_required',true
 ) INTO result;
 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Billing inventory lease expired' USING ERRCODE='42501'; END IF;
 RETURN result;
END $inventory$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.deletion_billing_inventory(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.deletion_billing_inventory(uuid,uuid,uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION public.deletion_billing_inventory(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_deletion_private.deletion_billing_inventory(p_request,p_owner,p_fence,p_policy)
$wrapper$;
REVOKE ALL ON FUNCTION public.deletion_billing_inventory(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_billing_inventory(uuid,uuid,uuid,text) TO service_role;

-- Review-only F5 billing retention store, preservation writer and proof.
-- Implements the owner decision recorded 2026-12-25 (decision F5-20261225,
-- policy hoopcheck-billing-retention-v1-owner-approved-20261225): retain the
-- minimum necessary billing/tax records for seven years after the close of
-- the financial period of the transaction, in a private store decoupled from
-- the user identity, with provider reconciliation verified before account
-- deletion step 5 (preserve_lawful_billing_records) may confirm.
-- Production activation of this path additionally requires legal counsel
-- confirmation of the seven-year period (owner condition, 2026-12-25).
-- This candidate is NOT an applied migration and installs nothing by itself.
-- The writer copies minimized fields only (provider object reference, kind,
-- amount/currency where the source carries them, financial period); it never
-- mutates the original billing rows. The proof function only verifies and
-- records a content-bound direct-record proof; it never mutates originals either. The purge
-- gate ships DISABLED (purge_enabled=false) and the purge function is
-- invoker-only and ungranted, mirroring the completion receipt retention
-- pattern (migration 20261222100100). Legal holds supersede expiry.
-- Rollback: DROP FUNCTION public.deletion_billing_retention_proof(uuid,uuid,uuid,text);
-- DROP FUNCTION public.deletion_billing_retention_preserve(uuid,uuid,uuid,text,jsonb);
-- DROP FUNCTION hoopcheck_deletion_private.deletion_billing_retention_proof(uuid,uuid,uuid,text);
-- DROP FUNCTION hoopcheck_deletion_private.deletion_billing_retention_preserve(uuid,uuid,uuid,text,jsonb);
-- DROP FUNCTION hoopcheck_deletion_private.purge_due_billing_retention_records(integer);
-- DROP TABLE hoopcheck_deletion_private.billing_retention_proofs;
-- DROP TABLE hoopcheck_deletion_private.billing_retention_reconciliations;
-- DROP TABLE hoopcheck_deletion_private.billing_retention_records;
-- DROP TABLE hoopcheck_deletion_private.billing_retention_gate;
CREATE TABLE hoopcheck_deletion_private.billing_retention_gate (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  purge_enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_deletion_private.billing_retention_gate DEFAULT VALUES;
-- One row per retained record. subject_ref is an opaque digest of the owner
-- and request identifiers; there is deliberately no foreign key and no
-- identity column (no user id, email, name or handle), so steps 8-9 of the
-- deletion orchestrator cannot cascade this store away.
CREATE TABLE hoopcheck_deletion_private.billing_retention_records (
  record_id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  subject_ref text NOT NULL CHECK (subject_ref ~ '^[0-9a-f]{64}$'),
  stream text NOT NULL CHECK (stream IN ('stripe','apple','play','ambassador')),
  record_kind text NOT NULL CHECK (length(record_kind) BETWEEN 1 AND 48),
  provider_object_ref text,
  source_digest text NOT NULL CHECK (source_digest ~ '^[0-9a-f]{64}$'),
  content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
  amount_minor bigint,
  currency text CHECK (currency IS NULL OR length(currency) BETWEEN 1 AND 8),
  financial_period_close date NOT NULL,
  retention_start date NOT NULL,
  retention_until date,
  legal_hold boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.transaction_timestamp(),
  UNIQUE (subject_ref, stream, record_kind, source_digest)
);
CREATE INDEX billing_retention_records_subject ON hoopcheck_deletion_private.billing_retention_records(subject_ref, stream);
CREATE INDEX billing_retention_records_due ON hoopcheck_deletion_private.billing_retention_records(retention_until, record_id);
-- Per-request, per-stream reconciliation record written by the preservation
-- writer. A stream with records is 'reconciled' only with provider evidence
-- (ambassador: the internal ledger balance check); a zero-count stream is
-- 'empty_attested' from the recount itself, never passed by omission.
CREATE TABLE hoopcheck_deletion_private.billing_retention_reconciliations (
  request_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  subject_ref text NOT NULL CHECK (subject_ref ~ '^[0-9a-f]{64}$'),
  stream text NOT NULL CHECK (stream IN ('stripe','apple','play','ambassador')),
  status text NOT NULL CHECK (status IN ('reconciled','empty_attested','unreconciled')),
  evidence_ref text CHECK (evidence_ref IS NULL OR length(evidence_ref) BETWEEN 1 AND 200),
  inventory_digest text NOT NULL CHECK (inventory_digest ~ '^[0-9a-f]{64}$'),
  recorded_at timestamptz NOT NULL DEFAULT pg_catalog.transaction_timestamp(),
  PRIMARY KEY (request_id, stream)
);
-- One verified proof per deletion request. Written only by the proof
-- function, only when every check passes. Content-bound direct-record evidence; not a complete production release.
CREATE TABLE hoopcheck_deletion_private.billing_retention_proofs (
  request_id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  fence uuid NOT NULL,
  policy_version text NOT NULL,
  retention_policy_version text NOT NULL,
  retention_rule text NOT NULL,
  financial_period_close date,
  retention_start date,
  retention_expiration date,
  inventory_digest text NOT NULL CHECK (inventory_digest ~ '^[0-9a-f]{64}$'),
  stream_statuses jsonb NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT pg_catalog.transaction_timestamp()
);
ALTER TABLE hoopcheck_deletion_private.billing_retention_gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.billing_retention_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.billing_retention_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.billing_retention_proofs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.billing_retention_gate, hoopcheck_deletion_private.billing_retention_records, hoopcheck_deletion_private.billing_retention_reconciliations, hoopcheck_deletion_private.billing_retention_proofs FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Preservation / reconciliation writer. Idempotent and digest-bound: the
-- extraction is keyed by a per-source-row digest under a unique constraint,
-- so re-running after a partial failure inserts only what is missing and
-- never duplicates. Reconciliation rows are upserted against the fresh
-- inventory digest, so stale evidence from an earlier inventory cannot be
-- replayed after the billing surface changes.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.deletion_billing_retention_preserve(
 p_request uuid, p_owner uuid, p_fence uuid, p_policy text, p_reconciliation jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $preserve$
DECLARE
 inv jsonb;
 counts_obj jsonb;
 digest text;
 v_content_digest text;
 subject text;
 v_stream text;
 v_total integer;
 v_status text;
 v_ref text;
 v_entry jsonb;
 result jsonb := '{}'::jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=r.id AND f.owner_id=r.user_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=5 AND w.policy_version=p_policy)
 THEN RAISE EXCEPTION 'Billing retention preservation scope unavailable' USING ERRCODE='42501'; END IF;

 inv := hoopcheck_deletion_private.deletion_billing_inventory(p_request,p_owner,p_fence,p_policy);
 counts_obj := jsonb_build_object('stripe',inv->'stripe','apple',inv->'apple','play',inv->'play','ambassador',inv->'ambassador');
 digest := inv->>'snapshot_digest';
 v_content_digest := inv->>'content_digest';
 IF v_content_digest IS NULL OR v_content_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Billing content digest unavailable' USING ERRCODE='42501'; END IF;
 IF digest IS NULL OR digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Billing content snapshot unavailable' USING ERRCODE='42501'; END IF;
 subject := pg_catalog.encode(pg_catalog.sha256((p_owner::text||':'||p_request::text)::bytea),'hex');

 -- Require the exact pre-provider-read snapshot for this owner, request, policy and fence.
 IF jsonb_typeof(p_reconciliation) IS DISTINCT FROM 'object' OR p_reconciliation->>'snapshot_digest' IS DISTINCT FROM digest
 THEN RAISE EXCEPTION 'Billing evidence snapshot changed' USING ERRCODE='42501'; END IF;
 -- Never rewrite prior retained rows; a changed snapshot is held for explicit disposition.
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.billing_retention_records WHERE subject_ref=subject AND billing_retention_records.content_digest IS DISTINCT FROM v_content_digest)
 THEN RAISE EXCEPTION 'Prior billing retention snapshot differs' USING ERRCODE='42501'; END IF;
 -- Minimized extraction. Owner predicates mirror deletion_billing_inventory
 -- exactly, so retained counts equal inventory counts by construction.
 INSERT INTO hoopcheck_deletion_private.billing_retention_records(
  subject_ref, stream, record_kind, provider_object_ref, source_digest, content_digest,
  amount_minor, currency, financial_period_close, retention_start, retention_until)
 SELECT subject, x.stream, x.record_kind, x.provider_object_ref, x.source_digest, v_content_digest,
  x.amount_minor, x.currency,
  pg_catalog.make_date(pg_catalog.date_part('year', x.event_ts AT TIME ZONE 'UTC')::integer,12,31),
  current_date,
  (pg_catalog.make_date(pg_catalog.date_part('year', x.event_ts AT TIME ZONE 'UTC')::integer,12,31) + interval '7 years')::date
 FROM (
  SELECT 'stripe'::text AS stream, 'subscriptions'::text AS record_kind,
   coalesce(s.stripe_subscription_id, s.id::text) AS provider_object_ref,
   pg_catalog.encode(pg_catalog.sha256(('subscriptions:'||s.id::text)::bytea),'hex') AS source_digest,
   NULL::bigint AS amount_minor, NULL::text AS currency, s.created_at AS event_ts
  FROM public.subscriptions s WHERE s.user_id=p_owner
  UNION ALL
  SELECT 'stripe', 'trial_claims',
   coalesce(s.checkout_session_id, 'stripe-trial-claim'),
   pg_catalog.encode(pg_catalog.sha256(('stripe_trial_claims:'||s.user_id::text||':'||coalesce(s.checkout_session_id,'')||':'||s.reserved_at::text||':'||s.state)::bytea),'hex'),
   NULL, NULL, s.reserved_at
  FROM public.stripe_trial_claims s WHERE s.user_id=p_owner
  UNION ALL
  SELECT 'apple', 'memberships',
   m.original_transaction_id,
   pg_catalog.encode(pg_catalog.sha256(('apple_memberships:'||m.id::text)::bytea),'hex'),
   NULL, NULL, m.signed_at
  FROM public.apple_memberships m WHERE m.user_id=p_owner
  UNION ALL
  SELECT 'apple', 'owners',
   o.original_transaction_id,
   pg_catalog.encode(pg_catalog.sha256(('apple_owners:'||o.environment||':'||o.original_transaction_id||':'||o.created_at::text)::bytea),'hex'),
   NULL, NULL, o.created_at
  FROM hoopcheck_billing.apple_owners o WHERE o.user_id=p_owner
  UNION ALL
  SELECT 'apple', 'transactions',
   t.transaction_id,
   pg_catalog.encode(pg_catalog.sha256(('apple_transactions:'||t.transaction_id||':'||t.original_transaction_id)::bytea),'hex'),
   CASE WHEN t.price_milli IS NOT NULL AND t.price_milli % 10 = 0 THEN t.price_milli / 10 END,
   t.currency, t.purchased_at
  FROM hoopcheck_billing.apple_transactions t WHERE t.user_id=p_owner
  UNION ALL
  SELECT 'apple', 'intents',
   i.id::text,
   pg_catalog.encode(pg_catalog.sha256(('billing_purchase_intents:'||i.id::text)::bytea),'hex'),
   NULL, NULL, i.created_at
  FROM hoopcheck_billing.purchase_intents i WHERE i.user_id=p_owner
  UNION ALL
  SELECT 'apple', 'trials',
   coalesce(c.trial_transaction_id, c.app_transaction_id),
   pg_catalog.encode(pg_catalog.sha256(('billing_trial_claims:'||c.id::text)::bytea),'hex'),
   NULL, NULL, c.created_at
  FROM hoopcheck_billing.trial_claims c WHERE c.user_id=p_owner
  UNION ALL
  SELECT 'apple', 'payment_history',
   'apple-payment-history',
   pg_catalog.encode(pg_catalog.sha256(('payment_history:'||h.user_id::text||':'||h.first_paid_at::text)::bytea),'hex'),
   NULL, NULL, h.first_paid_at
  FROM hoopcheck_billing.payment_history h WHERE h.user_id=p_owner
  UNION ALL
  SELECT 'play', 'memberships',
   m.fingerprint,
   pg_catalog.encode(pg_catalog.sha256(('play_memberships:'||m.id::text)::bytea),'hex'),
   NULL, NULL, m.verified_at
  FROM public.play_memberships m WHERE m.user_id=p_owner
  UNION ALL
  SELECT 'play', 'claims',
   c.account_id,
   pg_catalog.encode(pg_catalog.sha256(('play_purchase_claims:'||c.environment||':'||c.fingerprint||':'||c.account_id||':'||c.product_id||':'||c.created_at::text)::bytea),'hex'),
   NULL, NULL, c.created_at
  FROM public.play_purchase_claims c WHERE c.owner_id=p_owner
  UNION ALL
  SELECT 'play', 'intents',
   i.intent_id::text,
   pg_catalog.encode(pg_catalog.sha256(('play_purchase_intents:'||i.intent_id::text)::bytea),'hex'),
   CASE WHEN i.price_micros ~ '^[0-9]+$' AND i.price_micros::bigint % 10000 = 0 THEN i.price_micros::bigint / 10000 END,
   i.currency, i.issued_at
  FROM public.play_purchase_intents i WHERE i.owner_id=p_owner
  UNION ALL
  SELECT 'play', 'replacements',
   r.id::text,
   pg_catalog.encode(pg_catalog.sha256(('play_purchase_replacements:'||r.id::text)::bytea),'hex'),
   NULL, NULL, r.created_at
  FROM public.play_purchase_replacements r WHERE r.owner_id=p_owner
  UNION ALL
  SELECT 'play', 'fulfillments',
   f.fingerprint,
   pg_catalog.encode(pg_catalog.sha256(('play_fulfillments:'||f.environment||':'||f.fingerprint||':'||f.generation::text||':'||f.product_id||':'||f.committed_at::text)::bytea),'hex'),
   NULL, NULL, f.committed_at
  FROM public.play_fulfillments f WHERE f.owner_id=p_owner
  UNION ALL
  SELECT 'play', 'supersessions',
   s.successor_fingerprint,
   pg_catalog.encode(pg_catalog.sha256(('play_token_supersessions:'||s.previous_fingerprint||':'||s.successor_fingerprint||':'||s.created_at::text)::bytea),'hex'),
   NULL, NULL, s.created_at
  FROM public.play_token_supersessions s WHERE s.owner_id=p_owner
  UNION ALL
  SELECT 'play', 'regions',
   r.region_code,
   pg_catalog.encode(pg_catalog.sha256(('play_account_regions:'||r.owner_id::text||':'||r.region_code||':'||r.updated_at::text)::bytea),'hex'),
   NULL, NULL, r.updated_at
  FROM public.play_account_regions r WHERE r.owner_id=p_owner
  UNION ALL
  SELECT 'ambassador', 'grants',
   g.id::text,
   pg_catalog.encode(pg_catalog.sha256(('ambassador_grants:'||g.id::text)::bytea),'hex'),
   NULL, NULL, g.created_at
  FROM public.ambassador_grants g WHERE g.user_id=p_owner OR g.approved_by=p_owner
  UNION ALL
  SELECT 'ambassador', 'attributions',
   a.id::text,
   pg_catalog.encode(pg_catalog.sha256(('ambassador_attributions:'||a.id::text)::bytea),'hex'),
   NULL, NULL, a.created_at
  FROM public.ambassador_attributions a WHERE a.referred_user_id=p_owner OR a.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner)
  UNION ALL
  SELECT 'ambassador', 'commissions',
   c.stripe_invoice_id,
   pg_catalog.encode(pg_catalog.sha256(('ambassador_commissions:'||c.id::text)::bytea),'hex'),
   c.commission_minor, c.currency, c.paid_invoice_at
  FROM public.ambassador_commissions c WHERE c.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner) OR c.attribution_id IN (SELECT a.id FROM public.ambassador_attributions a WHERE a.referred_user_id=p_owner)
  UNION ALL
  SELECT 'ambassador', 'payouts',
   coalesce(p.external_reference, p.id::text),
   pg_catalog.encode(pg_catalog.sha256(('ambassador_payouts:'||p.id::text)::bytea),'hex'),
   p.amount_minor, p.currency, p.created_at
  FROM public.ambassador_payouts p WHERE p.approved_by=p_owner OR p.settled_by=p_owner OR p.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner)
  UNION ALL
  SELECT 'ambassador', 'audit',
   a.id::text,
   pg_catalog.encode(pg_catalog.sha256(('ambassador_owner_audit:'||a.id::text)::bytea),'hex'),
   NULL, NULL, a.created_at
  FROM public.ambassador_owner_audit a WHERE a.actor_id=p_owner OR a.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner)
 ) x
 ON CONFLICT (subject_ref, stream, record_kind, source_digest) DO NOTHING;

 -- Per-stream reconciliation status for this inventory digest.
 FOREACH v_stream IN ARRAY ARRAY['stripe','apple','play','ambassador'] LOOP
  v_total := (SELECT coalesce(sum(value::integer),0) FROM pg_catalog.jsonb_each_text(counts_obj->v_stream));
  v_status := 'unreconciled'; v_ref := NULL;
  IF v_total = 0 THEN
   v_status := 'empty_attested'; v_ref := digest;
  ELSIF v_stream = 'ambassador' THEN
   -- Internal ledger: retained commission/payout sums must equal the source
   -- sums recomputed under the same owner predicates as the inventory.
   IF (SELECT coalesce(sum(amount_minor),0) FROM hoopcheck_deletion_private.billing_retention_records WHERE subject_ref=subject AND stream='ambassador' AND record_kind='commissions')
      = (SELECT coalesce(sum(c.commission_minor),0)::bigint FROM public.ambassador_commissions c WHERE c.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner) OR c.attribution_id IN (SELECT a.id FROM public.ambassador_attributions a WHERE a.referred_user_id=p_owner))
   AND (SELECT coalesce(sum(amount_minor),0) FROM hoopcheck_deletion_private.billing_retention_records WHERE subject_ref=subject AND stream='ambassador' AND record_kind='payouts')
      = (SELECT coalesce(sum(p.amount_minor),0)::bigint FROM public.ambassador_payouts p WHERE p.approved_by=p_owner OR p.settled_by=p_owner OR p.ambassador_id IN (SELECT g.id FROM public.ambassador_grants g WHERE g.user_id=p_owner))
   THEN v_status := 'reconciled'; v_ref := 'internal-ledger-balance-verified'; END IF;
  ELSE
   v_entry := CASE WHEN jsonb_typeof(p_reconciliation)='object' THEN p_reconciliation->v_stream ELSE NULL END;
   IF jsonb_typeof(v_entry)='object' AND v_entry->>'status'='reconciled'
      AND length(coalesce(v_entry->>'evidence_ref','')) BETWEEN 1 AND 200 THEN
    v_status := 'reconciled'; v_ref := v_entry->>'evidence_ref';
   END IF;
  END IF;
  INSERT INTO hoopcheck_deletion_private.billing_retention_reconciliations(
   request_id, owner_id, subject_ref, stream, status, evidence_ref, inventory_digest)
  VALUES (p_request, p_owner, subject, v_stream, v_status, v_ref, digest)
  ON CONFLICT (request_id, stream) DO UPDATE SET
   owner_id=EXCLUDED.owner_id, subject_ref=EXCLUDED.subject_ref, status=EXCLUDED.status,
   evidence_ref=EXCLUDED.evidence_ref, inventory_digest=EXCLUDED.inventory_digest,
   recorded_at=pg_catalog.transaction_timestamp();
  result := result || jsonb_build_object(v_stream, jsonb_build_object('status', v_status, 'count', v_total));
 END LOOP;

 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Billing retention preservation lease lost' USING ERRCODE='42501'; END IF;

 RETURN jsonb_build_object('recorded', true, 'inventory_digest', digest, 'streams', result);
END $preserve$;

-- ---------------------------------------------------------------------------
-- Verify-only proof. Recomputes the inventory and digest, compares retained
-- counts per stream, requires a current reconciliation record per stream,
-- checks the seven-year retention clock and policy strings, and confirms the
-- retention store carries no foreign key back to the identity (survivability
-- across steps 8-9). Writes the proof row only when everything passes; it
-- never mutates the original billing rows or the retained records.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.deletion_billing_retention_proof(
 p_request uuid, p_owner uuid, p_fence uuid, p_policy text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $proof$
DECLARE
 inv jsonb;
 counts_obj jsonb;
 digest text;
 v_content_digest text;
 subject text;
 v_stream text;
 v_total integer;
 v_retained integer;
 rec record;
 v_status text;
 statuses jsonb := '{}'::jsonb;
 all_ok boolean := true;
 v_close date;
 v_start date;
 v_until date;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=r.id AND f.owner_id=r.user_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=5 AND w.policy_version=p_policy)
 THEN RAISE EXCEPTION 'Billing retention proof scope unavailable' USING ERRCODE='42501'; END IF;

 inv := hoopcheck_deletion_private.deletion_billing_inventory(p_request,p_owner,p_fence,p_policy);
 counts_obj := jsonb_build_object('stripe',inv->'stripe','apple',inv->'apple','play',inv->'play','ambassador',inv->'ambassador');
 digest := inv->>'snapshot_digest';
 v_content_digest := inv->>'content_digest';
 IF v_content_digest IS NULL OR v_content_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Billing content digest unavailable' USING ERRCODE='42501'; END IF;
 IF digest IS NULL OR digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Billing content snapshot unavailable' USING ERRCODE='42501'; END IF;
 subject := pg_catalog.encode(pg_catalog.sha256((p_owner::text||':'||p_request::text)::bytea),'hex');

 FOREACH v_stream IN ARRAY ARRAY['stripe','apple','play','ambassador'] LOOP
  v_total := (SELECT coalesce(sum(value::integer),0) FROM pg_catalog.jsonb_each_text(counts_obj->v_stream));
  SELECT count(*)::integer INTO v_retained FROM hoopcheck_deletion_private.billing_retention_records
   WHERE subject_ref=subject AND stream=v_stream;
  SELECT * INTO rec FROM hoopcheck_deletion_private.billing_retention_reconciliations
   WHERE request_id=p_request AND stream=v_stream;
  IF v_retained IS DISTINCT FROM v_total OR EXISTS(SELECT FROM hoopcheck_deletion_private.billing_retention_records r WHERE r.subject_ref=subject AND r.stream=v_stream AND r.content_digest IS DISTINCT FROM v_content_digest) THEN
   v_status := 'count_mismatch';
  ELSIF NOT FOUND OR rec.inventory_digest IS DISTINCT FROM digest OR rec.subject_ref IS DISTINCT FROM subject OR rec.owner_id IS DISTINCT FROM p_owner THEN
   v_status := 'missing';
  ELSIF v_total = 0 AND rec.status = 'empty_attested' THEN
   v_status := 'empty_attested';
  ELSIF v_total > 0 AND rec.status = 'reconciled' THEN
   -- Retention clock: every retained record must expire exactly seven years
   -- after its financial period close; legal holds may only extend it.
   IF EXISTS(SELECT 1 FROM hoopcheck_deletion_private.billing_retention_records r
     WHERE r.subject_ref=subject AND r.stream=v_stream
     AND ((NOT r.legal_hold AND r.retention_until IS DISTINCT FROM (r.financial_period_close + interval '7 years')::date)
       OR (r.legal_hold AND r.retention_until IS NOT NULL AND r.retention_until < (r.financial_period_close + interval '7 years')::date))) THEN
    v_status := 'clock_invalid';
   ELSE
    v_status := 'preserved_reconciled';
   END IF;
  ELSE
   v_status := 'unreconciled';
  END IF;
  IF v_status NOT IN ('preserved_reconciled','empty_attested') THEN all_ok := false; END IF;
  statuses := statuses || jsonb_build_object(v_stream, jsonb_build_object('status', v_status, 'retained', v_retained));
 END LOOP;

 -- Survivability: any foreign key on the retention records would let the
 -- step 8-9 identity erasure cascade this store away; refuse if one appears.
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_constraint c
   JOIN pg_catalog.pg_class t ON t.oid=c.conrelid
   JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace
   WHERE c.contype='f' AND n.nspname='hoopcheck_deletion_private' AND t.relname='billing_retention_records') THEN
  all_ok := false;
 END IF;

 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Billing retention proof lease lost' USING ERRCODE='42501'; END IF;
 IF all_ok THEN
  SELECT max(financial_period_close), min(retention_start), max(retention_until)
   INTO v_close, v_start, v_until
   FROM hoopcheck_deletion_private.billing_retention_records WHERE subject_ref=subject;
  INSERT INTO hoopcheck_deletion_private.billing_retention_proofs(
   request_id, owner_id, fence, policy_version, retention_policy_version, retention_rule,
   financial_period_close, retention_start, retention_expiration, inventory_digest, stream_statuses)
  VALUES (p_request, p_owner, p_fence, p_policy,
   'hoopcheck-billing-retention-v1-owner-approved-20261225', 'F5-20261225',
   v_close, v_start, v_until, digest, statuses)
  ON CONFLICT (request_id) DO UPDATE SET
   owner_id=EXCLUDED.owner_id, fence=EXCLUDED.fence, policy_version=EXCLUDED.policy_version,
   retention_policy_version=EXCLUDED.retention_policy_version, retention_rule=EXCLUDED.retention_rule,
   financial_period_close=EXCLUDED.financial_period_close, retention_start=EXCLUDED.retention_start,
   retention_expiration=EXCLUDED.retention_expiration, inventory_digest=EXCLUDED.inventory_digest,
   stream_statuses=EXCLUDED.stream_statuses, verified_at=pg_catalog.transaction_timestamp();
 END IF;

 RETURN jsonb_build_object(
  'verified', all_ok,
  'policy_version', p_policy,
  'retention_policy_version', 'hoopcheck-billing-retention-v1-owner-approved-20261225',
  'retention_rule', 'F5-20261225',
  'inventory_digest', digest,
  'streams', statuses);
END $proof$;

REVOKE ALL ON FUNCTION hoopcheck_deletion_private.deletion_billing_retention_preserve(uuid,uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.deletion_billing_retention_proof(uuid,uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
-- The public invoker wrappers cannot reach revoked private helpers. Grant only the
-- already required service-role caller the two exact lease-checked entrypoints.
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.deletion_billing_retention_preserve(uuid,uuid,uuid,text,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.deletion_billing_retention_proof(uuid,uuid,uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.deletion_billing_retention_preserve(
 p_request uuid, p_owner uuid, p_fence uuid, p_policy text, p_reconciliation jsonb
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrap$
 SELECT hoopcheck_deletion_private.deletion_billing_retention_preserve(p_request,p_owner,p_fence,p_policy,p_reconciliation)
$wrap$;
CREATE OR REPLACE FUNCTION public.deletion_billing_retention_proof(
 p_request uuid, p_owner uuid, p_fence uuid, p_policy text
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrap$
 SELECT hoopcheck_deletion_private.deletion_billing_retention_proof(p_request,p_owner,p_fence,p_policy)
$wrap$;
REVOKE ALL ON FUNCTION public.deletion_billing_retention_preserve(uuid,uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.deletion_billing_retention_proof(uuid,uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deletion_billing_retention_preserve(uuid,uuid,uuid,text,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.deletion_billing_retention_proof(uuid,uuid,uuid,text) TO service_role;

-- Expiry/purge for the retention store itself. Invoker-only and granted to
-- nobody, mirroring the receipt purge: while the gate is disabled it refuses
-- with 42501 even for a future grantee, so the store cannot be purged early
-- by accident. Legal holds supersede expiry in all cases.
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.purge_due_billing_retention_records(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $purge$
DECLARE deleted_count integer;
BEGIN
 IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
  RAISE EXCEPTION 'Billing retention purge limit invalid' USING ERRCODE='22023'; END IF;
 IF NOT coalesce((SELECT purge_enabled FROM hoopcheck_deletion_private.billing_retention_gate WHERE singleton),false) THEN
  RAISE EXCEPTION 'Billing retention purge disabled' USING ERRCODE='42501'; END IF;
 WITH due AS (
  SELECT r.record_id FROM hoopcheck_deletion_private.billing_retention_records r
    WHERE r.retention_until IS NOT NULL AND NOT r.legal_hold AND r.retention_until < current_date
    ORDER BY r.retention_until, r.record_id FOR UPDATE SKIP LOCKED LIMIT p_limit
 ), removed AS (
  DELETE FROM hoopcheck_deletion_private.billing_retention_records r USING due WHERE r.record_id=due.record_id RETURNING 1
 ) SELECT count(*)::integer INTO deleted_count FROM removed;
 RETURN deleted_count;
END $purge$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.purge_due_billing_retention_records(integer) FROM PUBLIC, anon, authenticated, service_role;
ROLLBACK;
