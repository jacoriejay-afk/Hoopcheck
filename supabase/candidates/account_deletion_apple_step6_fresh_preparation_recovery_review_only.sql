-- REVIEW ONLY: exact isolated Test late-arm failure, one separate new protected preparation binding.
-- Original failed prep row remains immutable; same genuinely signed and approved request, no new actor.
-- Runtime HOLD 09:38:29.7498 UTC, old binding created 09:38:34.714623 UTC.
-- No claim/lease/effects/receipts; wait natural expiry before any install.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.apple_step6_fresh_preparation_permit,hoopcheck_deletion_private.apple_step6_fresh_qualification_permit IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $g$
BEGIN
 IF current_user<>'postgres'
 OR to_regclass('hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit') IS NOT NULL
 OR EXISTS(SELECT FROM (VALUES
 ('hoopcheck_deletion_private.claim_exact_apple_step6_preparation(uuid,text,text,uuid,uuid)','3cb1ab60008f59e50b9d1d9febd46106',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_deletion_private.read_exact_apple_step6_preparation(uuid,text,text,uuid,uuid,uuid)','9e749b1788ff4235afd2d61afe9e1d60',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_deletion_private.apple_step6_fresh_history_matches()','8bdc669cd938975b26fb0370618d17d2',false,'{postgres=X/postgres}'),
 ('hoopcheck_deletion_private.guard_apple_step6_fresh_preparation()','3d36cedd2a4c9684c7d86aef304eba48',false,'{postgres=X/postgres}'),
 ('hoopcheck_deletion_private.apple_step6_fresh_qualification_matches(jsonb)','49c62f3fc702ef979352b33e2eb3a093',false,'{postgres=X/postgres}'),
 ('hoopcheck_deletion_private.guard_apple_step6_fresh_qualification_insert()','d914d5c173e2b7d94b250dabce3cda3d',false,'{postgres=X/postgres}'),
 ('public.claim_exact_apple_step6_qualification(uuid,uuid,uuid,text,text,text,text,text,text,text,text)','c390d42a061f6fbc6be68484ea1e4c1b',true,'{postgres=X/postgres,service_role=X/postgres}')) v(sig,digest,definer,acl)
 LEFT JOIN pg_proc f ON f.oid=to_regprocedure(v.sig)
 WHERE f.oid IS NULL OR md5(f.prosrc)<>v.digest OR f.prosecdef IS DISTINCT FROM v.definer OR pg_get_userbyid(f.proowner)<>'postgres' OR f.proconfig IS DISTINCT FROM ARRAY['search_path=""'] OR f.proacl::text IS DISTINCT FROM v.acl)
 THEN RAISE EXCEPTION 'Exact late-arm recovery prerequisites held'; END IF;
