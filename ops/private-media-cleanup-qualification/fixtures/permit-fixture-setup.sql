-- Disposable local PostgreSQL fixture only. Rolled back after assertions.
BEGIN;
DO $roles$ BEGIN
  IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $roles$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
  $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT (auth.jwt()->>'sub')::uuid $$;
CREATE FUNCTION public.get_current_user_admin_role() RETURNS text LANGUAGE sql AS
  $$ SELECT CASE WHEN auth.jwt()->>'admin'='true' THEN 'admin' ELSE 'moderator' END $$;
CREATE FUNCTION public.is_approved_claim_owner() RETURNS boolean LANGUAGE sql AS
  $$ SELECT coalesce(auth.jwt()->>'owner'='true',false) $$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql AS
  $$ SELECT coalesce(auth.jwt()->>'active'='true',false) $$;
