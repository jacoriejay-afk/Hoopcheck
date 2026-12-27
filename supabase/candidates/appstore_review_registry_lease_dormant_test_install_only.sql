-- HOOPCHECK TEST ONLY — OWNER-APPROVED DORMANT REGISTRY AND LEASE INSTALL.
-- Exact isolated project oibsppyngtbfaitlxlvl, selected externally by authorized management connector;
-- internally pinned to observed Test cluster system identifier and database OID. NEVER install in production.
-- Requires the separately reviewed, successful rollback rehearsal plus explicit owner approval. No reviewer
-- subject, enrollment, key, Apple operation/writer, UI selector, data access overlay, or feature activation.
-- Source rehearsal: commit 98fcf211640defd0a1eb3d806853cf3d82ce1a9c, PR #1920.
-- Sources: cohort registry blob 1e99038a96f0878cbdaa9a4bafc7482cab668bdf, session lease blob a2abc2d4c1e3f9dc20a9f9683c3f6b062df8b4cf.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='35s';
DO $preflight$
DECLARE x record; actual text;
BEGIN
 IF current_database() <> 'postgres' OR (SELECT oid FROM pg_database WHERE datname=current_database()) <> 5
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 THEN RAISE EXCEPTION 'Wrong database cluster: isolated Test identity required'; END IF;
 IF current_user <> 'postgres' OR to_regnamespace('hoopcheck_app_review_private') IS NOT NULL
 OR to_regnamespace('hoopcheck_review_private') IS NULL
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_broker')
 OR to_regclass('public.app_review_cohort_disconnected_fixture_marker') IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON p.pronamespace=n.oid WHERE n.nspname='public' AND p.proname IN ('app_review_is_subject','app_review_resource_authorized','app_review_bind_session_lease','app_review_has_session_lease','app_review_begin_apple_operation','app_review_commit_apple_operation'))
 THEN RAISE EXCEPTION 'Review rehearsal preimage mismatch'; END IF;
 FOR x IN SELECT * FROM (VALUES
 ('public.confirm_active_account_session()','d6f85c8c11635218e426131638268f52'),
 ('public.get_current_user_admin_role()','852fc7b7151ab5ea082585709f20a249'),
 ('hoopcheck_deletion_private.active_caller_session()','29bec7238dad13817146f8eb1585db03'),
 ('hoopcheck_deletion_private.caller_not_frozen()','e322a4ef0553bbcca948a94d28a8f1dc'),
 ('hoopcheck_security.mfa_satisfied()','86be516e80772e4a4f5f098424ccf1a0'),
 ('auth.uid()','ea3b41bf29e2ad573067939329aa088e'),
 ('auth.jwt()','20054548ba2003f61a6bcb472175700b'),
 ('extensions.hmac(bytea,bytea,text)','791ceef3f202e631f7cc11017fbf00de'),
 ('public.apple_record_membership(uuid,text,text,jsonb,jsonb)','c85e5532c7f0f2bae821f69908856748'),
 ('public.apple_take_purchase_intent(uuid)','a2cd32e85a3250128fe8a606dc83e13a')) q(signature,expected)
 LOOP
  SELECT md5(pg_get_functiondef(to_regprocedure(x.signature))) INTO actual;
  IF actual IS DISTINCT FROM x.expected THEN RAISE EXCEPTION 'Review prerequisite definition drift: %',x.signature; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid WHERE d.classid='pg_proc'::regclass AND d.objid='extensions.hmac(bytea,bytea,text)'::regprocedure AND d.deptype='e' AND e.extname='pgcrypto' AND e.extversion='1.3' AND e.extnamespace='extensions'::regnamespace)
 THEN RAISE EXCEPTION 'Exact pgcrypto extension member required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.admin_roles'::regclass AND relrowsecurity AND relowner='postgres'::regrole)
 THEN RAISE EXCEPTION 'Admin witness preimage mismatch'; END IF;
