-- HOOPCHECK TEST ONLY: PROPOSED DORMANT WRITER/OVERLAY INSTALL; REQUIRES SEPARATE OWNER APPROVAL.
-- Passed exact rollback rehearsal: commit 28b801743480d15ac5aea6d5641cd8c912d4dc81; blob 964cfde3af02133f4538ee3b86eea5ce4fe32294.
-- This is not a general migration or an authorization to enable billing or provision reviewers.
-- Registry stays dormant; no reviewer, key, receipt, provider, production, build, or spend.
-- Retry correction: the installed sessions table is broker-owned; postgres has SELECT but no REFERENCES.
-- Create the foreign-key table as its existing intended NOLOGIN owner, not by granting postgres REFERENCES.
-- Existing fixtures preserved: Apple operation blob 497d5c5b0764c41854e22aaf3b603f64e76ae4d2 and membership overlay c72f67892e8d68d71d2318bafea8b59ab2630424.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='35s';
DO $preflight$
DECLARE x record;
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT oid FROM pg_database WHERE datname=current_database())<>5
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR to_regclass('hoopcheck_app_review_private.apple_operations') IS NOT NULL
 OR to_regprocedure('public.app_review_begin_apple_operation(uuid,text,text,bigint)') IS NOT NULL
 OR to_regprocedure('public.app_review_commit_apple_operation(uuid,text,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact empty disabled isolated registry required'; END IF;
 FOR x IN SELECT * FROM (VALUES ('public.app_review_resource_authorized(text,uuid,uuid)','daa613db85fe92f8360d4f45ef4dc059'),
 ('public.app_review_has_session_lease(text,bigint)','00cb1e77117c81977efb1de523930545'),
 ('public.app_review_is_subject()','80536f0aa322db547e0447a57d3fd7cc'),
 ('public.app_review_bind_session_lease(text)','5057a3805da416b7986947834a260ec7'),
 ('hoopcheck_app_review_private.caller_uid()','630a28e4ca17e550ec2bdc7fc76eb237'),
 ('hoopcheck_app_review_private.caller_claims()','fb2b19fb2b119f630079553de14f2610'),
 ('hoopcheck_app_review_private.caller_active_non_staff_mfa()','d7ee6b76eb690a8b4f3f47ee6f79cf6c'),
 ('hoopcheck_app_review_private.registry_terminal()','13a54e20f1110cc09f6109a7e79ef657'),
 ('hoopcheck_app_review_private.lease_key_terminal()','c60a207d89f23352f912c5e65edbe732'),
 ('hoopcheck_app_review_private.current_generation()','5f595ea411a64438fed09881d939ddfd'),
 ('public.confirm_active_account_session()','d6f85c8c11635218e426131638268f52'),
 ('public.get_current_user_admin_role()','852fc7b7151ab5ea082585709f20a249'),
 ('hoopcheck_deletion_private.active_caller_session()','29bec7238dad13817146f8eb1585db03'),
 ('hoopcheck_deletion_private.caller_not_frozen()','e322a4ef0553bbcca948a94d28a8f1dc'),
 ('hoopcheck_security.mfa_satisfied()','86be516e80772e4a4f5f098424ccf1a0'),
 ('auth.uid()','ea3b41bf29e2ad573067939329aa088e'),
 ('auth.jwt()','20054548ba2003f61a6bcb472175700b'),
 ('extensions.hmac(bytea,bytea,text)','791ceef3f202e631f7cc11017fbf00de')) q(signature,expected) LOOP
  IF md5(pg_get_functiondef(to_regprocedure(x.signature))) IS DISTINCT FROM x.expected THEN RAISE EXCEPTION 'Review prerequisite drift: %',x.signature; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_broker' AND (rolcanlogin OR rolbypassrls OR rolinherit OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication))
 OR has_schema_privilege('hoopcheck_app_review_broker','auth','USAGE') OR has_any_column_privilege('hoopcheck_app_review_broker','auth.users','SELECT')
 OR has_any_column_privilege('hoopcheck_app_review_broker','auth.sessions','SELECT') OR has_any_column_privilege('hoopcheck_app_review_broker','public.profiles','SELECT')
 OR has_any_column_privilege('hoopcheck_app_review_broker','public.apple_memberships','SELECT')
 THEN RAISE EXCEPTION 'Restricted owner baseline mismatch'; END IF;
END $preflight$;
-- Preserve lock order from original reviewed operation fixture. The two private
-- postgres witnesses take no arbitrary owner/session arguments and return
-- booleans only, granting neither auth-table nor business-table access to broker.
CREATE FUNCTION hoopcheck_app_review_private.apple_lock_auth_caller()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $authlock$
DECLARE uid uuid:=auth.uid(); sid uuid; j jsonb:=auth.jwt();
BEGIN
 IF uid IS NULL OR hoopcheck_app_review_private.caller_active_non_staff_mfa() IS DISTINCT FROM true
 OR coalesce(j->>'session_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
 sid:=(j->>'session_id')::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,17001));
 PERFORM 1 FROM auth.users u WHERE u.id=uid AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp()) FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM auth.sessions s WHERE s.id=sid AND s.user_id=uid AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN hoopcheck_app_review_private.caller_active_non_staff_mfa() IS TRUE;
