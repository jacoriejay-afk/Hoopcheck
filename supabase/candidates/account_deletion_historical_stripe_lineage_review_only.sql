-- REVIEW ONLY / ROLLBACK ONLY. Historical Stripe session owner exclusions.
-- Exact successor to #1952, including already-installed dormant candidate.
-- No production identities, data loading, policy enablement or provider call.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path='';
DO $pre$
BEGIN
 IF current_user IS DISTINCT FROM 'postgres'
 OR to_regclass('hoopcheck_deletion_private.zero_financial_deletion_policy') IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND NOT enabled AND producer_coverage_sha256 IS NULL)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_request_admission)
 OR to_regclass('hoopcheck_deletion_private.historical_stripe_checkout_holds') IS NOT NULL
 OR to_regclass('hoopcheck_deletion_private.historical_stripe_coverage_receipt') IS NOT NULL
 OR (SELECT prosrc FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.zero_financial_subject_clear(uuid)')) IS DISTINCT FROM $previous$
DECLARE catalog text; column_pin text; edge_pin text; coverage_sha text;
BEGIN
 IF p_owner IS NULL THEN RETURN false; END IF;
 -- Same lock as deletion intake/freeze and all tracked Checkout admissions.
 -- Prevent a stale owner preflight followed by a provider call after erasure;
 -- a concurrent attempt either wins and creates a durable hold, or parks.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001)) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.stripe_checkout_fence_policy WHERE singleton AND enabled FOR SHARE NOWAIT) THEN RETURN false; END IF;
 IF NOT hoopcheck_deletion_private.financial_writer_fence_ready() THEN RETURN false; END IF;
 SELECT producer_coverage_sha256 INTO coverage_sha FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND OR coverage_sha IS NULL THEN RETURN false; END IF;
 LOCK TABLE public.apple_billing_config,public.play_billing_config,hoopcheck_deletion_private.stripe_checkout_attempts,hoopcheck_billing.apple_notifications,hoopcheck_billing.apple_owners,hoopcheck_billing.apple_transactions,hoopcheck_billing.payment_history,hoopcheck_billing.purchase_intents,hoopcheck_billing.trial_claims,public.ambassador_attributions,public.ambassador_campaigns,public.ambassador_clicks,public.ambassador_commission_adjustments,public.ambassador_commissions,public.ambassador_grants,public.ambassador_owner_audit,public.ambassador_payment_fingerprints,public.ambassador_payout_items,public.ambassador_payouts,public.ambassador_referral_tokens,public.ambassador_refund_audit,public.apple_memberships,public.play_account_regions,public.play_fulfillments,public.play_memberships,public.play_production_notification_config,public.play_production_notifications,public.play_purchase_claims,public.play_purchase_intents,public.play_purchase_replacements,public.play_token_supersessions,public.stripe_trial_claims,public.stripe_webhook_event_claims,public.subscription_events,public.subscriptions IN SHARE MODE NOWAIT;
 -- This initial ordinary-only release is restricted to a Stripe-backed
 -- production account while native billing producers remain explicitly dark.
 -- Native purchase-intent writers are not yet covered by the same owner lock
 -- and historical Apple intents are pruned. Do not infer no historical sales.
 IF NOT EXISTS(SELECT FROM public.apple_billing_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM public.play_billing_config WHERE singleton AND NOT enabled AND environment='production')
 OR NOT EXISTS(SELECT FROM public.play_production_notification_config WHERE singleton AND NOT enabled)
 THEN RETURN false; END IF;
 SELECT string_agg(schemaname||'.'||tablename,',' ORDER BY schemaname,tablename) INTO catalog
 FROM pg_catalog.pg_tables WHERE schemaname='hoopcheck_billing' OR (schemaname='public' AND tablename ~ '^(subscriptions$|subscription_events$|stripe_|apple_memberships$|play_(account|purchase|fulfillment|membership|token|production_notif)|ambassador_)');
 IF catalog IS DISTINCT FROM 'hoopcheck_billing.apple_notifications,hoopcheck_billing.apple_owners,hoopcheck_billing.apple_transactions,hoopcheck_billing.payment_history,hoopcheck_billing.purchase_intents,hoopcheck_billing.trial_claims,public.ambassador_attributions,public.ambassador_campaigns,public.ambassador_clicks,public.ambassador_commission_adjustments,public.ambassador_commissions,public.ambassador_grants,public.ambassador_owner_audit,public.ambassador_payment_fingerprints,public.ambassador_payout_items,public.ambassador_payouts,public.ambassador_referral_tokens,public.ambassador_refund_audit,public.apple_memberships,public.play_account_regions,public.play_fulfillments,public.play_memberships,public.play_production_notification_config,public.play_production_notifications,public.play_purchase_claims,public.play_purchase_intents,public.play_purchase_replacements,public.play_token_supersessions,public.stripe_trial_claims,public.stripe_webhook_event_claims,public.subscription_events,public.subscriptions' THEN RETURN false; END IF;
 SELECT md5(string_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||udt_schema||':'||udt_name||':'||is_nullable,E'\n' ORDER BY table_schema,table_name,ordinal_position)) INTO column_pin
 FROM information_schema.columns WHERE table_schema='hoopcheck_billing' OR (table_schema='public' AND table_name ~ '^(subscriptions$|subscription_events$|stripe_|apple_memberships$|play_(account|purchase|fulfillment|membership|token|production_notif)|ambassador_)');
 IF column_pin IS DISTINCT FROM '7e9dc10ee3292e611e2673459c9008af' THEN RETURN false; END IF;
 WITH edges AS (
 SELECT sn.nspname||'.'||s.relname||':'||c.conname||':'||tn.nspname||'.'||t.relname||':'||c.conkey::text||':'||c.confkey::text||':'||c.confdeltype::text||':'||c.convalidated::text||':'||c.condeferrable::text AS v
 FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class s ON s.oid=c.conrelid JOIN pg_catalog.pg_namespace sn ON sn.oid=s.relnamespace
 JOIN pg_catalog.pg_class t ON t.oid=c.confrelid JOIN pg_catalog.pg_namespace tn ON tn.oid=t.relnamespace
 WHERE c.contype='f' AND c.confrelid IN ('auth.users'::regclass,'public.profiles'::regclass)
 AND (sn.nspname='hoopcheck_billing' OR s.relname~'^(subscriptions|stripe_|apple_|play_|ambassador_)'))
 SELECT md5(string_agg(v,E'\n' ORDER BY v)) INTO edge_pin FROM edges;
 IF edge_pin IS DISTINCT FROM 'd1061b3827c5a5f1800f2f96779ed9fb' THEN RETURN false; END IF;

 -- Fail on orphaned/ambiguous ownership or unimplemented opaque provider
 -- classes. Current reviewed cohorts are not assumed to remain unchanged.
 IF
  EXISTS(SELECT FROM public.subscriptions WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.stripe_trial_claims WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.apple_memberships WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.apple_owners WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.apple_transactions WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.purchase_intents WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.trial_claims WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.payment_history WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_memberships WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_purchase_claims WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_purchase_intents WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_purchase_replacements WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_fulfillments WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_token_supersessions WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_account_regions WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.ambassador_grants WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.ambassador_attributions WHERE referred_user_id IS NULL)
 OR EXISTS(SELECT FROM hoopcheck_billing.apple_notifications)
 OR EXISTS(SELECT FROM public.play_production_notifications)
 OR EXISTS(SELECT FROM public.play_purchase_claims)
 THEN RETURN false; END IF;
 IF EXISTS (
  SELECT FROM public.subscription_events e FULL JOIN public.stripe_webhook_event_claims c USING(stripe_event_id)
  WHERE (e.stripe_event_id IS NOT NULL AND c.stripe_event_id IS NOT NULL AND c.status='processed'
   AND e.event_type='checkout.session.expired' AND c.event_type=e.event_type
   AND e.payload->>'id'=e.stripe_event_id AND e.payload->>'type'=e.event_type
   AND e.payload#>>'{data,object,object}'='checkout.session'
   AND e.payload#>>'{data,object,status}'='expired'
   AND e.payload#>>'{data,object,payment_status}'='unpaid'
   AND e.payload#>>'{data,object,client_reference_id}'=e.payload#>>'{data,object,metadata,user_id}'
   AND e.payload#>>'{data,object,metadata,user_id}' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') IS DISTINCT FROM true
 ) THEN RETURN false; END IF;
 -- Every current audit row must have a stable grant association and actor;
 -- any recorded historical subject UUID must be valid. No free-form detail
 -- is exported. Unknown future actions and missing lineage hold all.
 IF EXISTS(SELECT FROM public.ambassador_owner_audit a LEFT JOIN public.ambassador_grants g ON g.id=a.ambassador_id
  WHERE (a.actor_id IS NOT NULL AND g.id IS NOT NULL AND g.user_id IS NOT NULL
   AND a.action IN ('activate','amend','correct_payout_terms_reference','link','pause','resume_owner_requested')
   AND jsonb_typeof(a.details)='object'
   AND (NOT(a.details ? 'user_id') OR a.details->>'user_id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')) IS DISTINCT FROM true)
 THEN RETURN false; END IF;
 IF
  EXISTS(SELECT FROM hoopcheck_deletion_private.stripe_checkout_attempts WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.subscriptions WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.stripe_trial_claims WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.apple_memberships WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.apple_owners WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.apple_transactions WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.purchase_intents WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.trial_claims WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.payment_history WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_memberships WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_purchase_claims WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_purchase_intents WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_purchase_replacements WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_fulfillments WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_token_supersessions WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_account_regions WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_grants WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_grants WHERE approved_by=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_attributions WHERE referred_user_id=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_payouts WHERE approved_by=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_payouts WHERE settled_by=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_owner_audit WHERE actor_id=p_owner)
 OR EXISTS(SELECT FROM public.subscription_events e WHERE lower(e.payload#>>'{data,object,metadata,user_id}')=p_owner::text)
 OR EXISTS(SELECT FROM public.ambassador_owner_audit a JOIN public.ambassador_grants g ON g.id=a.ambassador_id
   WHERE g.user_id=p_owner OR lower(a.details->>'user_id')=p_owner::text OR a.details::text ILIKE '%'||p_owner::text||'%')
 THEN RETURN false; END IF;
 -- No direct financial owner/actor means no owned anchor for the reviewed
 -- composite Apple/Play or ambassador descendants. Reject orphan descendants,
 -- rather than pretending missing parent records prove no relationship.
 IF EXISTS(SELECT FROM public.ambassador_commissions c LEFT JOIN public.ambassador_grants g ON g.id=c.ambassador_id LEFT JOIN public.ambassador_attributions a ON a.id=c.attribution_id WHERE g.id IS NULL OR a.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_payouts p LEFT JOIN public.ambassador_grants g ON g.id=p.ambassador_id WHERE g.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_attributions a LEFT JOIN public.ambassador_grants g ON g.id=a.ambassador_id WHERE g.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_payout_items i LEFT JOIN public.ambassador_payouts p ON p.id=i.payout_id LEFT JOIN public.ambassador_commissions c ON c.id=i.commission_id WHERE p.id IS NULL OR c.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_commission_adjustments a LEFT JOIN public.ambassador_commissions c ON c.id=a.commission_id WHERE c.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_refund_audit a LEFT JOIN public.ambassador_commissions c ON c.id=a.commission_id WHERE c.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_payment_fingerprints f LEFT JOIN public.ambassador_attributions a ON a.id=f.attribution_id WHERE a.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_clicks c LEFT JOIN public.ambassador_grants g ON g.id=c.ambassador_id WHERE g.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_referral_tokens t LEFT JOIN public.ambassador_grants g ON g.id=t.ambassador_id WHERE g.id IS NULL)
 THEN RETURN false; END IF;
 RETURN true;
END $previous$
 THEN RAISE EXCEPTION 'Exact historical lineage successor preflight held'; END IF;
END $pre$;

-- Durable owner exclusions, not fictional prospective checkout attempts.
-- Do not link to an erasable Auth/profile row. Historical session identifiers
-- and owner UUID are the only per-session facts retained here.
CREATE TABLE hoopcheck_deletion_private.historical_stripe_checkout_holds(
 session_id text PRIMARY KEY CHECK(session_id ~ '^cs_(live|test)_[A-Za-z0-9_-]{1,180}$'),
 owner_id uuid NOT NULL
);
CREATE INDEX historical_stripe_checkout_holds_owner ON hoopcheck_deletion_private.historical_stripe_checkout_holds(owner_id);
CREATE TABLE hoopcheck_deletion_private.historical_stripe_coverage_receipt(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 project_ref text NOT NULL CHECK(project_ref IN ('ucbdceaieyenljcwlhnj','oibsppyngtbfaitlxlvl')),
 stripe_mode text NOT NULL CHECK(stripe_mode IN ('live','test')),
 provider_scope_sha256 text NOT NULL CHECK(provider_scope_sha256 ~ '^[0-9a-f]{64}$'),
 baseline_evidence_sha256 text NOT NULL CHECK(baseline_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 delta_evidence_sha256 text NOT NULL CHECK(delta_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$'),
 producer_coverage_sha256 text NOT NULL CHECK(producer_coverage_sha256 ~ '^[0-9a-f]{64}$'),
 session_count integer NOT NULL CHECK(session_count BETWEEN 1 AND 10000),
 sealed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((project_ref='ucbdceaieyenljcwlhnj' AND stripe_mode='live' AND session_count>=19)
    OR (project_ref='oibsppyngtbfaitlxlvl' AND stripe_mode='test'))
);
ALTER TABLE hoopcheck_deletion_private.historical_stripe_checkout_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.historical_stripe_checkout_holds FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.historical_stripe_coverage_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.historical_stripe_coverage_receipt FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.historical_stripe_checkout_holds,hoopcheck_deletion_private.historical_stripe_coverage_receipt FROM PUBLIC,anon,authenticated,service_role;

-- Canonical hashes are binding, not independently authenticated evidence:
-- operator must compare all approved source records and complete pagination,
-- owner lineage, post-serving-fence delta and provider scope before the call.
-- manifest bytes = sorted by session_id COLLATE C, each session_id + "|" +
-- lower-case UUID, joined with LF (no trailing LF). Coverage bytes =
-- "hc-stripe-zero-lineage-v1" + LF + project_ref + LF + mode + LF + scope
-- SHA + LF + baseline SHA + LF + delta SHA + LF + manifest SHA + LF +
-- decimal session_count. No synthetic or unverified production evidence.
CREATE FUNCTION hoopcheck_deletion_private.historical_stripe_coverage_digest(
 p_project_ref text,p_mode text,p_scope_sha text,p_baseline_sha text,p_delta_sha text,p_manifest_sha text,p_count integer)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path='' AS $digest$
 SELECT encode(sha256(convert_to(concat_ws(E'\n','hc-stripe-zero-lineage-v1',p_project_ref,p_mode,p_scope_sha,p_baseline_sha,p_delta_sha,p_manifest_sha,p_count::text),'UTF8')),'hex')
$digest$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.historical_stripe_coverage_digest(text,text,text,text,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;

-- Postgres-only, one-time, explicit loader. The operator must separately
-- attest exact project and approved manifest. No runtime/API grant.
-- Require dormant zero policy and empty receipt/ledger; no reset, overwrite,
-- auto-prune or conversion into a checkout attempt. The call is atomic.
CREATE FUNCTION hoopcheck_deletion_private.load_historical_stripe_coverage(
 p_project_ref text,p_mode text,p_scope_sha text,p_baseline_sha text,p_delta_sha text,p_manifest_sha text,p_coverage_sha text,p_count integer,p_rows jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $load$
DECLARE actual_manifest text;
BEGIN
 IF current_user IS DISTINCT FROM 'postgres'
 OR (p_project_ref='ucbdceaieyenljcwlhnj' AND p_mode='live' AND p_count>=19 OR p_project_ref='oibsppyngtbfaitlxlvl' AND p_mode='test' AND p_count>=1) IS DISTINCT FROM true
 OR p_count IS NULL OR p_count NOT BETWEEN 1 AND 10000
 OR (p_scope_sha ~ '^[0-9a-f]{64}$' AND p_baseline_sha ~ '^[0-9a-f]{64}$' AND p_delta_sha ~ '^[0-9a-f]{64}$'
 AND p_manifest_sha ~ '^[0-9a-f]{64}$' AND p_coverage_sha ~ '^[0-9a-f]{64}$') IS DISTINCT FROM true
 OR p_coverage_sha IS DISTINCT FROM hoopcheck_deletion_private.historical_stripe_coverage_digest(p_project_ref,p_mode,p_scope_sha,p_baseline_sha,p_delta_sha,p_manifest_sha,p_count)
 OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array'
 THEN RETURN false; END IF;
 IF jsonb_array_length(p_rows) IS DISTINCT FROM p_count THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND NOT enabled AND producer_coverage_sha256 IS NULL FOR SHARE NOWAIT)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_request_admission) THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_deletion_private.historical_stripe_checkout_holds,hoopcheck_deletion_private.historical_stripe_coverage_receipt IN ACCESS EXCLUSIVE MODE NOWAIT;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_checkout_holds) OR EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_coverage_receipt) THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(p_rows) AS r(j) WHERE jsonb_typeof(j) IS DISTINCT FROM 'object') THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(p_rows) AS r(j) WHERE
   (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(j) AS keys(k)) IS DISTINCT FROM ARRAY['owner_id','session_id']
   OR (j->>'owner_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND j->>'session_id' ~ ('^cs_'||p_mode||'_[A-Za-z0-9_-]{1,180}$')
      AND jsonb_typeof(j->'owner_id')='string' AND jsonb_typeof(j->'session_id')='string') IS DISTINCT FROM true
 ) THEN RETURN false; END IF;
 IF (SELECT count(DISTINCT j->>'session_id') FROM jsonb_array_elements(p_rows) AS r(j)) IS DISTINCT FROM p_count::bigint THEN RETURN false; END IF;
 SELECT encode(sha256(convert_to(string_agg((j->>'session_id')||'|'||(j->>'owner_id'),E'\n' ORDER BY (j->>'session_id') COLLATE "C"),'UTF8')),'hex') INTO actual_manifest
 FROM jsonb_array_elements(p_rows) AS r(j);
 IF actual_manifest IS DISTINCT FROM p_manifest_sha THEN RETURN false; END IF;
 INSERT INTO hoopcheck_deletion_private.historical_stripe_checkout_holds(session_id,owner_id)
 SELECT j->>'session_id',(j->>'owner_id')::uuid FROM jsonb_array_elements(p_rows) AS r(j);
 INSERT INTO hoopcheck_deletion_private.historical_stripe_coverage_receipt(project_ref,stripe_mode,provider_scope_sha256,baseline_evidence_sha256,delta_evidence_sha256,manifest_sha256,producer_coverage_sha256,session_count)
 VALUES(p_project_ref,p_mode,p_scope_sha,p_baseline_sha,p_delta_sha,p_manifest_sha,p_coverage_sha,p_count);
 RETURN true;
END $load$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.load_historical_stripe_coverage(text,text,text,text,text,text,text,integer,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.historical_stripe_coverage_ready(p_coverage_sha text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $ready$
 SELECT coalesce((
  SELECT r.producer_coverage_sha256=p_coverage_sha
    AND r.producer_coverage_sha256=hoopcheck_deletion_private.historical_stripe_coverage_digest(r.project_ref,r.stripe_mode,r.provider_scope_sha256,r.baseline_evidence_sha256,r.delta_evidence_sha256,r.manifest_sha256,r.session_count)
    AND (SELECT count(*) FROM hoopcheck_deletion_private.historical_stripe_checkout_holds)=r.session_count
    AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_checkout_holds h WHERE h.session_id !~ ('^cs_'||r.stripe_mode||'_[A-Za-z0-9_-]{1,180}$'))
    AND (SELECT encode(sha256(convert_to(string_agg(h.session_id||'|'||h.owner_id::text,E'\n' ORDER BY h.session_id COLLATE "C"),'UTF8')),'hex') FROM hoopcheck_deletion_private.historical_stripe_checkout_holds h)=r.manifest_sha256
    AND (SELECT count(*) FROM pg_catalog.pg_class c WHERE c.oid IN('hoopcheck_deletion_private.historical_stripe_checkout_holds'::regclass,'hoopcheck_deletion_private.historical_stripe_coverage_receipt'::regclass) AND c.relrowsecurity AND c.relforcerowsecurity AND c.relowner='postgres'::regrole AND c.relacl::text='{postgres=arwdDxtm/postgres}')=2
  FROM hoopcheck_deletion_private.historical_stripe_coverage_receipt r WHERE r.singleton
 ),false)
$ready$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.historical_stripe_coverage_ready(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.zero_financial_subject_clear(p_owner uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $clear$
DECLARE catalog text; column_pin text; edge_pin text; coverage_sha text;
BEGIN
 IF p_owner IS NULL THEN RETURN false; END IF;
 -- Same lock as deletion intake/freeze and all tracked Checkout admissions.
 -- Prevent a stale owner preflight followed by a provider call after erasure;
 -- a concurrent attempt either wins and creates a durable hold, or parks.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001)) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.stripe_checkout_fence_policy WHERE singleton AND enabled FOR SHARE NOWAIT) THEN RETURN false; END IF;
 IF NOT hoopcheck_deletion_private.financial_writer_fence_ready() THEN RETURN false; END IF;
 SELECT producer_coverage_sha256 INTO coverage_sha FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND OR coverage_sha IS NULL THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_deletion_private.historical_stripe_checkout_holds,hoopcheck_deletion_private.historical_stripe_coverage_receipt IN SHARE MODE NOWAIT;
 IF NOT hoopcheck_deletion_private.historical_stripe_coverage_ready(coverage_sha) THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_checkout_holds h WHERE h.owner_id=p_owner) THEN RETURN false; END IF;
 LOCK TABLE public.apple_billing_config,public.play_billing_config,hoopcheck_deletion_private.stripe_checkout_attempts,hoopcheck_billing.apple_notifications,hoopcheck_billing.apple_owners,hoopcheck_billing.apple_transactions,hoopcheck_billing.payment_history,hoopcheck_billing.purchase_intents,hoopcheck_billing.trial_claims,public.ambassador_attributions,public.ambassador_campaigns,public.ambassador_clicks,public.ambassador_commission_adjustments,public.ambassador_commissions,public.ambassador_grants,public.ambassador_owner_audit,public.ambassador_payment_fingerprints,public.ambassador_payout_items,public.ambassador_payouts,public.ambassador_referral_tokens,public.ambassador_refund_audit,public.apple_memberships,public.play_account_regions,public.play_fulfillments,public.play_memberships,public.play_production_notification_config,public.play_production_notifications,public.play_purchase_claims,public.play_purchase_intents,public.play_purchase_replacements,public.play_token_supersessions,public.stripe_trial_claims,public.stripe_webhook_event_claims,public.subscription_events,public.subscriptions IN SHARE MODE NOWAIT;
 -- This initial ordinary-only release is restricted to a Stripe-backed
 -- production account while native billing producers remain explicitly dark.
 -- Native purchase-intent writers are not yet covered by the same owner lock
 -- and historical Apple intents are pruned. Do not infer no historical sales.
 IF NOT EXISTS(SELECT FROM public.apple_billing_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM public.play_billing_config WHERE singleton AND NOT enabled AND environment='production')
 OR NOT EXISTS(SELECT FROM public.play_production_notification_config WHERE singleton AND NOT enabled)
 THEN RETURN false; END IF;
 SELECT string_agg(schemaname||'.'||tablename,',' ORDER BY schemaname,tablename) INTO catalog
 FROM pg_catalog.pg_tables WHERE schemaname='hoopcheck_billing' OR (schemaname='public' AND tablename ~ '^(subscriptions$|subscription_events$|stripe_|apple_memberships$|play_(account|purchase|fulfillment|membership|token|production_notif)|ambassador_)');
 IF catalog IS DISTINCT FROM 'hoopcheck_billing.apple_notifications,hoopcheck_billing.apple_owners,hoopcheck_billing.apple_transactions,hoopcheck_billing.payment_history,hoopcheck_billing.purchase_intents,hoopcheck_billing.trial_claims,public.ambassador_attributions,public.ambassador_campaigns,public.ambassador_clicks,public.ambassador_commission_adjustments,public.ambassador_commissions,public.ambassador_grants,public.ambassador_owner_audit,public.ambassador_payment_fingerprints,public.ambassador_payout_items,public.ambassador_payouts,public.ambassador_referral_tokens,public.ambassador_refund_audit,public.apple_memberships,public.play_account_regions,public.play_fulfillments,public.play_memberships,public.play_production_notification_config,public.play_production_notifications,public.play_purchase_claims,public.play_purchase_intents,public.play_purchase_replacements,public.play_token_supersessions,public.stripe_trial_claims,public.stripe_webhook_event_claims,public.subscription_events,public.subscriptions' THEN RETURN false; END IF;
 SELECT md5(string_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||udt_schema||':'||udt_name||':'||is_nullable,E'\n' ORDER BY table_schema,table_name,ordinal_position)) INTO column_pin
 FROM information_schema.columns WHERE table_schema='hoopcheck_billing' OR (table_schema='public' AND table_name ~ '^(subscriptions$|subscription_events$|stripe_|apple_memberships$|play_(account|purchase|fulfillment|membership|token|production_notif)|ambassador_)');
 IF column_pin IS DISTINCT FROM '7e9dc10ee3292e611e2673459c9008af' THEN RETURN false; END IF;
 WITH edges AS (
 SELECT sn.nspname||'.'||s.relname||':'||c.conname||':'||tn.nspname||'.'||t.relname||':'||c.conkey::text||':'||c.confkey::text||':'||c.confdeltype::text||':'||c.convalidated::text||':'||c.condeferrable::text AS v
 FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class s ON s.oid=c.conrelid JOIN pg_catalog.pg_namespace sn ON sn.oid=s.relnamespace
 JOIN pg_catalog.pg_class t ON t.oid=c.confrelid JOIN pg_catalog.pg_namespace tn ON tn.oid=t.relnamespace
 WHERE c.contype='f' AND c.confrelid IN ('auth.users'::regclass,'public.profiles'::regclass)
 AND (sn.nspname='hoopcheck_billing' OR s.relname~'^(subscriptions|stripe_|apple_|play_|ambassador_)'))
 SELECT md5(string_agg(v,E'\n' ORDER BY v)) INTO edge_pin FROM edges;
 IF edge_pin IS DISTINCT FROM 'd1061b3827c5a5f1800f2f96779ed9fb' THEN RETURN false; END IF;

 -- Fail on orphaned/ambiguous ownership or unimplemented opaque provider
 -- classes. Current reviewed cohorts are not assumed to remain unchanged.
 IF
  EXISTS(SELECT FROM public.subscriptions WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.stripe_trial_claims WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.apple_memberships WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.apple_owners WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.apple_transactions WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.purchase_intents WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.trial_claims WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM hoopcheck_billing.payment_history WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_memberships WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_purchase_claims WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_purchase_intents WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_purchase_replacements WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_fulfillments WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_token_supersessions WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.play_account_regions WHERE owner_id IS NULL)
 OR  EXISTS(SELECT FROM public.ambassador_grants WHERE user_id IS NULL)
 OR  EXISTS(SELECT FROM public.ambassador_attributions WHERE referred_user_id IS NULL)
 OR EXISTS(SELECT FROM hoopcheck_billing.apple_notifications)
 OR EXISTS(SELECT FROM public.play_production_notifications)
 OR EXISTS(SELECT FROM public.play_purchase_claims)
 THEN RETURN false; END IF;
 IF EXISTS (
  SELECT FROM public.subscription_events e FULL JOIN public.stripe_webhook_event_claims c USING(stripe_event_id)
  WHERE (e.stripe_event_id IS NOT NULL AND c.stripe_event_id IS NOT NULL AND c.status='processed'
   AND e.event_type='checkout.session.expired' AND c.event_type=e.event_type
   AND e.payload->>'id'=e.stripe_event_id AND e.payload->>'type'=e.event_type
   AND e.payload#>>'{data,object,object}'='checkout.session'
   AND e.payload#>>'{data,object,status}'='expired'
   AND e.payload#>>'{data,object,payment_status}'='unpaid'
   AND e.payload#>>'{data,object,client_reference_id}'=e.payload#>>'{data,object,metadata,user_id}'
   AND e.payload#>>'{data,object,metadata,user_id}' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') IS DISTINCT FROM true
 ) THEN RETURN false; END IF;
 -- Every current audit row must have a stable grant association and actor;
 -- any recorded historical subject UUID must be valid. No free-form detail
 -- is exported. Unknown future actions and missing lineage hold all.
 IF EXISTS(SELECT FROM public.ambassador_owner_audit a LEFT JOIN public.ambassador_grants g ON g.id=a.ambassador_id
  WHERE (a.actor_id IS NOT NULL AND g.id IS NOT NULL AND g.user_id IS NOT NULL
   AND a.action IN ('activate','amend','correct_payout_terms_reference','link','pause','resume_owner_requested')
   AND jsonb_typeof(a.details)='object'
   AND (NOT(a.details ? 'user_id') OR a.details->>'user_id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')) IS DISTINCT FROM true)
 THEN RETURN false; END IF;
 IF
  EXISTS(SELECT FROM hoopcheck_deletion_private.stripe_checkout_attempts WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.subscriptions WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.stripe_trial_claims WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.apple_memberships WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.apple_owners WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.apple_transactions WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.purchase_intents WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.trial_claims WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM hoopcheck_billing.payment_history WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_memberships WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_purchase_claims WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_purchase_intents WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_purchase_replacements WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_fulfillments WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_token_supersessions WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.play_account_regions WHERE owner_id=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_grants WHERE user_id=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_grants WHERE approved_by=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_attributions WHERE referred_user_id=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_payouts WHERE approved_by=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_payouts WHERE settled_by=p_owner)
 OR  EXISTS(SELECT FROM public.ambassador_owner_audit WHERE actor_id=p_owner)
 OR EXISTS(SELECT FROM public.subscription_events e WHERE lower(e.payload#>>'{data,object,metadata,user_id}')=p_owner::text)
 OR EXISTS(SELECT FROM public.ambassador_owner_audit a JOIN public.ambassador_grants g ON g.id=a.ambassador_id
   WHERE g.user_id=p_owner OR lower(a.details->>'user_id')=p_owner::text OR a.details::text ILIKE '%'||p_owner::text||'%')
 THEN RETURN false; END IF;
 -- No direct financial owner/actor means no owned anchor for the reviewed
 -- composite Apple/Play or ambassador descendants. Reject orphan descendants,
 -- rather than pretending missing parent records prove no relationship.
 IF EXISTS(SELECT FROM public.ambassador_commissions c LEFT JOIN public.ambassador_grants g ON g.id=c.ambassador_id LEFT JOIN public.ambassador_attributions a ON a.id=c.attribution_id WHERE g.id IS NULL OR a.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_payouts p LEFT JOIN public.ambassador_grants g ON g.id=p.ambassador_id WHERE g.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_attributions a LEFT JOIN public.ambassador_grants g ON g.id=a.ambassador_id WHERE g.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_payout_items i LEFT JOIN public.ambassador_payouts p ON p.id=i.payout_id LEFT JOIN public.ambassador_commissions c ON c.id=i.commission_id WHERE p.id IS NULL OR c.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_commission_adjustments a LEFT JOIN public.ambassador_commissions c ON c.id=a.commission_id WHERE c.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_refund_audit a LEFT JOIN public.ambassador_commissions c ON c.id=a.commission_id WHERE c.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_payment_fingerprints f LEFT JOIN public.ambassador_attributions a ON a.id=f.attribution_id WHERE a.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_clicks c LEFT JOIN public.ambassador_grants g ON g.id=c.ambassador_id WHERE g.id IS NULL)
 OR EXISTS(SELECT FROM public.ambassador_referral_tokens t LEFT JOIN public.ambassador_grants g ON g.id=t.ambassador_id WHERE g.id IS NULL)
 THEN RETURN false; END IF;
 RETURN true;
END $clear$;
DO $post$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_checkout_holds)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.historical_stripe_coverage_receipt)
 OR hoopcheck_deletion_private.historical_stripe_coverage_ready(repeat('0',64))
 THEN RAISE EXCEPTION 'Historical lineage successor is not dormant'; END IF;
END $post$;
ROLLBACK;
