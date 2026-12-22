-- Review-only prerequisite projection for the sealed disposable community fixture.
-- No managed DB or app migration history ledger. Apply via the reviewed #1720-style launcher only.
BEGIN;
DO $fixture$ BEGIN
 IF current_database() <> 'postgres' OR current_user <> 'postgres'
 OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999
 OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f'))
 OR to_regnamespace('hoopcheck_group_access') IS NOT NULL
 OR to_regnamespace('hoopcheck_security') IS NOT NULL
 OR to_regnamespace('hoopcheck_deletion_private') IS NOT NULL
 OR (SELECT count(*) FROM auth.users)<>3
 OR (SELECT count(*) FROM auth.users u WHERE u.email ~ '^[a-z]+\.[0-9a-f]{16}@fixture\.invalid$'
      AND u.email_confirmed_at IS NOT NULL AND u.role='authenticated' AND NOT u.is_anonymous)<>3
 THEN RAISE EXCEPTION 'Exact fresh local community fixture required'; END IF;
END $fixture$;

-- Reviewed column-local projection of the production catalog, not the full tables.
CREATE TABLE public.profiles (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 display_name text,
 is_adult boolean,
 profile_visibility text NOT NULL DEFAULT 'public' CHECK (profile_visibility IN ('public','private','players_only')),
 moderation_status text NOT NULL DEFAULT 'normal' CHECK (moderation_status IN ('normal','warned','flagged','suspended'))
);
CREATE TABLE public.user_blocks (
 blocker_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 blocked_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(blocker_id,blocked_id),
 CHECK(blocker_id<>blocked_id)
);
-- Exact CREATE TABLE slice from canonical migration 20261008105244, blob 35c7de9746ee775ef9169b93d73a11dc68f22037.
create table if not exists public.player_contact_requests (
  id uuid primary key default gen_random_uuid(), requester_id uuid not null references public.profiles(id) on delete cascade, player_id uuid not null references public.profiles(id) on delete cascade,
  message text, status text not null default 'pending' check (status in ('pending','accepted','rejected')), created_at timestamptz not null default now(), responded_at timestamptz,
  unique(requester_id, player_id)
);
-- Only the validated referenced PK is projected; no deletion worker, status, RPC or fixture rows.
CREATE TABLE public.account_deletion_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE SCHEMA hoopcheck_deletion_private;
-- Exact frozen table/ACL slice: candidate blob 4cb4fe89fcd627fcba8e8355bc50c13cbd732f9b.
CREATE TABLE IF NOT EXISTS hoopcheck_deletion_private.frozen_accounts(
  owner_id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
  frozen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE hoopcheck_deletion_private.frozen_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.frozen_accounts FROM public,anon,authenticated,service_role;
-- Exact schema ACL from MFA migration blob 452ba4dad37672739562128d76bf609e3769690e.
CREATE SCHEMA hoopcheck_security;
REVOKE ALL ON SCHEMA hoopcheck_security FROM PUBLIC;
GRANT USAGE ON SCHEMA hoopcheck_security TO anon, authenticated, service_role;
-- These seed-only support relations are never REST-visible. Reviewed candidate's
-- functions execute fixed accesses under their own exact original definitions.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_contact_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profiles,public.user_blocks,public.player_contact_requests,public.account_deletion_requests FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
