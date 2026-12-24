-- REVIEW ONLY: extend the owner-bound Step 5 inventory to indirect financial
-- dependencies and separately identify unresolved provider/payload evidence.
-- This is a count-only diagnostic, not an owner-identity association, legal
-- policy, retention receipt, provider proof, deletion, or release.
-- This rehearsal always rolls back. No installed worker or flags are changed.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
CREATE FUNCTION hoopcheck_deletion_private.billing_indirect_review_inventory(
 p_request uuid,p_owner uuid,p_fence uuid,p_policy text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $inventory$
DECLARE result jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT coalesce(public.verify_approved_deletion_account_frozen(p_request,p_owner,p_fence,p_policy),false)
 OR NOT EXISTS (
  SELECT 1 FROM hoopcheck_deletion_private.worker_state w
  JOIN public.account_deletion_requests r ON r.id=w.request_id
  JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=r.id AND f.owner_id=r.user_id
  WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step=5
 ) THEN RAISE EXCEPTION 'Billing indirect inventory unavailable' USING ERRCODE='42501'; END IF;

 -- Exact current Production schema relationships observed 24 Dec 2026.
 -- A known owner/actor reference, composite-key lineage, and possible match
 -- on a provider token without environment are deliberately separate.
 -- Actor-only relationships do not turn someone else's grant into the
 -- subject's grant. Shared payout context does not turn other items in
 -- that payout into the subject's commission. No payload is read.
 WITH grants_owned AS MATERIALIZED (
   SELECT id FROM public.ambassador_grants WHERE user_id=p_owner
 ), attributions_linked AS MATERIALIZED (
   SELECT a.id FROM public.ambassador_attributions a
   WHERE a.referred_user_id=p_owner OR a.ambassador_id IN (SELECT id FROM grants_owned)
 ), commissions_linked AS MATERIALIZED (
   SELECT c.id FROM public.ambassador_commissions c
   WHERE c.ambassador_id IN (SELECT id FROM grants_owned) OR c.attribution_id IN (SELECT id FROM attributions_linked)
 ), payouts_owned AS MATERIALIZED (
   SELECT p.id FROM public.ambassador_payouts p WHERE p.ambassador_id IN (SELECT id FROM grants_owned)
 ), payout_context AS MATERIALIZED (
   SELECT DISTINCT i.payout_id AS id FROM public.ambassador_payout_items i
   WHERE i.commission_id IN (SELECT id FROM commissions_linked)
 ), apple_keys AS MATERIALIZED (
   SELECT environment,original_transaction_id FROM hoopcheck_billing.apple_owners WHERE user_id=p_owner
   UNION SELECT environment,original_transaction_id FROM hoopcheck_billing.apple_transactions WHERE user_id=p_owner
   UNION SELECT environment,original_transaction_id FROM public.apple_memberships WHERE user_id=p_owner
 ), play_keys AS MATERIALIZED (
   SELECT environment,package_name,fingerprint FROM public.play_purchase_claims WHERE owner_id=p_owner
   UNION SELECT environment,package_name,fingerprint FROM public.play_fulfillments WHERE owner_id=p_owner
   UNION SELECT environment,package_name,previous_fingerprint FROM public.play_purchase_replacements WHERE owner_id=p_owner
   UNION SELECT environment,package_name,successor_fingerprint FROM public.play_purchase_replacements WHERE owner_id=p_owner
   UNION SELECT environment,package_name,previous_fingerprint FROM public.play_token_supersessions WHERE owner_id=p_owner
   UNION SELECT environment,package_name,successor_fingerprint FROM public.play_token_supersessions WHERE owner_id=p_owner
 ), play_possible_fingerprints AS MATERIALIZED (
   SELECT fingerprint FROM play_keys
   UNION SELECT fingerprint FROM public.play_memberships WHERE user_id=p_owner
 )
 SELECT jsonb_build_object(
  'ambassador',jsonb_build_object(
   'grants_owned',(SELECT count(*) FROM grants_owned),
   'grants_actor_reference',(SELECT count(*) FROM public.ambassador_grants WHERE approved_by=p_owner AND user_id IS DISTINCT FROM p_owner),
   'attributions_linked',(SELECT count(*) FROM attributions_linked),
   'commissions_linked',(SELECT count(*) FROM commissions_linked),
   'commission_adjustments_linked',(SELECT count(*) FROM public.ambassador_commission_adjustments WHERE commission_id IN (SELECT id FROM commissions_linked)),
   'refund_audit_linked',(SELECT count(*) FROM public.ambassador_refund_audit WHERE commission_id IN (SELECT id FROM commissions_linked)),
   'payment_fingerprints_linked',(SELECT count(*) FROM public.ambassador_payment_fingerprints WHERE attribution_id IN (SELECT id FROM attributions_linked)),
   'payouts_owned',(SELECT count(*) FROM payouts_owned),
   'payouts_context_only',(SELECT count(*) FROM payout_context p WHERE p.id NOT IN (SELECT id FROM payouts_owned)),
   'payouts_actor_reference',(SELECT count(*) FROM public.ambassador_payouts p WHERE (approved_by=p_owner OR settled_by=p_owner) AND p.id NOT IN (SELECT id FROM payouts_owned)),
   'payout_items_linked',(SELECT count(*) FROM public.ambassador_payout_items i WHERE i.commission_id IN (SELECT id FROM commissions_linked) OR i.payout_id IN (SELECT id FROM payouts_owned)),
   'clicks_owned',(SELECT count(*) FROM public.ambassador_clicks WHERE ambassador_id IN (SELECT id FROM grants_owned)),
   'referral_tokens_owned',(SELECT count(*) FROM public.ambassador_referral_tokens WHERE ambassador_id IN (SELECT id FROM grants_owned)),
   'audit_linked',(SELECT count(*) FROM public.ambassador_owner_audit WHERE actor_id=p_owner OR ambassador_id IN (SELECT id FROM grants_owned))
  ),
  'apple',jsonb_build_object(
   'owners_direct',(SELECT count(*) FROM hoopcheck_billing.apple_owners WHERE user_id=p_owner),
   'transactions_direct',(SELECT count(*) FROM hoopcheck_billing.apple_transactions WHERE user_id=p_owner),
   'transactions_composite_lineage',(SELECT count(*) FROM hoopcheck_billing.apple_transactions t WHERE t.user_id IS DISTINCT FROM p_owner AND EXISTS (SELECT 1 FROM apple_keys k WHERE k.environment=t.environment AND k.original_transaction_id=t.original_transaction_id)),
   'memberships_direct',(SELECT count(*) FROM public.apple_memberships WHERE user_id=p_owner),
   'memberships_composite_lineage',(SELECT count(*) FROM public.apple_memberships m WHERE m.user_id IS DISTINCT FROM p_owner AND EXISTS (SELECT 1 FROM apple_keys k WHERE k.environment=m.environment AND k.original_transaction_id=m.original_transaction_id)),
   'payment_history_direct',(SELECT count(*) FROM hoopcheck_billing.payment_history WHERE user_id=p_owner),
   'purchase_intents_direct',(SELECT count(*) FROM hoopcheck_billing.purchase_intents WHERE user_id=p_owner),
   'trial_claims_direct',(SELECT count(*) FROM hoopcheck_billing.trial_claims WHERE user_id=p_owner),
   -- Trial claims have no environment key: these are possible matches,
   -- never proof of exact ownership, environment or permission to detach.
   'trial_claims_possible_lineage',(SELECT count(*) FROM hoopcheck_billing.trial_claims c WHERE c.user_id IS DISTINCT FROM p_owner AND EXISTS (SELECT 1 FROM apple_keys k WHERE k.original_transaction_id=c.original_transaction_id))
  ),
  'play',jsonb_build_object(
   'claims_direct',(SELECT count(*) FROM public.play_purchase_claims WHERE owner_id=p_owner),
   'claims_composite_reference',(SELECT count(*) FROM public.play_purchase_claims c WHERE c.owner_id IS DISTINCT FROM p_owner AND EXISTS (SELECT 1 FROM play_keys k WHERE k.environment=c.environment AND k.package_name=c.package_name AND k.fingerprint=c.fingerprint)),
   'intents_direct',(SELECT count(*) FROM public.play_purchase_intents WHERE owner_id=p_owner),
   'fulfillments_direct',(SELECT count(*) FROM public.play_fulfillments WHERE owner_id=p_owner),
   'fulfillments_composite_reference',(SELECT count(*) FROM public.play_fulfillments f WHERE f.owner_id IS DISTINCT FROM p_owner AND EXISTS (SELECT 1 FROM play_keys k WHERE k.environment=f.environment AND k.package_name=f.package_name AND k.fingerprint=f.fingerprint)),
   'replacements_direct',(SELECT count(*) FROM public.play_purchase_replacements WHERE owner_id=p_owner),
   'replacements_reference',(SELECT count(*) FROM public.play_purchase_replacements r WHERE r.owner_id IS DISTINCT FROM p_owner AND (EXISTS (SELECT 1 FROM public.play_purchase_intents i WHERE i.owner_id=p_owner AND i.intent_id=r.intent_id) OR EXISTS (SELECT 1 FROM play_keys k WHERE k.environment=r.environment AND k.package_name=r.package_name AND k.fingerprint IN (r.previous_fingerprint,r.successor_fingerprint)))),
   'supersessions_direct',(SELECT count(*) FROM public.play_token_supersessions WHERE owner_id=p_owner),
   'supersessions_reference',(SELECT count(*) FROM public.play_token_supersessions s WHERE s.owner_id IS DISTINCT FROM p_owner AND EXISTS (SELECT 1 FROM play_keys k WHERE k.environment=s.environment AND k.package_name=s.package_name AND k.fingerprint IN (s.previous_fingerprint,s.successor_fingerprint))),
   'regions_direct',(SELECT count(*) FROM public.play_account_regions WHERE owner_id=p_owner),
   'memberships_direct',(SELECT count(*) FROM public.play_memberships WHERE user_id=p_owner),
   'memberships_possible_fingerprint',(SELECT count(*) FROM public.play_memberships m WHERE m.user_id IS DISTINCT FROM p_owner AND m.fingerprint IN (SELECT fingerprint FROM play_possible_fingerprints)),
   'notifications_possible_fingerprint',(SELECT count(*) FROM public.play_production_notifications n WHERE n.fingerprint IN (SELECT fingerprint FROM play_possible_fingerprints))
  ),
  'stripe',jsonb_build_object(
   'subscriptions_direct',(SELECT count(*) FROM public.subscriptions WHERE user_id=p_owner),
   'trial_claims_direct',(SELECT count(*) FROM public.stripe_trial_claims WHERE user_id=p_owner)
  ),
  -- This bounded declared graph is not a transitive closure of all
  -- provider records. Non-FK payloads and deduplication events require an
  -- authoritative provider/event disposition. Never return or scan their
  -- contents or credential envelopes in this review-only diagnostic.
  'unresolved_authoritative_classes',jsonb_build_array(
   'stripe_subscription_events_payload','stripe_webhook_event_claims',
   'apple_notification_deduplication','ambassador_owner_audit_details',
   'play_provider_lineage_and_notifications','play_claim_credential_envelope'
  ),
  'complete_retention_proof',false,
  'provider_reconciliation_required',true,
  'transitive_or_unkeyed_scope_complete',false
 ) INTO result;
 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT coalesce(public.verify_approved_deletion_account_frozen(p_request,p_owner,p_fence,p_policy),false)
 THEN RAISE EXCEPTION 'Billing indirect inventory lease expired' USING ERRCODE='42501'; END IF;
 RETURN result;
END $inventory$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.billing_indirect_review_inventory(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.billing_indirect_review_inventory(uuid,uuid,uuid,text) TO service_role;
-- No public RPC, registration or worker wiring.
ROLLBACK;
