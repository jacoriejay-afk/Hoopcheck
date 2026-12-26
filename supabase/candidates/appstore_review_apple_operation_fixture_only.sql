-- DISCONNECTED FIXTURE ONLY. Not an install. Exact Test project catalog
-- definition hashes on 2026-12-26. Requires separately reviewed restricted
-- owner/ACL, project identity, deletion scope, key and full Test baseline.
BEGIN;
DO $guard$
DECLARE fn text; def text; expected text; inner_name text;
BEGIN
 IF to_regclass('public.app_review_cohort_disconnected_fixture_marker') IS NULL
 OR to_regclass('hoopcheck_app_review_private.lease_keys') IS NULL THEN
  RAISE EXCEPTION 'Review operation broker is disconnected fixture-only';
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

CREATE TABLE hoopcheck_app_review_private.apple_operations(
 ticket uuid PRIMARY KEY, owner_id uuid NOT NULL,generation text NOT NULL,session_id uuid NOT NULL,
 operation text NOT NULL CHECK(operation IN ('intent','record')),expires_at_ms bigint NOT NULL,
 consumed_at timestamptz, payload_hash bytea CHECK(payload_hash IS NULL OR octet_length(payload_hash)=32),
 FOREIGN KEY(owner_id,generation,session_id) REFERENCES hoopcheck_app_review_private.sessions(owner_id,generation,session_id),
 CHECK((consumed_at IS NULL)=(payload_hash IS NULL))
);
ALTER TABLE hoopcheck_app_review_private.apple_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_app_review_private.apple_operations FROM PUBLIC,anon,authenticated,service_role;

-- A transaction-bound signed caller check: exact active Auth session and
-- opted-in MFA through existing lease helper; lock the enrollment, key,
-- resource and Auth identity/session, and compose the deletion owner fence.
CREATE FUNCTION hoopcheck_app_review_private.apple_operation_key(p_generation text,p_expires_at_ms bigint)
RETURNS bytea LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); sid uuid; key_bytes bytea;
BEGIN
 IF uid IS NULL OR public.app_review_has_session_lease(p_generation,p_expires_at_ms) IS DISTINCT FROM true THEN RETURN NULL; END IF;
 sid:=(auth.jwt()->>'session_id')::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,17001));
 -- The auth.users lock also fences FK-backed concurrent factor enrollment.
 PERFORM 1 FROM auth.users u WHERE u.id=uid AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp()) FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM auth.sessions s WHERE s.id=sid AND s.user_id=uid AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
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
 AND p_expires_at_ms<=(auth.jwt()->>'exp')::bigint*1000
 FOR SHARE OF c,s,e,l,k,r;
 IF NOT FOUND OR public.app_review_has_session_lease(p_generation,p_expires_at_ms) IS DISTINCT FROM true THEN RETURN NULL; END IF;
 PERFORM 1 FROM public.profiles p WHERE p.id=uid AND coalesce(p.moderation_status,'') NOT IN ('suspended','banned','removed') FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=uid AND d.status IN ('pending','processing','failed')) THEN RETURN NULL; END IF;
 PERFORM 1 FROM public.apple_billing_config c WHERE c.singleton AND c.enabled AND c.environment='Sandbox' FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN key_bytes;
END $$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.apple_operation_key(text,bigint) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.app_review_begin_apple_operation(p_ticket uuid,p_operation text,p_generation text,p_expires_at_ms bigint)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_ticket IS NULL OR p_operation NOT IN ('intent','record') OR hoopcheck_app_review_private.apple_operation_key(p_generation,p_expires_at_ms) IS NULL THEN RETURN false; END IF;
 IF (SELECT count(*) FROM hoopcheck_app_review_private.apple_operations o WHERE o.owner_id=auth.uid() AND o.generation=p_generation)>=4096 THEN RETURN false; END IF;
 IF (SELECT count(*) FROM hoopcheck_app_review_private.apple_operations o WHERE o.owner_id=auth.uid() AND o.consumed_at IS NULL AND o.expires_at_ms>extract(epoch FROM clock_timestamp())*1000)>=32 THEN RETURN false; END IF;
 INSERT INTO hoopcheck_app_review_private.apple_operations(ticket,owner_id,generation,session_id,operation,expires_at_ms)
 VALUES(p_ticket,auth.uid(),p_generation,(auth.jwt()->>'session_id')::uuid,p_operation,p_expires_at_ms)
 ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $$;

CREATE FUNCTION public.app_review_commit_apple_operation(p_ticket uuid,p_payload text,p_mac text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE t hoopcheck_app_review_private.apple_operations; k bytea; fields jsonb; receipt jsonb; expected bytea; actual bytea; i integer; diff integer:=0; result jsonb;
BEGIN
 IF p_payload IS NULL OR octet_length(p_payload)>65536 OR p_mac IS NULL OR p_mac !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 -- Read only exact signed caller ticket, then take locks in common order.
 SELECT * INTO t FROM hoopcheck_app_review_private.apple_operations WHERE ticket=p_ticket AND owner_id=auth.uid() AND session_id::text=auth.jwt()->>'session_id' AND consumed_at IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 k:=hoopcheck_app_review_private.apple_operation_key(t.generation,t.expires_at_ms);
 IF k IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO t FROM hoopcheck_app_review_private.apple_operations WHERE ticket=p_ticket AND owner_id=auth.uid() AND session_id::text=auth.jwt()->>'session_id' AND consumed_at IS NULL FOR UPDATE;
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
ROLLBACK;
