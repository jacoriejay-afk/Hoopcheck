-- TEST ONLY / REVIEW AND ROLLBACK. One explicit recovery permit for the
-- proven pre-claim failure of run 52073319723, never a reset or generic retry.
-- Exact original permit and all receipts remain immutable. No provider,
-- checkpoint, general claim, new lease, grant seed, or row insert on install.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
SET LOCAL search_path='';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.apple_step6_qualification_permits IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $g$
BEGIN
 IF current_user<>'postgres' OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR to_regclass('hoopcheck_deletion_private.apple_step6_qualification_recovery_permit') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('public.claim_exact_apple_step6_qualification(uuid,uuid,uuid,text,text,text,text,text,text,text,text)') AND md5(f.prosrc)='b6f24549403b5c8a9207f4e9d605bc1a' AND pg_get_userbyid(f.proowner)='postgres' AND f.prosecdef AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('hoopcheck_deletion_private.guard_apple_step6_qualification_permit()') AND md5(f.prosrc)='b07ca09d42a58c617a24e24763914c18' AND pg_get_userbyid(f.proowner)='postgres' AND NOT f.prosecdef AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='hoopcheck_deletion_private.apple_step6_qualification_permits'::regclass AND t.tgname='guard_apple_step6_qualification_permit' AND t.tgfoid='hoopcheck_deletion_private.guard_apple_step6_qualification_permit()'::regprocedure AND t.tgtype=27 AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgqual IS NULL)
 OR NOT EXISTS(SELECT FROM pg_class c WHERE c.oid='hoopcheck_deletion_private.apple_step6_qualification_permits'::regclass AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres')
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role) WHERE has_table_privilege(r.role,'hoopcheck_deletion_private.apple_step6_qualification_permits','SELECT,INSERT,UPDATE,DELETE'))
 OR NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='hoopcheck_deletion_private.apple_step6_qualification_permits'::regclass AND c.contype='p' AND pg_get_constraintdef(c.oid)='PRIMARY KEY (request_id)')
 OR NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='hoopcheck_deletion_private.apple_step6_qualification_permits'::regclass AND c.contype='u' AND pg_get_constraintdef(c.oid)='UNIQUE (prep_permit)')
 OR (SELECT md5(string_agg(attname||':'||format_type(atttypid,atttypmod)||':'||attnotnull::text||':'||coalesce(pg_get_expr(d.adbin,d.adrelid),''),',' ORDER BY attnum)) FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='hoopcheck_deletion_private.apple_step6_qualification_permits'::regclass AND attnum>0 AND NOT attisdropped) IS DISTINCT FROM '8928422c169c60a09465ee4086fff51d'
 OR (SELECT md5(string_agg(conname||':'||pg_get_constraintdef(oid),',' ORDER BY conname)) FROM pg_constraint WHERE conrelid='hoopcheck_deletion_private.apple_step6_qualification_permits'::regclass) IS DISTINCT FROM '6623e316605f357fd23f64541b8786b5'
 OR (SELECT count(*) FROM hoopcheck_deletion_private.apple_step6_qualification_permits)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_permits q JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=q.request_id
 WHERE q.run_id='52073319723' AND q.revision='a1c1afdae270b529558a58e4f4b3fc069e9c5a84'
 AND q.immutable_origin='https://hoopcheck-apple-sandbox-57374h5jw-hoopcheck.vercel.app' AND q.deployment_id='dpl_5wQmG4j3ZMXS2T5Lbg5EdE8bKRd9'
 AND q.future_fence='213a9dbe-e45c-4d7f-b4f7-5364c6e90725'::uuid AND q.consumed_at IS NULL AND q.transport_hash IS NULL AND q.expires_at<=clock_timestamp()
 AND w.fence=q.prep_fence AND w.lease_until<=clock_timestamp() AND w.next_step=6 AND w.apple_step6_transport_hash IS NULL AND NOT w.apple_step6_transport_consumed)
 THEN RAISE EXCEPTION 'Exact historical qualification recovery baseline held'; END IF;
END $g$;

-- Separate one-row recovery relation; original request PK and prep uniqueness
-- remain unchanged. Same shape, constraints/defaults and immutable consume guard.
CREATE TABLE hoopcheck_deletion_private.apple_step6_qualification_recovery_permit
 (LIKE hoopcheck_deletion_private.apple_step6_qualification_permits INCLUDING ALL);
CREATE UNIQUE INDEX apple_step6_qualification_recovery_singleton ON hoopcheck_deletion_private.apple_step6_qualification_recovery_permit ((true));
ALTER TABLE hoopcheck_deletion_private.apple_step6_qualification_recovery_permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.apple_step6_qualification_recovery_permit FROM PUBLIC,anon,authenticated,service_role;

