\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'hoopcheck_scoped_staff_fixture' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'Isolated Unix-socket fixture only'; END IF; END $$;
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA hoopcheck_security;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,account_type text,is_adult boolean,moderation_status text);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE public.teams(id uuid PRIMARY KEY,active boolean,basketball_type text);
CREATE TABLE public.womens_teams(id uuid PRIMARY KEY,active boolean);
CREATE TABLE public.profile_claim_requests(id uuid PRIMARY KEY,entity_type text,team_directory text,entity_id uuid,requester_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,status text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.actor',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('role',coalesce(nullif(current_setting('fixture.role',true),''),'authenticated'),'is_anonymous',false) $$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.session',true)='yes' $$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.mfa',true)='yes' $$;
INSERT INTO auth.users VALUES ('11111111-1111-4111-8111-111111111111','men@example.com',now()),('22222222-2222-4222-8222-222222222222','women@example.com',now()),('33333333-3333-4333-8333-333333333333','staff@example.com',now());
INSERT INTO public.profiles SELECT id,'manager',true,'normal' FROM auth.users;
INSERT INTO public.teams VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true,'mens');
INSERT INTO public.womens_teams VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
-- Synthetic approvals only. Real women's approval hold remains untouched.
INSERT INTO public.profile_claim_requests VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','team','men','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','approved'),('cccccccc-cccc-4ccc-8ccc-cccccccccccc','team','women','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','approved');

CREATE TABLE public.reviews(id uuid PRIMARY KEY,team_id uuid,status text);
CREATE TABLE public.womens_team_reviews(id uuid PRIMARY KEY,womens_team_id uuid,status text);
INSERT INTO public.reviews VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','approved'),('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','pending'),('ffffffff-ffff-4fff-8fff-ffffffffffff','99999999-9999-4999-8999-999999999999','approved');
INSERT INTO public.womens_team_reviews VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','approved');

ALTER TABLE public.teams ADD COLUMN source text;
INSERT INTO public.teams VALUES('99999999-9999-4999-8999-999999999999',true,'womens','womens_teams_mirror');
INSERT INTO public.womens_teams VALUES('99999999-9999-4999-8999-999999999999',true);
INSERT INTO public.profile_claim_requests VALUES('88888888-8888-4888-8888-888888888888','team','women','99999999-9999-4999-8999-999999999999','22222222-2222-4222-8222-222222222222','approved');
CREATE TABLE public.team_fan_groups(team_id uuid PRIMARY KEY REFERENCES public.teams(id));
CREATE TABLE public.team_fan_group_posts(id uuid PRIMARY KEY,team_id uuid REFERENCES public.team_fan_groups(team_id),status text NOT NULL,is_pinned boolean NOT NULL DEFAULT false);
CREATE UNIQUE INDEX fixture_one_pin ON public.team_fan_group_posts(team_id) WHERE is_pinned AND status='published';
INSERT INTO public.team_fan_groups VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('99999999-9999-4999-8999-999999999999');
INSERT INTO public.team_fan_group_posts VALUES ('10000000-0000-4000-8000-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','published',true),('10000000-0000-4000-8000-000000000002','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','published',false),('10000000-0000-4000-8000-000000000003','99999999-9999-4999-8999-999999999999','published',false);

ALTER TABLE public.reviews ADD COLUMN author_id uuid DEFAULT '44444444-4444-4444-8444-444444444444';
ALTER TABLE public.womens_team_reviews ADD COLUMN author_id uuid DEFAULT '44444444-4444-4444-8444-444444444444';
CREATE FUNCTION private.is_active_subscriber() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.subscriber',true)='yes' $$;
CREATE FUNCTION private.hoopfeed_share_sender_unblocked(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1 IS NOT NULL AND current_setting('fixture.unblocked',true)='yes' $$;

CREATE TABLE public.admin_roles(user_id uuid,role text);
CREATE TABLE public.team_fan_group_moderators(team_id uuid,user_id uuid,moderator_type text);
ALTER TABLE public.team_fan_group_posts ADD COLUMN image_url text;
