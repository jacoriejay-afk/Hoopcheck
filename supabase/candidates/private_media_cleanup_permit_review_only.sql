-- Review candidate only. This transaction ALWAYS rolls back.
-- Installation and permit provisioning require separate isolated authorization.
-- Never run against production. No permits are seeded and no Storage is changed.
BEGIN;
SET LOCAL search_path = '';
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

CREATE SCHEMA hc_private_media_qualification;
REVOKE ALL ON SCHEMA hc_private_media_qualification FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE hc_private_media_qualification.permit (
  permit_id uuid PRIMARY KEY,
  project_ref text NOT NULL CHECK (project_ref = 'oibsppyngtbfaitlxlvl'),
  run_id uuid NOT NULL UNIQUE,
  revision text NOT NULL CHECK (revision ~ '^[0-9a-f]{40}$'),
  operator_id uuid NOT NULL,
  session_id uuid NOT NULL,
  synthetic_owner_id uuid NOT NULL,
  fence uuid NOT NULL UNIQUE,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'armed' CHECK (state IN ('armed','claimed','held','closed')),
  claimed_at timestamptz,
  CHECK (operator_id <> synthetic_owner_id),
  CHECK (expires_at > issued_at AND expires_at <= issued_at + interval '15 minutes'),
  CHECK ((state = 'armed' AND claimed_at IS NULL) OR
         (state <> 'armed' AND claimed_at IS NOT NULL))
);
ALTER TABLE hc_private_media_qualification.permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hc_private_media_qualification.permit FROM PUBLIC, anon, authenticated, service_role;

-- Only a preprovisioned, exact operator/session can consume a permit.
-- This does not establish a writer fence or authorize a Storage operation.
CREATE FUNCTION public.claim_private_media_cleanup_qualification(p_permit uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  c jsonb := auth.jwt();
  p hc_private_media_qualification.permit%ROWTYPE;
  t timestamptz := pg_catalog.clock_timestamp();
BEGIN
  IF auth.uid() IS NULL OR c->>'role' IS DISTINCT FROM 'authenticated'
    OR c->>'aal' IS DISTINCT FROM 'aal2' OR c ? 'client_id'
    OR c->>'is_anonymous' = 'true'
    OR public.get_current_user_admin_role() IS DISTINCT FROM 'admin'
    OR public.is_approved_claim_owner() IS DISTINCT FROM true
    OR public.confirm_active_account_session() IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Qualification held' USING ERRCODE='42501'; END IF;

  IF NOT EXISTS (
    SELECT FROM pg_catalog.jsonb_array_elements(
      CASE WHEN pg_catalog.jsonb_typeof(c->'amr')='array' THEN c->'amr' ELSE '[]'::jsonb END
    ) AS a
    WHERE a->>'method' IN ('password','oauth')
      AND CASE WHEN a->>'timestamp' ~ '^[0-9]{1,12}$'
        THEN (a->>'timestamp')::bigint BETWEEN
          pg_catalog.floor(extract(epoch FROM t))::bigint - 300 AND
          pg_catalog.floor(extract(epoch FROM t))::bigint + 5
        ELSE false END
  ) THEN RAISE EXCEPTION 'Qualification held' USING ERRCODE='42501'; END IF;

  UPDATE hc_private_media_qualification.permit
  SET state='claimed', claimed_at=t
  WHERE permit_id=p_permit AND state='armed' AND operator_id=auth.uid()
    AND session_id::text=c->>'session_id' AND issued_at <= t AND expires_at > t
  RETURNING * INTO p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Qualification held' USING ERRCODE='42501'; END IF;
  RETURN pg_catalog.jsonb_build_object('project',p.project_ref,'runId',p.run_id,
    'revision',p.revision,'ownerId',p.synthetic_owner_id,'fence',p.fence,
    'expiresAt',p.expires_at,'state',p.state);
END $fn$;
REVOKE ALL ON FUNCTION public.claim_private_media_cleanup_qualification(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_private_media_cleanup_qualification(uuid) TO authenticated;
ROLLBACK;