-- Internal caller only. The prior row remains locked/shared and exact at every
-- recovery arm/claim; no caller can substitute a different historical request.
CREATE FUNCTION hoopcheck_deletion_private.apple_step6_recovery_prior_matches(p jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE h hoopcheck_deletion_private.apple_step6_qualification_permits; omitted text[]:=ARRAY['future_fence','run_id','revision','immutable_origin','deployment_id','issued_at','expires_at','consumed_at','transport_hash'];
BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('hoopcheck_deletion_private.guard_apple_step6_qualification_permit()') AND md5(f.prosrc)='b07ca09d42a58c617a24e24763914c18' AND pg_get_userbyid(f.proowner)='postgres' AND NOT f.prosecdef AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres}')
 OR EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_qualification_permits'),('hoopcheck_deletion_private.apple_step6_qualification_recovery_permit')) x(rel) LEFT JOIN pg_class c ON c.oid=to_regclass(x.rel) WHERE c.oid IS NULL OR NOT c.relrowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role) CROSS JOIN (VALUES('hoopcheck_deletion_private.apple_step6_qualification_permits'),('hoopcheck_deletion_private.apple_step6_qualification_recovery_permit')) x(rel) WHERE has_table_privilege(r.role,x.rel,'SELECT,INSERT,UPDATE,DELETE'))
 OR EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_qualification_permits','guard_apple_step6_qualification_permit'),('hoopcheck_deletion_private.apple_step6_qualification_recovery_permit','guard_apple_step6_qualification_recovery_permit')) x(rel,trig) WHERE NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass(x.rel) AND t.tgname=x.trig AND t.tgfoid=to_regprocedure('hoopcheck_deletion_private.guard_apple_step6_qualification_permit()') AND t.tgtype=27 AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgqual IS NULL))
 THEN RETURN false; END IF;
 SELECT * INTO h FROM hoopcheck_deletion_private.apple_step6_qualification_permits
 WHERE run_id='52073319723' AND revision='a1c1afdae270b529558a58e4f4b3fc069e9c5a84'
 AND immutable_origin='https://hoopcheck-apple-sandbox-57374h5jw-hoopcheck.vercel.app' AND deployment_id='dpl_5wQmG4j3ZMXS2T5Lbg5EdE8bKRd9'
 AND future_fence='213a9dbe-e45c-4d7f-b4f7-5364c6e90725'::uuid AND consumed_at IS NULL AND transport_hash IS NULL AND expires_at<=clock_timestamp() FOR SHARE NOWAIT;
 IF NOT FOUND OR p IS NULL THEN RETURN false; END IF;
 RETURN coalesce((p-omitted)=(to_jsonb(h)-omitted) AND p->>'run_id'<>h.run_id AND p->>'revision'<>h.revision
 AND p->>'immutable_origin'<>h.immutable_origin AND p->>'deployment_id'<>h.deployment_id AND p->>'future_fence'<>h.future_fence::text
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_permits o WHERE o.run_id=p->>'run_id' OR o.future_fence::text=p->>'future_fence' OR o.immutable_origin=p->>'immutable_origin' OR o.deployment_id=p->>'deployment_id')
 AND (p->>'issued_at')::timestamptz>=h.expires_at AND (p->>'issued_at')::timestamptz<=clock_timestamp()
 AND (p->>'expires_at')::timestamptz>clock_timestamp() AND p->>'consumed_at' IS NULL AND p->>'transport_hash' IS NULL,false);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.apple_step6_recovery_prior_matches(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_apple_step6_qualification_recovery_permit BEFORE UPDATE OR DELETE ON hoopcheck_deletion_private.apple_step6_qualification_recovery_permit
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_apple_step6_qualification_permit();

-- Only postgres can insert a fresh exact row; ordinary worker or a third
-- attempt cannot arm this lane. No direct table access granted.
CREATE FUNCTION hoopcheck_deletion_private.guard_apple_step6_recovery_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF current_user<>'postgres' OR NOT hoopcheck_deletion_private.apple_step6_recovery_prior_matches(to_jsonb(NEW))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit p WHERE p.singleton AND p.permit=NEW.prep_permit AND p.owner_id=NEW.owner_id AND p.request_id=NEW.request_id AND p.intake_run=NEW.intake_run_id AND p.intake_revision=NEW.intake_revision AND p.intake_reserved_at IS NOT NULL AND p.sealed_at>=p.intake_reserved_at AND p.sealed_at<p.intake_expires AND p.prep_claimed_at>=p.sealed_at AND p.prep_claimed_at<p.prep_expires AND p.prep_fence=NEW.prep_fence AND p.prep_run=NEW.prep_run_id AND p.prep_revision=NEW.prep_revision)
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
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.guard_apple_step6_recovery_insert() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_apple_step6_recovery_insert BEFORE INSERT ON hoopcheck_deletion_private.apple_step6_qualification_recovery_permit FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_apple_step6_recovery_insert();

