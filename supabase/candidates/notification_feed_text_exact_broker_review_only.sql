-- REVIEW ONLY. Terminal ROLLBACK, exact Test project/system. No actor, grant,
-- provider operation, activation, dispatch, deployment, credential or actual permit.
BEGIN;
SET LOCAL statement_timeout='20s';
SET LOCAL lock_timeout='2s';
DO $entry$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR to_regnamespace('hoopcheck_feed_text_qualification_private') IS NOT NULL
 OR to_regprocedure('public.notification_feed_text_qualification_once(uuid,text,text,text,text,jsonb)') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact Test broker project or catalog held'; END IF;
END $entry$;
CREATE SCHEMA hoopcheck_feed_text_qualification_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA hoopcheck_feed_text_qualification_private FROM PUBLIC,anon,authenticated,service_role;

-- Owner alone records actual independent protected approval and writer drain,
-- exact synthetic actor/session markers, source scope digest, real independently
-- verified complimentary Test grant receipts/row hashes, and provider $0 approval.
-- This source creates no row. The membership fixture owner cannot use ordinary
-- zero-financial D5 for these two pro subjects (manual grant history stays intact).
CREATE TABLE hoopcheck_feed_text_qualification_private.permit(
 id uuid PRIMARY KEY, project_ref text NOT NULL CHECK(project_ref='oibsppyngtbfaitlxlvl'),
 run_id text NOT NULL CHECK(run_id ~ '^[1-9][0-9]{0,14}$'), revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{40}$'),
 issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes' AND date_trunc('milliseconds',expires_at)=expires_at),
 approval_sha text NOT NULL CHECK(approval_sha ~ '^[0-9a-f]{64}$'), writer_fence_sha text NOT NULL CHECK(writer_fence_sha ~ '^[0-9a-f]{64}$'), provider_approval_sha text NOT NULL CHECK(provider_approval_sha ~ '^[0-9a-f]{64}$'),membership_approval_sha text NOT NULL CHECK(membership_approval_sha ~ '^[0-9a-f]{64}$'),
 a_owner uuid NOT NULL,a_session uuid NOT NULL,b_owner uuid NOT NULL,b_session uuid NOT NULL,c_owner uuid NOT NULL,c_session uuid NOT NULL,
 a_subscription uuid NOT NULL,b_subscription uuid NOT NULL CHECK(a_subscription<>b_subscription),
 a_subscription_sha text CHECK(a_subscription_sha ~ '^[0-9a-f]{64}$'),b_subscription_sha text CHECK(b_subscription_sha ~ '^[0-9a-f]{64}$'),
 a_grant_receipt_sha text CHECK(a_grant_receipt_sha ~ '^[0-9a-f]{64}$'),b_grant_receipt_sha text CHECK(b_grant_receipt_sha ~ '^[0-9a-f]{64}$'),grant_at timestamptz,
 post_id uuid NOT NULL, check_ids uuid[] NOT NULL CHECK(cardinality(check_ids) BETWEEN 1 AND 2 AND array_position(check_ids,NULL::uuid) IS NULL),
 source_scope_pin text NOT NULL CHECK(source_scope_pin ~ '^[0-9a-f]{32}$'),
 call_limit smallint NOT NULL CHECK(call_limit=2),max_spend_usd smallint NOT NULL CHECK(max_spend_usd=0),
 state text NOT NULL DEFAULT 'prepared' CHECK(state IN('prepared','comment_reserved','comment_sealed','reply_reserved','text_sealed','sealed_qualified','sealed_unqualified')),
 sealed_at timestamptz,
 CHECK(a_owner<>b_owner AND a_owner<>c_owner AND b_owner<>c_owner AND a_session<>b_session AND a_session<>c_session AND b_session<>c_session),
 CHECK((state IN('sealed_qualified','sealed_unqualified'))=(sealed_at IS NOT NULL)),
 CHECK((num_nonnulls(a_subscription_sha,b_subscription_sha,a_grant_receipt_sha,b_grant_receipt_sha,grant_at)=0 AND state IN('prepared','sealed_unqualified')) OR num_nonnulls(a_subscription_sha,b_subscription_sha,a_grant_receipt_sha,b_grant_receipt_sha,grant_at)=5)
);
CREATE UNIQUE INDEX feed_text_one_unfinished ON hoopcheck_feed_text_qualification_private.permit((true)) WHERE state NOT IN('sealed_qualified','sealed_unqualified');
CREATE TABLE hoopcheck_feed_text_qualification_private.phase(
 permit_id uuid NOT NULL REFERENCES hoopcheck_feed_text_qualification_private.permit(id) ON DELETE RESTRICT,
 phase text NOT NULL CHECK(phase IN('comment','reply')),owner_id uuid NOT NULL,recipient_id uuid NOT NULL,session_id uuid NOT NULL,post_id uuid NOT NULL,parent_id uuid,
 text_sha text NOT NULL CHECK(text_sha ~ '^[0-9a-f]{64}$'),provider_request_sha text NOT NULL CHECK(provider_request_sha ~ '^[0-9a-f]{64}$'),
 reserved_at timestamptz NOT NULL,state text NOT NULL CHECK(state IN('reserved','sealed')),
 claim_id uuid UNIQUE,comment_id uuid UNIQUE,notice_id uuid UNIQUE,
 provider_receipt_sha text UNIQUE CHECK(provider_receipt_sha ~ '^[0-9a-f]{64}$'),provider_response_sha text CHECK(provider_response_sha ~ '^[0-9a-f]{64}$'),route_response_sha text CHECK(route_response_sha ~ '^[0-9a-f]{64}$'),sealed_at timestamptz,
 PRIMARY KEY(permit_id,phase), CHECK(owner_id<>recipient_id AND (phase='comment')=(parent_id IS NULL)),
 CHECK((state='reserved' AND num_nonnulls(claim_id,comment_id,notice_id,provider_receipt_sha,provider_response_sha,route_response_sha,sealed_at)=0)
 OR (state='sealed' AND num_nonnulls(claim_id,comment_id,notice_id,provider_receipt_sha,provider_response_sha,route_response_sha,sealed_at)=7))
);
CREATE TABLE hoopcheck_feed_text_qualification_private.cleanup_approval(
 permit_id uuid PRIMARY KEY REFERENCES hoopcheck_feed_text_qualification_private.permit(id) ON DELETE RESTRICT,
 run_id text NOT NULL CHECK(run_id ~ '^[1-9][0-9]{0,14}$'),revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{40}$'),approval_sha text NOT NULL CHECK(approval_sha ~ '^[0-9a-f]{64}$'),
 membership_revoke_approval_sha text NOT NULL CHECK(membership_revoke_approval_sha ~ '^[0-9a-f]{64}$'),
 a_revoked_subscription_sha text CHECK(a_revoked_subscription_sha ~ '^[0-9a-f]{64}$'),b_revoked_subscription_sha text CHECK(b_revoked_subscription_sha ~ '^[0-9a-f]{64}$'),
 revoke_evidence_sha text CHECK(revoke_evidence_sha ~ '^[0-9a-f]{64}$'),membership_revoked_at timestamptz,expires_at timestamptz NOT NULL,finished_at timestamptz,
 CHECK(num_nonnulls(a_revoked_subscription_sha,b_revoked_subscription_sha,revoke_evidence_sha,membership_revoked_at) IN(0,4))
);
ALTER TABLE hoopcheck_feed_text_qualification_private.permit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_feed_text_qualification_private.phase ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_feed_text_qualification_private.cleanup_approval ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_feed_text_qualification_private FROM PUBLIC,anon,authenticated,service_role;