END $g$;
CREATE FUNCTION hoopcheck_deletion_private.apple_step6_fresh_prep_prior_matches()
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_deletion_private.apple_step6_fresh_history_matches()
 AND (SELECT count(*) FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit)=1
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit h
 WHERE h.singleton AND h.prep_run='52086781443' AND h.prep_revision='d84c368d6ec4ea8b1820bf3889e404327e0e146a'
 AND md5(to_jsonb(h)::text)='afcae5a5d9cee8e11099344307be3a4f'
 AND h.intake_reserved_at IS NOT NULL AND h.sealed_at>=h.intake_reserved_at AND h.sealed_at<h.intake_expires
 AND h.prep_expires<=clock_timestamp() AND h.prep_claimed_at IS NULL AND h.prep_fence IS NULL)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE next_step=13 AND (apple_step6_transport_hash IS NOT NULL OR apple_step6_transport_consumed))
 AND EXISTS(SELECT FROM pg_proc z WHERE z.oid=to_regprocedure('hoopcheck_deletion_private.apple_step6_fresh_history_matches()') AND md5(z.prosrc)='8bdc669cd938975b26fb0370618d17d2' AND pg_get_userbyid(z.proowner)='postgres' AND NOT z.prosecdef AND z.proconfig=ARRAY['search_path=""'] AND z.proacl::text='{postgres=X/postgres}')
 AND EXISTS(SELECT FROM pg_proc z WHERE z.oid=to_regprocedure('hoopcheck_deletion_private.guard_apple_step6_fresh_preparation()') AND md5(z.prosrc)='3d36cedd2a4c9684c7d86aef304eba48' AND pg_get_userbyid(z.proowner)='postgres' AND NOT z.prosecdef AND z.proconfig=ARRAY['search_path=""'] AND z.proacl::text='{postgres=X/postgres}')
 AND EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='hoopcheck_deletion_private.apple_step6_fresh_preparation_permit'::regclass AND t.tgname='guard_apple_step6_fresh_preparation' AND t.tgfoid=to_regprocedure('hoopcheck_deletion_private.guard_apple_step6_fresh_preparation()') AND t.tgtype=31 AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgqual IS NULL)
 AND EXISTS(SELECT FROM pg_class c WHERE c.oid='hoopcheck_deletion_private.apple_step6_fresh_preparation_permit'::regclass AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres')
 AND NOT EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role) WHERE has_table_privilege(r.role,'hoopcheck_deletion_private.apple_step6_fresh_preparation_permit','SELECT,INSERT,UPDATE,DELETE')),false)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.apple_step6_fresh_prep_prior_matches() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.apple_step6_fresh_prep_no_effect()
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_deletion_private.apple_step6_fresh_prep_prior_matches()
 AND (SELECT count(*) FROM hoopcheck_deletion_private.worker_state)=3
 AND (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts)=17
 AND (SELECT count(*) FROM public.account_deletion_requests WHERE status IN('pending','processing','failed'))=2
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_qualification_permit)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit p
 JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=p.request_id
 JOIN public.account_deletion_requests r ON r.id=p.request_id JOIN auth.users u ON u.id=p.owner_id
 WHERE md5(to_jsonb(w)::text)='cf843c361377a518ed3518d5aacb518b' AND md5(to_jsonb(r)::text)='46af26255bf088b616f4eb1003fb805a'
 AND r.user_id=p.owner_id AND r.status='pending' AND w.next_step=1 AND w.fence IS NULL AND w.lease_until IS NULL
 AND w.apple_step6_transport_hash IS NULL AND NOT w.apple_step6_transport_consumed
 AND w.policy_version='hoopcheck-deletion-v1-owner-approved' AND w.approved_at>=p.sealed_at
 AND u.role='authenticated' AND u.email_confirmed_at IS NOT NULL AND lower(u.email)='d5-step6-'||p.permit::text||'@example.invalid'
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts x WHERE x.request_id=p.request_id)
 AND NOT EXISTS(SELECT FROM auth.sessions x WHERE x.user_id=p.owner_id)
 AND NOT EXISTS(SELECT FROM auth.refresh_tokens x WHERE x.user_id=p.owner_id::text)
 AND NOT EXISTS(SELECT FROM auth.identities x WHERE x.user_id=p.owner_id AND x.provider='apple')
 AND NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault x WHERE x.owner_id=p.owner_id)),false)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.apple_step6_fresh_prep_no_effect() FROM PUBLIC,anon,authenticated,service_role;
DO $g$ BEGIN IF NOT hoopcheck_deletion_private.apple_step6_fresh_prep_no_effect() THEN RAISE EXCEPTION 'Exact expired unclaimed preparation baseline held'; END IF; END $g$;
CREATE TABLE hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit
 (LIKE hoopcheck_deletion_private.apple_step6_fresh_preparation_permit INCLUDING ALL);