END $authlock$;
CREATE FUNCTION hoopcheck_app_review_private.apple_lock_business_caller()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $bizlock$
DECLARE uid uuid:=auth.uid();
BEGIN
 IF uid IS NULL OR hoopcheck_app_review_private.caller_active_non_staff_mfa() IS DISTINCT FROM true THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,17001));
 PERFORM 1 FROM public.profiles p WHERE p.id=uid AND coalesce(p.moderation_status,'') NOT IN ('suspended','banned','removed') FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=uid AND d.status IN ('pending','processing','failed')) THEN RETURN false; END IF;
 PERFORM 1 FROM public.apple_billing_config c WHERE c.singleton AND c.enabled AND c.environment='Sandbox' FOR SHARE;
 RETURN FOUND;
END $bizlock$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.apple_lock_auth_caller(),hoopcheck_app_review_private.apple_lock_business_caller() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_app_review_private.apple_lock_auth_caller(),hoopcheck_app_review_private.apple_lock_business_caller() TO hoopcheck_app_review_broker;
DO $guard$
DECLARE fn text; def text; expected text; inner_name text;
BEGIN
 IF to_regclass('hoopcheck_app_review_private.lease_keys') IS NULL
 OR to_regprocedure('public.app_review_has_session_lease(text,bigint)') IS NULL THEN
  RAISE EXCEPTION 'Dormant reviewer registry preimage missing';
 END IF;
 -- Pin the actual installed writer definitions; copy only their body, with
 -- the single service role check moved to the ordinary public wrapper.
 FOR fn,expected,inner_name IN VALUES
 ('apple_take_purchase_intent(uuid)','a2cd32e85a3250128fe8a606dc83e13a','take_apple_intent'),
 ('apple_record_membership(uuid,text,text,jsonb,jsonb)','c85e5532c7f0f2bae821f69908856748','record_apple_membership')
 LOOP
  def:=pg_get_functiondef(to_regprocedure('public.'||fn));
  IF md5(def) IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Apple writer definition drift'; END IF;
  IF position('IF coalesce(auth.jwt()->>''role'','''')<>''service_role'' THEN RAISE EXCEPTION ''Server access required'' USING ERRCODE=''42501''; END IF;' IN def)=0 THEN
   RAISE EXCEPTION 'Unrecognized Apple service boundary';
  END IF;
  def:=replace(def,'public.'||split_part(fn,'(',1)||'(','hoopcheck_app_review_private.'||inner_name||'(');
  def:=replace(def,'IF coalesce(auth.jwt()->>''role'','''')<>''service_role'' THEN RAISE EXCEPTION ''Server access required'' USING ERRCODE=''42501''; END IF;','');
  EXECUTE def;
 END LOOP;