-- Catalog policy deparsing pins were captured with public visible; use
-- pg_catalog first, public second only in these private INVOKER readers. The
-- public SECURITY DEFINER and substantive writer retain empty search_path.
CREATE FUNCTION hoopcheck_feed_text_qualification_private.catalog_ok()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO pg_catalog,public AS $f$
 SELECT NOT EXISTS(SELECT FROM (VALUES
  ('public.hoopfeed_check_alert_consent(boolean)','f6d66649cd7ec6d5f3691b581173ab9c',true,false),
  ('public.hoopfeed_comment_alert_consent(text,boolean)','6630556d7ab8e0d8adc144de7a4d055c',true,false),
  ('public.hoopfeed_begin_text_comment_moderation(uuid,uuid,text)','76fa637248d1b71e39d4318d6d2cd743',true,false),
  ('public.hoopfeed_record_text_comment_clean(uuid,uuid,text,text)','23cef8c50a620e3a9a6c4702e22b2042',false,true),
  ('public.hoopfeed_publish_text_comment_receipt(uuid,text)','09799ff27a321eb4da9da2baffd66828',true,false)
 ) v(s,h,a,r) WHERE to_regprocedure(v.s) IS NULL OR md5(pg_get_functiondef(to_regprocedure(v.s))) IS DISTINCT FROM v.h
 OR has_function_privilege('anon',to_regprocedure(v.s),'EXECUTE')
 OR has_function_privilege('authenticated',to_regprocedure(v.s),'EXECUTE') IS DISTINCT FROM v.a
 OR has_function_privilege('service_role',to_regprocedure(v.s),'EXECUTE') IS DISTINCT FROM v.r)
 AND NOT EXISTS(SELECT FROM (VALUES
  ('hoopfeed_check_alert_private.subject_member(uuid)','11a27c7ed9b9daeb9fe3ba4795733b47'),
  ('hoopfeed_check_alert_private.subject_post(uuid,uuid)','053c10008a6c0e4004cd2d2850d5170c'),
  ('hoopfeed_check_alert_private.recipient_consent(uuid)','c24adf0a65ed138db527544d226f5cc5'),
  ('hoopfeed_comment_alert_private.consented(uuid,text)','3d69924630eb195e2ad7b2e40a09bd07'),
  ('hoopfeed_check_alert_private.enqueue()','208494708bd94cc8317dd6e52660a3c7'),
  ('hoopfeed_comment_alert_private.enqueue()','bc6ed9842882b5651dec8bd34916444f'),
  ('hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)','5e5e95652899894f90993be5c987e951'),
  ('hoopcheck_deletion_private.retire_notification_activity(uuid,uuid,uuid,text)','f2af0e0504528c03ffcbadcfac36a522'),
  ('hoopcheck_deletion_private.notification_activity_absent(uuid)','bd121903eab0562ddde5afee9c71781b'),
  ('hoopcheck_export_private.notification_activity_owned(uuid)','18734cea0b06a24bc13d1100ce1f7229'),
  ('hoopcheck_export_private.work_one()','241eef36437969b539c836596778cd41'),
  ('hoopcheck_export_private.work_one_comment_v9()','4313c5af8fb718f885cf642fb086b6d8')
 ) v(s,h) WHERE to_regprocedure(v.s) IS NULL OR md5(pg_get_functiondef(to_regprocedure(v.s))) IS DISTINCT FROM v.h)
$f$;
CREATE FUNCTION hoopcheck_feed_text_qualification_private.dark_other()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT (SELECT system_identifier::text FROM pg_control_system())='7720368535670470033'
 AND EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_follow_alert_private.config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 AND EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 AND EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled)
$f$;
CREATE FUNCTION hoopcheck_feed_text_qualification_private.flags(p_enabled boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled IS NOT DISTINCT FROM p_enabled)
 AND EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND comment_enabled IS NOT DISTINCT FROM p_enabled AND reply_enabled IS NOT DISTINCT FROM p_enabled)
 AND EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled IS NOT DISTINCT FROM p_enabled)
$f$;
CREATE FUNCTION hoopcheck_feed_text_qualification_private.original_scope(p_table text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO pg_catalog,public AS $f$
 SELECT p_table IN('notifications','feed_post_checks')
 AND EXISTS(SELECT FROM pg_class WHERE oid=to_regclass('public.'||p_table) AND relrowsecurity AND NOT relforcerowsecurity AND relowner='postgres'::regrole AND relacl::text='{postgres=arwdDxtm/postgres}')
 AND NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid=to_regclass('public.'||p_table) AND attnum>0 AND NOT attisdropped AND attacl IS NOT NULL)
 AND (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename=p_table)=CASE p_table WHEN 'notifications' THEN '81718dade82a51d3d4f7e740919444f9' WHEN 'feed_post_checks' THEN '673c0a0dd7522519629d347840b96c95' END
$f$;
CREATE FUNCTION hoopcheck_feed_text_qualification_private.source_scope_ok(p_pin text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO pg_catalog,public AS $f$
 SELECT EXISTS(SELECT FROM pg_class WHERE oid='public.feed_post_checks'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND relowner='postgres'::regrole AND relacl::text='{postgres=arwdDxtm/postgres,authenticated=d/postgres}')
 AND (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='feed_post_checks')=p_pin
 AND (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='feed_post_checks' AND policyname<>'feed_d5_check_scope')='673c0a0dd7522519629d347840b96c95'
 AND EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='feed_post_checks' AND policyname='feed_d5_check_scope' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name])
 AND NOT has_table_privilege('authenticated','public.feed_post_checks','SELECT,INSERT,UPDATE')
 AND has_table_privilege('authenticated','public.feed_post_checks','DELETE')
 AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.feed_post_checks'::regclass AND a.attnum>0 AND NOT a.attisdropped AND (
  has_column_privilege('authenticated',a.attrelid,a.attnum,'SELECT') IS DISTINCT FROM (a.attname=ANY(ARRAY['id','post_id','user_id','created_at'])) OR
  has_column_privilege('authenticated',a.attrelid,a.attnum,'INSERT') IS DISTINCT FROM (a.attname=ANY(ARRAY['id','post_id','user_id'])) OR has_column_privilege('authenticated',a.attrelid,a.attnum,'UPDATE')
  OR EXISTS(SELECT FROM aclexplode(a.attacl) x WHERE x.grantee NOT IN ('postgres'::regrole,'authenticated'::regrole) OR x.is_grantable AND x.grantee<>'postgres'::regrole)))
