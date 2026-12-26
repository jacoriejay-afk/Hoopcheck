-- DISCONNECTED FIXTURE-ONLY; do not install into any hosted project.
-- Extension of the isolated cohort registry fixture. A real install requires
-- exact Test project identity, installed pgcrypto/active-session/admin/MFA
-- definitions & ACLs, approved restricted function ownership, protected key
-- provisioning, and complete actual policy/resource inventory.
BEGIN;
DO $fixture$ BEGIN
 IF to_regclass('public.app_review_cohort_disconnected_fixture_marker') IS NULL
 OR to_regclass('hoopcheck_app_review_private.sessions') IS NULL
 OR to_regprocedure('extensions.hmac(bytea,bytea,text)') IS NULL THEN
  RAISE EXCEPTION 'Review lease broker is disconnected fixture-only';
 END IF;
END $fixture$;

-- A protected operator provisions the exact pre-enrolled generation and
-- independently pinned Review API origin. Never create a key on demand.
-- No application/service role may select or mutate this registry.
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
 j jsonb := auth.jwt();
 uid uuid := auth.uid();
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
 OR public.confirm_active_account_session() IS DISTINCT FROM true
 OR public.get_current_user_admin_role() IS NOT NULL
 OR (j->>'aal'<>'aal2' AND EXISTS(SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=uid AND f.status::text='verified'))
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
 JOIN hoopcheck_app_review_private.subjects s ON s.owner_id=auth.uid()
 JOIN hoopcheck_app_review_private.enrollments e ON e.owner_id=s.owner_id
 JOIN hoopcheck_app_review_private.sessions l ON l.owner_id=e.owner_id AND l.generation=e.generation
 JOIN hoopcheck_app_review_private.lease_keys k ON k.owner_id=e.owner_id AND k.generation=e.generation
 WHERE c.singleton AND c.enabled AND s.retired_at IS NULL AND k.revoked_at IS NULL
 AND e.revoked_at IS NULL AND e.created_at<=now() AND e.expires_at>now()
 AND l.revoked_at IS NULL AND l.bound_at<=now() AND l.expires_at>now()
 AND l.session_id::text=auth.jwt()->>'session_id'
 AND auth.jwt()->>'iss'=e.issuer
 AND auth.jwt()->>'sub'=s.owner_id::text
 AND auth.jwt()->>'aud'='authenticated' AND auth.jwt()->>'role'='authenticated'
 AND auth.jwt()->>'is_anonymous'='false'
 AND auth.jwt()->>'aal' IN ('aal1','aal2')
 AND (auth.jwt()->>'aal'='aal2' OR NOT EXISTS(SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=s.owner_id AND f.status::text='verified'))
 AND NOT (auth.jwt() ? 'client_id')
 AND CASE WHEN (auth.jwt()->>'exp') ~ '^[0-9]{1,12}$'
          THEN (auth.jwt()->>'exp')::numeric>extract(epoch from now())
          ELSE false END
 AND public.confirm_active_account_session() IS TRUE
 AND public.get_current_user_admin_role() IS NULL;
$$;

-- Current lease only; never treat true as resource authorization. Existing
-- resource policies still require specific reviewed kind, row id and owner.
CREATE FUNCTION public.app_review_has_session_lease(p_generation text,p_expires_at_ms bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(p_generation=hoopcheck_app_review_private.current_generation() AND EXISTS(
  SELECT 1 FROM hoopcheck_app_review_private.sessions l
  WHERE l.owner_id=auth.uid() AND l.generation=p_generation
  AND l.session_id::text=auth.jwt()->>'session_id'
  AND l.revoked_at IS NULL
  AND p_expires_at_ms>extract(epoch FROM now())*1000
  AND p_expires_at_ms<=extract(epoch FROM l.expires_at)*1000
 ),false)
$$;
REVOKE ALL ON FUNCTION public.app_review_has_session_lease(text,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.app_review_has_session_lease(text,bigint) TO authenticated;
ROLLBACK;
