-- REVIEW ONLY / ROLLBACK ONLY. Exact ordinary email-only account lane.
-- No provider send/revoke, no token read, no intake or worker activation.
-- Observed production preimages at b62fa761; Test requires matching catalog.
-- No new identity writer, table, retention record or legacy Apple receipt.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF current_user IS DISTINCT FROM 'postgres'
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND NOT request_enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled AND policy_version='hoopcheck-deletion-v1-owner-approved')
 OR EXISTS(SELECT FROM public.account_deletion_requests)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts)
 OR to_regprocedure('hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(uuid,boolean)') IS NOT NULL
 OR to_regprocedure('hoopcheck_deletion_private.ordinary_apple_absence_guard(uuid,uuid,uuid,text,boolean)') IS NOT NULL
 OR to_regprocedure('public.deletion_ordinary_apple_absence_guard(uuid,uuid,uuid,text,boolean)') IS NOT NULL
 THEN RAISE EXCEPTION 'Ordinary Apple absence dormant baseline held'; END IF;
 IF EXISTS(SELECT FROM (VALUES
 ('hoopcheck_deletion_private.ordinary_zero_review_subject_clear(uuid,text)','5bfe805e2877d447c1275e112f45d17e',false,false),
 ('hoopcheck_deletion_private.ordinary_zero_review_guard(uuid,uuid,uuid,text,boolean)','5cc96437ca1dfde2e4ab6410b44d918d',true,true),
 ('hoopcheck_deletion_private.ordinary_zero_review_parent_ok(uuid,uuid,text,text)','667865bc73ca5a61670953a5fe6565ef',false,false),
 ('hoopcheck_deletion_private.zero_financial_parent_delete_guard()','c43a4e1828aecb51dbe5c8c05bdec594',true,false),
 ('hoopcheck_deletion_private.freeze_approved_account(uuid,uuid,uuid)','1916fb2b9d2762002499bfa77e0a8e4b',true,true),
 ('hoopcheck_deletion_private.checkpoint_account_deletion_worker(uuid,uuid,uuid,text,text)','09358a51ec32ff651a440022ebebda2f',true,true)
 )e(sig,body_pin,definer,service_execute)
 WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=to_regprocedure(e.sig) AND md5(p.prosrc)=e.body_pin
  AND p.proowner='postgres'::regrole AND p.prosecdef=e.definer AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""']
  AND p.proacl::text=CASE WHEN e.service_execute THEN '{postgres=X/postgres,service_role=X/postgres}' ELSE '{postgres=X/postgres}' END))
 THEN RAISE EXCEPTION 'Ordinary Apple fence function preimage held'; END IF;
 IF NOT EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.assert_apple_revocation_step(uuid,uuid,uuid)') AND md5(p.prosrc)='28976a48017be0ffdc9968c29a8b568f')
 THEN RAISE EXCEPTION 'Apple Step6 boundary preimage held'; END IF;
END $pre$;

-- Identity metadata is an independent positive email-only signal, never a
-- client-supplied provider label. Unknown/other providers, any Apple vault
-- row (even without an identity), missing pre-delete Auth or catalog drift
-- hold. Only a boolean is returned; no encrypted token or email is read.
-- Keep the owner advisory lock, identity/vault table locks and owner Auth
-- row share lock through the enclosing transaction, including parent DELETE.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(p_owner uuid,p_allow_missing boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $subject$
DECLARE email_only boolean; user_exists boolean;
BEGIN
 IF p_owner IS NULL OR p_allow_missing IS NULL
 OR NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001))
 THEN RETURN false; END IF;
 LOCK TABLE auth.identities,hoopcheck_apple_private.authorization_vault IN SHARE MODE NOWAIT;
 IF (SELECT array_agg(c.relname::text ORDER BY c.relname) FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='hoopcheck_apple_private' AND c.relkind IN('r','p','f')) IS DISTINCT FROM ARRAY['authorization_vault']::text[]
 THEN RETURN false; END IF;
 SELECT coalesce(u.role='authenticated' AND NOT u.is_sso_user AND NOT u.is_anonymous
  AND u.raw_app_meta_data->>'provider'='email' AND u.raw_app_meta_data->'providers'='["email"]'::jsonb,false)
 INTO email_only FROM auth.users u WHERE u.id=p_owner FOR SHARE NOWAIT;
 user_exists:=FOUND;
 IF EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault v WHERE v.owner_id=p_owner) THEN RETURN false; END IF;
 IF NOT user_exists THEN
  RETURN p_allow_missing AND NOT EXISTS(SELECT FROM auth.identities i WHERE i.user_id=p_owner);
 END IF;
 RETURN email_only IS TRUE
 AND (SELECT count(*) FROM auth.identities i WHERE i.user_id=p_owner AND i.provider='email')=1
 AND NOT EXISTS(SELECT FROM auth.identities i WHERE i.user_id=p_owner AND i.provider IS DISTINCT FROM 'email');