ALTER TABLE hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit FROM PUBLIC,anon,authenticated,service_role;
-- The prior row remains unchanged. A new singleton copies the sealed scope only;
-- its distinct protected run/revision and short expiry are set once.
CREATE FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_prep_recovery()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE h hoopcheck_deletion_private.apple_step6_fresh_preparation_permit; omitted text[]:=ARRAY['prep_run','prep_revision','prep_expires','prep_claimed_at','prep_fence'];
BEGIN
 IF current_user<>'postgres' OR TG_OP='DELETE' OR NOT hoopcheck_deletion_private.apple_step6_fresh_prep_prior_matches() THEN RAISE EXCEPTION 'Exact fresh prep recovery immutable/held'; END IF;
 SELECT * INTO STRICT h FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit WHERE singleton FOR SHARE NOWAIT;
 IF TG_OP='INSERT' THEN
  LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF NOT hoopcheck_deletion_private.apple_step6_fresh_prep_no_effect() OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit)
   OR (to_jsonb(NEW)-omitted) IS DISTINCT FROM (to_jsonb(h)-omitted)
   OR NEW.prep_run IS NULL OR NEW.prep_run IN(h.intake_run,h.prep_run) OR NEW.prep_revision IS NULL OR NEW.prep_revision=h.prep_revision
   OR NEW.prep_expires IS NULL OR NEW.prep_expires<=clock_timestamp() OR NEW.prep_expires>clock_timestamp()+interval '10 minutes'
   OR NEW.prep_claimed_at IS NOT NULL OR NEW.prep_fence IS NOT NULL
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit p WHERE NEW.prep_run IN(p.intake_run,p.prep_run))
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_permits q WHERE q.run_id=NEW.prep_run)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit q WHERE q.run_id=NEW.prep_run)
  THEN RAISE EXCEPTION 'Exact fresh preparation recovery arm held'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.prep_claimed_at IS NULL AND OLD.prep_fence IS NULL
 AND NEW.prep_claimed_at>=h.prep_expires AND NEW.prep_claimed_at<OLD.prep_expires AND NEW.prep_claimed_at<=clock_timestamp() AND clock_timestamp()<OLD.prep_expires
 AND NEW.prep_fence IS NOT NULL AND (to_jsonb(NEW)-ARRAY['prep_claimed_at','prep_fence'])=(to_jsonb(OLD)-ARRAY['prep_claimed_at','prep_fence'])
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id WHERE w.request_id=NEW.request_id AND r.user_id=NEW.owner_id AND r.status='processing' AND w.fence=NEW.prep_fence AND w.lease_until>clock_timestamp() AND w.next_step=1 AND w.approved_at>=NEW.sealed_at)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts t WHERE t.request_id=NEW.request_id)
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Exact fresh prep recovery immutable';
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_prep_recovery() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_apple_step6_fresh_prep_recovery BEFORE INSERT OR UPDATE OR DELETE ON hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_prep_recovery();

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.claim_exact_apple_step6_preparation(p_permit uuid,p_run text,p_revision text,p_request uuid,p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE v hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit%ROWTYPE;
 f uuid; version text; now_at timestamptz:=clock_timestamp();
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF NOT hoopcheck_deletion_private.apple_step6_fresh_prep_no_effect() OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN NULL; END IF;
 SELECT * INTO v FROM hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit p WHERE p.singleton AND p.permit=p_permit AND p.prep_run=p_run AND p.prep_revision=p_revision
 AND p.prep_expires>now_at AND p.prep_expires<=now_at+interval '10 minutes' AND p.owner_id=p_owner AND p.request_id=p_request AND p.sealed_at IS NOT NULL AND p.prep_claimed_at IS NULL FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN NULL; END IF;
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF NOT hoopcheck_deletion_private.apple_step6_fresh_prep_no_effect() THEN RETURN NULL; END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id<>p_request AND w.lease_until>now_at)
  OR EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.id<>p_request AND r.status IN('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit h WHERE h.request_id=r.id))
  OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=p_owner)
  OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id=p_owner::text)
  OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND lower(u.email)='d5-step6-'||v.permit::text||'@example.invalid' AND u.email_confirmed_at IS NOT NULL AND u.created_at>=v.intake_reserved_at)
 THEN RETURN NULL; END IF;
 SELECT w.policy_version INTO version FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 JOIN hoopcheck_deletion_private.worker_config c ON c.singleton AND c.worker_enabled AND c.policy_version=w.policy_version
 WHERE r.id=p_request AND r.user_id=p_owner AND r.status='pending' AND r.scheduled_for<=now_at AND w.policy_version='hoopcheck-deletion-v1-owner-approved'
 AND w.approved_at>=v.sealed_at AND w.next_step=1 AND w.retry_after<=now_at AND w.fence IS NULL AND w.lease_until IS NULL
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts x WHERE x.request_id=p_request)
 FOR UPDATE OF r,w NOWAIT;
 IF NOT FOUND THEN RETURN NULL; END IF;
 now_at:=clock_timestamp();
 IF now_at>=v.prep_expires OR NOT hoopcheck_deletion_private.apple_step6_fresh_prep_no_effect() THEN RETURN NULL; END IF;
 f:=gen_random_uuid();
 UPDATE hoopcheck_deletion_private.worker_state SET fence=f,lease_until=clock_timestamp()+interval '5 minutes',failure_code=NULL WHERE request_id=p_request;
 UPDATE public.account_deletion_requests SET status='processing',updated_at=now() WHERE id=p_request;
 UPDATE hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit SET prep_claimed_at=clock_timestamp(),prep_fence=f WHERE singleton AND prep_expires>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact recovery preparation expired'; END IF;
 IF clock_timestamp()>=v.prep_expires THEN RAISE EXCEPTION 'Exact recovery preparation expired'; END IF;
 RETURN jsonb_build_object('requestId',p_request,'ownerId',p_owner,'fence',f,'policyVersion',version,'completed',jsonb_build_array());