$f$;
DO $catalog$ BEGIN
 IF NOT coalesce(hoopcheck_feed_text_qualification_private.catalog_ok(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.dark_other(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.flags(false),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.original_scope('notifications'),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.original_scope('feed_post_checks'),false)
 THEN RAISE EXCEPTION 'Exact original dark Feed catalog held'; END IF;
END $catalog$;

-- Successor to reviewed V9 manual_catalog_ok, which now correctly returns
-- false because the new deletion_financial_subject_guard is installed.
-- Exact same relation/columns/FKs/RLS/views/member-RPC plus the one enabled
-- financial writer trigger and its real owner/body/ACL are pinned together.
-- Never disable or bypass that trigger.
CREATE FUNCTION hoopcheck_feed_text_qualification_private.manual_catalog_current()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO pg_catalog,public AS $f$
 SELECT md5((jsonb_build_object(
 'relation',(SELECT jsonb_build_object('owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force',c.relforcerowsecurity,'acl',c.relacl::text) FROM pg_class c WHERE c.oid='public.subscriptions'::regclass),
 'triggers',(SELECT jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid),md5(pg_get_functiondef(t.tgfoid)),pg_get_userbyid(p.proowner),p.prosecdef,p.proacl::text,p.proconfig) ORDER BY t.tgname) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE t.tgrelid='public.subscriptions'::regclass AND NOT t.tgisinternal),
 'constraints',(SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(c.oid,true)) ORDER BY conname) FROM pg_constraint c WHERE c.conrelid='public.subscriptions'::regclass OR c.confrelid='public.subscriptions'::regclass),
 'columns',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attacl::text) ORDER BY a.attnum) FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='public.subscriptions'::regclass AND a.attnum>0 AND NOT a.attisdropped),
 'policies',(SELECT jsonb_agg(jsonb_build_array(policyname,cmd,permissive,roles,md5(coalesce(qual,'')||coalesce(with_check,''))) ORDER BY policyname) FROM pg_policies WHERE schemaname='public' AND tablename='subscriptions'),
 'views',(SELECT jsonb_agg(jsonb_build_array(c.relname,pg_get_userbyid(c.relowner),c.relkind,c.relacl::text,c.reloptions,md5(pg_get_viewdef(c.oid,true))) ORDER BY c.relname) FROM pg_class c WHERE c.oid IN('public.membership_sources'::regclass,'public.membership_entitlements'::regclass,'public.membership_authorizations'::regclass)),
 'member_rpc',(SELECT jsonb_build_array(md5(p.prosrc),pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig,p.proacl::text) FROM pg_proc p WHERE p.oid='public.can_use_unified_hoopfeed()'::regprocedure),
 'admin_fn',to_regprocedure('public.admin_set_membership(uuid,text)') IS NOT NULL
 ))::text)='3aacca8473b38cb22a0bcf3a448a6b06'
 AND (SELECT count(*) FROM pg_trigger WHERE tgrelid='public.subscriptions'::regclass AND NOT tgisinternal)=1
 AND EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='public.subscriptions'::regclass AND t.tgname='deletion_financial_subject_guard' AND t.tgenabled='O' AND t.tgfoid='hoopcheck_deletion_private.financial_writer_subject_guard()'::regprocedure AND md5(pg_get_functiondef(t.tgfoid))='1d72e7535d208f4c60c07a03fe95c3ad')
$f$;

CREATE FUNCTION hoopcheck_feed_text_qualification_private.actor_fixture_ok(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_feed_text_qualification_private.permit q WHERE q.id=p_id
 AND NOT EXISTS(SELECT FROM (VALUES(q.a_owner,q.a_session,'A'),(q.b_owner,q.b_session,'B'),(q.c_owner,q.c_session,'C')) v(o,sid,slot)
 WHERE NOT EXISTS(SELECT FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id AND s.id=v.sid JOIN public.profiles p ON p.id=u.id
 WHERE u.id=v.o AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND u.email='hc-notification-'||q.id::text||'-'||lower(v.slot)||'@example.invalid' AND u.email_confirmed_at IS NOT NULL
 AND u.raw_app_meta_data->>'hc_notification_fixture_permit'=q.id::text AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=v.slot AND p.is_adult IS TRUE AND p.moderation_status='normal')
 OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=v.o AND s.id<>v.sid) OR EXISTS(SELECT FROM public.admin_roles r WHERE r.user_id=v.o) OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=v.o))
 AND NOT EXISTS(SELECT FROM auth.sessions s WHERE (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND NOT EXISTS(SELECT FROM (VALUES(q.a_owner,q.a_session),(q.b_owner,q.b_session),(q.c_owner,q.c_session)) v(o,sid) WHERE s.user_id=v.o AND s.id=v.sid)))
$f$;