END $subject$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

-- Pin the existing combined guard to a genuine, fenced Apple absence
-- BEFORE it can create the ordinary financial admission. Parent DELETE
-- and final verification use its same independent subject proof.
DO $scope$
DECLARE old_body text; new_body text;
 old_pos constant text:=$old$ SELECT w.next_step INTO pos FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step BETWEEN 1 AND 10 FOR SHARE OF w,r NOWAIT;
 IF NOT FOUND OR (p_require_receipt AND pos<>8) THEN RETURN false; END IF;$old$;
 old_gate constant text:=$old$ IF NOT FOUND OR ref IS NULL
 OR NOT coalesce(hoopcheck_deletion_private.ordinary_zero_arena_guard(p_request,p_owner,p_fence,p_policy),false)
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_exclusive(p_request) THEN RETURN false; END IF;$old$;
 new_gate constant text:=$new$ IF NOT FOUND OR ref IS NULL THEN RETURN false; END IF;
 SELECT w.next_step INTO pos FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step BETWEEN 1 AND 10 FOR SHARE OF w,r NOWAIT;
 IF NOT FOUND OR (p_require_receipt AND pos<>8)
 OR NOT hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(p_owner,pos>=9)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts a JOIN public.account_deletion_requests r ON r.id=a.request_id WHERE r.user_id=p_owner)
 OR NOT coalesce(hoopcheck_deletion_private.ordinary_zero_arena_guard(p_request,p_owner,p_fence,p_policy),false)
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_exclusive(p_request) THEN RETURN false; END IF;$new$;
 old_subject constant text:=$old$ LOCK TABLE public.reviews,public.womens_team_reviews,public.review_comments,public.review_likes,$old$;
 new_subject constant text:=$new$ IF NOT hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(p_owner,true) THEN RETURN false; END IF;
 LOCK TABLE public.reviews,public.womens_team_reviews,public.review_comments,public.review_likes,$new$;
 old_parent constant text:=$old$ OR NOT hoopcheck_deletion_private.ordinary_zero_review_subject_clear(p_owner,ref)$old$;
 new_parent constant text:=$new$ OR NOT hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(p_owner,EXISTS(
     SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request AND w.policy_version=p_policy AND w.next_step>=10))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts a JOIN public.account_deletion_requests r ON r.id=a.request_id WHERE r.user_id=p_owner)
 OR NOT hoopcheck_deletion_private.ordinary_zero_review_subject_clear(p_owner,ref)$new$;