END $f$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.read_exact_apple_step6_preparation(p_permit uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT jsonb_build_object('next_step',w.next_step,'lease_until',w.lease_until,'receipts',coalesce((SELECT jsonb_agg(jsonb_build_object('step',a.step_number,'receipt',a.receipt) ORDER BY a.step_number) FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=p_request),'[]'::jsonb))
 FROM hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit p JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=p.request_id
 WHERE hoopcheck_deletion_private.apple_step6_fresh_prep_prior_matches() AND auth.jwt()->>'role'='service_role' AND auth.jwt()->>'ref'='oibsppyngtbfaitlxlvl' AND auth.jwt()->>'iss'='supabase' AND p.singleton AND p.permit=p_permit AND p.prep_run=p_run AND p.prep_revision=p_revision AND p.prep_expires>clock_timestamp()
 AND p.request_id=p_request AND p.owner_id=p_owner AND p.prep_fence=p_fence AND p.prep_claimed_at IS NOT NULL
 AND w.next_step BETWEEN 1 AND 6 AND public.assert_account_deletion_worker(p_request,p_owner,p_fence)
$f$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.apple_step6_fresh_qualification_matches(p jsonb)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_deletion_private.apple_step6_fresh_prep_prior_matches()
 AND NOT EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit'),('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit')) z(rel) LEFT JOIN pg_class c ON c.oid=to_regclass(z.rel) WHERE c.oid IS NULL OR NOT c.relrowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')
 AND NOT EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) a(role) CROSS JOIN (VALUES('hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit'),('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit')) z(rel) WHERE has_table_privilege(a.role,z.rel,'SELECT,INSERT,UPDATE,DELETE'))
 AND NOT EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit','guard_apple_step6_fresh_prep_recovery','hoopcheck_deletion_private.guard_apple_step6_fresh_prep_recovery()'),('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit','guard_apple_step6_fresh_qualification_permit','hoopcheck_deletion_private.guard_apple_step6_qualification_permit()'),('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit','guard_apple_step6_fresh_qualification_insert','hoopcheck_deletion_private.guard_apple_step6_fresh_qualification_insert()')) z(rel,trig,fn) WHERE NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass(z.rel) AND t.tgname=z.trig AND t.tgfoid=to_regprocedure(z.fn) AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgqual IS NULL))
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit f WHERE f.singleton AND f.permit::text=p->>'prep_permit'
 AND f.owner_id::text=p->>'owner_id' AND f.request_id::text=p->>'request_id'
 AND f.intake_run=p->>'intake_run_id' AND f.intake_revision=p->>'intake_revision'
 AND f.prep_run=p->>'prep_run_id' AND f.prep_revision=p->>'prep_revision' AND f.prep_fence::text=p->>'prep_fence'
 AND f.sealed_at IS NOT NULL AND f.prep_claimed_at IS NOT NULL
 AND p->>'run_id' NOT IN(f.intake_run,f.prep_run,'52086781443')
 AND p->>'future_fence'<>f.prep_fence::text
 AND (p->>'issued_at')::timestamptz>=f.prep_claimed_at AND (p->>'issued_at')::timestamptz<=clock_timestamp()
 AND (p->>'expires_at')::timestamptz>clock_timestamp()
 AND p->>'consumed_at' IS NULL AND p->>'transport_hash' IS NULL
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.id<>f.request_id AND r.status IN('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit h WHERE h.request_id=r.id))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit h WHERE h.permit=f.permit OR h.request_id=f.request_id OR h.owner_id=f.owner_id OR p->>'run_id' IN(h.intake_run,h.prep_run) OR p->>'future_fence'=h.prep_fence::text)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_permits h WHERE p->>'run_id'=h.run_id OR p->>'future_fence'=h.future_fence::text OR p->>'immutable_origin'=h.immutable_origin OR p->>'deployment_id'=h.deployment_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit h WHERE p->>'run_id'=h.run_id OR p->>'future_fence'=h.future_fence::text OR p->>'immutable_origin'=h.immutable_origin OR p->>'deployment_id'=h.deployment_id)),false);
$f$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_qualification_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF current_user<>'postgres' OR NOT hoopcheck_deletion_private.apple_step6_fresh_qualification_matches(to_jsonb(NEW))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_qualification_permit)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit p WHERE p.singleton AND p.permit=NEW.prep_permit AND p.owner_id=NEW.owner_id AND p.request_id=NEW.request_id AND p.intake_run=NEW.intake_run_id AND p.intake_revision=NEW.intake_revision AND p.intake_reserved_at IS NOT NULL AND p.sealed_at>=p.intake_reserved_at AND p.sealed_at<p.intake_expires AND p.prep_claimed_at>=p.sealed_at AND p.prep_claimed_at<p.prep_expires AND p.prep_fence=NEW.prep_fence AND p.prep_run=NEW.prep_run_id AND p.prep_revision=NEW.prep_revision)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id WHERE w.request_id=NEW.request_id AND r.user_id=NEW.owner_id AND r.status='processing' AND r.scheduled_for<=clock_timestamp() AND w.policy_version=NEW.policy_version AND w.next_step=6 AND w.fence=NEW.prep_fence AND w.lease_until<=clock_timestamp() AND w.retry_after<=clock_timestamp() AND w.apple_step6_transport_hash IS NULL AND NOT w.apple_step6_transport_consumed)
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=NEW.request_id)<>5
 OR EXISTS(SELECT FROM (VALUES(1,'approved_full_deletion_scope'),(2,'completion_contact_captured'),(3,'full_account_write_freeze_verified'),(4,'auth_sessions_absent_and_login_blocked'),(5,'lawful_billing_retention_proof_verified')) x(step,receipt) WHERE NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts t WHERE t.request_id=NEW.request_id AND t.step_number=x.step AND t.receipt=x.receipt))
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=NEW.request_id AND f.owner_id=NEW.owner_id)
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=NEW.owner_id AND lower(u.email)='d5-step6-'||NEW.prep_permit::text||'@example.invalid' AND u.role='authenticated' AND u.email_confirmed_at IS NOT NULL AND u.banned_until>clock_timestamp())
 OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=NEW.owner_id) OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id=NEW.owner_id::text)
 OR EXISTS(SELECT FROM auth.identities i WHERE i.user_id=NEW.owner_id AND i.provider='apple') OR EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault a WHERE a.owner_id=NEW.owner_id)
 THEN RAISE EXCEPTION 'Exact qualification recovery arm held'; END IF;
 RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION public.claim_exact_apple_step6_qualification(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_hash text,p_run_id text,p_revision text,p_origin text,p_deployment_id text,p_target text,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopcheck_deletion_private.apple_step6_qualification_permits; w hoopcheck_deletion_private.worker_state; now_at timestamptz; 
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF NOT hoopcheck_deletion_private.apple_step6_fresh_prep_prior_matches() OR current_setting('role',true) IS DISTINCT FROM 'service_role' OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false; END IF;
 IF p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR NOT coalesce(p_hash ~ '^[a-f0-9]{64}$',false) OR NOT coalesce(p_run_id ~ '^[1-9][0-9]{0,19}$',false)
 OR NOT coalesce(p_revision ~ '^[a-f0-9]{40}$',false) OR NOT coalesce(p_origin ~ '^https://hoopcheck-apple-sandbox-[a-z0-9]{9}-hoopcheck[.]vercel[.]app$',false)
 OR NOT coalesce(p_deployment_id ~ '^dpl_[A-Za-z0-9]+$',false) OR p_target IS DISTINCT FROM 'apple-step6-qualification'
 OR p_action IS NULL OR p_action NOT IN ('ready','claim_and_reserve') THEN RETURN false; END IF;
 -- Reuse exact installed transport readiness/proof pins; refuse drift.
 IF NOT EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('public.account_deletion_apple_step6_transport(uuid,uuid,uuid,text,text,text)') AND md5(f.prosrc)='e4b02979585f4c7a56bb827580c1de80' AND pg_get_userbyid(f.proowner)='postgres' AND f.prosecdef AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR public.account_deletion_apple_step6_transport(NULL,NULL,NULL,NULL,NULL,'ready') IS DISTINCT FROM true
 OR EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit'),('hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit'),('hoopcheck_deletion_private.worker_state')) x(rel)
   LEFT JOIN pg_class c ON c.oid=to_regclass(x.rel) WHERE c.oid IS NULL OR NOT c.relrowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role)
  CROSS JOIN (VALUES('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit'),('hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit'),('hoopcheck_deletion_private.worker_state')) x(rel)
  WHERE has_table_privilege(r.role,x.rel,'SELECT,INSERT,UPDATE,DELETE')) THEN RETURN false; END IF;
 -- Same owner advisory lock before row locks as frozen/Apple transport.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 -- Prevent any concurrent worker-state writer during this exact transaction.
 -- The external exclusive Test hold remains mandatory afterwards.
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO q FROM hoopcheck_deletion_private.apple_step6_fresh_qualification_permit WHERE request_id=p_request AND owner_id=p_owner AND policy_version=p_policy AND future_fence=p_fence
 AND run_id=p_run_id AND revision=p_revision AND immutable_origin=p_origin AND deployment_id=p_deployment_id AND target=p_target FOR UPDATE NOWAIT;
 IF NOT FOUND OR NOT hoopcheck_deletion_private.apple_step6_fresh_qualification_matches(to_jsonb(q)) THEN RETURN false; END IF;
 IF q.consumed_at IS NOT NULL OR q.transport_hash IS NOT NULL THEN RETURN false; END IF;
 -- Exact sealed and consumed preparatory operator permit, never changed here.
 PERFORM 1 FROM hoopcheck_deletion_private.apple_step6_fresh_prep_recovery_permit prep WHERE prep.singleton AND prep.permit=q.prep_permit AND prep.owner_id=p_owner AND prep.request_id=p_request
 AND prep.intake_run=q.intake_run_id AND prep.intake_revision=q.intake_revision AND prep.intake_reserved_at IS NOT NULL
 AND prep.sealed_at>=prep.intake_reserved_at AND prep.sealed_at<prep.intake_expires AND prep.prep_claimed_at>=prep.sealed_at AND prep.prep_claimed_at<prep.prep_expires
 AND q.issued_at>=prep.prep_claimed_at AND prep.prep_fence=q.prep_fence AND prep.prep_run=q.prep_run_id AND prep.prep_revision=q.prep_revision FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT w0.* INTO w FROM hoopcheck_deletion_private.worker_state w0 JOIN public.account_deletion_requests r ON r.id=w0.request_id
 WHERE w0.request_id=p_request AND r.user_id=p_owner AND r.status='processing' AND r.scheduled_for<=clock_timestamp() AND w0.policy_version=p_policy AND w0.next_step=6
 AND w0.fence=q.prep_fence AND w0.lease_until IS NOT NULL AND w0.lease_until<=clock_timestamp() AND w0.retry_after<=clock_timestamp()
 AND w0.apple_step6_transport_hash IS NULL AND NOT w0.apple_step6_transport_consumed
 FOR UPDATE OF w0,r NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.worker_config c WHERE c.singleton AND c.worker_enabled AND c.policy_version=p_policy FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 now_at:=clock_timestamp();
 IF q.issued_at>now_at OR q.expires_at<=now_at OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state other WHERE other.request_id<>p_request AND other.lease_until>now_at)
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request)<>5
 OR EXISTS(SELECT FROM (VALUES(1,'approved_full_deletion_scope'),(2,'completion_contact_captured'),(3,'full_account_write_freeze_verified'),(4,'auth_sessions_absent_and_login_blocked'),(5,'lawful_billing_retention_proof_verified')) expected(step,receipt)
 WHERE NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request AND r.step_number=expected.step AND r.receipt=expected.receipt))
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=p_owner AND (s.not_after IS NULL OR s.not_after>now_at))
 OR EXISTS(SELECT FROM auth.identities i WHERE i.user_id=p_owner AND i.provider='apple')
 OR EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault a WHERE a.owner_id=p_owner)
 THEN RETURN false; END IF;
 IF (NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND lower(u.email)='d5-step6-'||q.prep_permit::text||'@example.invalid' AND u.role='authenticated' AND u.email_confirmed_at IS NOT NULL AND u.banned_until>clock_timestamp())
 OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=p_owner)
 OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id=p_owner::text)
 OR NOT hoopcheck_deletion_private.apple_step6_fresh_qualification_matches(to_jsonb(q))) THEN RETURN false; END IF;
 IF p_action='ready' THEN RETURN true; END IF;
 -- Start ordinary five-minute lease only now, after protected preflight.
 -- The existing fence-change trigger clears any old transport fields.
 UPDATE hoopcheck_deletion_private.worker_state SET fence=p_fence,lease_until=now_at+interval '5 minutes',failure_code=NULL WHERE request_id=p_request AND fence=q.prep_fence;
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification lease held'; END IF;
 -- Existing function repeats real live lease, exact Step6, five receipts,
 -- frozen-account and no-session gates. Any false/exception rolls back all.
 IF public.account_deletion_apple_step6_transport(p_request,p_owner,p_fence,p_policy,p_hash,'reserve') IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Qualification reservation held'; END IF;
 IF q.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Qualification permit expired'; END IF;
 UPDATE hoopcheck_deletion_private.apple_step6_fresh_qualification_permit SET consumed_at=clock_timestamp(),transport_hash=p_hash
 WHERE request_id=p_request AND run_id=p_run_id AND future_fence=p_fence AND consumed_at IS NULL AND transport_hash IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification permit held'; END IF;
 RETURN true;
END $f$;
-- Existing intake RPC, protected workflow and runner are unchanged. No new rows on install.
ROLLBACK;
