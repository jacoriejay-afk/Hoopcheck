-- DISCONNECTED FIXTURE-ONLY, no live install. Exact observed isolated relation,
-- existing ACL/policy and security-invoker view preimages, checked 26 Dec.
-- Production has the identical Play projection column grants already; isolated
-- lacks them. This fixes the invoker UNION permission dependency only. No
-- new Play purchase capability, provider access, tier grant, or broad grant.
-- Real installation additionally requires exact Test project, restricted owner,
-- signed direct-API and service-route denial proofs and F5 retirement review.
BEGIN;
DO $fixture$
DECLARE r record; rel oid;
BEGIN
 IF to_regclass('public.app_review_cohort_disconnected_fixture_marker') IS NULL
 OR to_regclass('hoopcheck_app_review_private.settings') IS NULL
 OR to_regprocedure('public.app_review_is_subject()') IS NULL
 OR to_regprocedure('public.app_review_resource_authorized(text,uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'App Review membership resource overlay is disconnected fixture-only'; END IF;
 FOR r IN SELECT * FROM (VALUES
  ('apple_billing_config',false,'{enabled,environment,singleton}'::text[]),
  ('apple_memberships',false,'{billing_interval,cancel_at_period_end,current_period_end,environment,id,plan,status,user_id,verified_at}'::text[]),
  ('play_billing_config',true,'{}'::text[]),
  ('play_memberships',true,'{}'::text[]),
  ('profiles',false,'{account_type,display_name,id,moderation_status,player_verified,preferred_basketball_side}'::text[]),
  ('subscriptions',false,'{access_status,billing_interval,cancel_at_period_end,created_at,current_period_end,id,plan,status,stripe_customer_id,stripe_price_id,stripe_subscription_id,updated_at,user_id}'::text[])
 ) AS v(name,force_rls,select_columns)
 LOOP
  rel:=to_regclass('public.'||r.name);
  IF rel IS NULL OR NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=rel AND c.relkind='r'
      AND c.relrowsecurity AND c.relforcerowsecurity=r.force_rls)
  OR ARRAY(SELECT a.attname::text FROM pg_attribute a WHERE a.attrelid=rel AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege('authenticated',rel,a.attnum,'SELECT') ORDER BY a.attname) IS DISTINCT FROM r.select_columns
  OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=rel AND a.attnum>0 AND NOT a.attisdropped
     AND (has_column_privilege('anon',rel,a.attnum,'SELECT') OR has_column_privilege('authenticated',rel,a.attnum,'INSERT') OR has_column_privilege('authenticated',rel,a.attnum,'UPDATE')))
  OR has_table_privilege('authenticated',rel,'DELETE')
  THEN RAISE EXCEPTION 'App Review membership ACL/RLS preimage drift: %',r.name; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid='public.membership_sources'::regclass AND c.relkind='v'
   AND c.reloptions=ARRAY['security_invoker=true'] AND md5(pg_get_viewdef(c.oid))='1e7ad8ca5cb944c4281ecd0ac7d132ef')
 OR NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid='public.membership_entitlements'::regclass AND c.relkind='v'
   AND c.reloptions=ARRAY['security_invoker=true'] AND md5(pg_get_viewdef(c.oid))='d42e3ff7ef6ffab8c3eab2e32f3a5716')
 THEN RAISE EXCEPTION 'App Review membership view preimage drift'; END IF;
 IF EXISTS(
  WITH expected(name,policy,command,permissive,roles,qual,check_expr) AS (VALUES
  ('apple_billing_config','apple_config_read','r',true,'{authenticated}','true',NULL),
  ('apple_billing_config','hoopcheck_deletion_freeze','*',false,'{authenticated}','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
  ('apple_billing_config','hoopcheck_opted_in_mfa','*',false,'{authenticated}','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)'),
  ('apple_memberships','apple_memberships_owner_read','r',true,'{authenticated}','(user_id = ( SELECT auth.uid() AS uid))',NULL),
  ('apple_memberships','hoopcheck_deletion_freeze','*',false,'{authenticated}','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
  ('apple_memberships','hoopcheck_opted_in_mfa','*',false,'{authenticated}','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)'),
  ('play_billing_config','hoopcheck_deletion_freeze','*',false,'{authenticated}','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
  ('play_billing_config','play_config_client_read','r',true,'{authenticated}','(( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session) AND ( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied))',NULL),
  ('play_billing_config','play_config_server_read','r',true,'{service_role}','true',NULL),
  ('play_memberships','hoopcheck_deletion_freeze','*',false,'{authenticated}','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
  ('play_memberships','play_memberships_owner_read','r',true,'{authenticated}','((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session) AND ( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied))',NULL),
  ('play_memberships','play_memberships_server_insert','a',true,'{service_role}',NULL,'true'),
  ('play_memberships','play_memberships_server_read','r',true,'{service_role}','true',NULL),
  ('play_memberships','play_memberships_server_update','w',true,'{service_role}','true','true'),
  ('profiles','hoopcheck_deletion_freeze','*',false,'{authenticated}','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
  ('profiles','isolated_feed_entitlement_own_profile','r',true,'{authenticated}','((id = ( SELECT auth.uid() AS uid)) AND ( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session) AND ( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied))',NULL),
  ('profiles','pm_executor_profile_read','r',true,'{hoopcheck_market_executor}','(hoopcheck_player_market.caller_session_ok() AND ((id = hoopcheck_player_market.caller_uid()) OR ((profile_visibility = ''public''::text) AND (account_type = ''player''::text) AND (is_adult IS TRUE) AND (moderation_status = ''normal''::text) AND (NOT hoopcheck_player_market.deletion_blocked(id)))))',NULL),
  ('subscriptions','hoopcheck_deletion_freeze','*',false,'{authenticated}','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
  ('subscriptions','hoopcheck_opted_in_mfa','*',false,'{authenticated}','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)'),
  ('subscriptions','subscriptions_own_read','r',true,'{authenticated}','(user_id = ( SELECT auth.uid() AS uid))',NULL)
  ), actual AS (
   SELECT c.relname::text,p.polname::text,p.polcmd::text,p.polpermissive,
    ARRAY(SELECT rolname::text FROM pg_roles WHERE oid=ANY(p.polroles) ORDER BY rolname)::text,
    pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)
   FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relname::text IN (SELECT name FROM expected)
  )
  SELECT 1 FROM ((SELECT * FROM expected EXCEPT SELECT * FROM actual) UNION ALL
                (SELECT * FROM actual EXCEPT SELECT * FROM expected)) mismatch
 ) THEN RAISE EXCEPTION 'App Review membership policy preimage drift'; END IF;
END $fixture$;

-- Precisely the columns referenced by the installed INVOKER UNION; excludes
-- provider transaction/token/fingerprint identifiers, raw receipt and secrets.
-- Policies already in place for own Play membership and active MFA session
-- still apply. No access to purchase claims, fulfillment, intent or replacement.
GRANT SELECT (billing_interval,cancel_at_period_end,current_period_end,id,plan,status,user_id,verified_at)
 ON public.play_memberships TO authenticated;
GRANT SELECT (enabled,environment,singleton)
 ON public.play_billing_config TO authenticated;

DO $overlays$
DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('profiles','id=(SELECT auth.uid()) AND public.app_review_resource_authorized(''own-profile'',id,id)'),
  ('subscriptions','user_id=(SELECT auth.uid()) AND public.app_review_resource_authorized(''own-membership'',user_id,user_id)'),
  ('apple_memberships','environment=''Sandbox'' AND user_id=(SELECT auth.uid()) AND public.app_review_resource_authorized(''own-membership'',user_id,user_id)'),
  ('play_memberships','user_id=(SELECT auth.uid()) AND public.app_review_resource_authorized(''own-membership'',user_id,user_id)'),
  ('apple_billing_config','singleton IS TRUE AND environment=''Sandbox'' AND public.app_review_resource_authorized(''own-membership'',(SELECT auth.uid()),(SELECT auth.uid()))'),
  ('play_billing_config','singleton IS TRUE AND public.app_review_resource_authorized(''own-membership'',(SELECT auth.uid()),(SELECT auth.uid()))')
 ) AS v(name,read_guard)
 LOOP
  -- Preserve every existing permissive and restrictive policy. Non-Apple
  -- own projection rows remain visible to the eligible reviewer so existing
  -- membership conflict checks cannot be falsely satisfied by hiding them.
  EXECUTE format('CREATE POLICY app_review_resource_read ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (NOT (SELECT public.app_review_is_subject()) OR (%s))',r.name,r.read_guard);
  -- Reviewer cannot use direct table writes for billing or profile setup.
  -- Further profile action is held until its exact signed path is reviewed.
  EXECUTE format('CREATE POLICY app_review_direct_insert_hold ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT (SELECT public.app_review_is_subject()))',r.name);
  EXECUTE format('CREATE POLICY app_review_direct_update_hold ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT (SELECT public.app_review_is_subject())) WITH CHECK (NOT (SELECT public.app_review_is_subject()))',r.name);
  EXECUTE format('CREATE POLICY app_review_direct_delete_hold ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT (SELECT public.app_review_is_subject()))',r.name);
 END LOOP;
END $overlays$;
ROLLBACK;