END $guard$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.take_apple_intent(uuid),hoopcheck_app_review_private.record_apple_membership(uuid,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_app_review_private.take_apple_intent(uuid),hoopcheck_app_review_private.record_apple_membership(uuid,text,text,jsonb,jsonb) TO hoopcheck_app_review_broker;

-- Ordinary paths retain their existing role check and body. A designated
-- review subject is always fenced, even after retirement or disabled config.
-- Provisioning must take the same owner advisory lock before designation.
CREATE OR REPLACE FUNCTION public.apple_take_purchase_intent(p_user uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Server access required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text,17001));
 IF EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects s WHERE s.owner_id=p_user) THEN RAISE EXCEPTION 'Review operation required' USING ERRCODE='42501'; END IF;
 RETURN hoopcheck_app_review_private.take_apple_intent(p_user);
END $$;
CREATE OR REPLACE FUNCTION public.apple_record_membership(p_user uuid,p_environment text,p_original text,p_current jsonb,p_observed jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE EXCEPTION 'Server access required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text,17001));
 IF EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects s WHERE s.owner_id=p_user) THEN RAISE EXCEPTION 'Review operation required' USING ERRCODE='42501'; END IF;
 RETURN hoopcheck_app_review_private.record_apple_membership(p_user,p_environment,p_original,p_current,p_observed);
END $$;
REVOKE ALL ON FUNCTION public.apple_take_purchase_intent(uuid),public.apple_record_membership(uuid,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.apple_take_purchase_intent(uuid),public.apple_record_membership(uuid,text,text,jsonb,jsonb) TO service_role;


DO $fk_owner_preflight$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='hoopcheck_app_review_private.sessions'::regclass AND relowner='hoopcheck_app_review_broker'::regrole AND relrowsecurity)
 OR has_table_privilege('postgres','hoopcheck_app_review_private.sessions','REFERENCES')
 OR NOT has_table_privilege('hoopcheck_app_review_broker','hoopcheck_app_review_private.sessions','REFERENCES')
 OR NOT pg_has_role('postgres','hoopcheck_app_review_broker','MEMBER')
 OR has_schema_privilege('hoopcheck_app_review_broker','hoopcheck_app_review_private','CREATE')
 THEN RAISE EXCEPTION 'Exact broker-owned FK baseline required'; END IF;
END $fk_owner_preflight$;
GRANT CREATE ON SCHEMA hoopcheck_app_review_private TO hoopcheck_app_review_broker;
SET LOCAL ROLE hoopcheck_app_review_broker;
CREATE TABLE hoopcheck_app_review_private.apple_operations(
 ticket uuid PRIMARY KEY, owner_id uuid NOT NULL,generation text NOT NULL,session_id uuid NOT NULL,
 operation text NOT NULL CHECK(operation IN ('intent','record')),expires_at_ms bigint NOT NULL,
 consumed_at timestamptz, payload_hash bytea CHECK(payload_hash IS NULL OR octet_length(payload_hash)=32),
 FOREIGN KEY(owner_id,generation,session_id) REFERENCES hoopcheck_app_review_private.sessions(owner_id,generation,session_id),
 CHECK((consumed_at IS NULL)=(payload_hash IS NULL))
);
ALTER TABLE hoopcheck_app_review_private.apple_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_app_review_private.apple_operations FROM PUBLIC,anon,authenticated,service_role;
RESET ROLE;
REVOKE CREATE ON SCHEMA hoopcheck_app_review_private FROM hoopcheck_app_review_broker;