-- Postgres-only exact synthetic A/B complimentary nonpayment grant.
-- Reuse the existing reviewed V9 manual row values and full-row digest receipt
-- semantics, but not its permit/actor or permissions. No general grant role.
-- Owner must independently establish fresh protected A/B/C actors, real AAL2,
-- owner approval and exact run/expiry, and external exclusive Test writer drain.
CREATE FUNCTION hoopcheck_feed_text_qualification_private.grant_exact_memberships(p_id uuid,p_run text,p_revision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET "TimeZone"='UTC' AS $f$
DECLARE q hoopcheck_feed_text_qualification_private.permit%ROWTYPE; v record; s public.subscriptions%ROWTYPE;
 dsub text; de text; da text; receipt text; a_hash text;b_hash text;a_receipt text;b_receipt text; t timestamptz:=clock_timestamp();
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'Exact nonpayment fixture owner held'; END IF;
 SELECT * INTO STRICT q FROM hoopcheck_feed_text_qualification_private.permit WHERE id=p_id AND run_id=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 FOR v IN SELECT o FROM unnest(ARRAY[q.a_owner,q.b_owner]) x(o) ORDER BY o LOOP
  IF NOT pg_try_advisory_xact_lock(hashtextextended(v.o::text,17001)) THEN RAISE EXCEPTION 'Existing deletion writer subject fence held'; END IF;
 END LOOP;
 LOCK TABLE auth.users,auth.sessions,public.profiles,public.apple_memberships,public.play_memberships,hoopcheck_deletion_private.worker_state IN SHARE MODE NOWAIT;
 LOCK TABLE public.subscriptions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF q.state<>'prepared' OR q.expires_at<=t OR q.issued_at>t OR num_nonnulls(q.a_subscription_sha,q.b_subscription_sha,q.a_grant_receipt_sha,q.b_grant_receipt_sha,q.grant_at)<>0
 OR EXISTS(SELECT FROM hoopcheck_feed_text_qualification_private.phase WHERE permit_id=q.id)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.catalog_ok(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.manual_catalog_current(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.dark_other(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.flags(false),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.original_scope('notifications'),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.original_scope('feed_post_checks'),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.actor_fixture_ok(q.id),false)
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id IN(q.a_owner,q.b_owner,q.c_owner) AND status IN('pending','processing','failed'))
 OR EXISTS(SELECT FROM public.subscriptions WHERE id IN(q.a_subscription,q.b_subscription) OR user_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM public.membership_sources WHERE user_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM public.apple_memberships WHERE user_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM public.play_memberships WHERE user_id IN(q.a_owner,q.b_owner,q.c_owner))
 THEN RAISE EXCEPTION 'Exact fresh synthetic manual fixture held'; END IF;
 FOR v IN SELECT * FROM (VALUES(q.a_owner,q.a_subscription,'A'),(q.b_owner,q.b_subscription,'B')) x(owner_id,subscription_id,slot) ORDER BY owner_id LOOP
  -- Nonpayment, synthetic authorization only; existing financial association
  -- trigger runs naturally. No provider call or Stripe customer/price/sub ID.
  INSERT INTO public.subscriptions(id,user_id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,stripe_customer_id,stripe_subscription_id,stripe_price_id)
  VALUES(v.subscription_id,v.owner_id,'pro','active','pro',q.expires_at,false,'month',NULL,NULL,NULL) RETURNING * INTO s;
  dsub:=encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex');
  SELECT encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex') INTO STRICT de FROM public.membership_entitlements e
  WHERE e.user_id=v.owner_id AND e.id=v.subscription_id AND e.provider='manual' AND e.plan='pro' AND e.status='active' AND e.access_status='pro' AND e.current_period_end=q.expires_at;
  SELECT encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex') INTO STRICT da FROM public.membership_authorizations e
  WHERE e.user_id=v.owner_id AND e.id=v.subscription_id AND e.provider='manual' AND e.plan='pro' AND e.status='active' AND e.access_status='pro' AND e.current_period_end=q.expires_at;
  receipt:=encode(sha256(convert_to(jsonb_build_array('isolated-feed-synthetic-manual-nonpayment',q.membership_approval_sha,q.id,q.run_id,q.revision,v.slot,v.owner_id,v.subscription_id,t,q.expires_at,dsub,de,da)::text,'UTF8')),'hex');
  IF v.slot='A' THEN a_hash:=dsub;a_receipt:=receipt; ELSE b_hash:=dsub;b_receipt:=receipt; END IF;
 END LOOP;
 IF num_nonnulls(a_hash,b_hash,a_receipt,b_receipt)<>4 OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=q.c_owner) THEN RAISE EXCEPTION 'Exact two-member grant readback held'; END IF;
 UPDATE hoopcheck_feed_text_qualification_private.permit SET a_subscription_sha=a_hash,b_subscription_sha=b_hash,a_grant_receipt_sha=a_receipt,b_grant_receipt_sha=b_receipt,grant_at=t
 WHERE id=q.id AND state='prepared' AND grant_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Synthetic grant replay held'; END IF;
 RETURN jsonb_build_object('state','granted-two-synthetic-manual-nonpayment','permit',q.id,'aReceiptSha',a_receipt,'bReceiptSha',b_receipt);
END $f$;

-- Separate owner-private revocation with a fresh cleanup approval, exact same
-- row digests, and genuine inactive/free readbacks. NO DELETE; preserve actual
-- subscriptions and receipt history (therefore not zero-financial D5 subjects).
CREATE FUNCTION hoopcheck_feed_text_qualification_private.revoke_exact_memberships(p_id uuid,p_run text,p_revision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET "TimeZone"='UTC' AS $f$
DECLARE q hoopcheck_feed_text_qualification_private.permit%ROWTYPE; a hoopcheck_feed_text_qualification_private.cleanup_approval%ROWTYPE; v record;s public.subscriptions%ROWTYPE;
 dsub text;a_hash text;b_hash text;receipt text;t timestamptz:=clock_timestamp();
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'Exact nonpayment revoke owner held'; END IF;
 SELECT * INTO STRICT q FROM hoopcheck_feed_text_qualification_private.permit WHERE id=p_id FOR UPDATE NOWAIT;
 SELECT * INTO STRICT a FROM hoopcheck_feed_text_qualification_private.cleanup_approval WHERE permit_id=p_id AND run_id=p_run AND revision=p_revision AND finished_at IS NULL FOR UPDATE NOWAIT;
 FOR v IN SELECT o FROM unnest(ARRAY[q.a_owner,q.b_owner]) x(o) ORDER BY o LOOP
  IF NOT pg_try_advisory_xact_lock(hashtextextended(v.o::text,17001)) THEN RAISE EXCEPTION 'Existing deletion writer subject fence held'; END IF;
 END LOOP;
 LOCK TABLE auth.users,public.apple_memberships,public.play_memberships,hoopcheck_deletion_private.worker_state IN SHARE MODE NOWAIT;
 LOCK TABLE public.subscriptions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF q.state IN('sealed_qualified','sealed_unqualified') OR q.grant_at IS NULL OR a.run_id=q.run_id OR a.expires_at<=t OR a.expires_at>t+interval '15 minutes' OR a.membership_revoked_at IS NOT NULL
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.manual_catalog_current(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.dark_other(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.flags(false),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.original_scope('notifications'),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.original_scope('feed_post_checks'),false)
 OR EXISTS(SELECT FROM (VALUES(q.a_owner,'A'),(q.b_owner,'B')) v(o,slot) WHERE NOT EXISTS(SELECT FROM auth.users u WHERE u.id=v.o AND u.email='hc-notification-'||q.id::text||'-'||lower(v.slot)||'@example.invalid' AND u.raw_app_meta_data->>'hc_notification_fixture_permit'=q.id::text AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=v.slot))
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id IN(q.a_owner,q.b_owner) AND status IN('pending','processing','failed'))
 OR EXISTS(SELECT FROM public.apple_memberships WHERE user_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM public.play_memberships WHERE user_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM public.membership_sources m WHERE m.user_id IN(q.a_owner,q.b_owner,q.c_owner) AND NOT ((m.user_id=q.a_owner AND m.id=q.a_subscription AND m.provider='manual') OR (m.user_id=q.b_owner AND m.id=q.b_subscription AND m.provider='manual')))
 THEN RAISE EXCEPTION 'Exact synthetic revoke preimage held'; END IF;
 FOR v IN SELECT * FROM (VALUES(q.a_owner,q.a_subscription,q.a_subscription_sha,'A'),(q.b_owner,q.b_subscription,q.b_subscription_sha,'B')) x(owner_id,subscription_id,row_sha,slot) ORDER BY owner_id LOOP
  SELECT * INTO STRICT s FROM public.subscriptions WHERE id=v.subscription_id AND user_id=v.owner_id FOR UPDATE NOWAIT;
  IF encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex') IS DISTINCT FROM v.row_sha
  OR s.stripe_customer_id IS NOT NULL OR s.stripe_subscription_id IS NOT NULL OR s.stripe_price_id IS NOT NULL OR s.plan IS DISTINCT FROM 'pro' OR s.status IS DISTINCT FROM 'active' OR s.access_status IS DISTINCT FROM 'pro' OR s.current_period_end IS DISTINCT FROM q.expires_at
  THEN RAISE EXCEPTION 'Changed membership history needs independent reconciliation'; END IF;
  UPDATE public.subscriptions SET plan=NULL,status='inactive',access_status='free',current_period_end=NULL,cancel_at_period_end=false,updated_at=t WHERE id=s.id AND user_id=v.owner_id RETURNING * INTO s;
  dsub:=encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex');
  IF EXISTS(SELECT FROM public.membership_entitlements WHERE user_id=v.owner_id AND plan IN('pro','premium') AND status IN('active','trialing'))
  OR EXISTS(SELECT FROM public.membership_authorizations WHERE user_id=v.owner_id AND plan IN('pro','premium') AND status IN('active','trialing'))
  THEN RAISE EXCEPTION 'Manual fixture revoke readback held'; END IF;
  IF v.slot='A' THEN a_hash:=dsub; ELSE b_hash:=dsub; END IF;
 END LOOP;
 IF num_nonnulls(a_hash,b_hash)<>2 THEN RAISE EXCEPTION 'Two-member revoke proof held'; END IF;
 receipt:=encode(sha256(convert_to(jsonb_build_array('isolated-feed-synthetic-manual-nonpayment-revoke',a.membership_revoke_approval_sha,q.a_grant_receipt_sha,q.b_grant_receipt_sha,q.id,a.run_id,a.revision,q.a_subscription,q.b_subscription,t,a_hash,b_hash)::text,'UTF8')),'hex');
 UPDATE hoopcheck_feed_text_qualification_private.cleanup_approval SET a_revoked_subscription_sha=a_hash,b_revoked_subscription_sha=b_hash,revoke_evidence_sha=receipt,membership_revoked_at=t
 WHERE permit_id=q.id AND membership_revoked_at IS NULL AND finished_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Synthetic revoke replay held'; END IF;
 RETURN jsonb_build_object('state','revoked-two-synthetic-manual-nonpayment','permit',q.id,'receiptSha',receipt);
END $f$;

CREATE FUNCTION hoopcheck_feed_text_qualification_private.live_fixture(p_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE q hoopcheck_feed_text_qualification_private.permit%ROWTYPE;
BEGIN
 SELECT * INTO STRICT q FROM hoopcheck_feed_text_qualification_private.permit WHERE id=p_id;
 -- Transaction-local locks, not an external lease across signed HTTP. Separate
 -- independent protected writer drain and owner evidence remain mandatory.
 LOCK TABLE auth.users,auth.sessions,public.profiles,public.subscriptions,public.apple_memberships,public.play_memberships,public.feed_posts,public.feed_post_comments,public.feed_post_checks,
 hoopfeed_check_alert_private.config,hoopfeed_check_alert_private.consent,hoopfeed_check_alert_private.source,
 hoopfeed_comment_alert_private.config,hoopfeed_comment_alert_private.consent,hoopfeed_comment_alert_private.source,
 hoopfeed_text_receipt_private.policy,hoopfeed_text_receipt_private.claim,public.notifications,
 hoopcheck_push_private.config,hoopcheck_push_private.group_config,hoopcheck_private_group.notification_config,hoopcheck_push_private.dm2_config,hoop_dm_private.notice_config,hoopcheck_follow_alert_private.config,
 hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,hoopcheck_app_review_private.settings,
 hoopcheck_export_private.policy,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy
 IN SHARE MODE NOWAIT;
 IF q.expires_at<=clock_timestamp() OR q.issued_at>clock_timestamp() OR q.project_ref<>'oibsppyngtbfaitlxlvl' OR q.state IN('sealed_qualified','sealed_unqualified') OR num_nonnulls(q.a_subscription_sha,q.b_subscription_sha,q.a_grant_receipt_sha,q.b_grant_receipt_sha,q.grant_at)<>5
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.catalog_ok(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.manual_catalog_current(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.dark_other(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.flags(true),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.original_scope('notifications'),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.source_scope_ok(q.source_scope_pin),false)
 OR (SELECT count(DISTINCT val) FROM unnest(q.check_ids) AS x(val))<>cardinality(q.check_ids)
 OR EXISTS(SELECT FROM (VALUES(q.a_owner,q.a_session,'A'),(q.b_owner,q.b_session,'B'),(q.c_owner,q.c_session,'C')) v(o,sid,slot)
 WHERE NOT EXISTS(SELECT FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id AND s.id=v.sid JOIN public.profiles p ON p.id=u.id
 WHERE u.id=v.o AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND u.email='hc-notification-'||q.id::text||'-'||lower(v.slot)||'@example.invalid' AND u.email_confirmed_at IS NOT NULL
 AND u.raw_app_meta_data->>'hc_notification_fixture_permit'=q.id::text AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=v.slot AND p.is_adult IS TRUE AND p.moderation_status='normal')
 OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=v.o AND s.id<>v.sid)
 OR EXISTS(SELECT FROM public.admin_roles r WHERE r.user_id=v.o)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=v.o))
 OR EXISTS(SELECT FROM auth.sessions s WHERE (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND NOT EXISTS(SELECT FROM (VALUES(q.a_owner,q.a_session),(q.b_owner,q.b_session),(q.c_owner,q.c_session)) v(o,sid) WHERE s.user_id=v.o AND s.id=v.sid))
 OR EXISTS(SELECT FROM (VALUES(q.a_owner,q.a_subscription,q.a_subscription_sha),(q.b_owner,q.b_subscription,q.b_subscription_sha)) v(o,sid,row_sha)
 WHERE NOT EXISTS(SELECT FROM public.subscriptions s WHERE s.id=v.sid AND s.user_id=v.o AND s.plan='pro' AND s.status='active' AND s.access_status='pro' AND s.current_period_end=q.expires_at AND s.stripe_customer_id IS NULL AND s.stripe_subscription_id IS NULL AND s.stripe_price_id IS NULL AND encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex')=v.row_sha)
 OR NOT EXISTS(SELECT FROM public.membership_authorizations m WHERE m.user_id=v.o AND m.id=v.sid AND m.provider='manual' AND m.plan='pro' AND m.status='active' AND m.access_status='pro' AND m.current_period_end=q.expires_at)
 OR NOT EXISTS(SELECT FROM public.membership_entitlements m WHERE m.user_id=v.o AND m.id=v.sid AND m.provider='manual' AND m.plan='pro' AND m.status='active' AND m.access_status='pro' AND m.current_period_end=q.expires_at))
 OR EXISTS(SELECT FROM public.membership_sources m WHERE m.user_id IN(q.a_owner,q.b_owner,q.c_owner) AND NOT ((m.user_id=q.a_owner AND m.id=q.a_subscription AND m.provider='manual') OR (m.user_id=q.b_owner AND m.id=q.b_subscription AND m.provider='manual')))
 OR NOT coalesce(hoopfeed_check_alert_private.subject_member(q.a_owner),false) OR NOT coalesce(hoopfeed_check_alert_private.subject_member(q.b_owner),false)
 OR NOT coalesce(hoopfeed_check_alert_private.subject_post(q.a_owner,q.post_id),false) OR NOT coalesce(hoopfeed_check_alert_private.subject_post(q.b_owner,q.post_id),false)
 OR NOT EXISTS(SELECT FROM public.feed_posts p WHERE p.id=q.post_id AND p.author_id=q.b_owner AND p.post_kind='discussion' AND p.status='approved' AND p.video_url IS NULL AND p.shared_post_id IS NULL AND (p.expires_at IS NULL OR p.expires_at>now()))
 OR NOT coalesce(hoopfeed_check_alert_private.recipient_consent(q.b_owner),false)
 OR NOT coalesce(hoopfeed_comment_alert_private.consented(q.b_owner,'comment'),false) OR NOT coalesce(hoopfeed_comment_alert_private.consented(q.a_owner,'reply'),false)
 OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.source s JOIN public.notifications n ON n.id=s.notice_id
 WHERE s.check_id=ANY(q.check_ids) AND s.actor_id=q.a_owner AND s.recipient_id=q.b_owner AND s.post_id=q.post_id AND n.user_id=q.b_owner AND n.target_type='feed_post' AND n.target_id=q.post_id AND n.notification_type='feed_post_check')
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source WHERE NOT(check_id=ANY(q.check_ids) AND actor_id=q.a_owner AND recipient_id=q.b_owner AND post_id=q.post_id))
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source WHERE post_id<>q.post_id OR actor_id NOT IN(q.a_owner,q.b_owner) OR recipient_id NOT IN(q.a_owner,q.b_owner))
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.consent WHERE owner_id NOT IN(q.a_owner,q.b_owner)) OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.consent WHERE owner_id NOT IN(q.a_owner,q.b_owner))
 OR EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim WHERE owner_id NOT IN(q.a_owner,q.b_owner) OR post_id<>q.post_id)
 OR EXISTS(SELECT FROM public.notifications n WHERE NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.source s WHERE s.notice_id=n.id) AND NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.source s WHERE s.notice_id=n.id))
 THEN RETURN false; END IF;
 RETURN true;