CREATE OR REPLACE FUNCTION public.claim_exact_apple_step6_qualification(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_hash text,p_run_id text,p_revision text,p_origin text,p_deployment_id text,p_target text,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopcheck_deletion_private.apple_step6_qualification_permits; w hoopcheck_deletion_private.worker_state; now_at timestamptz; recovery boolean:=false;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false; END IF;
 IF p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR NOT coalesce(p_hash ~ '^[a-f0-9]{64}$',false) OR NOT coalesce(p_run_id ~ '^[1-9][0-9]{0,19}$',false)
 OR NOT coalesce(p_revision ~ '^[a-f0-9]{40}$',false) OR NOT coalesce(p_origin ~ '^https://hoopcheck-apple-sandbox-[a-z0-9]{9}-hoopcheck[.]vercel[.]app$',false)
 OR NOT coalesce(p_deployment_id ~ '^dpl_[A-Za-z0-9]+$',false) OR p_target IS DISTINCT FROM 'apple-step6-qualification'
 OR p_action IS NULL OR p_action NOT IN ('ready','claim_and_reserve') THEN RETURN false; END IF;
 -- Reuse exact installed transport readiness/proof pins; refuse drift.
 IF NOT EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('public.account_deletion_apple_step6_transport(uuid,uuid,uuid,text,text,text)') AND md5(f.prosrc)='e4b02979585f4c7a56bb827580c1de80' AND pg_get_userbyid(f.proowner)='postgres' AND f.prosecdef AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR public.account_deletion_apple_step6_transport(NULL,NULL,NULL,NULL,NULL,'ready') IS DISTINCT FROM true
 OR EXISTS(SELECT FROM (VALUES('hoopcheck_deletion_private.apple_step6_qualification_permits'),('hoopcheck_deletion_private.apple_step6_preparation_permit'),('hoopcheck_deletion_private.worker_state')) x(rel)
   LEFT JOIN pg_class c ON c.oid=to_regclass(x.rel) WHERE c.oid IS NULL OR NOT c.relrowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role)
  CROSS JOIN (VALUES('hoopcheck_deletion_private.apple_step6_qualification_permits'),('hoopcheck_deletion_private.apple_step6_preparation_permit'),('hoopcheck_deletion_private.worker_state')) x(rel)
  WHERE has_table_privilege(r.role,x.rel,'SELECT,INSERT,UPDATE,DELETE')) THEN RETURN false; END IF;
 -- Same owner advisory lock before row locks as frozen/Apple transport.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 -- Prevent any concurrent worker-state writer during this exact transaction.
 -- The external exclusive Test hold remains mandatory afterwards.
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO q FROM hoopcheck_deletion_private.apple_step6_qualification_permits WHERE request_id=p_request AND owner_id=p_owner AND policy_version=p_policy AND future_fence=p_fence
 AND run_id=p_run_id AND revision=p_revision AND immutable_origin=p_origin AND deployment_id=p_deployment_id AND target=p_target FOR UPDATE NOWAIT;
 IF NOT FOUND THEN
  -- Separate immutable recovery row. Original (expired) permit is never reset,
  -- deleted or overwritten. The exact historical pre-claim denial is pinned.
  SELECT * INTO q FROM hoopcheck_deletion_private.apple_step6_qualification_recovery_permit WHERE request_id=p_request AND owner_id=p_owner AND policy_version=p_policy AND future_fence=p_fence
  AND run_id=p_run_id AND revision=p_revision AND immutable_origin=p_origin AND deployment_id=p_deployment_id AND target=p_target FOR UPDATE NOWAIT;
  IF NOT FOUND OR NOT hoopcheck_deletion_private.apple_step6_recovery_prior_matches(to_jsonb(q)) THEN RETURN false; END IF;
  recovery:=true;
 END IF;
 IF q.consumed_at IS NOT NULL OR q.transport_hash IS NOT NULL THEN RETURN false; END IF;
 -- Exact sealed and consumed preparatory operator permit, never changed here.
 PERFORM 1 FROM hoopcheck_deletion_private.apple_step6_preparation_permit prep WHERE prep.singleton AND prep.permit=q.prep_permit AND prep.owner_id=p_owner AND prep.request_id=p_request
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
 IF recovery AND (NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND lower(u.email)='d5-step6-'||q.prep_permit::text||'@example.invalid' AND u.role='authenticated' AND u.email_confirmed_at IS NOT NULL AND u.banned_until>clock_timestamp())
 OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=p_owner)
 OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id=p_owner::text)
 OR NOT hoopcheck_deletion_private.apple_step6_recovery_prior_matches(to_jsonb(q))) THEN RETURN false; END IF;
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
 IF recovery THEN
  UPDATE hoopcheck_deletion_private.apple_step6_qualification_recovery_permit SET consumed_at=clock_timestamp(),transport_hash=p_hash
  WHERE request_id=p_request AND run_id=p_run_id AND future_fence=p_fence AND consumed_at IS NULL AND transport_hash IS NULL;
 ELSE
  UPDATE hoopcheck_deletion_private.apple_step6_qualification_permits SET consumed_at=clock_timestamp(),transport_hash=p_hash
  WHERE request_id=p_request AND consumed_at IS NULL AND transport_hash IS NULL;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification permit held'; END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION public.claim_exact_apple_step6_qualification(uuid,uuid,uuid,text,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_exact_apple_step6_qualification(uuid,uuid,uuid,text,text,text,text,text,text,text,text) TO service_role;
ROLLBACK;