-- A transaction-bound signed caller check: exact active Auth session and
-- opted-in MFA through existing lease helper; lock the enrollment, key,
-- resource and Auth identity/session, and compose the deletion owner fence.
CREATE FUNCTION hoopcheck_app_review_private.apple_operation_key(p_generation text,p_expires_at_ms bigint)
RETURNS bytea LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=hoopcheck_app_review_private.caller_uid(); sid uuid; key_bytes bytea;
BEGIN
 IF uid IS NULL OR public.app_review_has_session_lease(p_generation,p_expires_at_ms) IS DISTINCT FROM true THEN RETURN NULL; END IF;
 sid:=(hoopcheck_app_review_private.caller_claims()->>'session_id')::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,17001));
 IF hoopcheck_app_review_private.apple_lock_auth_caller() IS DISTINCT FROM true THEN RETURN NULL; END IF;
 SELECT k.signing_key INTO key_bytes FROM hoopcheck_app_review_private.settings c
 JOIN hoopcheck_app_review_private.subjects s ON s.owner_id=uid
 JOIN hoopcheck_app_review_private.enrollments e ON e.owner_id=s.owner_id
 JOIN hoopcheck_app_review_private.sessions l ON l.owner_id=e.owner_id AND l.generation=e.generation AND l.session_id=sid
 JOIN hoopcheck_app_review_private.lease_keys k ON k.owner_id=e.owner_id AND k.generation=e.generation
 JOIN hoopcheck_app_review_private.resources r ON r.owner_id=e.owner_id AND r.generation=e.generation AND r.kind='own-membership' AND r.resource_id=uid AND r.resource_owner=uid
 WHERE c.singleton AND c.enabled AND s.retired_at IS NULL AND e.generation=p_generation AND e.revoked_at IS NULL
 AND e.created_at<=clock_timestamp() AND e.expires_at>clock_timestamp() AND l.revoked_at IS NULL
 AND l.expires_at>clock_timestamp() AND l.bound_at<=clock_timestamp() AND k.revoked_at IS NULL
 AND r.revoked_at IS NULL AND r.expires_at>clock_timestamp()
 AND p_expires_at_ms>extract(epoch FROM clock_timestamp())*1000
 AND p_expires_at_ms<=extract(epoch FROM least(e.expires_at,l.expires_at,r.expires_at))*1000
 AND p_expires_at_ms<=(hoopcheck_app_review_private.caller_claims()->>'exp')::bigint*1000
 FOR SHARE OF c,s,e,l,k,r;
 IF NOT FOUND OR public.app_review_has_session_lease(p_generation,p_expires_at_ms) IS DISTINCT FROM true THEN RETURN NULL; END IF;
 IF hoopcheck_app_review_private.apple_lock_business_caller() IS DISTINCT FROM true THEN RETURN NULL; END IF;
 RETURN key_bytes;
END $$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.apple_operation_key(text,bigint) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.app_review_begin_apple_operation(p_ticket uuid,p_operation text,p_generation text,p_expires_at_ms bigint)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_ticket IS NULL OR p_operation NOT IN ('intent','record') OR hoopcheck_app_review_private.apple_operation_key(p_generation,p_expires_at_ms) IS NULL THEN RETURN false; END IF;
 IF (SELECT count(*) FROM hoopcheck_app_review_private.apple_operations o WHERE o.owner_id=hoopcheck_app_review_private.caller_uid() AND o.generation=p_generation)>=4096 THEN RETURN false; END IF;
 IF (SELECT count(*) FROM hoopcheck_app_review_private.apple_operations o WHERE o.owner_id=hoopcheck_app_review_private.caller_uid() AND o.consumed_at IS NULL AND o.expires_at_ms>extract(epoch FROM clock_timestamp())*1000)>=32 THEN RETURN false; END IF;
 INSERT INTO hoopcheck_app_review_private.apple_operations(ticket,owner_id,generation,session_id,operation,expires_at_ms)
 VALUES(p_ticket,hoopcheck_app_review_private.caller_uid(),p_generation,(hoopcheck_app_review_private.caller_claims()->>'session_id')::uuid,p_operation,p_expires_at_ms)
 ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $$;