BEGIN
 SELECT prosrc INTO STRICT old_body FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.ordinary_zero_review_guard(uuid,uuid,uuid,text,boolean)');
 IF length(old_body)-length(replace(old_body,old_pos,''))<>length(old_pos)
 OR length(old_body)-length(replace(old_body,old_gate,''))<>length(old_gate)
 THEN RAISE EXCEPTION 'Ordinary admission anchor held'; END IF;
 new_body:=replace(replace(old_body,old_pos,''),old_gate,new_gate);
 EXECUTE format('CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.ordinary_zero_review_guard(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_require_receipt boolean) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=%L AS %L','',new_body);
 IF (SELECT prosrc FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.ordinary_zero_review_guard(uuid,uuid,uuid,text,boolean)')) IS DISTINCT FROM new_body THEN RAISE EXCEPTION 'Ordinary admission postimage held'; END IF;

 SELECT prosrc INTO STRICT old_body FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.ordinary_zero_review_subject_clear(uuid,text)');
 IF length(old_body)-length(replace(old_body,old_subject,''))<>length(old_subject) THEN RAISE EXCEPTION 'Ordinary subject anchor held'; END IF;
 new_body:=replace(old_body,old_subject,new_subject);
 EXECUTE format('CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.ordinary_zero_review_subject_clear(p_owner uuid,p_project text) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=%L AS %L','',new_body);
 IF (SELECT prosrc FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.ordinary_zero_review_subject_clear(uuid,text)')) IS DISTINCT FROM new_body THEN RAISE EXCEPTION 'Ordinary subject postimage held'; END IF;

 SELECT prosrc INTO STRICT old_body FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.ordinary_zero_review_parent_ok(uuid,uuid,text,text)');
 IF length(old_body)-length(replace(old_body,old_parent,''))<>length(old_parent) THEN RAISE EXCEPTION 'Ordinary parent anchor held'; END IF;
 new_body:=replace(old_body,old_parent,new_parent);
 EXECUTE format('CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.ordinary_zero_review_parent_ok(p_request uuid,p_owner uuid,p_policy text,p_coverage text) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=%L AS %L','',new_body);
 IF (SELECT prosrc FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.ordinary_zero_review_parent_ok(uuid,uuid,text,text)')) IS DISTINCT FROM new_body THEN RAISE EXCEPTION 'Ordinary parent postimage held'; END IF;
END $scope$;

-- No provider call, no acknowledgement writer. Require exact current
-- ordinary worker lease and the live combined ordinary guard. Step6 has
-- its own additional current frozen/login/session absence proof.
CREATE FUNCTION hoopcheck_deletion_private.ordinary_apple_absence_guard(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_step6 boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $proof$
DECLARE pos integer;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_step6 IS NULL
 OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR NOT coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RETURN false; END IF;
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001)) THEN RETURN false; END IF;
 SELECT w.next_step INTO pos FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.policy_version=p_policy AND w.next_step BETWEEN 1 AND 10 FOR SHARE OF w,r NOWAIT;
 IF NOT FOUND OR (p_step6 AND pos<>6)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.auth_revocation_config WHERE singleton AND enabled FOR SHARE NOWAIT)
 OR NOT hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(p_owner,pos>=9)
 OR NOT coalesce(hoopcheck_deletion_private.ordinary_zero_review_guard(p_request,p_owner,p_fence,p_policy,false),false)
 THEN RETURN false; END IF;
 IF p_step6 THEN
  PERFORM hoopcheck_deletion_private.assert_apple_revocation_step(p_request,p_owner,p_fence);
  IF NOT coalesce(hoopcheck_deletion_private.verify_account_frozen(p_request,p_owner,p_fence,p_policy),false)
  OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND u.banned_until>now()+interval '7 days')
  OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=p_owner)
  OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id=p_owner::text)
  OR EXISTS(SELECT FROM hoopcheck_push_private.devices d WHERE d.owner_id=p_owner)
  THEN RETURN false; END IF;
 END IF;
 RETURN coalesce(hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
END $proof$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ordinary_apple_absence_guard(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.ordinary_apple_absence_guard(uuid,uuid,uuid,text,boolean) TO service_role;
CREATE FUNCTION public.deletion_ordinary_apple_absence_guard(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_step6 boolean)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $wrap$
 SELECT hoopcheck_deletion_private.ordinary_apple_absence_guard(p_request,p_owner,p_fence,p_policy,p_step6)
$wrap$;
REVOKE ALL ON FUNCTION public.deletion_ordinary_apple_absence_guard(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_ordinary_apple_absence_guard(uuid,uuid,uuid,text,boolean) TO service_role;

-- Close the gap between a worker RPC and the irreversible write: the
-- freeze transaction re-proves the exact scope before inserting the freeze;
-- the ordinary Step6 checkpoint itself re-proves current zero Apple state.
-- Legacy worker paths are unchanged outside the ordinary zero-review gate.
DO $fence$
DECLARE old_body text; new_body text;
 old_freeze constant text:=$old$ INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id,request_id) VALUES(p_owner,p_request)$old$;
 new_freeze constant text:=$new$ IF EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_zero_review_policy WHERE singleton AND enabled FOR SHARE NOWAIT)
 AND NOT coalesce(hoopcheck_deletion_private.ordinary_apple_absence_guard(p_request,p_owner,p_fence,'hoopcheck-deletion-v1-owner-approved',false),false)
 THEN RETURN false; END IF;
 INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id,request_id) VALUES(p_owner,p_request)$new$;
 old_checkpoint constant text:=$old$  insert into hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt) values(p_request,pos,p_receipt);$old$;
 new_checkpoint constant text:=$new$  if pos=6 and exists(select from hoopcheck_deletion_private.ordinary_zero_review_policy where singleton and enabled for share nowait)
    and (p_receipt is distinct from 'apple_revocations_verified'
      or not coalesce(hoopcheck_deletion_private.ordinary_apple_absence_guard(p_request,p_owner,p_fence,'hoopcheck-deletion-v1-owner-approved',true),false))
  then return false; end if;
  insert into hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt) values(p_request,pos,p_receipt);$new$;
