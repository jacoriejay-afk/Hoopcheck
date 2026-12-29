-- REVIEW ONLY / ROLLBACK ONLY. Ordinary accounts with no attributable
-- financial history. Does not approve the F5 retention period or delete any
-- financial row. Unknown classes and linked history fail closed. No deploy.
-- Exact narrow production catalog observed 2026-12-29; re-pin before any install.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path='';
-- The reviewed prospective Stripe writer gate/ledger is a mandatory
-- predecessor; never omit it from a local zero census. The predecessor is
-- independently rollback-only until authorized.
DO $ledger$
BEGIN
 IF to_regprocedure('hoopcheck_deletion_private.financial_writer_fence_ready()') IS NULL THEN RAISE EXCEPTION 'Alternate financial writer prerequisite held'; END IF;
 IF NOT hoopcheck_deletion_private.financial_writer_fence_ready() THEN RAISE EXCEPTION 'Alternate financial writer fingerprint held'; END IF;
 IF to_regclass('hoopcheck_deletion_private.stripe_checkout_attempts') IS NULL
 OR to_regclass('hoopcheck_deletion_private.stripe_checkout_fence_policy') IS NULL
 OR to_regprocedure('public.deletion_admit_stripe_checkout_attempt(uuid,uuid,text)') IS NULL
 OR to_regprocedure('public.deletion_bind_stripe_checkout_attempt(uuid,uuid,text,text)') IS NULL
 OR (SELECT count(*) FROM pg_class c WHERE c.oid IN(to_regclass('hoopcheck_deletion_private.stripe_checkout_attempts'),to_regclass('hoopcheck_deletion_private.stripe_checkout_fence_policy')) AND c.relrowsecurity AND c.relforcerowsecurity AND c.relowner='postgres'::regrole AND c.relacl::text='{postgres=arwdDxtm/postgres}') IS DISTINCT FROM 2::bigint
 THEN RAISE EXCEPTION 'Exact prospective Stripe writer prerequisite held'; END IF;
END $ledger$;
CREATE TABLE hoopcheck_deletion_private.zero_financial_deletion_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 -- A local zero census is insufficient for historical provider-side pending
 -- purchases. The digest is operator-reviewed acceptance evidence, not a
 -- generated proof. Keep NULL until producer coverage is independently proved.
 producer_coverage_sha256 text CHECK (producer_coverage_sha256 ~ '^[0-9a-f]{64}$'),
 CHECK(NOT enabled OR producer_coverage_sha256 IS NOT NULL)
);
INSERT INTO hoopcheck_deletion_private.zero_financial_deletion_policy DEFAULT VALUES;
ALTER TABLE hoopcheck_deletion_private.zero_financial_deletion_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.zero_financial_deletion_policy FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.zero_financial_deletion_policy FROM PUBLIC,anon,authenticated,service_role;

-- Durable request-only marker, not a second owner identifier or billing row.
-- Admission is created only under a live Step 1 worker lease and zero census.
-- Its evidence binding survives lease retries; changed evidence fails closed.
CREATE TABLE hoopcheck_deletion_private.zero_financial_request_admission (
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE CASCADE,
 policy_version text NOT NULL CHECK(policy_version='hoopcheck-deletion-v1-owner-approved'),
 producer_coverage_sha256 text NOT NULL CHECK(producer_coverage_sha256 ~ '^[0-9a-f]{64}$')
);
ALTER TABLE hoopcheck_deletion_private.zero_financial_request_admission ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.zero_financial_request_admission FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.zero_financial_request_admission FROM PUBLIC,anon,authenticated,service_role;