END $f$;

CREATE FUNCTION public.notification_feed_text_qualification_once(p_permit uuid,p_run text,p_revision text,p_phase text,p_action text,p_args jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' SET "TimeZone"='UTC' AS $f$
DECLARE q hoopcheck_feed_text_qualification_private.permit%ROWTYPE; v hoopcheck_feed_text_qualification_private.phase%ROWTYPE; prior hoopcheck_feed_text_qualification_private.phase%ROWTYPE;
 actor uuid; recipient uuid; sess uuid; parent uuid; exp text; wanted_text text; wanted_request text; expected jsonb;
 claim_value uuid; comment_value uuid; notice_value uuid; provider_receipt text; provider_response text; route_response text; t timestamptz:=clock_timestamp();
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_permit IS NULL
 OR p_run IS NULL OR p_run !~ '^[1-9][0-9]{0,14}$' OR p_revision IS NULL OR p_revision !~ '^[0-9a-f]{40}$'
 OR p_phase IS NULL OR p_phase NOT IN('comment','reply') OR p_action IS NULL OR p_action NOT IN('reserve_source','seal_source') OR jsonb_typeof(p_args) IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'Exact Feed qualification held'; END IF;
 SELECT * INTO STRICT q FROM hoopcheck_feed_text_qualification_private.permit WHERE id=p_permit AND project_ref='oibsppyngtbfaitlxlvl' AND run_id=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 IF q.expires_at<=t OR q.issued_at>t OR q.call_limit<>2 OR q.max_spend_usd<>0 OR NOT coalesce(hoopcheck_feed_text_qualification_private.live_fixture(q.id),false)
 THEN RAISE EXCEPTION 'Exact Feed fixture or writer fence held'; END IF;
 exp:=to_char(q.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 IF p_phase='comment' THEN
  actor:=q.a_owner;recipient:=q.b_owner;sess:=q.a_session;parent:=NULL;
  wanted_text:='96f2c7d251bd023f8acd959e57f7f28a02704a778d5945e042c6e1dfbd6894f2';wanted_request:='3974ed006df727278796fad086f82177d6a6f9edb2b4294acde3a8a0d015234f';
 ELSE
  SELECT * INTO STRICT prior FROM hoopcheck_feed_text_qualification_private.phase WHERE permit_id=q.id AND phase='comment' AND state='sealed';
  IF prior.owner_id<>q.a_owner OR prior.recipient_id<>q.b_owner OR prior.post_id<>q.post_id OR prior.parent_id IS NOT NULL
  OR NOT EXISTS(SELECT FROM public.feed_post_comments c WHERE c.id=prior.comment_id AND c.post_id=q.post_id AND c.author_id=q.a_owner AND c.parent_id IS NULL AND encode(sha256(convert_to(c.body,'UTF8')),'hex')=prior.text_sha)
  OR NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.source s WHERE s.comment_id=prior.comment_id AND s.notice_id=prior.notice_id AND s.actor_id=q.a_owner AND s.recipient_id=q.b_owner AND s.kind='comment' AND s.post_id=q.post_id)
  THEN RAISE EXCEPTION 'Exact sealed parent proof held'; END IF;
  actor:=q.b_owner;recipient:=q.a_owner;sess:=q.b_session;parent:=prior.comment_id;
  wanted_text:='b8c6ac476cb2ff38c4839f4f5e4f579ff5de4d0851f4c9ea69143b512fcfb958';wanted_request:='d85eb8e2d3c9a08457366a518f5c47eeac2faabf9b7e49e0ea28a786544155ed';
 END IF;
 expected:=jsonb_build_object('owner',actor,'recipient',recipient,'session',sess,'post',q.post_id,'parent',parent,'textSha',wanted_text,'providerRequestSha',wanted_request,'expiresAt',exp);
 IF p_action='reserve_source' THEN
  IF p_args IS DISTINCT FROM expected OR (p_phase='comment' AND q.state<>'prepared') OR (p_phase='reply' AND q.state<>'comment_sealed')
  OR (SELECT count(*) FROM hoopcheck_feed_text_qualification_private.phase WHERE permit_id=q.id)<>(CASE p_phase WHEN 'comment' THEN 0 ELSE 1 END)
  OR EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim c WHERE NOT EXISTS(SELECT FROM hoopcheck_feed_text_qualification_private.phase ph WHERE ph.permit_id=q.id AND ph.state='sealed' AND ph.claim_id=c.id))
  OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source s WHERE NOT EXISTS(SELECT FROM hoopcheck_feed_text_qualification_private.phase ph WHERE ph.permit_id=q.id AND ph.state='sealed' AND ph.comment_id=s.comment_id AND ph.notice_id=s.notice_id))
  OR EXISTS(SELECT FROM public.feed_post_comments c WHERE c.post_id=q.post_id AND c.author_id=actor AND c.parent_id IS NOT DISTINCT FROM parent AND encode(sha256(convert_to(c.body,'UTF8')),'hex')=wanted_text)
  THEN RAISE EXCEPTION 'One-use exact otherwise unclaimed Feed intent held'; END IF;
  INSERT INTO hoopcheck_feed_text_qualification_private.phase(permit_id,phase,owner_id,recipient_id,session_id,post_id,parent_id,text_sha,provider_request_sha,reserved_at,state)
  VALUES(q.id,p_phase,actor,recipient,sess,q.post_id,parent,wanted_text,wanted_request,t,'reserved');
  UPDATE hoopcheck_feed_text_qualification_private.permit SET state=p_phase||'_reserved' WHERE id=q.id AND state=q.state;
  IF NOT FOUND THEN RAISE EXCEPTION 'Feed permit replay held'; END IF;
  RETURN expected||jsonb_build_object('state','reserved_source','project',q.project_ref,'permit',q.id,'run',q.run_id,'revision',q.revision,'phase',p_phase);
 END IF;
 IF (p_args-ARRAY['claim','comment','providerReceipt','providerResponseSha','routeResponseSha']) IS DISTINCT FROM expected
 OR jsonb_typeof(p_args->'claim') IS DISTINCT FROM 'string' OR jsonb_typeof(p_args->'comment') IS DISTINCT FROM 'string'
 OR jsonb_typeof(p_args->'providerReceipt') IS DISTINCT FROM 'string' OR jsonb_typeof(p_args->'providerResponseSha') IS DISTINCT FROM 'string' OR jsonb_typeof(p_args->'routeResponseSha') IS DISTINCT FROM 'string'
 OR p_args->>'claim' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR p_args->>'comment' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 OR p_args->>'providerReceipt' !~ '^[0-9a-f]{64}$' OR p_args->>'providerResponseSha' !~ '^[0-9a-f]{64}$' OR p_args->>'routeResponseSha' !~ '^[0-9a-f]{64}$'
 OR q.state IS DISTINCT FROM (p_phase||'_reserved')
 THEN RAISE EXCEPTION 'Exact Feed seal input held'; END IF;
 claim_value:=(p_args->>'claim')::uuid;comment_value:=(p_args->>'comment')::uuid;provider_receipt:=p_args->>'providerReceipt';provider_response:=p_args->>'providerResponseSha';route_response:=p_args->>'routeResponseSha';
 SELECT * INTO STRICT v FROM hoopcheck_feed_text_qualification_private.phase WHERE permit_id=q.id AND phase=p_phase AND state='reserved' FOR UPDATE NOWAIT;
 IF v.owner_id<>actor OR v.recipient_id<>recipient OR v.session_id<>sess OR v.post_id<>q.post_id OR v.parent_id IS DISTINCT FROM parent OR v.text_sha<>wanted_text OR v.provider_request_sha<>wanted_request
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim r WHERE r.id=claim_value AND r.owner_id=actor AND r.session_id=sess AND r.post_id=q.post_id AND r.parent_id IS NOT DISTINCT FROM parent AND r.text_sha=wanted_text
 AND r.provider_sha=provider_receipt AND r.comment_id=comment_value AND r.created_at>=v.reserved_at AND r.clean_at>=r.created_at AND r.consumed_at>=r.clean_at AND r.expires_at>clock_timestamp())
 OR NOT EXISTS(SELECT FROM public.feed_post_comments c WHERE c.id=comment_value AND c.post_id=q.post_id AND c.author_id=actor AND c.parent_id IS NOT DISTINCT FROM parent AND encode(sha256(convert_to(c.body,'UTF8')),'hex')=wanted_text)
 THEN RAISE EXCEPTION 'Actual signed receipt/source held'; END IF;
 SELECT s.notice_id INTO STRICT notice_value FROM hoopfeed_comment_alert_private.source s JOIN public.feed_post_comments c ON c.id=s.comment_id JOIN public.notifications n ON n.id=s.notice_id
 WHERE s.comment_id=comment_value AND s.post_id=q.post_id AND s.parent_id IS NOT DISTINCT FROM parent AND s.actor_id=actor AND s.recipient_id=recipient AND s.kind=p_phase AND s.receipt_id=claim_value AND s.text_sha=wanted_text AND s.comment_created_at=c.created_at
 AND n.id<>comment_value AND n.user_id=recipient AND n.target_type='feed_post' AND n.target_id=q.post_id
 AND n.notification_type=CASE p_phase WHEN 'comment' THEN 'feed_post_comment' ELSE 'feed_post_reply' END
 AND n.title=CASE p_phase WHEN 'comment' THEN 'New HoopFeed comment' ELSE 'New HoopFeed reply' END AND n.body='Open HoopFeed to view your activity.';
 IF EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim r WHERE r.id<>claim_value AND NOT EXISTS(SELECT FROM hoopcheck_feed_text_qualification_private.phase ph WHERE ph.permit_id=q.id AND ph.state='sealed' AND ph.claim_id=r.id))
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source s WHERE s.comment_id<>comment_value AND NOT EXISTS(SELECT FROM hoopcheck_feed_text_qualification_private.phase ph WHERE ph.permit_id=q.id AND ph.state='sealed' AND ph.comment_id=s.comment_id AND ph.notice_id=s.notice_id))
 THEN RAISE EXCEPTION 'Unexpected Feed fixture derivative held'; END IF;
 UPDATE hoopcheck_feed_text_qualification_private.phase SET state='sealed',claim_id=claim_value,comment_id=comment_value,notice_id=notice_value,provider_receipt_sha=provider_receipt,provider_response_sha=provider_response,route_response_sha=route_response,sealed_at=t
 WHERE permit_id=q.id AND phase=p_phase AND state='reserved';
 IF NOT FOUND THEN RAISE EXCEPTION 'Feed seal replay held'; END IF;
 UPDATE hoopcheck_feed_text_qualification_private.permit SET state=CASE p_phase WHEN 'comment' THEN 'comment_sealed' ELSE 'text_sealed' END WHERE id=q.id AND state=q.state;
 IF NOT FOUND THEN RAISE EXCEPTION 'Feed permit seal replay held'; END IF;
 RETURN expected||jsonb_build_object('state','sealed_source','project',q.project_ref,'permit',q.id,'run',q.run_id,'revision',q.revision,'phase',p_phase,'claim',claim_value,'comment',comment_value,'noticeId',notice_value,'providerReceipt',provider_receipt);
