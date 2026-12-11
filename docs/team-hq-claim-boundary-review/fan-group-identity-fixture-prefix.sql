-- Synthetic-only additions to the scoped staff fixture; never use on a restore.
DO $$ BEGIN IF current_database()<>'hoopcheck_scoped_staff_fixture' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'Wrong group fixture'; END IF; END $$;
INSERT INTO auth.users VALUES ('44444444-4444-4444-8444-444444444444','fan@example.com',now()),('55555555-5555-4555-8555-555555555555','fan2@example.com',now());
INSERT INTO public.profiles SELECT id,'fan',true,'normal' FROM auth.users WHERE id IN ('44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555');
CREATE TABLE public.team_fan_group_members(team_id uuid NOT NULL REFERENCES public.team_fan_groups(team_id),user_id uuid NOT NULL REFERENCES public.profiles(id),joined_at timestamptz NOT NULL,PRIMARY KEY(team_id,user_id));
INSERT INTO public.team_fan_group_members VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','44444444-4444-4444-8444-444444444444','2026-12-01T10:00:00Z'),
 ('99999999-9999-4999-8999-999999999999','55555555-5555-4555-8555-555555555555','2026-12-02T10:00:00Z');

-- Synthetic-only extension to the group identity prefix.
ALTER TABLE public.team_fan_group_moderators ADD COLUMN id uuid PRIMARY KEY DEFAULT gen_random_uuid();
CREATE TABLE public.team_fan_group_comments(id uuid PRIMARY KEY,post_id uuid NOT NULL REFERENCES public.team_fan_group_posts(id),author_id uuid NOT NULL REFERENCES public.profiles(id));
CREATE TABLE public.team_fan_group_reports(id uuid PRIMARY KEY,team_id uuid NOT NULL REFERENCES public.team_fan_groups(team_id),post_id uuid NOT NULL REFERENCES public.team_fan_group_posts(id),reporter_id uuid NOT NULL REFERENCES public.profiles(id));
CREATE TABLE public.team_fan_group_join_requests(id uuid PRIMARY KEY,team_id uuid NOT NULL REFERENCES public.team_fan_groups(team_id),user_id uuid NOT NULL REFERENCES public.profiles(id));
INSERT INTO public.team_fan_group_comments VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','44444444-4444-4444-8444-444444444444'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','55555555-5555-4555-8555-555555555555');
INSERT INTO public.team_fan_group_reports VALUES
 ('30000000-0000-4000-8000-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000001','44444444-4444-4444-8444-444444444444'),
 ('30000000-0000-4000-8000-000000000002','99999999-9999-4999-8999-999999999999','10000000-0000-4000-8000-000000000003','55555555-5555-4555-8555-555555555555'),
 ('30000000-0000-4000-8000-000000000003','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000003','44444444-4444-4444-8444-444444444444');
INSERT INTO public.team_fan_group_join_requests VALUES
 ('40000000-0000-4000-8000-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','44444444-4444-4444-8444-444444444444'),
 ('40000000-0000-4000-8000-000000000002','99999999-9999-4999-8999-999999999999','55555555-5555-4555-8555-555555555555');
INSERT INTO public.team_fan_group_moderators(team_id,user_id,moderator_type,id) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','club_admin','50000000-0000-4000-8000-000000000001'),
 ('99999999-9999-4999-8999-999999999999','55555555-5555-4555-8555-555555555555','fan_co_moderator','50000000-0000-4000-8000-000000000002');

-- Synthetic media references and notification metadata only.
ALTER TABLE public.team_fan_group_posts ADD COLUMN author_id uuid REFERENCES public.profiles(id);
UPDATE public.team_fan_group_posts SET author_id='44444444-4444-4444-8444-444444444444',image_url='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/44444444-4444-4444-8444-444444444444/12345678-1234-4234-8234-123456789abc.jpg' WHERE id='10000000-0000-4000-8000-000000000001';
UPDATE public.team_fan_group_posts SET author_id='55555555-5555-4555-8555-555555555555',image_url='99999999-9999-4999-8999-999999999999/55555555-5555-4555-8555-555555555555/12345678-1234-4234-8234-123456789abc.png' WHERE id='10000000-0000-4000-8000-000000000003';
CREATE TABLE public.notifications(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES public.profiles(id),target_type text NOT NULL,target_id uuid NOT NULL,notification_type text NOT NULL);
INSERT INTO public.notifications VALUES
 ('60000000-0000-4000-8000-000000000001','44444444-4444-4444-8444-444444444444','team','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','group_approved'),
 ('60000000-0000-4000-8000-000000000002','55555555-5555-4555-8555-555555555555','team','99999999-9999-4999-8999-999999999999','group_report'),
 ('60000000-0000-4000-8000-000000000003','55555555-5555-4555-8555-555555555555','team','99999999-9999-4999-8999-999999999999','review');

-- Text history fixture only; source rows retain their original identities.
ALTER TABLE public.team_fan_group_posts ADD COLUMN body text NOT NULL DEFAULT 'fixture post', ADD COLUMN created_at timestamptz NOT NULL DEFAULT '2026-12-01T12:00:00Z';
ALTER TABLE public.team_fan_group_comments ADD COLUMN body text NOT NULL DEFAULT 'fixture comment', ADD COLUMN created_at timestamptz NOT NULL DEFAULT '2026-12-01T13:00:00Z';

-- Synthetic block pairs for publication-time authorization.
CREATE TABLE IF NOT EXISTS public.user_blocks(blocker_id uuid NOT NULL REFERENCES public.profiles(id),blocked_id uuid NOT NULL REFERENCES public.profiles(id),PRIMARY KEY(blocker_id,blocked_id));
