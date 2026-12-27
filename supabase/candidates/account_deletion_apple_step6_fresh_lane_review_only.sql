-- REVIEW ONLY / exact Test-only second sterile lane. Rollback by default.
-- Exhausted original and recovery permits preserved; no old request replay.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
SET LOCAL search_path='';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.apple_step6_preparation_permit,hoopcheck_deletion_private.apple_step6_qualification_permits,hoopcheck_deletion_private.apple_step6_qualification_recovery_permit IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $g$
BEGIN
 IF current_user<>'postgres' OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR to_regclass('hoopcheck_deletion_private.apple_step6_fresh_preparation_permit') IS NOT NULL
 OR to_regclass('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit') IS NOT NULL
 OR EXISTS(SELECT FROM (VALUES
 ('hoopcheck_deletion_private.apple_step6_prep_intake(uuid,text,text,text,uuid,uuid)','8a872a94338db05ead183b375d7030e3'),
 ('hoopcheck_deletion_private.claim_exact_apple_step6_preparation(uuid,text,text,uuid,uuid)','fec394f9eb9135aca37481c1a908dca4'),
 ('hoopcheck_deletion_private.read_exact_apple_step6_preparation(uuid,text,text,uuid,uuid,uuid)','3c3428afcca4fe25584c1c27bafcc58e'),
 ('public.claim_exact_apple_step6_qualification(uuid,uuid,uuid,text,text,text,text,text,text,text,text)','33981b0be7f2f052166d25a1824b292d')) v(sig,digest)
 LEFT JOIN pg_proc f ON f.oid=to_regprocedure(v.sig)
 WHERE f.oid IS NULL OR md5(f.prosrc)<>v.digest OR NOT f.prosecdef OR pg_get_userbyid(f.proowner)<>'postgres' OR f.proconfig IS DISTINCT FROM ARRAY['search_path=""'] OR f.proacl::text IS DISTINCT FROM '{postgres=X/postgres,service_role=X/postgres}')
 OR EXISTS(SELECT FROM (VALUES
 ('hoopcheck_deletion_private.claim_account_deletion_worker()','3e2790c106144b251e00c30b69087df4',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_deletion_private.checkpoint_account_deletion_worker(uuid,uuid,uuid,text,text)','09358a51ec32ff651a440022ebebda2f',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)','d7f86e9e4d6240bee08ccc56ad319d8d',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.account_deletion_apple_step6_transport(uuid,uuid,uuid,text,text,text)','e4b02979585f4c7a56bb827580c1de80',true,'{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_deletion_private.guard_apple_step6_qualification_permit()','b07ca09d42a58c617a24e24763914c18',false,'{postgres=X/postgres}')) v(sig,digest,definer,acl)
 LEFT JOIN pg_proc f ON f.oid=to_regprocedure(v.sig)
 WHERE f.oid IS NULL OR md5(f.prosrc)<>v.digest OR f.prosecdef IS DISTINCT FROM v.definer OR pg_get_userbyid(f.proowner)<>'postgres' OR f.proconfig IS DISTINCT FROM ARRAY['search_path=""'] OR f.proacl::text IS DISTINCT FROM v.acl)
 THEN RAISE EXCEPTION 'Exact fresh lane prerequisites held'; END IF;
END $g$;
-- An exact immutable historical exception, not a general open-request bypass.
CREATE FUNCTION hoopcheck_deletion_private.apple_step6_fresh_history_matches()
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(
 NOT EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_preparation_permit'),('hoopcheck_deletion_private.apple_step6_qualification_permits'),('hoopcheck_deletion_private.apple_step6_qualification_recovery_permit'),('hoopcheck_deletion_private.worker_state')) z(rel) LEFT JOIN pg_class c ON c.oid=to_regclass(z.rel) WHERE c.oid IS NULL OR NOT c.relrowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')
 AND NOT EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) a(role) CROSS JOIN (VALUES('hoopcheck_deletion_private.apple_step6_preparation_permit'),('hoopcheck_deletion_private.apple_step6_qualification_permits'),('hoopcheck_deletion_private.apple_step6_qualification_recovery_permit'),('hoopcheck_deletion_private.worker_state')) z(rel) WHERE has_table_privilege(a.role,z.rel,'SELECT,INSERT,UPDATE,DELETE'))
 AND (SELECT count(*) FROM hoopcheck_deletion_private.apple_step6_preparation_permit)=1
 AND (SELECT count(*) FROM hoopcheck_deletion_private.apple_step6_qualification_permits)=1
 AND (SELECT count(*) FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit)=1
 AND (SELECT md5(string_agg(md5((to_jsonb(x)-ARRAY['apple_step6_transport_hash','apple_step6_transport_consumed'])::text),',' ORDER BY x.request_id)) FROM hoopcheck_deletion_private.worker_state x WHERE x.next_step=13)='fdd5e13c43ccbce6edb7e11874c02e68'
 AND (SELECT md5(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.step_number)) FROM hoopcheck_deletion_private.worker_receipts t JOIN hoopcheck_deletion_private.worker_state x ON x.request_id=t.request_id WHERE x.next_step=13)='c5cce1b3bc07c02aceef084a5c2c99d1'
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit p
 JOIN hoopcheck_deletion_private.apple_step6_qualification_permits o USING(request_id)
 JOIN hoopcheck_deletion_private.apple_step6_qualification_recovery_permit q USING(request_id)
 JOIN hoopcheck_deletion_private.worker_state w USING(request_id)
 JOIN public.account_deletion_requests r ON r.id=p.request_id
 WHERE md5(to_jsonb(p)::text)='ce41ba2b72b150f0187f192f2179c94c'
 AND md5(to_jsonb(o)::text)='4c5b39652fb88c6b1deef11dd4903dc8'
 AND md5(to_jsonb(q)::text)='6e8f04025bcb21e3d0a75125cccede91'
 AND md5(to_jsonb(w)::text)='82a4d338214feca209d0300c10b7f72b'
 AND md5(to_jsonb(r)::text)='c546c54cda13f073a2ddcb90b0e07044'
 AND o.expires_at<=clock_timestamp() AND q.expires_at<=clock_timestamp()
 AND o.consumed_at IS NULL AND o.transport_hash IS NULL AND q.consumed_at IS NULL AND q.transport_hash IS NULL
 AND w.next_step=6 AND w.fence=p.prep_fence AND w.lease_until<=clock_timestamp() AND w.apple_step6_transport_hash IS NULL AND NOT w.apple_step6_transport_consumed
 AND (SELECT md5(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.step_number)) FROM hoopcheck_deletion_private.worker_receipts t WHERE t.request_id=p.request_id)='e03877ca0a86c47116dbe2b027cf66bb'
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p.request_id AND f.owner_id=p.owner_id)
 AND EXISTS(SELECT FROM auth.users u WHERE u.id=p.owner_id AND lower(u.email)='d5-step6-'||p.permit::text||'@example.invalid' AND u.banned_until>clock_timestamp())
 AND NOT EXISTS(SELECT FROM auth.sessions z WHERE z.user_id=p.owner_id)
 AND NOT EXISTS(SELECT FROM auth.refresh_tokens z WHERE z.user_id=p.owner_id::text)
 AND NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault z WHERE z.owner_id=p.owner_id)),false);
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.apple_step6_fresh_history_matches() FROM PUBLIC,anon,authenticated,service_role;
DO $g$ BEGIN IF NOT hoopcheck_deletion_private.apple_step6_fresh_history_matches() THEN RAISE EXCEPTION 'Exact exhausted history held'; END IF; END $g$;
CREATE TABLE hoopcheck_deletion_private.apple_step6_fresh_preparation_permit
 (LIKE hoopcheck_deletion_private.apple_step6_preparation_permit INCLUDING ALL);