END $preflight$;
CREATE ROLE hoopcheck_app_review_broker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT hoopcheck_app_review_broker TO postgres WITH SET TRUE, INHERIT FALSE;
CREATE SCHEMA hoopcheck_app_review_private;
REVOKE ALL ON SCHEMA hoopcheck_app_review_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE,CREATE ON SCHEMA hoopcheck_app_review_private TO hoopcheck_app_review_broker;
GRANT USAGE ON SCHEMA extensions TO hoopcheck_app_review_broker;
GRANT CREATE ON SCHEMA public TO hoopcheck_app_review_broker;
-- Canonical auth schema is Supabase-managed and postgres lacks auth schema grant option.
-- These three private, no-argument witnesses use pinned provider functions; they return
-- only caller identity, the narrow claim subset, and an exact boolean. No auth-table
-- grants, arbitrary-user input, raw credentials, service key, staff access or public EXECUTE.
CREATE FUNCTION hoopcheck_app_review_private.caller_uid()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT auth.uid() $$;
CREATE FUNCTION hoopcheck_app_review_private.caller_claims()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('sub',j->'sub','iss',j->'iss','aud',j->'aud','role',j->'role','is_anonymous',j->'is_anonymous','aal',j->'aal','session_id',j->'session_id','exp',j->'exp')
 || CASE WHEN j ? 'client_id' THEN '{"client_id":null}'::jsonb ELSE '{}'::jsonb END FROM (SELECT auth.jwt() AS j) x
$$;
CREATE FUNCTION hoopcheck_app_review_private.caller_active_non_staff_mfa()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE AND public.get_current_user_admin_role() IS NULL,false)
$$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.caller_uid(),hoopcheck_app_review_private.caller_claims(),hoopcheck_app_review_private.caller_active_non_staff_mfa() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_app_review_private.caller_uid(),hoopcheck_app_review_private.caller_claims(),hoopcheck_app_review_private.caller_active_non_staff_mfa() TO hoopcheck_app_review_broker;
CREATE TABLE hoopcheck_app_review_private.settings(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_app_review_private.settings DEFAULT VALUES;
-- Keep the subject as a tombstone even when enrollment is disabled, expired
-- or revoked. Never silently turn a retired reviewer into unrestricted QA.
CREATE TABLE hoopcheck_app_review_private.subjects(
 owner_id uuid PRIMARY KEY,
 designated_at timestamptz NOT NULL DEFAULT now(),
 retired_at timestamptz
);
CREATE TABLE hoopcheck_app_review_private.enrollments(
 singleton boolean NOT NULL DEFAULT true UNIQUE CHECK(singleton),
 owner_id uuid PRIMARY KEY REFERENCES hoopcheck_app_review_private.subjects(owner_id),
 generation text NOT NULL CHECK(generation ~ '^[A-Za-z0-9_-]{16,128}$'),
 issuer text NOT NULL CHECK(issuer='https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1'),
 created_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at>created_at AND expires_at<=created_at+interval '14 days'),
 revoked_at timestamptz,
 UNIQUE(owner_id,generation)
);
CREATE TABLE hoopcheck_app_review_private.sessions(
 owner_id uuid NOT NULL,
 generation text NOT NULL,
 session_id uuid NOT NULL,
 bound_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at>bound_at AND expires_at<=bound_at+interval '5 minutes'),
 revoked_at timestamptz,
 PRIMARY KEY(owner_id,generation,session_id),
 FOREIGN KEY(owner_id,generation) REFERENCES hoopcheck_app_review_private.enrollments(owner_id,generation)
);
-- Minimal first accepted resource-class shape only. No broad public content,
-- market, chat, storage or media scope is inferred from an Apple entitlement.
-- More classes require actual resource ownership facts and signed RLS tests.
CREATE TABLE hoopcheck_app_review_private.resources(
 owner_id uuid NOT NULL,
 generation text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('own-profile','own-membership')),
 resource_id uuid NOT NULL,
 resource_owner uuid NOT NULL CHECK(resource_owner=owner_id AND resource_id=owner_id),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 PRIMARY KEY(owner_id,generation,kind,resource_id,resource_owner),
 FOREIGN KEY(owner_id,generation) REFERENCES hoopcheck_app_review_private.enrollments(owner_id,generation)
);
ALTER TABLE hoopcheck_app_review_private.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_app_review_private.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_app_review_private.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_app_review_private.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_app_review_private.resources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_app_review_private FROM PUBLIC,anon,authenticated,service_role;

