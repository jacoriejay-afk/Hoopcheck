
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA hoop_dm_private; CREATE SCHEMA hoopcheck_security;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.test.uid',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
CREATE TABLE public.test_accounts(id uuid primary key, good boolean, session_ok boolean, mfa_ok boolean);
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce((SELECT session_ok FROM public.test_accounts WHERE id=auth.uid()),false) $$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce((SELECT mfa_ok FROM public.test_accounts WHERE id=auth.uid()),false) $$;
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.user_preferences(user_id uuid primary key,notifications_enabled boolean);
CREATE TABLE hoop_dm_private.config(singleton boolean primary key,enabled boolean,requests_enabled boolean);
INSERT INTO hoop_dm_private.config VALUES(true,true,true);
CREATE TABLE hoop_dm_private.conversations(id uuid PRIMARY KEY,participant_a_id uuid,participant_b_id uuid,started_by uuid,status text);
CREATE TABLE hoop_dm_private.messages(id uuid PRIMARY KEY,conversation_id uuid,sender_id uuid,body text,created_at timestamptz default now());
CREATE TABLE hoop_dm_private.participant_state(conversation_id uuid,member_id uuid,muted boolean,archived boolean,hidden_at timestamptz,declined_at timestamptz);
CREATE TABLE hoop_dm_private.message_hidden(message_id uuid,member_id uuid);
CREATE FUNCTION hoop_dm_private.actor() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT auth.uid() $$;
CREATE FUNCTION hoop_dm_private.member_ok(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce((SELECT good FROM public.test_accounts WHERE id=p_id),false) $$;
CREATE FUNCTION hoop_dm_private.blocked(a uuid,b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT FROM public.user_blocks WHERE (blocker_id=a AND blocked_id=b) OR (blocker_id=b AND blocked_id=a)) $$;
CREATE FUNCTION hoop_dm_private.peer(p_conversation uuid,a uuid,allow_blocked boolean) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END FROM hoop_dm_private.conversations c WHERE c.id=p_conversation $$;
CREATE TABLE public.notifications(id uuid PRIMARY KEY,user_id uuid,target_type text,target_id uuid,notification_type text,title text,body text,read_at timestamptz,created_at timestamptz,
CONSTRAINT notifications_notification_type_check CHECK (((notification_type = ANY (ARRAY['review'::text, 'rating'::text, 'update'::text, 'game_reminder'::text, 'group_request'::text, 'group_approved'::text, 'group_report'::text])) OR (notification_type = 'chat_message'::text) OR (notification_type = 'trust_score'::text) OR (notification_type = ANY (ARRAY['group_invitation'::text, 'group_channel_message'::text])) OR (notification_type = 'private_group_message'::text) OR (notification_type = 'new_follower'::text))),
CONSTRAINT notifications_target_type_check CHECK (((target_type = ANY (ARRAY['team'::text, 'coach'::text, 'league'::text, 'game'::text])) OR (target_type = 'conversation'::text) OR (target_type = ANY (ARRAY['group_invite'::text, 'group_discussion'::text])) OR (target_type = 'private_group_event'::text) OR (target_type = 'follow_event'::text))),
CONSTRAINT hoopchat_notification_pair_check CHECK ((target_type='conversation')=(notification_type='chat_message')));
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT,UPDATE ON public.notifications TO authenticated;
CREATE POLICY own_notice ON public.notifications FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
INSERT INTO public.test_accounts VALUES('00000000-0000-4000-8000-000000000001',true,true,true),('00000000-0000-4000-8000-000000000002',true,true,true),('00000000-0000-4000-8000-000000000003',true,true,true);
INSERT INTO hoop_dm_private.conversations VALUES('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','accepted'),('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','pending');

CREATE TABLE public.profiles(id uuid PRIMARY KEY);
INSERT INTO public.profiles VALUES('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
ALTER TABLE hoop_dm_private.conversations ADD CONSTRAINT conversations_participant_a_id_fkey FOREIGN KEY(participant_a_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.conversations ADD CONSTRAINT conversations_participant_b_id_fkey FOREIGN KEY(participant_b_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.conversations ADD CONSTRAINT conversations_started_by_fkey FOREIGN KEY(started_by) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.messages ADD CONSTRAINT messages_conversation_id_fkey FOREIGN KEY(conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.messages ADD CONSTRAINT messages_sender_id_fkey FOREIGN KEY(sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
CREATE SCHEMA hoopcheck_deletion_private; CREATE SCHEMA hoopcheck_export_private;
CREATE FUNCTION hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION hoopcheck_export_private.work_one() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION hoopcheck_export_private.work_one_comment_v9() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION hoop_dm_private.prepare_reviewed_erasure(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE TABLE hoop_dm_private.erasure_messages(id uuid PRIMARY KEY,owner_id uuid,body text);

-- Additional fixture schema shapes required by the existing push foundation.
ALTER TABLE hoop_dm_private.messages ADD COLUMN read_at timestamptz;
UPDATE hoop_dm_private.conversations SET participant_b_id='00000000-0000-4000-8000-000000000003' WHERE id='00000000-0000-4000-8000-000000000005';
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
CREATE TABLE auth.users(id uuid PRIMARY KEY,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users ON DELETE CASCADE,not_after timestamptz);
CREATE TABLE public.player_contact_requests(id uuid PRIMARY KEY,requester_id uuid,player_id uuid,status text);
CREATE TABLE public.player_contact_messages(id uuid PRIMARY KEY,request_id uuid,sender_id uuid,body text);
CREATE POLICY hoopchat_notification_visibility ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE SCHEMA hoopcheck_private_group;
CREATE FUNCTION hoopcheck_private_group.notification_visible(uuid,uuid,boolean) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.fixture_id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE FUNCTION public.fixture_assert(ok boolean,label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'DM2 fixture: %',label; END IF;END $$;
INSERT INTO auth.users SELECT id,now(),NULL,NULL FROM public.test_accounts;
INSERT INTO auth.sessions VALUES(public.fixture_id(101),public.fixture_id(1),NULL),(public.fixture_id(102),public.fixture_id(2),NULL),(public.fixture_id(103),public.fixture_id(3),NULL);
