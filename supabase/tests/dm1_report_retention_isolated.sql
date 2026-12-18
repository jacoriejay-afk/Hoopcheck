\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'dm_fixture' THEN RAISE EXCEPTION 'Synthetic fixture required'; END IF; END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_security;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.uid',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('role',current_setting('fixture.role',true)) $$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.session',true)='yes' $$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.mfa',true)='yes' $$;
CREATE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid()='33333333-3333-4333-8333-333333333333'::uuid $$;
GRANT USAGE ON SCHEMA auth,hoopcheck_security TO authenticated,service_role;
CREATE TABLE auth.users(id uuid PRIMARY KEY,role text DEFAULT 'authenticated',is_anonymous boolean DEFAULT false,banned_until timestamptz,created_at timestamptz DEFAULT now());
CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,account_type text, display_name text,username text,avatar_url text,avatar_moderation_status text DEFAULT 'approved',profile_visibility text DEFAULT 'public',moderation_status text DEFAULT 'normal',is_adult boolean DEFAULT true);
CREATE TABLE public.profile_reports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,reason text,status text,created_at timestamptz DEFAULT now());
CREATE TABLE public.user_blocks(blocker_id uuid REFERENCES auth.users,blocked_id uuid REFERENCES auth.users,PRIMARY KEY(blocker_id,blocked_id));
CREATE TABLE public.player_contact_requests(id uuid PRIMARY KEY,requester_id uuid,player_id uuid,status text,responded_at timestamptz);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
CREATE PUBLICATION supabase_realtime;
\ir ../migrations/20261219090000_dm1_basic_direct_messages.sql
\ir ../migrations/20261219090100_dm1_account_privacy.sql
\ir ../migrations/20261219090200_dm1_report_retention.sql
INSERT INTO auth.users(id) VALUES('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333'),('44444444-4444-4444-8444-444444444444');
INSERT INTO public.profiles(id,account_type,display_name,username) SELECT id,'fan','fixture',id::text FROM auth.users;
UPDATE hoop_dm_private.config SET enabled=true;
INSERT INTO hoop_dm_private.conversations(id,participant_a_id,participant_b_id,started_by) VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body) VALUES
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Former author'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','Own authored text');
INSERT INTO public.profile_reports(id,profile_id,reporter_id,reason,status) VALUES
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','Sensitive original report','open');
SELECT set_config('fixture.session','yes',false),set_config('fixture.mfa','yes',false),set_config('fixture.role','authenticated',false);
DO $$ BEGIN
 BEGIN DELETE FROM public.profiles WHERE id='11111111-1111-4111-8111-111111111111'; RAISE EXCEPTION 'Unfrozen deletion allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES('11111111-1111-4111-8111-111111111111');
DO $$ BEGIN
 BEGIN DELETE FROM auth.users WHERE id='11111111-1111-4111-8111-111111111111'; RAISE EXCEPTION 'Unreviewed deletion allowed'; EXCEPTION WHEN sqlstate '55000' THEN NULL; END;
 IF NOT EXISTS(SELECT FROM public.profile_reports) THEN RAISE EXCEPTION 'Original report lost'; END IF;
END $$;
SELECT set_config('fixture.uid','22222222-2222-4222-8222-222222222222',false);
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.hoop_dm_review_retention('dddddddd-dddd-4ddd-8ddd-dddddddddddd','safety','Redacted',true,now()+interval '2 days'); RAISE EXCEPTION 'Member reviewed report'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('fixture.uid','33333333-3333-4333-8333-333333333333',false);
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.hoop_dm_review_retention('dddddddd-dddd-4ddd-8ddd-dddddddddddd','safety','Reviewed',true,now()+interval '2 days',NULL,NULL,'raw'); RAISE EXCEPTION 'Raw without hold'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.hoop_dm_review_retention('dddddddd-dddd-4ddd-8ddd-dddddddddddd','safety','Reviewed',true,now()+interval '2 days');
END $$;
RESET ROLE;
UPDATE public.profile_reports SET reason='Changed report';
DO $$ BEGIN
 BEGIN DELETE FROM auth.users WHERE id='11111111-1111-4111-8111-111111111111'; RAISE EXCEPTION 'Stale disposition accepted'; EXCEPTION WHEN sqlstate '55000' THEN NULL; END;
