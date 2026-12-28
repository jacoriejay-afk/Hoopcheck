-- REVIEW ONLY. Prospective explicitly owner-approved isolated synthetic manual Pro fixture.
-- Never claim real admin action, payment, Apple/Stripe/Play transaction or production entitlement.
-- Requires exact companion no-receipt/manual provisioning ledger and armed scheduler fence.
-- No service/public execute, no approval row, no grant at install.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
CREATE FUNCTION hoopcheck_v9_provision_private.manual_catalog_ok()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO pg_catalog,public AS $f$
 SELECT EXISTS(SELECT FROM pg_class c WHERE c.oid=to_regclass('public.subscriptions') AND c.relkind='r' AND c.relowner='postgres'::regrole AND c.relrowsecurity AND NOT c.relforcerowsecurity AND c.relacl::text='{postgres=arwdDxtm/postgres,authenticated=r/postgres,service_role=arwd/postgres}')
 AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid=to_regclass('public.subscriptions') AND NOT tgisinternal)
 AND (SELECT count(*) FROM pg_constraint c WHERE c.conrelid=to_regclass('public.subscriptions') OR c.confrelid=to_regclass('public.subscriptions'))=7
 AND NOT EXISTS(SELECT FROM (VALUES
  ('subscriptions_access_status_check','CHECK (access_status = ANY (ARRAY[''free''::text, ''pro''::text, ''premium''::text]))'),
  ('subscriptions_billing_interval_check','CHECK (billing_interval = ANY (ARRAY[''month''::text, ''6_month''::text, ''year''::text]))'),
  ('subscriptions_pkey','PRIMARY KEY (id)'),
  ('subscriptions_plan_check','CHECK (plan = ANY (ARRAY[''pro''::text, ''premium''::text]))'),
  ('subscriptions_stripe_subscription_id_key','UNIQUE (stripe_subscription_id)'),
  ('subscriptions_user_id_fkey','FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE'),
  ('subscriptions_user_id_key','UNIQUE (user_id)')
 ) v(n,d) WHERE NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid=to_regclass('public.subscriptions') AND c.conname=v.n AND pg_get_constraintdef(c.oid,true)=v.d))
 AND (SELECT count(*) FROM pg_attribute a WHERE a.attrelid=to_regclass('public.subscriptions') AND a.attnum>0 AND NOT a.attisdropped)=13
 AND NOT EXISTS(SELECT FROM (VALUES
  ('id','uuid',true,'gen_random_uuid()','{service_role=r/postgres}'),('user_id','uuid',true,NULL,'{service_role=r/postgres}'),('stripe_customer_id','text',false,NULL,NULL),
  ('stripe_subscription_id','text',false,NULL,'{service_role=r/postgres}'),('stripe_price_id','text',false,NULL,NULL),('plan','text',false,NULL,'{service_role=r/postgres}'),
  ('status','text',true,NULL,'{service_role=r/postgres}'),('current_period_end','timestamp with time zone',false,NULL,'{service_role=r/postgres}'),('cancel_at_period_end','boolean',true,'false','{service_role=r/postgres}'),
  ('created_at','timestamp with time zone',true,'now()',NULL),('updated_at','timestamp with time zone',true,'now()',NULL),('billing_interval','text',true,'''month''::text','{service_role=r/postgres}'),('access_status','text',true,'''free''::text','{service_role=r/postgres}')
 ) v(n,t,nn,d,acl) WHERE NOT EXISTS(SELECT FROM pg_attribute a LEFT JOIN pg_attrdef q ON q.adrelid=a.attrelid AND q.adnum=a.attnum WHERE a.attrelid=to_regclass('public.subscriptions') AND a.attname=v.n AND format_type(a.atttypid,a.atttypmod)=v.t AND a.attnotnull=v.nn AND pg_get_expr(q.adbin,q.adrelid) IS NOT DISTINCT FROM v.d AND a.attacl::text IS NOT DISTINCT FROM v.acl))
 AND (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='subscriptions')=7
 AND NOT EXISTS(SELECT FROM (VALUES ('app_review_direct_delete_hold','DELETE','RESTRICTIVE','f1f7189b6f7d15ee4822cff07f146995'),('app_review_direct_insert_hold','INSERT','RESTRICTIVE','f1f7189b6f7d15ee4822cff07f146995'),('app_review_direct_update_hold','UPDATE','RESTRICTIVE','29f1f0f9bdb3a58151a2d5c1a0aabd75'),('app_review_resource_read','SELECT','RESTRICTIVE','3d156ef2d2d90e33b54b6a7e85e97f98'),('hoopcheck_deletion_freeze','ALL','RESTRICTIVE','85eb96461b5bafa26751b073dc664ebb'),('hoopcheck_opted_in_mfa','ALL','RESTRICTIVE','4467bc05e37b0cca84dd502eb12e01c5'),('subscriptions_own_read','SELECT','PERMISSIVE','6a6b7c2a3a520c44377894171204e8d2')) v(n,c,m,h)
 WHERE NOT EXISTS(SELECT FROM pg_policies p WHERE p.schemaname='public' AND p.tablename='subscriptions' AND p.policyname=v.n AND p.cmd=v.c AND p.permissive=v.m AND p.roles=ARRAY['authenticated'::name] AND md5(coalesce(p.qual,'')||coalesce(p.with_check,''))=v.h))
 AND NOT EXISTS(SELECT FROM (VALUES ('public.membership_sources','179f126272d0c4d06c03317158046f46'),('public.membership_entitlements','aaf7294825bc5a5804ed457e4ad62601'),('public.membership_authorizations','f94ebf11f51dc3960b90eb96ea94bee2')) v(n,h) WHERE NOT EXISTS(SELECT FROM pg_class c WHERE c.oid=to_regclass(v.n) AND c.relkind='v' AND c.relowner='postgres'::regrole AND c.reloptions=ARRAY['security_invoker=true'] AND c.relacl::text='{postgres=arwdDxtm/postgres,authenticated=r/postgres,service_role=r/postgres}' AND md5(pg_get_viewdef(c.oid,true))=v.h))
 AND EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.can_use_unified_hoopfeed()') AND md5(p.prosrc)='3e79ff2a7d973f29e9100135a4216aee' AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
 AND to_regprocedure('public.admin_set_membership(uuid,text)') IS NULL;
$f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.manual_catalog_ok() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_v9_provision_private.manual_fixture_exact(p_id uuid,p_run text,p_revision text,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;a hoopcheck_v9_provision_private.manual_entitlement_approval; s public.subscriptions%ROWTYPE; dsub text; de text; da text; receipt text; t timestamptz:=clock_timestamp();
BEGIN
 IF current_user<>'postgres' OR p_action IS NULL OR p_action NOT IN('grant','revoke') THEN RAISE EXCEPTION 'Synthetic fixture held'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_id FOR UPDATE NOWAIT;
 SELECT * INTO STRICT a FROM hoopcheck_v9_provision_private.manual_entitlement_approval WHERE permit_id=p.id AND owner_id=p.owner_id FOR UPDATE NOWAIT;
 LOCK TABLE public.subscriptions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF p.project_ref<>'oibsppyngtbfaitlxlvl' OR a.label<>'isolated-synthetic-manual-nonpayment' OR hoopcheck_v9_provision_private.manual_catalog_ok() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision)
 OR NOT EXISTS(SELECT FROM auth.users u JOIN public.profiles v ON v.id=u.id WHERE u.id=p.owner_id AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text AND u.raw_app_meta_data->>'hc_v9_fixture_slot'='owner' AND v.profile_visibility='private' AND v.account_type='fan' AND v.is_adult)
 OR EXISTS(SELECT FROM public.admin_roles WHERE user_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=p.observer_id)
 THEN RAISE EXCEPTION 'Exact synthetic fixture preimage held'; END IF;
 IF p_action='grant' THEN
  IF a.state<>'prepared' OR p.run_id IS DISTINCT FROM p_run OR p.revision IS DISTINCT FROM p_revision OR p.state<>'actors' OR p.expires_at<=t OR p.expires_at>t+interval '15 minutes'
   OR hoopcheck_v9_provision_private.dark_controls() IS DISTINCT FROM true
   OR hoopcheck_comment_attachment_private.live(p.owner_id,p.owner_session) IS DISTINCT FROM true
   OR hoopcheck_comment_attachment_private.live(p.observer_id,p.observer_session) IS DISTINCT FROM true
   OR EXISTS(SELECT FROM public.membership_sources WHERE user_id IN(p.owner_id,p.observer_id))
   OR EXISTS(SELECT FROM public.subscriptions WHERE id=a.subscription_id OR user_id IN(p.owner_id,p.observer_id))
   OR EXISTS(SELECT FROM public.apple_memberships WHERE user_id IN(p.owner_id,p.observer_id))
   OR EXISTS(SELECT FROM public.play_memberships WHERE user_id IN(p.owner_id,p.observer_id))
  THEN RAISE EXCEPTION 'Synthetic grant held'; END IF;
  INSERT INTO public.subscriptions(id,user_id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,stripe_customer_id,stripe_subscription_id,stripe_price_id)
  VALUES(a.subscription_id,p.owner_id,'pro','active','pro',p.expires_at,false,'month',NULL,NULL,NULL) RETURNING * INTO s;
  dsub:=encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex');
  SELECT encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex') INTO STRICT de FROM public.membership_entitlements e WHERE e.user_id=p.owner_id AND e.id=a.subscription_id AND e.provider='manual' AND e.plan='pro' AND e.status='active' AND e.access_status='pro' AND e.current_period_end=p.expires_at;
  SELECT encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex') INTO STRICT da FROM public.membership_authorizations e WHERE e.user_id=p.owner_id AND e.id=a.subscription_id AND e.provider='manual' AND e.plan='pro' AND e.status='active' AND e.access_status='pro' AND e.current_period_end=p.expires_at;
  receipt:=encode(sha256(convert_to(jsonb_build_array(a.label,a.approval_sha,p.id,p.run_id,p.revision,p.owner_id,a.subscription_id,t,p.expires_at,dsub,de,da)::text,'UTF8')),'hex');
  UPDATE hoopcheck_v9_provision_private.manual_entitlement_approval SET state='granted',granted_at=t,subscription_sha=dsub,entitlement_sha=de,authorization_sha=da,grant_receipt_sha=receipt WHERE permit_id=p.id AND state='prepared';
  IF NOT FOUND THEN RAISE EXCEPTION 'Grant replay held'; END IF;
  UPDATE hoopcheck_v9_provision_private.permit SET approved_subscription_sha=dsub,approved_entitlement_sha=de,approved_authorization_sha=da,approved_manual_fixture_receipt_sha=receipt WHERE id=p.id AND num_nonnulls(approved_subscription_sha,approved_entitlement_sha,approved_authorization_sha,approved_manual_fixture_receipt_sha)=0;
  IF NOT FOUND THEN RAISE EXCEPTION 'Grant binding held'; END IF;
  RETURN jsonb_build_object('state','granted-synthetic-manual-nonpayment','permit',p.id,'receiptSha',receipt);
 END IF;
 -- Revoke only exact same row even after original permit expiry. Never erase
 -- an actual payment, overwrite changed membership or fabricate admin provenance.
 IF a.state<>'granted' OR a.revoke_run IS DISTINCT FROM p_run OR a.revoke_revision IS DISTINCT FROM p_revision OR p.run_id=p_run OR p.revision IS DISTINCT FROM p_revision OR a.revoke_approval_sha IS NULL OR a.revoke_expires_at<=t OR a.revoke_expires_at>t+interval '15 minutes'
 OR p.state NOT IN('actors','source-armed','source-writing','source-written','provenance-bound','held','sealed')
 OR EXISTS(SELECT FROM public.apple_memberships WHERE user_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM public.play_memberships WHERE user_id IN(p.owner_id,p.observer_id))
 THEN RAISE EXCEPTION 'Synthetic revoke held'; END IF;
 SELECT * INTO STRICT s FROM public.subscriptions WHERE id=a.subscription_id AND user_id=p.owner_id FOR UPDATE NOWAIT;
 IF encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex') IS DISTINCT FROM a.subscription_sha OR s.stripe_customer_id IS NOT NULL OR s.stripe_subscription_id IS NOT NULL OR s.stripe_price_id IS NOT NULL OR s.plan IS DISTINCT FROM 'pro' OR s.status IS DISTINCT FROM 'active' OR s.access_status IS DISTINCT FROM 'pro'
 THEN RAISE EXCEPTION 'Synthetic row changed; independent reconciliation held'; END IF;
 UPDATE public.subscriptions SET plan=NULL,status='inactive',access_status='free',current_period_end=NULL,cancel_at_period_end=false,updated_at=t WHERE id=s.id AND user_id=p.owner_id RETURNING * INTO s;
 dsub:=encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex');
 IF EXISTS(SELECT FROM public.membership_entitlements WHERE user_id=p.owner_id AND plan IN('pro','premium') AND status IN('active','trialing'))
 OR EXISTS(SELECT FROM public.membership_authorizations WHERE user_id=p.owner_id AND plan IN('pro','premium') AND status IN('active','trialing')) THEN RAISE EXCEPTION 'Manual fixture revoke readback held'; END IF;
 receipt:=encode(sha256(convert_to(jsonb_build_array(a.label,a.revoke_approval_sha,a.grant_receipt_sha,p.id,p_run,p_revision,p.owner_id,a.subscription_id,t,dsub)::text,'UTF8')),'hex');
 UPDATE hoopcheck_v9_provision_private.manual_entitlement_approval SET state='revoked',revoked_at=t,revoked_subscription_sha=dsub,revocation_receipt_sha=receipt WHERE permit_id=p.id AND state='granted';
 IF NOT FOUND THEN RAISE EXCEPTION 'Revoke replay held'; END IF;
 RETURN jsonb_build_object('state','revoked-synthetic-manual-nonpayment','permit',p.id,'receiptSha',receipt);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.manual_fixture_exact(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