ALTER TABLE hoopcheck_deletion_private.apple_step6_fresh_preparation_permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.apple_step6_fresh_preparation_permit FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_deletion_private.apple_step6_fresh_qualification_permit
 (LIKE hoopcheck_deletion_private.apple_step6_qualification_permits INCLUDING ALL);
CREATE UNIQUE INDEX apple_step6_fresh_qualification_singleton ON hoopcheck_deletion_private.apple_step6_fresh_qualification_permit ((true));
ALTER TABLE hoopcheck_deletion_private.apple_step6_fresh_qualification_permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.apple_step6_fresh_qualification_permit FROM PUBLIC,anon,authenticated,service_role;
-- A fresh intake permit is immutable except the four monotonic transitions.
CREATE FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_preparation()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF current_user<>'postgres' OR TG_OP='DELETE' OR NOT hoopcheck_deletion_private.apple_step6_fresh_history_matches() THEN RAISE EXCEPTION 'Fresh preparation immutable/held'; END IF;
 IF TG_OP='INSERT' THEN
  LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit p WHERE p.permit=NEW.permit OR p.intake_run=NEW.intake_run OR p.prep_run=NEW.intake_run)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_permits q WHERE q.run_id=NEW.intake_run)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit q WHERE q.run_id=NEW.intake_run)
   OR NEW.intake_expires<=clock_timestamp() OR NEW.intake_expires>clock_timestamp()+interval '10 minutes'
   OR NEW.intake_reserved_at IS NOT NULL OR NEW.owner_id IS NOT NULL OR NEW.request_id IS NOT NULL OR NEW.sealed_at IS NOT NULL OR NEW.prep_run IS NOT NULL OR NEW.prep_claimed_at IS NOT NULL
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
   OR EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.status IN('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit p WHERE p.request_id=r.id))
  THEN RAISE EXCEPTION 'Fresh preparation insert held'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.permit<>OLD.permit OR NEW.intake_run<>OLD.intake_run OR NEW.intake_revision<>OLD.intake_revision OR NEW.intake_expires<>OLD.intake_expires OR NEW.singleton<>OLD.singleton THEN RAISE EXCEPTION 'Fresh preparation immutable'; END IF;
 IF OLD.intake_reserved_at IS NULL AND NEW.intake_reserved_at IS NOT NULL AND NEW.intake_reserved_at<=clock_timestamp() AND NEW.intake_reserved_at<NEW.intake_expires AND (to_jsonb(NEW)-'intake_reserved_at')=(to_jsonb(OLD)-'intake_reserved_at') THEN RETURN NEW; END IF;
 IF OLD.intake_reserved_at IS NOT NULL AND OLD.sealed_at IS NULL AND NEW.sealed_at>=OLD.intake_reserved_at AND NEW.sealed_at<NEW.intake_expires AND NEW.sealed_at<=clock_timestamp()
 AND NEW.owner_id IS NOT NULL AND NEW.request_id IS NOT NULL
 AND EXISTS(SELECT FROM auth.users u WHERE u.id=NEW.owner_id AND lower(u.email)='d5-step6-'||NEW.permit::text||'@example.invalid' AND u.email_confirmed_at IS NOT NULL AND u.role='authenticated' AND u.created_at>=OLD.intake_reserved_at)
 AND EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.id=NEW.request_id AND r.user_id=NEW.owner_id AND r.status='pending' AND r.scheduled_for<=clock_timestamp() AND r.created_at>=OLD.intake_reserved_at)
 AND NOT EXISTS(SELECT FROM auth.sessions z WHERE z.user_id=NEW.owner_id) AND NOT EXISTS(SELECT FROM auth.refresh_tokens z WHERE z.user_id=NEW.owner_id::text)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state x WHERE x.request_id=NEW.request_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit p WHERE p.owner_id=NEW.owner_id OR p.request_id=NEW.request_id)
 AND (to_jsonb(NEW)-ARRAY['owner_id','request_id','sealed_at'])=(to_jsonb(OLD)-ARRAY['owner_id','request_id','sealed_at']) THEN RETURN NEW; END IF;
 IF OLD.sealed_at IS NOT NULL AND OLD.prep_run IS NULL AND NEW.prep_run IS NOT NULL AND NEW.prep_run<>NEW.intake_run AND NEW.prep_expires>clock_timestamp() AND NEW.prep_expires<=clock_timestamp()+interval '10 minutes'
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit p WHERE p.intake_run=NEW.prep_run OR p.prep_run=NEW.prep_run)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_permits q WHERE q.run_id=NEW.prep_run)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit q WHERE q.run_id=NEW.prep_run)
 AND (to_jsonb(NEW)-ARRAY['prep_run','prep_revision','prep_expires'])=(to_jsonb(OLD)-ARRAY['prep_run','prep_revision','prep_expires']) THEN RETURN NEW; END IF;
 IF OLD.prep_run IS NOT NULL AND OLD.prep_claimed_at IS NULL AND NEW.prep_claimed_at>=OLD.sealed_at AND NEW.prep_claimed_at<OLD.prep_expires AND NEW.prep_claimed_at<=clock_timestamp()
 AND NEW.prep_fence IS NOT NULL
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id WHERE w.request_id=NEW.request_id AND r.user_id=NEW.owner_id AND r.status='processing' AND w.fence=NEW.prep_fence AND w.lease_until>clock_timestamp() AND w.next_step=1 AND w.approved_at>=OLD.sealed_at)
 AND (to_jsonb(NEW)-ARRAY['prep_claimed_at','prep_fence'])=(to_jsonb(OLD)-ARRAY['prep_claimed_at','prep_fence']) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Fresh preparation immutable';
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_preparation() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_apple_step6_fresh_preparation BEFORE INSERT OR UPDATE OR DELETE ON hoopcheck_deletion_private.apple_step6_fresh_preparation_permit FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_preparation();

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.apple_step6_prep_intake(p_permit uuid,p_run text,p_revision text,p_mode text,p_owner uuid,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE v hoopcheck_deletion_private.apple_step6_fresh_preparation_permit%ROWTYPE;
 e text; now_at timestamptz:=clock_timestamp();
BEGIN
 IF NOT hoopcheck_deletion_private.apple_step6_fresh_history_matches() OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' OR p_mode IS NULL OR p_mode NOT IN('reserve','seal') THEN RETURN NULL; END IF;
 SELECT * INTO v FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit p
 WHERE p.singleton AND p.permit=p_permit AND p.intake_run=p_run AND p.intake_revision=p_revision
 AND p.intake_expires>now_at AND p.intake_expires<=now_at+interval '10 minutes' FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 e:='d5-step6-'||v.permit::text||'@example.invalid';
 IF p_mode='reserve' THEN
  LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF p_owner IS NOT NULL OR p_request IS NOT NULL OR v.intake_reserved_at IS NOT NULL OR v.sealed_at IS NOT NULL
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.lease_until>now_at)
   OR EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.status IN('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit h WHERE h.request_id=r.id))
   OR EXISTS(SELECT FROM auth.users u WHERE lower(u.email)=e)
  THEN RETURN NULL; END IF;
  UPDATE hoopcheck_deletion_private.apple_step6_fresh_preparation_permit SET intake_reserved_at=now_at WHERE singleton;
  RETURN jsonb_build_object('state','reserved','email',e);
 END IF;
 IF v.intake_reserved_at IS NULL OR v.sealed_at IS NOT NULL OR p_owner IS NULL OR p_request IS NULL
  OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND lower(u.email)=e AND u.email_confirmed_at IS NOT NULL AND u.role='authenticated' AND u.created_at>=v.intake_reserved_at)
  OR NOT EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.id=p_request AND r.user_id=p_owner AND r.status='pending' AND r.scheduled_for<=now_at AND r.created_at>=v.intake_reserved_at)
  OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=p_owner)
  OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id=p_owner::text)
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request)
 THEN RETURN NULL; END IF;
 UPDATE hoopcheck_deletion_private.apple_step6_fresh_preparation_permit SET owner_id=p_owner,request_id=p_request,sealed_at=now_at WHERE singleton;
 RETURN jsonb_build_object('state','sealed','owner_id',p_owner,'request_id',p_request);