CREATE FUNCTION public.app_review_commit_apple_operation(p_ticket uuid,p_payload text,p_mac text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE t hoopcheck_app_review_private.apple_operations; k bytea; fields jsonb; receipt jsonb; expected bytea; actual bytea; i integer; diff integer:=0; result jsonb;
BEGIN
 IF p_payload IS NULL OR octet_length(p_payload)>65536 OR p_mac IS NULL OR p_mac !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 -- Read only exact signed caller ticket, then take locks in common order.
 SELECT * INTO t FROM hoopcheck_app_review_private.apple_operations WHERE ticket=p_ticket AND owner_id=hoopcheck_app_review_private.caller_uid() AND session_id::text=hoopcheck_app_review_private.caller_claims()->>'session_id' AND consumed_at IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 k:=hoopcheck_app_review_private.apple_operation_key(t.generation,t.expires_at_ms);
 IF k IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO t FROM hoopcheck_app_review_private.apple_operations WHERE ticket=p_ticket AND owner_id=hoopcheck_app_review_private.caller_uid() AND session_id::text=hoopcheck_app_review_private.caller_claims()->>'session_id' AND consumed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 expected:=extensions.hmac(convert_to('hoopcheck/apple-review/operation/v1','UTF8')||decode('00','hex')||convert_to(p_payload,'UTF8'),k,'sha256');
 actual:=decode(p_mac,'hex');
 FOR i IN 0..31 LOOP diff:=diff | (get_byte(expected,i)#get_byte(actual,i)); END LOOP;
 IF diff<>0 THEN RETURN NULL; END IF;
 BEGIN fields:=p_payload::jsonb; EXCEPTION WHEN OTHERS THEN RETURN NULL; END;
 IF jsonb_typeof(fields) IS DISTINCT FROM 'array' THEN RETURN NULL; END IF;
 IF jsonb_array_length(fields)<>8 OR fields->0 IS DISTINCT FROM '1'::jsonb
 OR fields->1 IS DISTINCT FROM to_jsonb(t.ticket::text)
 OR fields->2 IS DISTINCT FROM to_jsonb(t.owner_id::text)
 OR fields->3 IS DISTINCT FROM to_jsonb(t.session_id::text)
 OR fields->4 IS DISTINCT FROM to_jsonb(t.generation)
 OR fields->5 IS DISTINCT FROM to_jsonb(t.expires_at_ms)
 OR fields->6 IS DISTINCT FROM to_jsonb(t.operation)
 THEN RETURN NULL; END IF;
 receipt:=fields->7;
 IF t.operation='intent' AND receipt='null'::jsonb THEN
  result:=to_jsonb(hoopcheck_app_review_private.take_apple_intent(t.owner_id));
 ELSIF t.operation='record' AND jsonb_typeof(receipt)='object'
 AND receipt->>'p_user'=t.owner_id::text AND receipt->>'p_environment'='Sandbox'
 THEN
  result:=hoopcheck_app_review_private.record_apple_membership(t.owner_id,'Sandbox',receipt->>'p_original',receipt->'p_current',receipt->'p_observed');
 ELSE RETURN NULL; END IF;
 -- If proof expired while the actual writer waited, roll back the write,
 -- not just the ticket: no optimistic receipt can survive.
 IF hoopcheck_app_review_private.apple_operation_key(t.generation,t.expires_at_ms) IS NULL THEN RAISE EXCEPTION 'Review operation expired' USING ERRCODE='42501'; END IF;
 UPDATE hoopcheck_app_review_private.apple_operations SET consumed_at=clock_timestamp(),payload_hash=sha256(convert_to(p_payload,'UTF8')) WHERE ticket=t.ticket;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.app_review_begin_apple_operation(uuid,text,text,bigint),public.app_review_commit_apple_operation(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_begin_apple_operation(uuid,text,text,bigint),public.app_review_commit_apple_operation(uuid,text,text) TO authenticated;

GRANT CREATE ON SCHEMA public TO hoopcheck_app_review_broker;
GRANT CREATE ON SCHEMA hoopcheck_app_review_private TO hoopcheck_app_review_broker;
ALTER FUNCTION hoopcheck_app_review_private.apple_operation_key(text,bigint) OWNER TO hoopcheck_app_review_broker;
ALTER FUNCTION public.app_review_begin_apple_operation(uuid,text,text,bigint) OWNER TO hoopcheck_app_review_broker;
ALTER FUNCTION public.app_review_commit_apple_operation(uuid,text,text) OWNER TO hoopcheck_app_review_broker;
REVOKE CREATE ON SCHEMA public FROM hoopcheck_app_review_broker;
REVOKE CREATE ON SCHEMA hoopcheck_app_review_private FROM hoopcheck_app_review_broker;
DO $fixture$
DECLARE r record; rel oid;
BEGIN
 IF to_regclass('hoopcheck_app_review_private.settings') IS NULL
 OR to_regprocedure('public.app_review_is_subject()') IS NULL
 OR to_regprocedure('public.app_review_resource_authorized(text,uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'App Review membership resource overlay: missing dormant registry'; END IF;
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

DO $acl$
DECLARE r text; f text;
BEGIN
 IF has_schema_privilege('hoopcheck_app_review_broker','hoopcheck_app_review_private','CREATE') OR has_schema_privilege('hoopcheck_app_review_broker','public','CREATE') OR has_table_privilege('postgres','hoopcheck_app_review_private.sessions','REFERENCES') THEN RAISE EXCEPTION 'Temporary owner setup privilege not restored'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='hoopcheck_app_review_private.apple_operations'::regclass AND relrowsecurity AND relowner='hoopcheck_app_review_broker'::regrole) OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations) THEN RAISE EXCEPTION 'Empty RLS operations table required'; END IF;
 FOR r IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
  FOR f IN SELECT unnest(ARRAY['hoopcheck_app_review_private.apple_lock_auth_caller()','hoopcheck_app_review_private.apple_lock_business_caller()','hoopcheck_app_review_private.apple_operation_key(text,bigint)','hoopcheck_app_review_private.take_apple_intent(uuid)','hoopcheck_app_review_private.record_apple_membership(uuid,text,text,jsonb,jsonb)']) LOOP
   IF has_function_privilege(r,f,'EXECUTE') THEN RAISE EXCEPTION 'Private Apple operation helper exposed'; END IF;
  END LOOP;
  FOR f IN SELECT unnest(ARRAY['public.app_review_begin_apple_operation(uuid,text,text,bigint)','public.app_review_commit_apple_operation(uuid,text,text)']) LOOP
   IF has_function_privilege(r,f,'EXECUTE') IS DISTINCT FROM (r='authenticated') THEN RAISE EXCEPTION 'Apple Review operation ACL mismatch'; END IF;
  END LOOP;
  FOR f IN SELECT unnest(ARRAY['public.apple_take_purchase_intent(uuid)','public.apple_record_membership(uuid,text,text,jsonb,jsonb)']) LOOP
   IF has_function_privilege(r,f,'EXECUTE') IS DISTINCT FROM (r='service_role') THEN RAISE EXCEPTION 'Ordinary Apple writer ACL mismatch'; END IF;
  END LOOP;
 END LOOP;
 IF (SELECT count(*) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('profiles','subscriptions','apple_memberships','play_memberships','apple_billing_config','play_billing_config') AND p.polname IN ('app_review_resource_read','app_review_direct_insert_hold','app_review_direct_update_hold','app_review_direct_delete_hold') AND NOT p.polpermissive)<>24 THEN RAISE EXCEPTION 'Exact restrictive resource overlays missing'; END IF;
END $acl$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{}',true);
DO $deny$ BEGIN
 IF public.app_review_begin_apple_operation('00000000-0000-4000-8000-000000000000','intent','no-generation',0) IS DISTINCT FROM false OR public.app_review_commit_apple_operation('00000000-0000-4000-8000-000000000000','[]',repeat('0',64)) IS NOT NULL THEN RAISE EXCEPTION 'Unbound caller operation denial failed'; END IF;
 IF (SELECT count(*) FROM public.membership_sources)<>0 OR (SELECT count(*) FROM public.membership_entitlements)<>0 THEN RAISE EXCEPTION 'Unauthenticated user membership projection was not empty'; END IF;
END $deny$;
RESET ROLE;
-- Additional persistent-install safety assertion: preserve the dormant registry, not
-- just a successful anonymous check; this transaction must not enroll, bind, enable, or issue a ticket.
DO $dormant_install$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 OR to_regnamespace('hoopcheck_review_private') IS NULL
 OR has_schema_privilege('hoopcheck_app_review_broker','hoopcheck_app_review_private','CREATE')
 OR has_schema_privilege('hoopcheck_app_review_broker','public','CREATE')
 OR has_table_privilege('postgres','hoopcheck_app_review_private.sessions','REFERENCES')
 THEN RAISE EXCEPTION 'Dormant install final invariant failed'; END IF;
END $dormant_install$;
SELECT 'PASS: dormant isolated Test writer and restrictive owner membership overlay; registry disabled; no reviewer, key or operations' AS dormant_install;
COMMIT;