-- Terminal review registries are fixture-only until the protected retention
-- and deletion contract is separately reviewed. A retired subject must never
-- disappear into the ordinary QA path, including before its first enrollment.
-- Only a fresh server-verified lease binder may extend an unrevoked session
-- in the operational design; this trigger additionally prevents backwards
-- lease changes and irreversible-state resurrection. The existing one-cohort
-- schema remains unchanged: a future generation requires separate review.
CREATE FUNCTION hoopcheck_app_review_private.registry_terminal()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $terminal$
BEGIN
 IF TG_OP IN ('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'Review registry is terminal'; END IF;
 IF TG_TABLE_NAME='subjects' THEN
  IF OLD.retired_at IS NOT NULL OR NEW.retired_at IS NULL
  OR OLD.owner_id IS DISTINCT FROM NEW.owner_id
  OR OLD.designated_at IS DISTINCT FROM NEW.designated_at
  THEN RAISE EXCEPTION 'Review subject is terminal'; END IF;
 ELSIF TG_TABLE_NAME='sessions' THEN
  IF OLD.revoked_at IS NOT NULL
  OR OLD.owner_id IS DISTINCT FROM NEW.owner_id
  OR OLD.generation IS DISTINCT FROM NEW.generation
  OR OLD.session_id IS DISTINCT FROM NEW.session_id
  THEN RAISE EXCEPTION 'Review session is terminal'; END IF;
  IF NEW.revoked_at IS NOT NULL THEN
   IF OLD.bound_at IS DISTINCT FROM NEW.bound_at OR OLD.expires_at IS DISTINCT FROM NEW.expires_at
   THEN RAISE EXCEPTION 'Review session is terminal'; END IF;
  ELSIF NEW.bound_at<OLD.bound_at OR NEW.expires_at<=OLD.expires_at
  THEN RAISE EXCEPTION 'Review session is terminal'; END IF;
 ELSIF TG_TABLE_NAME IN ('enrollments','resources') THEN
  IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
  OR (to_jsonb(OLD)-'revoked_at') IS DISTINCT FROM (to_jsonb(NEW)-'revoked_at')
  THEN RAISE EXCEPTION 'Review registry is terminal'; END IF;
 ELSE RAISE EXCEPTION 'Review registry is terminal';
 END IF;
 RETURN NEW;
END $terminal$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.registry_terminal() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER subjects_terminal BEFORE UPDATE OR DELETE ON hoopcheck_app_review_private.subjects FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal();
CREATE TRIGGER enrollments_terminal BEFORE UPDATE OR DELETE ON hoopcheck_app_review_private.enrollments FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal();
CREATE TRIGGER sessions_terminal BEFORE UPDATE OR DELETE ON hoopcheck_app_review_private.sessions FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal();
CREATE TRIGGER resources_terminal BEFORE UPDATE OR DELETE ON hoopcheck_app_review_private.resources FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal();
CREATE TRIGGER subjects_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.subjects FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal();
CREATE TRIGGER enrollments_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.enrollments FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal();
CREATE TRIGGER sessions_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.sessions FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal();
CREATE TRIGGER resources_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.resources FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal();


-- This check returns only whether the current signed identity is a registered
-- review subject; no arbitrary owner ID lookup. It returns true after revocation
-- or retirement, so future restrictive policies cannot fall back to QA.
CREATE FUNCTION public.app_review_is_subject()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT hoopcheck_app_review_private.caller_uid() IS NOT NULL AND EXISTS(
  SELECT 1 FROM hoopcheck_app_review_private.subjects s WHERE s.owner_id=hoopcheck_app_review_private.caller_uid()
 );
$$;
REVOKE ALL ON FUNCTION public.app_review_is_subject() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_is_subject() TO authenticated;

-- Exact JWT + currently bound lease, not a client-supplied owner/session.
-- The existing project-authoritative session RPC MUST be verified before
-- actual installation. No READ/WRITE is allowed solely by HMAC or paid tier.
CREATE FUNCTION hoopcheck_app_review_private.current_generation()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT e.generation
 FROM hoopcheck_app_review_private.settings c
 JOIN hoopcheck_app_review_private.subjects s ON s.owner_id=hoopcheck_app_review_private.caller_uid()
 JOIN hoopcheck_app_review_private.enrollments e ON e.owner_id=s.owner_id
 JOIN hoopcheck_app_review_private.sessions l ON l.owner_id=e.owner_id AND l.generation=e.generation
 WHERE c.singleton AND c.enabled AND s.retired_at IS NULL
 AND e.revoked_at IS NULL AND e.created_at<=now() AND e.expires_at>now()
 AND l.revoked_at IS NULL AND l.bound_at<=now() AND l.expires_at>now()
 AND l.session_id::text=hoopcheck_app_review_private.caller_claims()->>'session_id'
 AND hoopcheck_app_review_private.caller_claims()->>'iss'=e.issuer
 AND hoopcheck_app_review_private.caller_claims()->>'sub'=s.owner_id::text
 AND hoopcheck_app_review_private.caller_claims()->>'aud'='authenticated' AND hoopcheck_app_review_private.caller_claims()->>'role'='authenticated'
 AND hoopcheck_app_review_private.caller_claims()->>'is_anonymous'='false'
 AND hoopcheck_app_review_private.caller_claims()->>'aal' IN ('aal1','aal2')
 
 AND NOT (hoopcheck_app_review_private.caller_claims() ? 'client_id')
 AND CASE WHEN (hoopcheck_app_review_private.caller_claims()->>'exp') ~ '^[0-9]{1,12}$'
          THEN (hoopcheck_app_review_private.caller_claims()->>'exp')::numeric>extract(epoch from now())
          ELSE false END
 AND hoopcheck_app_review_private.caller_active_non_staff_mfa() IS TRUE;
$$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.current_generation() FROM PUBLIC,anon,authenticated,service_role;

-- Read-only extra gate: use the real row identity AND real row owner as args
-- in future restrictive RLS, alongside existing RLS. This function is NOT
-- permission for a user to supply a target and obtain a row. No generic grant
-- API or registry mutation function is provided.
CREATE FUNCTION public.app_review_resource_authorized(p_kind text,p_resource_id uuid,p_resource_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
   SELECT 1 FROM hoopcheck_app_review_private.resources r
   WHERE r.owner_id=hoopcheck_app_review_private.caller_uid()
   AND r.generation=hoopcheck_app_review_private.current_generation()
   AND r.kind=p_kind AND r.resource_id=p_resource_id AND r.resource_owner=p_resource_owner
   AND r.revoked_at IS NULL AND r.expires_at>now()
 );
$$;
REVOKE ALL ON FUNCTION public.app_review_resource_authorized(text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_resource_authorized(text,uuid,uuid) TO authenticated;

-- No actual app table policies are installed. Exact baseline/resource
-- ownership proofs are required before each restrictive overlay; do not
-- blanket-install this file. Fixture test retains transaction only locally.

CREATE TABLE hoopcheck_app_review_private.lease_keys(
 owner_id uuid NOT NULL,
 generation text NOT NULL,
 api_origin text NOT NULL CHECK(api_origin ~ '^https://[a-z0-9.-]+$'),
 signing_key bytea NOT NULL CHECK(octet_length(signing_key)=32),
 revoked_at timestamptz,
 PRIMARY KEY(owner_id,generation),
 FOREIGN KEY(owner_id,generation) REFERENCES hoopcheck_app_review_private.enrollments(owner_id,generation)
);
ALTER TABLE hoopcheck_app_review_private.lease_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_app_review_private.lease_keys FROM PUBLIC,anon,authenticated,service_role;
-- A generation key cannot be overwritten, deleted or silently reactivated.
-- The protected operator may revoke once; any future enrollment requires a
-- separately approved generation and retained terminal identity tombstone.
CREATE FUNCTION hoopcheck_app_review_private.lease_key_terminal()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Review generation key is terminal'; END IF;
 IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
 OR OLD.owner_id IS DISTINCT FROM NEW.owner_id OR OLD.generation IS DISTINCT FROM NEW.generation
 OR OLD.api_origin IS DISTINCT FROM NEW.api_origin OR OLD.signing_key IS DISTINCT FROM NEW.signing_key
 THEN RAISE EXCEPTION 'Review generation key is terminal'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.lease_key_terminal() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER lease_key_terminal BEFORE UPDATE OR DELETE ON hoopcheck_app_review_private.lease_keys FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.lease_key_terminal();


-- Called as the REAL signed Test subject with the proof issued by the
-- existing server cohort endpoint. No caller supplied owner, session, role,
-- generation, resource or tier parameters; all derive from signed facts.
-- The HMAC is supplementary to the active signed JWT and current registry.
-- Actual deployment must use the reviewed pgcrypto extension, NOT a fixture
-- implementation; secret value must never be returned, logged or SQL text.
CREATE FUNCTION public.app_review_bind_session_lease(p_proof text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $bind$
DECLARE
 j jsonb := hoopcheck_app_review_private.caller_claims();
 uid uuid := hoopcheck_app_review_private.caller_uid();
 sid uuid;
 cfg record;
 encoded text;
 mac_text text;
 mac bytea;
 expected bytea;
 fields jsonb;
 exp_ms numeric;
 exp_at timestamptz;
 t timestamptz := clock_timestamp();
 diff integer := 0;
 i integer;
BEGIN
 IF uid IS NULL OR j->>'sub' IS DISTINCT FROM uid::text
 OR j->>'iss' IS DISTINCT FROM 'https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1'
 OR j->>'aud' IS DISTINCT FROM 'authenticated' OR j->>'role' IS DISTINCT FROM 'authenticated'
 OR j->>'is_anonymous' IS DISTINCT FROM 'false' OR j ? 'client_id'
 OR coalesce(j->>'aal','') NOT IN ('aal1','aal2')
 OR coalesce(j->>'session_id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 OR coalesce(j->>'exp','') !~ '^[0-9]{1,12}$'
 OR hoopcheck_app_review_private.caller_active_non_staff_mfa() IS DISTINCT FROM true
 OR p_proof IS NULL OR length(p_proof)>2048 OR p_proof !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$'
 THEN RETURN false; END IF;
 IF (j->>'exp')::numeric<=extract(epoch FROM t) THEN RETURN false; END IF;
 sid := (j->>'session_id')::uuid;

 -- Lock the exact approval rows until lease write completes. A protected
 -- revoke/retire/key replacement cannot race successful stale issuance.
 SELECT e.generation,e.issuer,e.expires_at,k.api_origin,k.signing_key
 INTO cfg
 FROM hoopcheck_app_review_private.settings c
 JOIN hoopcheck_app_review_private.subjects s ON s.owner_id=uid
 JOIN hoopcheck_app_review_private.enrollments e ON e.owner_id=s.owner_id
 JOIN hoopcheck_app_review_private.lease_keys k ON k.owner_id=e.owner_id AND k.generation=e.generation
 WHERE c.singleton AND c.enabled AND s.retired_at IS NULL AND k.revoked_at IS NULL
 AND e.revoked_at IS NULL AND e.created_at<=t AND e.expires_at>t
 FOR SHARE OF c,s,e,k;
 IF NOT FOUND THEN RETURN false; END IF;
 encoded:=split_part(p_proof,'.',1);
 mac_text:=split_part(p_proof,'.',2);
 -- Canonical base64url; reject excess padding, alternate encodings and
 -- signed data from a different proof domain.
 BEGIN
  mac:=decode(translate(mac_text,'-_','+/')||'=','base64');
  IF octet_length(mac)<>32 OR rtrim(translate(replace(encode(mac,'base64'),E'\n',''),'+/','-_'),'=')<>mac_text THEN RETURN false; END IF;
  expected:=extensions.hmac(convert_to('hoopcheck/apple-review/cohort/v1','UTF8')||decode('00','hex')||convert_to(encoded,'UTF8'),cfg.signing_key,'sha256');
  IF octet_length(expected)<>32 THEN RETURN false; END IF;
  FOR i IN 0..31 LOOP diff:=diff | (get_byte(mac,i)#get_byte(expected,i)); END LOOP;
  IF diff<>0 THEN RETURN false; END IF;
  fields:=convert_from(decode(translate(encoded,'-_','+/')||repeat('=',(4-length(encoded)%4)%4),'base64'),'UTF8')::jsonb;
 EXCEPTION WHEN OTHERS THEN RETURN false;
 END;
 IF jsonb_typeof(fields) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(fields)<>7
 OR fields->0 IS DISTINCT FROM '1'::jsonb
 OR fields->1 IS DISTINCT FROM to_jsonb(cfg.issuer)
 OR fields->2 IS DISTINCT FROM to_jsonb(cfg.api_origin)
 OR fields->3 IS DISTINCT FROM to_jsonb(uid::text)
 OR fields->4 IS DISTINCT FROM to_jsonb(sid::text)
 OR fields->5 IS DISTINCT FROM to_jsonb(cfg.generation)
 OR jsonb_typeof(fields->6) IS DISTINCT FROM 'number'
 OR coalesce(fields->>6,'') !~ '^[0-9]{1,16}$'
 THEN RETURN false; END IF;
 exp_ms:=(fields->>6)::numeric;
 IF exp_ms<=extract(epoch FROM t)*1000 OR exp_ms>extract(epoch FROM (t+interval '5 minutes'))*1000
 OR exp_ms>extract(epoch FROM cfg.expires_at)*1000 OR exp_ms>(j->>'exp')::numeric*1000
 THEN RETURN false; END IF;
 exp_at:=to_timestamp((exp_ms/1000)::double precision);

 -- Renew only to a newly verified, longer expiry. Same/older proof is
 -- idempotent; never extend based on current time, never clear revocation.
 INSERT INTO hoopcheck_app_review_private.sessions(owner_id,generation,session_id,bound_at,expires_at)
 VALUES(uid,cfg.generation,sid,t,exp_at)
 ON CONFLICT(owner_id,generation,session_id) DO UPDATE
 SET bound_at=excluded.bound_at,expires_at=excluded.expires_at
 WHERE hoopcheck_app_review_private.sessions.revoked_at IS NULL
 AND hoopcheck_app_review_private.sessions.expires_at<excluded.expires_at;
 RETURN EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions l
 WHERE l.owner_id=uid AND l.generation=cfg.generation AND l.session_id=sid
 AND l.revoked_at IS NULL AND l.bound_at<=t AND l.expires_at>=exp_at);
END $bind$;
REVOKE ALL ON FUNCTION public.app_review_bind_session_lease(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_bind_session_lease(text) TO authenticated;

-- Missing key or retired generation must immediately deny all resource reads.
CREATE OR REPLACE FUNCTION hoopcheck_app_review_private.current_generation()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT e.generation
 FROM hoopcheck_app_review_private.settings c
 JOIN hoopcheck_app_review_private.subjects s ON s.owner_id=hoopcheck_app_review_private.caller_uid()
 JOIN hoopcheck_app_review_private.enrollments e ON e.owner_id=s.owner_id
 JOIN hoopcheck_app_review_private.sessions l ON l.owner_id=e.owner_id AND l.generation=e.generation
 JOIN hoopcheck_app_review_private.lease_keys k ON k.owner_id=e.owner_id AND k.generation=e.generation
 WHERE c.singleton AND c.enabled AND s.retired_at IS NULL AND k.revoked_at IS NULL
 AND e.revoked_at IS NULL AND e.created_at<=now() AND e.expires_at>now()
 AND l.revoked_at IS NULL AND l.bound_at<=now() AND l.expires_at>now()
 AND l.session_id::text=hoopcheck_app_review_private.caller_claims()->>'session_id'
 AND hoopcheck_app_review_private.caller_claims()->>'iss'=e.issuer
 AND hoopcheck_app_review_private.caller_claims()->>'sub'=s.owner_id::text
 AND hoopcheck_app_review_private.caller_claims()->>'aud'='authenticated' AND hoopcheck_app_review_private.caller_claims()->>'role'='authenticated'
 AND hoopcheck_app_review_private.caller_claims()->>'is_anonymous'='false'
 AND hoopcheck_app_review_private.caller_claims()->>'aal' IN ('aal1','aal2')
 
 AND NOT (hoopcheck_app_review_private.caller_claims() ? 'client_id')
 AND CASE WHEN (hoopcheck_app_review_private.caller_claims()->>'exp') ~ '^[0-9]{1,12}$'
          THEN (hoopcheck_app_review_private.caller_claims()->>'exp')::numeric>extract(epoch from now())
          ELSE false END
 AND hoopcheck_app_review_private.caller_active_non_staff_mfa() IS TRUE;
$$;

-- Current lease only; never treat true as resource authorization. Existing
-- resource policies still require specific reviewed kind, row id and owner.
CREATE FUNCTION public.app_review_has_session_lease(p_generation text,p_expires_at_ms bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(p_generation=hoopcheck_app_review_private.current_generation() AND EXISTS(
  SELECT 1 FROM hoopcheck_app_review_private.sessions l
  WHERE l.owner_id=hoopcheck_app_review_private.caller_uid() AND l.generation=p_generation
  AND l.session_id::text=hoopcheck_app_review_private.caller_claims()->>'session_id'
  AND l.revoked_at IS NULL
  AND p_expires_at_ms>extract(epoch FROM now())*1000
  AND p_expires_at_ms<=extract(epoch FROM l.expires_at)*1000
 ),false)
$$;
REVOKE ALL ON FUNCTION public.app_review_has_session_lease(text,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_has_session_lease(text,bigint) TO authenticated;

CREATE TRIGGER lease_key_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.lease_keys FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal();
-- The role owns only the new private registry relations and the narrow broker functions.
ALTER TABLE hoopcheck_app_review_private.settings OWNER TO hoopcheck_app_review_broker;
ALTER TABLE hoopcheck_app_review_private.subjects OWNER TO hoopcheck_app_review_broker;
ALTER TABLE hoopcheck_app_review_private.enrollments OWNER TO hoopcheck_app_review_broker;
ALTER TABLE hoopcheck_app_review_private.sessions OWNER TO hoopcheck_app_review_broker;
ALTER TABLE hoopcheck_app_review_private.resources OWNER TO hoopcheck_app_review_broker;
ALTER TABLE hoopcheck_app_review_private.lease_keys OWNER TO hoopcheck_app_review_broker;
ALTER FUNCTION hoopcheck_app_review_private.registry_terminal() OWNER TO hoopcheck_app_review_broker;
ALTER FUNCTION hoopcheck_app_review_private.lease_key_terminal() OWNER TO hoopcheck_app_review_broker;
ALTER FUNCTION hoopcheck_app_review_private.current_generation() OWNER TO hoopcheck_app_review_broker;
ALTER FUNCTION public.app_review_is_subject() OWNER TO hoopcheck_app_review_broker;
ALTER FUNCTION public.app_review_resource_authorized(text,uuid,uuid) OWNER TO hoopcheck_app_review_broker;
ALTER FUNCTION public.app_review_bind_session_lease(text) OWNER TO hoopcheck_app_review_broker;
ALTER FUNCTION public.app_review_has_session_lease(text,bigint) OWNER TO hoopcheck_app_review_broker;
REVOKE CREATE ON SCHEMA public FROM hoopcheck_app_review_broker;
REVOKE CREATE ON SCHEMA hoopcheck_app_review_private FROM hoopcheck_app_review_broker;
-- Assert actual privileges before executing a negative caller-only check.
DO $assert$
DECLARE f text; role_name text;
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='hoopcheck_app_review_broker' AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit)) 
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member='hoopcheck_app_review_broker'::regrole)
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE m.roleid='hoopcheck_app_review_broker'::regrole AND r.rolname<>'postgres')
 OR has_schema_privilege('hoopcheck_app_review_broker','public','CREATE')
 OR has_schema_privilege('hoopcheck_app_review_broker','hoopcheck_app_review_private','CREATE')
 OR has_any_column_privilege('hoopcheck_app_review_broker','public.profiles','SELECT')
 OR has_any_column_privilege('hoopcheck_app_review_broker','public.admin_roles','SELECT')
 OR has_any_column_privilege('hoopcheck_app_review_broker','auth.users','SELECT')
 THEN RAISE EXCEPTION 'Restricted owner boundary failed'; END IF;
 FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
   IF has_schema_privilege(role_name,'hoopcheck_app_review_private','USAGE') THEN RAISE EXCEPTION 'Private schema exposed'; END IF;
   FOR f IN SELECT unnest(ARRAY['hoopcheck_app_review_private.caller_uid()','hoopcheck_app_review_private.caller_claims()','hoopcheck_app_review_private.caller_active_non_staff_mfa()','hoopcheck_app_review_private.current_generation()']) LOOP
    IF has_function_privilege(role_name,f,'EXECUTE') THEN RAISE EXCEPTION 'Private witness exposed'; END IF;
   END LOOP;
   FOR f IN SELECT unnest(ARRAY['public.app_review_is_subject()','public.app_review_resource_authorized(text,uuid,uuid)','public.app_review_bind_session_lease(text)','public.app_review_has_session_lease(text,bigint)']) LOOP
    IF has_function_privilege(role_name,f,'EXECUTE') IS DISTINCT FROM (role_name='authenticated') THEN RAISE EXCEPTION 'Public broker ACL mismatch'; END IF;
   END LOOP;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys) THEN RAISE EXCEPTION 'Dormant registry invariant failed'; END IF;
END $assert$;
-- This negative check is not a signed provider test and cannot demonstrate a successful enrollment.
-- Empty claims: prove that the actual exported entrypoints fail closed.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{}',true);
DO $negative$ BEGIN
 IF public.app_review_is_subject() IS DISTINCT FROM false OR public.app_review_resource_authorized('own-profile','00000000-0000-4000-8000-000000000000','00000000-0000-4000-8000-000000000000') IS DISTINCT FROM false OR public.app_review_bind_session_lease('invalid') IS DISTINCT FROM false OR public.app_review_has_session_lease('no-generation',0) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Unauthenticated/unbound caller denial failed'; END IF;
END $negative$;
RESET ROLE;
DO $postimage$
DECLARE f text; t text; role_name text;
BEGIN
 FOR t IN SELECT unnest(ARRAY['settings','subjects','enrollments','sessions','resources','lease_keys']) LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_app_review_private' AND c.relname=t AND c.relrowsecurity AND c.relowner='hoopcheck_app_review_broker'::regrole) THEN RAISE EXCEPTION 'Registry ownership or RLS mismatch'; END IF;
  FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
   IF has_table_privilege(role_name,'hoopcheck_app_review_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(role_name,'hoopcheck_app_review_private.'||t,'SELECT') THEN RAISE EXCEPTION 'Registry relation ACL mismatch'; END IF;
  END LOOP;
 END LOOP;
 FOR f IN SELECT unnest(ARRAY['public.app_review_is_subject()','public.app_review_resource_authorized(text,uuid,uuid)','public.app_review_bind_session_lease(text)','public.app_review_has_session_lease(text,bigint)','hoopcheck_app_review_private.current_generation()']) LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(f) AND proowner='hoopcheck_app_review_broker'::regrole AND prosecdef AND proconfig @> ARRAY['search_path=""']) THEN RAISE EXCEPTION 'Restricted broker ownership or search path mismatch'; END IF;
 END LOOP;
 IF md5(pg_get_functiondef('public.apple_take_purchase_intent(uuid)'::regprocedure)) IS DISTINCT FROM 'a2cd32e85a3250128fe8a606dc83e13a' OR md5(pg_get_functiondef('public.apple_record_membership(uuid,text,text,jsonb,jsonb)'::regprocedure)) IS DISTINCT FROM 'c85e5532c7f0f2bae821f69908856748'
 THEN RAISE EXCEPTION 'Existing Apple writers changed'; END IF;
END $postimage$;
SELECT 'PASS: exact Test cluster; default-dark empty restricted registry; invalid caller denied; Apple writers preserved' AS dormant_install;
COMMIT;