BEGIN
 SELECT prosrc INTO STRICT old_body FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.freeze_approved_account(uuid,uuid,uuid)');
 IF length(old_body)-length(replace(old_body,old_freeze,''))<>length(old_freeze) THEN RAISE EXCEPTION 'Ordinary freeze anchor held'; END IF;
 new_body:=replace(old_body,old_freeze,new_freeze);
 EXECUTE format('CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.freeze_approved_account(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=%L AS %L','',new_body);
 IF (SELECT prosrc FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.freeze_approved_account(uuid,uuid,uuid)')) IS DISTINCT FROM new_body THEN RAISE EXCEPTION 'Ordinary freeze postimage held'; END IF;
 SELECT prosrc INTO STRICT old_body FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.checkpoint_account_deletion_worker(uuid,uuid,uuid,text,text)');
 IF length(old_body)-length(replace(old_body,old_checkpoint,''))<>length(old_checkpoint) THEN RAISE EXCEPTION 'Ordinary checkpoint anchor held'; END IF;
 new_body:=replace(old_body,old_checkpoint,new_checkpoint);
 EXECUTE format('CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.checkpoint_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid,p_step text,p_receipt text) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=%L AS %L','',new_body);
 IF (SELECT prosrc FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.checkpoint_account_deletion_worker(uuid,uuid,uuid,text,text)')) IS DISTINCT FROM new_body THEN RAISE EXCEPTION 'Ordinary checkpoint postimage held'; END IF;
END $fence$;

DO $post$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND request_enabled)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND worker_enabled)
 OR EXISTS(SELECT FROM public.account_deletion_requests)
 OR has_function_privilege('anon','public.deletion_ordinary_apple_absence_guard(uuid,uuid,uuid,text,boolean)','EXECUTE')
 OR has_function_privilege('authenticated','public.deletion_ordinary_apple_absence_guard(uuid,uuid,uuid,text,boolean)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.deletion_ordinary_apple_absence_guard(uuid,uuid,uuid,text,boolean)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_deletion_private.ordinary_apple_absence_subject_clear(uuid,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Ordinary Apple absence dormant postimage held'; END IF;
END $post$;
ROLLBACK;
