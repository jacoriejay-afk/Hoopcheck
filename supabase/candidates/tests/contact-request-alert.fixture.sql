-- Synthetic schema only. Roles are created by the disposable test runner.
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA hoopcheck_security;
CREATE SCHEMA private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.owner',true),'')::uuid $$;
CREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.active',true)='yes' $$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.mfa',true)='yes' $$;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
CREATE TABLE public.profiles(id uuid PRIMARY KEY, account_type text NOT NULL,moderation_status text NOT NULL,profile_visibility text NOT NULL);
CREATE TABLE public.user_preferences(user_id uuid PRIMARY KEY,notifications_enabled boolean NOT NULL);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.membership_entitlements(user_id uuid PRIMARY KEY,status text,plan text);
CREATE TABLE public.player_contact_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),requester_id uuid NOT NULL REFERENCES public.profiles(id),player_id uuid NOT NULL REFERENCES public.profiles(id),message text,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected')),created_at timestamptz NOT NULL DEFAULT now(),responded_at timestamptz,UNIQUE(requester_id,player_id));
CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,target_type text NOT NULL,target_id uuid NOT NULL,notification_type text NOT NULL,title text NOT NULL,body text NOT NULL,read_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),CONSTRAINT notifications_target_type_check CHECK(target_type IN ('team','conversation','follow_event','private_group_event')),CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','chat_message','new_follower','private_group_message')),CONSTRAINT hoopchat_notification_pair_check CHECK((target_type='conversation')=(notification_type='chat_message')),CONSTRAINT hoopcheck_follow_alert_pair CHECK((target_type='follow_event')=(notification_type='new_follower')));
CREATE FUNCTION private.post16_account_interaction_allowed(peer uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT peer IS NOT NULL AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=auth.uid() AND b.blocked_id=peer) OR (b.blocker_id=peer AND b.blocked_id=auth.uid())) $$;
GRANT USAGE ON SCHEMA auth,hoopcheck_deletion_private,hoopcheck_security,private TO authenticated;
GRANT SELECT ON public.profiles, public.membership_entitlements TO authenticated;
ALTER TABLE public.player_contact_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "contact participants can view requests" ON public.player_contact_requests FOR SELECT TO authenticated USING (requester_id=auth.uid() OR player_id=auth.uid());
CREATE POLICY "eligible subscribers can request players" ON public.player_contact_requests FOR INSERT TO authenticated WITH CHECK (
 requester_id=auth.uid()
 AND EXISTS(SELECT FROM public.profiles p JOIN public.membership_entitlements s ON s.user_id=p.id WHERE p.id=auth.uid() AND s.status IN ('active','trialing') AND ((p.account_type IN('agent','scout') AND s.plan='premium') OR (p.account_type='player' AND s.plan IN ('pro','premium'))))
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=player_id AND p.account_type='player' AND p.profile_visibility='public' AND p.moderation_status<>'suspended'));
CREATE POLICY "players can respond to requests" ON public.player_contact_requests FOR UPDATE TO authenticated USING(player_id=auth.uid()) WITH CHECK(player_id=auth.uid() AND status IN('accepted','rejected'));
CREATE POLICY post16_contact_pair_block_guard ON public.player_contact_requests AS RESTRICTIVE FOR ALL TO authenticated USING(private.post16_account_interaction_allowed(CASE WHEN requester_id=auth.uid() THEN player_id WHEN player_id=auth.uid() THEN requester_id ELSE NULL::uuid END)) WITH CHECK(private.post16_account_interaction_allowed(CASE WHEN requester_id=auth.uid() THEN player_id WHEN player_id=auth.uid() THEN requester_id ELSE NULL::uuid END));
CREATE POLICY fixture_active_request ON public.player_contact_requests AS RESTRICTIVE FOR ALL TO authenticated USING(hoopcheck_deletion_private.active_caller_session() AND hoopcheck_security.mfa_satisfied()) WITH CHECK(hoopcheck_deletion_private.active_caller_session() AND hoopcheck_security.mfa_satisfied());
GRANT SELECT,INSERT,UPDATE ON public.player_contact_requests TO authenticated;
GRANT UPDATE ON public.player_contact_requests TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_select_own ON public.notifications FOR SELECT TO authenticated USING(auth.uid()=user_id);
CREATE POLICY notifications_update_own ON public.notifications FOR UPDATE TO authenticated USING(auth.uid()=user_id) WITH CHECK(auth.uid()=user_id);
CREATE POLICY fixture_active_notice ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated USING(hoopcheck_deletion_private.active_caller_session() AND hoopcheck_security.mfa_satisfied()) WITH CHECK(hoopcheck_deletion_private.active_caller_session() AND hoopcheck_security.mfa_satisfied());
GRANT SELECT,INSERT,UPDATE ON public.notifications TO authenticated;
INSERT INTO public.profiles VALUES ('77111111-1111-4111-8111-000000000001','player','normal','public'),('77111111-1111-4111-8111-000000000002','player','normal','public'),('77111111-1111-4111-8111-000000000003','player','normal','public'),('77111111-1111-4111-8111-000000000004','player','normal','public'),('77111111-1111-4111-8111-000000000005','player','normal','public'),('77111111-1111-4111-8111-000000000006','player','normal','public'),('77111111-1111-4111-8111-000000000007','player','normal','public'),('77111111-1111-4111-8111-000000000008','player','normal','public'),('77111111-1111-4111-8111-000000000009','player','normal','public');
INSERT INTO public.membership_entitlements VALUES ('77111111-1111-4111-8111-000000000001','active','pro'),('77111111-1111-4111-8111-000000000008','active','free');
INSERT INTO public.user_preferences VALUES ('77111111-1111-4111-8111-000000000004',false);
INSERT INTO public.user_blocks VALUES ('77111111-1111-4111-8111-000000000005','77111111-1111-4111-8111-000000000001');
