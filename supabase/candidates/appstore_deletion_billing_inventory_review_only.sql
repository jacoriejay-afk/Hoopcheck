-- Review-only, non-mutating, service-only inventory at the existing billing step.
-- This is deliberately NOT a lawful retention receipt or a provider absence proof.
-- Counts exclude indirect provider/event payload relationships; a zero result is
-- never authorization to delete, cancel a subscription or detach financial data.
BEGIN;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.deletion_billing_inventory(
 p_request uuid,p_owner uuid,p_fence uuid,p_policy text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $inventory$
DECLARE result jsonb;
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
 SELECT jsonb_build_object(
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
COMMIT;