END $$;
SET ROLE authenticated;
SELECT public.hoop_dm_review_retention('dddddddd-dddd-4ddd-8ddd-dddddddddddd','safety','Reviewed redaction',true,now()+interval '2 days','active_safety_case',now()+interval '1 day','Selected evidence excerpt');
RESET ROLE;
-- Attempting to stage outside finalization must not leave a retained duplicate.
DO $$ BEGIN
 BEGIN
  PERFORM hoop_dm_private.prepare_reviewed_erasure('11111111-1111-4111-8111-111111111111');
  SET CONSTRAINTS ALL IMMEDIATE;
  RAISE EXCEPTION 'Orphan archive committed';
 EXCEPTION WHEN sqlstate '55000' THEN NULL; END;
END $$;
DELETE FROM auth.users WHERE id='11111111-1111-4111-8111-111111111111';
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.profile_reports) OR EXISTS(SELECT FROM hoop_dm_private.messages) OR EXISTS(SELECT FROM hoop_dm_private.report_dispositions)
 THEN RAISE EXCEPTION 'Original retained'; END IF;
 IF (SELECT count(*) FROM hoop_dm_private.retained_cases WHERE redacted_evidence='Reviewed redaction' AND original_evidence='Selected evidence excerpt')<>1
 OR (SELECT count(*) FROM hoop_dm_private.erasure_messages WHERE body='Own authored text')<>1
 OR EXISTS(SELECT FROM hoop_dm_private.erasure_messages WHERE body='Former author')
 THEN RAISE EXCEPTION 'Disposition or own-only archive mismatch'; END IF;
END $$;
SELECT set_config('fixture.uid','22222222-2222-4222-8222-222222222222',false);
SET ROLE authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.hoop_dm_archive_inbox())<>1
 OR (SELECT count(*) FROM public.hoop_dm_archive_history('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') WHERE body='Own authored text' AND sender_id=auth.uid())<>1
 THEN RAISE EXCEPTION 'Owner archive missing'; END IF;
 BEGIN PERFORM * FROM hoop_dm_private.retained_cases; RAISE EXCEPTION 'Member read cases'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.run_dm_retention_worker(); RAISE EXCEPTION 'Member ran retention'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('fixture.uid','44444444-4444-4444-8444-444444444444',false);
SET ROLE authenticated;
DO $$ BEGIN IF EXISTS(SELECT FROM public.hoop_dm_archive_history('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) OR EXISTS(SELECT FROM public.hoop_dm_archive_inbox())
 THEN RAISE EXCEPTION 'Other owner archive leak'; END IF; END $$;
RESET ROLE;
UPDATE hoop_dm_private.retained_cases SET hold_until=now()-interval '1 hour';
SELECT set_config('fixture.role','service_role',false);
SET ROLE service_role;
SELECT public.run_dm_retention_worker();
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT FROM hoop_dm_private.retained_cases WHERE original_evidence IS NOT NULL OR hold_until IS NOT NULL)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.retained_cases WHERE redacted_evidence='Reviewed redaction')
 THEN RAISE EXCEPTION 'Hold expiry purge failed'; END IF;
END $$;
UPDATE hoop_dm_private.retained_cases SET retain_until=now()-interval '1 hour';
SET ROLE service_role;
SELECT public.run_dm_retention_worker();
RESET ROLE;
DO $$ BEGIN IF EXISTS(SELECT FROM hoop_dm_private.retained_cases) THEN RAISE EXCEPTION 'Case expiry purge failed';END IF; END $$;
DELETE FROM auth.users WHERE id='22222222-2222-4222-8222-222222222222';
DO $$ BEGIN IF EXISTS(SELECT FROM hoop_dm_private.erasure_messages) OR EXISTS(SELECT FROM hoop_dm_private.erasure_threads)
 THEN RAISE EXCEPTION 'Survivor deletion left archive'; END IF; END $$;
