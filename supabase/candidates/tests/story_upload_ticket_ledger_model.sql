-- Disposable only. No production data, provider or real credentials.
-- Roles are cluster-wide in the existing PG17 service; this final fixture
-- models actual Supabase service_role BYPASSRLS only in its dedicated disposable DB.
DO $roles$ BEGIN
 IF ((current_database()='hoopcheck_story_ticket_fixture' AND current_setting('hoopcheck_fixture.story_ticket',true)='disposable_pg17')
 OR (current_database()='template1' AND version() LIKE '%compiled by emcc (Emscripten%')) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Disposable Story fixture only';END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated;END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role BYPASSRLS;
 ELSIF current_database()='hoopcheck_story_ticket_fixture' THEN ALTER ROLE service_role BYPASSRLS;
 ELSE RAISE EXCEPTION 'Existing service role outside exact disposable fixture';END IF;
END $roles$;
CREATE SCHEMA auth;CREATE SCHEMA storage;CREATE SCHEMA hoopcheck_deletion_private;CREATE SCHEMA hoopcheck_story_inspection;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private,auth TO service_role;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('role',current_setting('request.jwt.claim.role',true),'ref',current_setting('request.jwt.claim.ref',true),'iss',current_setting('request.jwt.claim.iss',true)) $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY,role text,email_confirmed_at timestamptz,is_anonymous boolean,banned_until timestamptz);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),not_after timestamptz);
CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean);
CREATE TABLE storage.objects(bucket_id text,name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY story_quarantine_no_client_objects ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated USING (NOT (bucket_id='hoopfeed-private-videos' AND name LIKE 'story-quarantine/%')) WITH CHECK (NOT (bucket_id='hoopfeed-private-videos' AND name LIKE 'story-quarantine/%'));
CREATE POLICY story_processed_no_client_objects ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated USING (NOT (bucket_id='hoopfeed-private-videos' AND name LIKE 'story-processed/%')) WITH CHECK (NOT (bucket_id='hoopfeed-private-videos' AND name LIKE 'story-processed/%'));

INSERT INTO storage.buckets VALUES('hoopfeed-private-videos',false);
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid,status text,scheduled_for timestamptz,updated_at timestamptz,completed_at timestamptz);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY,request_id uuid UNIQUE REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,frozen_at timestamptz DEFAULT now());
ALTER TABLE hoopcheck_deletion_private.frozen_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.frozen_accounts FROM PUBLIC,anon,authenticated,service_role;