END $f$;

-- Owner-only finalize AFTER separately approved #1972 scope restoration and
-- exact fixture cleanup. Deletes nothing and preserves both sealed/ambiguous
-- history. Never erase the synthetic nonpayment subscription rows.
CREATE FUNCTION hoopcheck_feed_text_qualification_private.seal_cleanup(p_id uuid,p_run text,p_revision text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET "TimeZone"='UTC' AS $f$
DECLARE q hoopcheck_feed_text_qualification_private.permit%ROWTYPE; a hoopcheck_feed_text_qualification_private.cleanup_approval%ROWTYPE; terminal text;t timestamptz:=clock_timestamp();
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'Exact cleanup owner held'; END IF;
 SELECT * INTO STRICT q FROM hoopcheck_feed_text_qualification_private.permit WHERE id=p_id FOR UPDATE NOWAIT;
 SELECT * INTO STRICT a FROM hoopcheck_feed_text_qualification_private.cleanup_approval WHERE permit_id=p_id AND run_id=p_run AND revision=p_revision AND finished_at IS NULL FOR UPDATE NOWAIT;
 LOCK TABLE auth.users,auth.sessions,public.subscriptions,public.feed_posts,public.feed_post_checks,public.feed_post_comments,public.notifications,
 hoopfeed_check_alert_private.config,hoopfeed_comment_alert_private.config,hoopfeed_text_receipt_private.policy,
 hoopfeed_check_alert_private.source,hoopfeed_check_alert_private.consent,hoopfeed_comment_alert_private.source,hoopfeed_comment_alert_private.consent,hoopfeed_text_receipt_private.claim,hoopcheck_deletion_private.worker_state IN SHARE MODE NOWAIT;
 IF q.state IN('sealed_qualified','sealed_unqualified') OR a.run_id=q.run_id OR a.expires_at<=t OR a.expires_at>t+interval '15 minutes'
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.dark_other(),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.flags(false),false)
 OR NOT coalesce(hoopcheck_feed_text_qualification_private.original_scope('notifications'),false) OR NOT coalesce(hoopcheck_feed_text_qualification_private.original_scope('feed_post_checks'),false)
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM auth.users u WHERE u.id IN(q.a_owner,q.b_owner,q.c_owner) AND ((u.raw_app_meta_data->>'hc_notification_fixture_permit') IS DISTINCT FROM q.id::text OR u.banned_until IS NULL OR u.banned_until<=t))
 OR EXISTS(SELECT FROM public.membership_authorizations WHERE user_id IN(q.a_owner,q.b_owner,q.c_owner) AND plan IN('pro','premium') AND status IN('active','trialing'))
 OR (q.grant_at IS NULL AND (a.membership_revoked_at IS NOT NULL OR EXISTS(SELECT FROM public.subscriptions WHERE id IN(q.a_subscription,q.b_subscription) OR user_id IN(q.a_owner,q.b_owner,q.c_owner))))
 OR (q.grant_at IS NOT NULL AND (a.membership_revoked_at IS NULL OR num_nonnulls(a.a_revoked_subscription_sha,a.b_revoked_subscription_sha,a.revoke_evidence_sha)<>3 OR EXISTS(SELECT FROM (VALUES(q.a_owner,q.a_subscription,a.a_revoked_subscription_sha),(q.b_owner,q.b_subscription,a.b_revoked_subscription_sha)) v(o,sid,row_sha)
 WHERE NOT EXISTS(SELECT FROM public.subscriptions s WHERE s.id=v.sid AND s.user_id=v.o AND s.plan IS NULL AND s.status='inactive' AND s.access_status='free' AND s.current_period_end IS NULL AND s.stripe_customer_id IS NULL AND s.stripe_subscription_id IS NULL AND s.stripe_price_id IS NULL AND encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex')=v.row_sha))))
 OR EXISTS(SELECT FROM public.feed_posts WHERE id=q.post_id)
 OR EXISTS(SELECT FROM public.feed_post_checks WHERE post_id=q.post_id OR id=ANY(q.check_ids))
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE post_id=q.post_id)
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source WHERE post_id=q.post_id OR actor_id IN(q.a_owner,q.b_owner,q.c_owner) OR recipient_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source WHERE post_id=q.post_id OR actor_id IN(q.a_owner,q.b_owner,q.c_owner) OR recipient_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.consent WHERE owner_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.consent WHERE owner_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim WHERE post_id=q.post_id OR owner_id IN(q.a_owner,q.b_owner,q.c_owner))
 OR EXISTS(SELECT FROM public.notifications WHERE user_id IN(q.a_owner,q.b_owner,q.c_owner) OR (target_type='feed_post' AND target_id=q.post_id))
 THEN RAISE EXCEPTION 'Original scope and actual fixture absence held'; END IF;
 terminal:=CASE WHEN q.state='text_sealed' AND (SELECT count(*) FROM hoopcheck_feed_text_qualification_private.phase WHERE permit_id=q.id AND state='sealed')=2 THEN 'sealed_qualified' ELSE 'sealed_unqualified' END;
 UPDATE hoopcheck_feed_text_qualification_private.permit SET state=terminal,sealed_at=t WHERE id=q.id AND state=q.state;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cleanup replay held'; END IF;
 UPDATE hoopcheck_feed_text_qualification_private.cleanup_approval SET finished_at=t WHERE permit_id=q.id AND finished_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cleanup approval replay held'; END IF;
 RETURN terminal;
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_feed_text_qualification_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.notification_feed_text_qualification_once(uuid,text,text,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.notification_feed_text_qualification_once(uuid,text,text,text,text,jsonb) TO service_role;
DO $post$ BEGIN
 IF NOT coalesce(hoopcheck_feed_text_qualification_private.manual_catalog_current(),false)
 OR has_schema_privilege('anon','hoopcheck_feed_text_qualification_private','USAGE')
 OR has_schema_privilege('authenticated','hoopcheck_feed_text_qualification_private','USAGE')
 OR has_schema_privilege('service_role','hoopcheck_feed_text_qualification_private','USAGE')
 OR has_function_privilege('anon','public.notification_feed_text_qualification_once(uuid,text,text,text,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.notification_feed_text_qualification_once(uuid,text,text,text,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.notification_feed_text_qualification_once(uuid,text,text,text,text,jsonb)','EXECUTE')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid='public.notification_feed_text_qualification_once(uuid,text,text,text,text,jsonb)'::regprocedure AND prosecdef AND provolatile='v' AND proowner='postgres'::regrole AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_feed_text_qualification_private'
 AND (p.prosecdef OR p.proowner<>'postgres'::regrole OR has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE')))
 OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_feed_text_qualification_private' AND c.relkind='r'
 AND (NOT c.relrowsecurity OR c.relowner<>'postgres'::regrole OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) v(r) WHERE has_table_privilege(v.r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))))
 OR EXISTS(SELECT FROM hoopcheck_feed_text_qualification_private.permit) OR EXISTS(SELECT FROM hoopcheck_feed_text_qualification_private.phase) OR EXISTS(SELECT FROM hoopcheck_feed_text_qualification_private.cleanup_approval)
 THEN RAISE EXCEPTION 'Exact Feed broker privilege postimage held'; END IF;
END $post$;
ROLLBACK;
