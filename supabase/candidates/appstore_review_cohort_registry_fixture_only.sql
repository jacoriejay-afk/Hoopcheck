-- DISCONNECTED FIXTURE-ONLY SOURCE, not an install/migration.
-- Exact Test issuer oibsppyngtbfaitlxlvl. This file deliberately starts by
-- requiring the disposable fixture marker and ends with rollback. Real
-- installation requires separately reviewed exact Test project identity,
-- installed auth/session/admin helper definition hashes, ACLs, complete
-- RLS/storage/realtime inventory, dedicated restricted owner and approval.
-- A custom setting or this marker is NOT proof of a live Test project.
BEGIN;
DO $fixture$ BEGIN
 IF to_regclass('public.app_review_cohort_disconnected_fixture_marker') IS NULL
 OR to_regclass('auth.mfa_factors') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('public.get_current_user_admin_role()') IS NULL THEN
  RAISE EXCEPTION 'App Review registry is disconnected fixture-only; actual baseline held';
 END IF;
END $fixture$;
-- Dedicated App Review namespace. The isolated catalog already uses
-- hoopcheck_review_private for ordinary owner-review functions and grants.
-- Do not reuse, rename, or alter that existing schema.
CREATE SCHEMA hoopcheck_app_review_private;
REVOKE ALL ON SCHEMA hoopcheck_app_review_private FROM PUBLIC, anon, authenticated, service_role;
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
 SELECT auth.uid() IS NOT NULL AND EXISTS(
  SELECT 1 FROM hoopcheck_app_review_private.subjects s WHERE s.owner_id=auth.uid()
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
 JOIN hoopcheck_app_review_private.subjects s ON s.owner_id=auth.uid()
 JOIN hoopcheck_app_review_private.enrollments e ON e.owner_id=s.owner_id
 JOIN hoopcheck_app_review_private.sessions l ON l.owner_id=e.owner_id AND l.generation=e.generation
 WHERE c.singleton AND c.enabled AND s.retired_at IS NULL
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
REVOKE ALL ON FUNCTION hoopcheck_app_review_private.current_generation() FROM PUBLIC,anon,authenticated,service_role;

-- Read-only extra gate: use the real row identity AND real row owner as args
-- in future restrictive RLS, alongside existing RLS. This function is NOT
-- permission for a user to supply a target and obtain a row. No generic grant
-- API or registry mutation function is provided.
CREATE FUNCTION public.app_review_resource_authorized(p_kind text,p_resource_id uuid,p_resource_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
   SELECT 1 FROM hoopcheck_app_review_private.resources r
   WHERE r.owner_id=auth.uid()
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
ROLLBACK;