-- In-transaction census plus table locks. No row identities or raw payload
-- leave PostgreSQL. Distinguish the actual signed-ingress, processed, expired,
-- unpaid Checkout events from other unmatched event histories. Even those
-- events hold their attributed owner; no assertion they were complimentary.
CREATE FUNCTION hoopcheck_deletion_private.zero_financial_subject_clear(p_owner uuid)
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
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.zero_financial_subject_clear(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Exact service-only worker recheck; no receipt or bypass on an unqualified
-- owner or expired lease. Existing freeze and step progression must pass.
CREATE FUNCTION hoopcheck_deletion_private.zero_financial_worker_clear(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $worker$
DECLARE step_no integer; coverage_sha text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RETURN false; END IF;
 SELECT w.next_step INTO step_no FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step BETWEEN 1 AND 10
 FOR SHARE OF w,r NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 IF step_no>=4 AND NOT coalesce(hoopcheck_deletion_private.verify_account_frozen(p_request,p_owner,p_fence,p_policy),false) THEN RETURN false; END IF;
 SELECT producer_coverage_sha256 INTO coverage_sha FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND OR coverage_sha IS NULL OR NOT hoopcheck_deletion_private.zero_financial_subject_clear(p_owner)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false) THEN RETURN false; END IF;
 IF step_no=1 THEN
  INSERT INTO hoopcheck_deletion_private.zero_financial_request_admission(request_id,policy_version,producer_coverage_sha256)
  VALUES(p_request,p_policy,coverage_sha) ON CONFLICT(request_id) DO NOTHING;
 END IF;
 RETURN EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_request_admission a WHERE a.request_id=p_request AND a.policy_version=p_policy AND a.producer_coverage_sha256=coverage_sha)
    AND coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
END $worker$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.zero_financial_worker_clear(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.zero_financial_worker_clear(uuid,uuid,uuid,text) TO service_role;
CREATE FUNCTION public.deletion_zero_financial_worker_clear(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrap$
 SELECT hoopcheck_deletion_private.zero_financial_worker_clear(p_request,p_owner,p_fence,p_policy)
$wrap$;
REVOKE ALL ON FUNCTION public.deletion_zero_financial_worker_clear(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_zero_financial_worker_clear(uuid,uuid,uuid,text) TO service_role;

-- Guard the final parent-row DELETE inside the same transaction, not just a
-- prior HTTP call. GoTrue need not have a PostgREST JWT: use the existing
-- private durable worker assertion and exact frozen row / step / receipt.
-- Dormant policy must not change a pre-existing frozen, unadmitted request.
-- Active zero-only mode is exclusive: no frozen parent delete without exact
-- admission. An admitted request remains held if its policy is switched off,
-- the coverage evidence changes, its lease fails, or a financial row appears.
CREATE FUNCTION hoopcheck_deletion_private.zero_financial_parent_delete_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $parent$
DECLARE req uuid; lease_fence uuid; step_no integer; expected_step integer; coverage_sha text; mode_enabled boolean;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=OLD.id) THEN RETURN OLD; END IF;
 SELECT enabled,producer_coverage_sha256 INTO STRICT mode_enabled,coverage_sha FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton FOR SHARE NOWAIT;
 IF NOT mode_enabled AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_request_admission a JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=a.request_id WHERE f.owner_id=OLD.id) THEN RETURN OLD; END IF;
 expected_step := CASE WHEN TG_TABLE_SCHEMA='public' AND TG_TABLE_NAME='profiles' THEN 8 WHEN TG_TABLE_SCHEMA='auth' AND TG_TABLE_NAME='users' THEN 9 ELSE NULL END;
 SELECT r.id,w.fence,w.next_step INTO STRICT req,lease_fence,step_no
 FROM hoopcheck_deletion_private.frozen_accounts f JOIN public.account_deletion_requests r ON r.id=f.request_id AND r.user_id=f.owner_id
 JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE f.owner_id=OLD.id AND w.policy_version='hoopcheck-deletion-v1-owner-approved' FOR SHARE OF w,r,f NOWAIT;
 IF expected_step IS NULL OR step_no IS DISTINCT FROM expected_step OR NOT mode_enabled OR coverage_sha IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.zero_financial_request_admission a WHERE a.request_id=req AND a.policy_version='hoopcheck-deletion-v1-owner-approved' AND a.producer_coverage_sha256=coverage_sha)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(req,OLD.id,lease_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=req AND step_number=5 AND receipt='lawful_billing_retention_proof_verified')
 OR NOT hoopcheck_deletion_private.zero_financial_subject_clear(OLD.id)
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(req,OLD.id,lease_fence),false)
 THEN RAISE EXCEPTION 'Ordinary account financial guard held' USING ERRCODE='42501'; END IF;
 RETURN OLD;
END $parent$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.zero_financial_parent_delete_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zero_financial_profile_delete_guard BEFORE DELETE ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.zero_financial_parent_delete_guard();
CREATE TRIGGER zero_financial_auth_delete_guard BEFORE DELETE ON auth.users
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.zero_financial_parent_delete_guard();
ROLLBACK;