END $f$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.claim_exact_apple_step6_preparation(p_permit uuid,p_run text,p_revision text,p_request uuid,p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE v hoopcheck_deletion_private.apple_step6_fresh_preparation_permit%ROWTYPE;
 f uuid; version text; now_at timestamptz:=clock_timestamp();
BEGIN
 IF NOT hoopcheck_deletion_private.apple_step6_fresh_history_matches() OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN NULL; END IF;
 SELECT * INTO v FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit p WHERE p.singleton AND p.permit=p_permit AND p.prep_run=p_run AND p.prep_revision=p_revision
 AND p.prep_expires>now_at AND p.prep_expires<=now_at+interval '10 minutes' AND p.owner_id=p_owner AND p.request_id=p_request AND p.sealed_at IS NOT NULL AND p.prep_claimed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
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
 FOR UPDATE OF r,w;
 IF NOT FOUND THEN RETURN NULL; END IF;
 f:=gen_random_uuid();
 UPDATE hoopcheck_deletion_private.worker_state SET fence=f,lease_until=clock_timestamp()+interval '5 minutes',failure_code=NULL WHERE request_id=p_request;
 UPDATE public.account_deletion_requests SET status='processing',updated_at=now() WHERE id=p_request;
 UPDATE hoopcheck_deletion_private.apple_step6_fresh_preparation_permit SET prep_claimed_at=now_at,prep_fence=f WHERE singleton;
 RETURN jsonb_build_object('requestId',p_request,'ownerId',p_owner,'fence',f,'policyVersion',version,'completed',jsonb_build_array());
END $f$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.read_exact_apple_step6_preparation(p_permit uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT jsonb_build_object('next_step',w.next_step,'lease_until',w.lease_until,'receipts',coalesce((SELECT jsonb_agg(jsonb_build_object('step',a.step_number,'receipt',a.receipt) ORDER BY a.step_number) FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=p_request),'[]'::jsonb))
 FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit p JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=p.request_id
 WHERE hoopcheck_deletion_private.apple_step6_fresh_history_matches() AND auth.jwt()->>'role'='service_role' AND auth.jwt()->>'ref'='oibsppyngtbfaitlxlvl' AND auth.jwt()->>'iss'='supabase' AND p.singleton AND p.permit=p_permit AND p.prep_run=p_run AND p.prep_revision=p_revision AND p.prep_expires>clock_timestamp()
 AND p.request_id=p_request AND p.owner_id=p_owner AND p.prep_fence=p_fence AND p.prep_claimed_at IS NOT NULL
 AND w.next_step BETWEEN 1 AND 6 AND public.assert_account_deletion_worker(p_request,p_owner,p_fence)
$f$;

CREATE FUNCTION hoopcheck_deletion_private.apple_step6_fresh_qualification_matches(p jsonb)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(hoopcheck_deletion_private.apple_step6_fresh_history_matches()
 AND NOT EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_fresh_preparation_permit'),('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit')) z(rel) LEFT JOIN pg_class c ON c.oid=to_regclass(z.rel) WHERE c.oid IS NULL OR NOT c.relrowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')
 AND NOT EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) a(role) CROSS JOIN (VALUES('hoopcheck_deletion_private.apple_step6_fresh_preparation_permit'),('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit')) z(rel) WHERE has_table_privilege(a.role,z.rel,'SELECT,INSERT,UPDATE,DELETE'))
 AND NOT EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_fresh_preparation_permit','guard_apple_step6_fresh_preparation','hoopcheck_deletion_private.guard_apple_step6_fresh_preparation()'),('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit','guard_apple_step6_fresh_qualification_permit','hoopcheck_deletion_private.guard_apple_step6_qualification_permit()'),('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit','guard_apple_step6_fresh_qualification_insert','hoopcheck_deletion_private.guard_apple_step6_fresh_qualification_insert()')) z(rel,trig,fn) WHERE NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass(z.rel) AND t.tgname=z.trig AND t.tgfoid=to_regprocedure(z.fn) AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgqual IS NULL))
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit f WHERE f.singleton AND f.permit::text=p->>'prep_permit'
 AND f.owner_id::text=p->>'owner_id' AND f.request_id::text=p->>'request_id'
 AND f.intake_run=p->>'intake_run_id' AND f.intake_revision=p->>'intake_revision'
 AND f.prep_run=p->>'prep_run_id' AND f.prep_revision=p->>'prep_revision' AND f.prep_fence::text=p->>'prep_fence'
 AND f.sealed_at IS NOT NULL AND f.prep_claimed_at IS NOT NULL
 AND p->>'run_id' NOT IN(f.intake_run,f.prep_run)
 AND p->>'future_fence'<>f.prep_fence::text
 AND (p->>'issued_at')::timestamptz>=f.prep_claimed_at AND (p->>'issued_at')::timestamptz<=clock_timestamp()
 AND (p->>'expires_at')::timestamptz>clock_timestamp()
 AND p->>'consumed_at' IS NULL AND p->>'transport_hash' IS NULL
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.id<>f.request_id AND r.status IN('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit h WHERE h.request_id=r.id))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit h WHERE h.permit=f.permit OR h.request_id=f.request_id OR h.owner_id=f.owner_id OR p->>'run_id' IN(h.intake_run,h.prep_run) OR p->>'future_fence'=h.prep_fence::text)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_permits h WHERE p->>'run_id'=h.run_id OR p->>'future_fence'=h.future_fence::text OR p->>'immutable_origin'=h.immutable_origin OR p->>'deployment_id'=h.deployment_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit h WHERE p->>'run_id'=h.run_id OR p->>'future_fence'=h.future_fence::text OR p->>'immutable_origin'=h.immutable_origin OR p->>'deployment_id'=h.deployment_id)),false);
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.apple_step6_fresh_qualification_matches(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_qualification_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF current_user<>'postgres' OR NOT hoopcheck_deletion_private.apple_step6_fresh_qualification_matches(to_jsonb(NEW))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_qualification_permit)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit p WHERE p.singleton AND p.permit=NEW.prep_permit AND p.owner_id=NEW.owner_id AND p.request_id=NEW.request_id AND p.intake_run=NEW.intake_run_id AND p.intake_revision=NEW.intake_revision AND p.intake_reserved_at IS NOT NULL AND p.sealed_at>=p.intake_reserved_at AND p.sealed_at<p.intake_expires AND p.prep_claimed_at>=p.sealed_at AND p.prep_claimed_at<p.prep_expires AND p.prep_fence=NEW.prep_fence AND p.prep_run=NEW.prep_run_id AND p.prep_revision=NEW.prep_revision)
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
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_qualification_insert() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_apple_step6_fresh_qualification_insert BEFORE INSERT ON hoopcheck_deletion_private.apple_step6_fresh_qualification_permit FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_apple_step6_fresh_qualification_insert();
CREATE TRIGGER guard_apple_step6_fresh_qualification_permit BEFORE UPDATE OR DELETE ON hoopcheck_deletion_private.apple_step6_fresh_qualification_permit FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_apple_step6_qualification_permit();
CREATE OR REPLACE FUNCTION public.claim_exact_apple_step6_qualification(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_hash text,p_run_id text,p_revision text,p_origin text,p_deployment_id text,p_target text,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopcheck_deletion_private.apple_step6_qualification_permits; w hoopcheck_deletion_private.worker_state; now_at timestamptz; 
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF NOT hoopcheck_deletion_private.apple_step6_fresh_history_matches() OR current_setting('role',true) IS DISTINCT FROM 'service_role' OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false; END IF;
 IF p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR NOT coalesce(p_hash ~ '^[a-f0-9]{64}$',false) OR NOT coalesce(p_run_id ~ '^[1-9][0-9]{0,19}$',false)
 OR NOT coalesce(p_revision ~ '^[a-f0-9]{40}$',false) OR NOT coalesce(p_origin ~ '^https://hoopcheck-apple-sandbox-[a-z0-9]{9}-hoopcheck[.]vercel[.]app$',false)
 OR NOT coalesce(p_deployment_id ~ '^dpl_[A-Za-z0-9]+$',false) OR p_target IS DISTINCT FROM 'apple-step6-qualification'
 OR p_action IS NULL OR p_action NOT IN ('ready','claim_and_reserve') THEN RETURN false; END IF;
 -- Reuse exact installed transport readiness/proof pins; refuse drift.
 IF NOT EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('public.account_deletion_apple_step6_transport(uuid,uuid,uuid,text,text,text)') AND md5(f.prosrc)='e4b02979585f4c7a56bb827580c1de80' AND pg_get_userbyid(f.proowner)='postgres' AND f.prosecdef AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR public.account_deletion_apple_step6_transport(NULL,NULL,NULL,NULL,NULL,'ready') IS DISTINCT FROM true
 OR EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit'),('hoopcheck_deletion_private.apple_step6_fresh_preparation_permit'),('hoopcheck_deletion_private.worker_state')) x(rel)
   LEFT JOIN pg_class c ON c.oid=to_regclass(x.rel) WHERE c.oid IS NULL OR NOT c.relrowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role)
  CROSS JOIN (VALUES('hoopcheck_deletion_private.apple_step6_fresh_qualification_permit'),('hoopcheck_deletion_private.apple_step6_fresh_preparation_permit'),('hoopcheck_deletion_private.worker_state')) x(rel)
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
 PERFORM 1 FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit prep WHERE prep.singleton AND prep.permit=q.prep_permit AND prep.owner_id=p_owner AND prep.request_id=p_request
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
-- Functions retain exact service-role-only grants from prior installed source.
ROLLBACK;
