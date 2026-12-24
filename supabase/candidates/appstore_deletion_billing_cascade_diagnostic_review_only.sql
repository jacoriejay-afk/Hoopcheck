-- REVIEW ONLY: read-only financial cascade diagnostic, never a retention receipt.
-- All money/provider/commission records remain held pending class-by-class
-- legal and provider decisions. No retention period, copy, purge or FK rewrite
-- is introduced. This file always rolls back; do not install as a migration.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
CREATE FUNCTION hoopcheck_deletion_private.billing_cascade_diagnostic(
 p_request uuid,p_owner uuid,p_fence uuid,p_policy text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $diagnostic$
DECLARE
 catalog_matches boolean;
 blockers text[];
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
 ) THEN RAISE EXCEPTION 'Billing cascade diagnostic unavailable' USING ERRCODE='42501'; END IF;

 -- Exact current production catalog observation (Dec 24 2026). All direct
 -- billing-class FKs to Auth and Profile must match; even changing CASCADE to
 -- SET NULL, adding a new edge, or dropping a table holds this diagnostic.
 -- This is a scoped inventory, NOT approval that other indirect dependencies
 -- are absent. Full reviewed schema/retention proof must follow separately.
 WITH expected(source_schema,source_table,constraint_name,target_schema,target_table,definition) AS (
 VALUES
 ('hoopcheck_billing','apple_owners','apple_owners_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('hoopcheck_billing','apple_transactions','apple_transactions_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('hoopcheck_billing','payment_history','payment_history_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'),
 ('hoopcheck_billing','purchase_intents','purchase_intents_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'),
 ('hoopcheck_billing','trial_claims','trial_claims_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('public','ambassador_attributions','ambassador_attributions_referred_user_id_fkey','auth','users','FOREIGN KEY (referred_user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('public','ambassador_grants','ambassador_grants_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('public','apple_memberships','apple_memberships_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'),
 ('public','stripe_trial_claims','stripe_trial_claims_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'),
 ('public','subscriptions','subscriptions_user_id_fkey','public','profiles','FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE')
 ), actual(source_schema,source_table,constraint_name,target_schema,target_table,definition) AS (
 SELECT sn.nspname::text,s.relname::text,c.conname::text,tn.nspname::text,t.relname::text,pg_catalog.pg_get_constraintdef(c.oid)
 FROM pg_catalog.pg_constraint c
 JOIN pg_catalog.pg_class s ON s.oid=c.conrelid
 JOIN pg_catalog.pg_namespace sn ON sn.oid=s.relnamespace
 JOIN pg_catalog.pg_class t ON t.oid=c.confrelid
 JOIN pg_catalog.pg_namespace tn ON tn.oid=t.relnamespace
 WHERE c.contype='f'
 AND ((tn.nspname='public' AND t.relname='profiles') OR (tn.nspname='auth' AND t.relname='users'))
 AND (sn.nspname='hoopcheck_billing' OR s.relname~'^(subscriptions|stripe_|apple_|play_|ambassador_)')
 ), differences AS (
 (SELECT * FROM expected EXCEPT SELECT * FROM actual)
 UNION ALL
 (SELECT * FROM actual EXCEPT SELECT * FROM expected)
 )
 SELECT NOT EXISTS(SELECT FROM differences) INTO catalog_matches;

 IF catalog_matches THEN
  SELECT coalesce(array_agg(class ORDER BY class),ARRAY[]::text[]) INTO blockers FROM (
   SELECT 'apple_payment_history'::text class WHERE EXISTS(SELECT 1 FROM hoopcheck_billing.payment_history WHERE user_id=p_owner)
   UNION ALL SELECT 'apple_purchase_intents' WHERE EXISTS(SELECT 1 FROM hoopcheck_billing.purchase_intents WHERE user_id=p_owner)
   UNION ALL SELECT 'apple_memberships' WHERE EXISTS(SELECT 1 FROM public.apple_memberships WHERE user_id=p_owner)
   UNION ALL SELECT 'stripe_trial_claims' WHERE EXISTS(SELECT 1 FROM public.stripe_trial_claims WHERE user_id=p_owner)
   UNION ALL SELECT 'stripe_subscriptions' WHERE EXISTS(SELECT 1 FROM public.subscriptions WHERE user_id=p_owner)
  ) classes;
 END IF;

 -- Never return an erasure authorization, even on an empty current inventory.
 -- A concurrently arriving provider event and indirect records still need
 -- independent reconciliation, and source dispositions are not approved.
 IF NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT coalesce(public.verify_approved_deletion_account_frozen(p_request,p_owner,p_fence,p_policy),false)
 THEN RAISE EXCEPTION 'Billing cascade diagnostic lease expired' USING ERRCODE='42501'; END IF;
 RETURN pg_catalog.jsonb_build_object('catalog_matches',catalog_matches,
  'blocking_classes',pg_catalog.to_jsonb(blockers),'complete_retention_proof',false,
  'provider_reconciliation_required',true);
END $diagnostic$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.billing_cascade_diagnostic(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.billing_cascade_diagnostic(uuid,uuid,uuid,text) TO service_role;
CREATE FUNCTION public.deletion_billing_cascade_diagnostic(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_deletion_private.billing_cascade_diagnostic(p_request,p_owner,p_fence,p_policy)
$wrapper$;
REVOKE ALL ON FUNCTION public.deletion_billing_cascade_diagnostic(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_billing_cascade_diagnostic(uuid,uuid,uuid,text) TO service_role;
ROLLBACK;

