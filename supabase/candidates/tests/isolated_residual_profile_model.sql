CREATE SCHEMA hoop_dm_private;
CREATE SCHEMA hoopcheck_arena_personal;
CREATE SCHEMA hoopcheck_chat_private;
CREATE SCHEMA hoopcheck_player_market;
CREATE SCHEMA hoopcheck_private_group;
CREATE SCHEMA hoopcheck_reel_submission_private;
CREATE TABLE hoop_dm_private.conversations(id uuid PRIMARY KEY,participant_a_id uuid,participant_b_id uuid,started_by uuid);
CREATE TABLE hoop_dm_private.erasure_threads(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoop_dm_private.message_attachments(id uuid PRIMARY KEY,sender_id uuid,conversation_id uuid,message_id uuid);
CREATE TABLE hoop_dm_private.message_checks(id uuid PRIMARY KEY,member_id uuid,message_id uuid);
CREATE TABLE hoop_dm_private.message_hidden(id uuid PRIMARY KEY,member_id uuid,message_id uuid);
CREATE TABLE hoop_dm_private.messages(id uuid PRIMARY KEY,sender_id uuid,conversation_id uuid,reply_to_id uuid,body text,created_at timestamptz);
CREATE TABLE hoop_dm_private.participant_state(id uuid PRIMARY KEY,member_id uuid,conversation_id uuid);
CREATE TABLE hoop_dm_private.privacy_settings(id uuid PRIMARY KEY,member_id uuid);
CREATE TABLE hoop_dm_private.requests(id uuid PRIMARY KEY,recipient uuid,sender uuid);
CREATE TABLE hoopcheck_arena_personal.entries(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_arena_personal.quota_receipts(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_chat_private.read_markers(id uuid PRIMARY KEY,reader_id uuid);
CREATE TABLE hoopcheck_player_market.alert_preferences(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_player_market.applications(id uuid PRIMARY KEY,player_id uuid);
CREATE TABLE hoopcheck_player_market.availability(id uuid PRIMARY KEY,player_id uuid);
CREATE TABLE hoopcheck_player_market.dismissed_alerts(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_player_market.operation_background_counters(id uuid PRIMARY KEY,actor_id uuid);
CREATE TABLE hoopcheck_player_market.operation_quota_counters(id uuid PRIMARY KEY,actor_id uuid);
CREATE TABLE hoopcheck_player_market.recruiter_authorizations(id uuid PRIMARY KEY,recruiter_id uuid);
CREATE TABLE hoopcheck_player_market.recruiter_publish_opt_in(id uuid PRIMARY KEY,recruiter_id uuid);
CREATE TABLE hoopcheck_player_market.saved_opportunities(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_player_market.saved_players(id uuid PRIMARY KEY,player_id uuid,user_id uuid);
CREATE TABLE hoopcheck_private_group.groups(id uuid PRIMARY KEY,creator_id uuid);
CREATE TABLE hoopcheck_private_group.invites(id uuid PRIMARY KEY,inviter_id uuid,user_id uuid);
CREATE TABLE hoopcheck_private_group.media(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_private_group.members(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_private_group.messages(id uuid PRIMARY KEY,sender_id uuid);
CREATE TABLE hoopcheck_private_group.quota(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_reel_submission_private.requests(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_reel_submission_private.reviews(id uuid PRIMARY KEY,reviewer_id uuid,revoked_by uuid);
CREATE TABLE public.display_name_changes(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.fan_feed_archives(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.fan_feed_checks(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.fan_feed_comments(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE public.fan_feed_likes(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.fan_live_chat_presence(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.fan_live_chat_reports(id uuid PRIMARY KEY,reported_user_id uuid,reporter_id uuid);
CREATE TABLE public.fan_live_chat_user_controls(id uuid PRIMARY KEY,target_user_id uuid,user_id uuid);
CREATE TABLE public.fan_live_game_reminders(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.feed_poll_votes(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.feed_post_archives(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.feed_post_bookmarks(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.feed_post_checks(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.feed_post_comments(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE public.hoop_dm_signals(id uuid PRIMARY KEY,member_id uuid,conversation_id uuid);
CREATE TABLE public.identity_verification_sessions(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.native2_arena_attendance_decisions(id uuid PRIMARY KEY,reviewer_id uuid);
CREATE TABLE public.native2_arena_attestations(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.native2_arena_checkins(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.native2_arena_self_checkins(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.native2_arena_self_quota(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.native2_highlight_assets(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE public.native2_travel_preferences(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.native2_verification_video_assets(id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE public.player_career_stops(id uuid PRIMARY KEY,player_id uuid);
CREATE TABLE public.player_contact_messages(id uuid PRIMARY KEY,sender_id uuid);
CREATE TABLE public.player_contact_requests(id uuid PRIMARY KEY,player_id uuid,requester_id uuid);
CREATE TABLE public.profile_claim_requests(id uuid PRIMARY KEY,requester_id uuid,reviewed_by uuid);
CREATE TABLE public.profile_reports(id uuid PRIMARY KEY,profile_id uuid,reporter_id uuid,status text,reason text);
CREATE TABLE public.review_comments(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE public.review_likes(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.review_official_responses(id uuid PRIMARY KEY,responder_id uuid);
CREATE TABLE public.review_reports(id uuid PRIMARY KEY,reporter_id uuid);
CREATE TABLE public.reviews(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE public.sponsor_inquiries(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.subscriptions(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.support_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.team_fan_group_comments(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE public.team_fan_group_join_requests(id uuid PRIMARY KEY,reviewed_by uuid,user_id uuid);
CREATE TABLE public.team_fan_group_members(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.team_fan_group_moderators(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.team_fan_group_posts(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE public.team_fan_group_reports(id uuid PRIMARY KEY,reporter_id uuid);
CREATE TABLE public.team_roster_spots(id uuid PRIMARY KEY,created_by uuid);
CREATE TABLE public.womens_team_reviews(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE hoop_dm_private.erasure_messages(id uuid PRIMARY KEY,thread_id uuid,body text,created_at timestamptz);
CREATE TABLE public.profiles(id uuid PRIMARY KEY);
CREATE TABLE hoop_dm_private.report_dispositions(id uuid PRIMARY KEY,report_id uuid,staged boolean,reviewed_by uuid,retain_until timestamptz,report_fingerprint text,hold_until timestamptz,case_id uuid,category text,redacted_evidence jsonb,reviewed_at timestamptz,hold_reason text,original_evidence jsonb);
CREATE TABLE hoop_dm_private.retained_cases(id uuid PRIMARY KEY,case_id uuid,category text,redacted_evidence jsonb,reviewed_by uuid,reviewed_at timestamptz,retain_until timestamptz,hold_reason text,hold_until timestamptz,original_evidence jsonb);
CREATE TABLE public.hoop_group_posts(id uuid PRIMARY KEY,author_id uuid);
CREATE TABLE public.user_blocks(id uuid PRIMARY KEY,blocker_id uuid,blocked_id uuid);
CREATE TABLE public.user_watchlists(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE public.support_tickets(id uuid PRIMARY KEY,requester_id uuid);
ALTER TABLE hoop_dm_private.conversations ADD CONSTRAINT conversations_participant_a_id_fkey FOREIGN KEY (participant_a_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.conversations ADD CONSTRAINT conversations_participant_b_id_fkey FOREIGN KEY (participant_b_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.conversations ADD CONSTRAINT conversations_started_by_fkey FOREIGN KEY (started_by) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.erasure_threads ADD CONSTRAINT erasure_threads_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.message_attachments ADD CONSTRAINT message_attachments_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.message_checks ADD CONSTRAINT message_checks_member_id_fkey FOREIGN KEY (member_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.message_hidden ADD CONSTRAINT message_hidden_member_id_fkey FOREIGN KEY (member_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.messages ADD CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.participant_state ADD CONSTRAINT participant_state_member_id_fkey FOREIGN KEY (member_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.privacy_settings ADD CONSTRAINT privacy_settings_member_id_fkey FOREIGN KEY (member_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.requests ADD CONSTRAINT requests_recipient_fkey FOREIGN KEY (recipient) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.requests ADD CONSTRAINT requests_sender_fkey FOREIGN KEY (sender) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_arena_personal.entries ADD CONSTRAINT entries_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_arena_personal.quota_receipts ADD CONSTRAINT quota_receipts_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_chat_private.read_markers ADD CONSTRAINT read_markers_reader_id_fkey FOREIGN KEY (reader_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.alert_preferences ADD CONSTRAINT alert_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.applications ADD CONSTRAINT applications_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.availability ADD CONSTRAINT availability_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.dismissed_alerts ADD CONSTRAINT dismissed_alerts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.operation_background_counters ADD CONSTRAINT operation_background_counters_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.operation_quota_counters ADD CONSTRAINT operation_quota_counters_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.recruiter_authorizations ADD CONSTRAINT recruiter_authorizations_recruiter_id_fkey FOREIGN KEY (recruiter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.recruiter_publish_opt_in ADD CONSTRAINT recruiter_publish_opt_in_recruiter_id_fkey FOREIGN KEY (recruiter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.saved_opportunities ADD CONSTRAINT saved_opportunities_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.saved_players ADD CONSTRAINT saved_players_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_player_market.saved_players ADD CONSTRAINT saved_players_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_private_group.groups ADD CONSTRAINT groups_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE hoopcheck_private_group.invites ADD CONSTRAINT invites_inviter_id_fkey FOREIGN KEY (inviter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_private_group.invites ADD CONSTRAINT invites_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_private_group.media ADD CONSTRAINT media_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_private_group.members ADD CONSTRAINT members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_private_group.messages ADD CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_private_group.quota ADD CONSTRAINT quota_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_reel_submission_private.requests ADD CONSTRAINT requests_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoopcheck_reel_submission_private.reviews ADD CONSTRAINT reviews_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE hoopcheck_reel_submission_private.reviews ADD CONSTRAINT reviews_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.display_name_changes ADD CONSTRAINT display_name_changes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_feed_archives ADD CONSTRAINT fan_feed_archives_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_feed_checks ADD CONSTRAINT fan_feed_checks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_feed_comments ADD CONSTRAINT fan_feed_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_feed_likes ADD CONSTRAINT fan_feed_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_live_chat_presence ADD CONSTRAINT fan_live_chat_presence_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_live_chat_reports ADD CONSTRAINT fan_live_chat_reports_reported_user_id_fkey FOREIGN KEY (reported_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_live_chat_reports ADD CONSTRAINT fan_live_chat_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_live_chat_user_controls ADD CONSTRAINT fan_live_chat_user_controls_target_user_id_fkey FOREIGN KEY (target_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_live_chat_user_controls ADD CONSTRAINT fan_live_chat_user_controls_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.fan_live_game_reminders ADD CONSTRAINT fan_live_game_reminders_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.feed_poll_votes ADD CONSTRAINT feed_poll_votes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.feed_post_archives ADD CONSTRAINT feed_post_archives_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.feed_post_bookmarks ADD CONSTRAINT feed_post_bookmarks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.feed_post_checks ADD CONSTRAINT feed_post_checks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.feed_post_comments ADD CONSTRAINT feed_post_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.feed_posts ADD CONSTRAINT feed_posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.hoop_dm_signals ADD CONSTRAINT hoop_dm_signals_member_id_fkey FOREIGN KEY (member_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.identity_verification_sessions ADD CONSTRAINT identity_verification_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.native2_arena_attendance_decisions ADD CONSTRAINT native2_arena_attendance_decisions_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.native2_arena_attestations ADD CONSTRAINT native2_arena_attestations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.native2_arena_checkins ADD CONSTRAINT native2_arena_checkins_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.native2_arena_self_checkins ADD CONSTRAINT native2_arena_self_checkins_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.native2_arena_self_quota ADD CONSTRAINT native2_arena_self_quota_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.native2_highlight_assets ADD CONSTRAINT native2_highlight_assets_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.native2_travel_preferences ADD CONSTRAINT native2_travel_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.native2_verification_video_assets ADD CONSTRAINT native2_verification_video_assets_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.player_career_stops ADD CONSTRAINT player_career_stops_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.player_contact_messages ADD CONSTRAINT player_contact_messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.player_contact_requests ADD CONSTRAINT player_contact_requests_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.player_contact_requests ADD CONSTRAINT player_contact_requests_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.profile_claim_requests ADD CONSTRAINT profile_claim_requests_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.profile_claim_requests ADD CONSTRAINT profile_claim_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.profile_reports ADD CONSTRAINT profile_reports_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.profile_reports ADD CONSTRAINT profile_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.review_comments ADD CONSTRAINT review_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.review_likes ADD CONSTRAINT review_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.review_official_responses ADD CONSTRAINT review_official_responses_responder_id_fkey FOREIGN KEY (responder_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.review_reports ADD CONSTRAINT review_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;
ALTER TABLE public.sponsor_inquiries ADD CONSTRAINT sponsor_inquiries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.support_requests ADD CONSTRAINT support_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.team_fan_group_comments ADD CONSTRAINT team_fan_group_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.team_fan_group_join_requests ADD CONSTRAINT team_fan_group_join_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.team_fan_group_join_requests ADD CONSTRAINT team_fan_group_join_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.team_fan_group_members ADD CONSTRAINT team_fan_group_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.team_fan_group_moderators ADD CONSTRAINT team_fan_group_moderators_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.team_fan_group_posts ADD CONSTRAINT team_fan_group_posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.team_fan_group_reports ADD CONSTRAINT team_fan_group_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.team_roster_spots ADD CONSTRAINT team_roster_spots_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.womens_team_reviews ADD CONSTRAINT womens_team_reviews_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;
ALTER TABLE hoop_dm_private.message_attachments ADD CONSTRAINT message_attachments_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.messages ADD CONSTRAINT messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.participant_state ADD CONSTRAINT participant_state_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE;
ALTER TABLE public.hoop_dm_signals ADD CONSTRAINT hoop_dm_signals_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.erasure_messages ADD CONSTRAINT erasure_messages_thread_id_fkey FOREIGN KEY (thread_id) REFERENCES hoop_dm_private.erasure_threads(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.message_attachments ADD CONSTRAINT message_attachments_message_id_fkey FOREIGN KEY (message_id) REFERENCES hoop_dm_private.messages(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.message_checks ADD CONSTRAINT message_checks_message_id_fkey FOREIGN KEY (message_id) REFERENCES hoop_dm_private.messages(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.message_hidden ADD CONSTRAINT message_hidden_message_id_fkey FOREIGN KEY (message_id) REFERENCES hoop_dm_private.messages(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.messages ADD CONSTRAINT messages_reply_to_id_fkey FOREIGN KEY (reply_to_id) REFERENCES hoop_dm_private.messages(id) ON DELETE SET NULL;
CREATE SCHEMA auth;CREATE SCHEMA hoopcheck_deletion_private;CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;GRANT USAGE ON SCHEMA hoopcheck_deletion_private,auth TO service_role;GRANT SELECT,DELETE ON public.profiles TO service_role;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT jsonb_build_object('role',current_setting('request.jwt.claim.role',true),'ref',current_setting('request.jwt.claim.ref',true),'iss',current_setting('request.jwt.claim.iss',true))$$;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,created_at timestamptz,email_confirmed_at timestamptz,banned_until timestamptz);CREATE TABLE auth.sessions(user_id uuid);CREATE TABLE auth.refresh_tokens(user_id text,revoked bool);
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid,status text,scheduled_for timestamptz,updated_at timestamptz,completed_at timestamptz);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid,owner_id uuid);
CREATE TABLE hoopcheck_deletion_private.owner_residual_approvals(request_id uuid,policy_version text,owner_residuals_cleared bool,dependency_review_cleared bool,related_writes_frozen bool,legal_hold_cleared bool);
CREATE TABLE hoopcheck_deletion_private.owner_residual_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.shared_group_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.feed_comment_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.export_cleanup_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.review_retention_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.private_rows_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.arena_erasure_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.arena_venue_erasure_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.reel_erasure_receipts(request_id uuid,policy_version text);
CREATE OR REPLACE FUNCTION hoop_dm_private.report_fingerprint(p_report public.profile_reports)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT md5(jsonb_build_array(p_report.id,p_report.profile_id,p_report.reporter_id,p_report.status,p_report.reason)::text)
$function$
;
CREATE OR REPLACE FUNCTION hoop_dm_private.prepare_reviewed_erasure(p_owner uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE archived bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 LOCK TABLE public.profile_reports,hoop_dm_private.messages,hoop_dm_private.conversations,
  hoopcheck_deletion_private.frozen_accounts,hoop_dm_private.report_dispositions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
 THEN RAISE EXCEPTION 'Frozen owner required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT FROM public.profile_reports r LEFT JOIN hoop_dm_private.report_dispositions d ON d.report_id=r.id
  WHERE (r.profile_id=p_owner OR r.reporter_id=p_owner) AND
 (d.report_id IS NULL OR d.staged OR d.reviewed_by IS NULL OR d.retain_until<=clock_timestamp()
  OR d.report_fingerprint IS DISTINCT FROM hoop_dm_private.report_fingerprint(r)
  OR (d.hold_until IS NOT NULL AND d.hold_until<=clock_timestamp())))
 THEN RAISE EXCEPTION 'Reviewed report disposition required' USING ERRCODE='55000'; END IF;
 INSERT INTO hoop_dm_private.retained_cases(case_id,category,redacted_evidence,reviewed_by,reviewed_at,retain_until,
 hold_reason,hold_until,original_evidence)
 SELECT d.case_id,d.category,d.redacted_evidence,d.reviewed_by,d.reviewed_at,d.retain_until,d.hold_reason,d.hold_until,d.original_evidence
 FROM hoop_dm_private.report_dispositions d JOIN public.profile_reports r ON r.id=d.report_id
 WHERE r.profile_id=p_owner OR r.reporter_id=p_owner;
 UPDATE hoop_dm_private.report_dispositions d SET staged=true FROM public.profile_reports r
 WHERE r.id=d.report_id AND (r.profile_id=p_owner OR r.reporter_id=p_owner);
 INSERT INTO hoop_dm_private.erasure_threads(id,owner_id)
 SELECT c.id,CASE WHEN c.participant_a_id=p_owner THEN c.participant_b_id ELSE c.participant_a_id END
 FROM hoop_dm_private.conversations c
 WHERE p_owner IN(c.participant_a_id,c.participant_b_id)
 AND EXISTS (SELECT FROM hoop_dm_private.messages m WHERE m.conversation_id=c.id AND
  m.sender_id=CASE WHEN c.participant_a_id=p_owner THEN c.participant_b_id ELSE c.participant_a_id END);
 INSERT INTO hoop_dm_private.erasure_messages(id,thread_id,body,created_at)
 SELECT m.id,c.id,m.body,m.created_at FROM hoop_dm_private.conversations c
 JOIN hoop_dm_private.erasure_threads t ON t.id=c.id
 JOIN hoop_dm_private.messages m ON m.conversation_id=c.id AND m.sender_id=t.owner_id
 WHERE p_owner IN(c.participant_a_id,c.participant_b_id);
 GET DIAGNOSTICS archived=ROW_COUNT;
 RETURN archived;
END $function$
;
CREATE OR REPLACE FUNCTION hoop_dm_private.before_profile_dm_erasure()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 LOCK TABLE public.profile_reports,hoop_dm_private.messages,hoop_dm_private.conversations,
  hoopcheck_deletion_private.frozen_accounts,hoop_dm_private.report_dispositions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF EXISTS(SELECT FROM hoop_dm_private.conversations WHERE OLD.id IN(participant_a_id,participant_b_id)) THEN
  PERFORM hoop_dm_private.prepare_reviewed_erasure(OLD.id);
 END IF;
 RETURN OLD;
END $function$
;
CREATE OR REPLACE FUNCTION hoop_dm_private.archive_requires_original_removal()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM hoop_dm_private.conversations c WHERE c.id=NEW.id) THEN
    RAISE EXCEPTION 'Archived DM must be removed in this transaction' USING ERRCODE='55000';
  END IF;
  RETURN NULL;
END $function$
;
REVOKE ALL ON FUNCTION hoop_dm_private.report_fingerprint(public.profile_reports),hoop_dm_private.prepare_reviewed_erasure(uuid),hoop_dm_private.before_profile_dm_erasure(),hoop_dm_private.archive_requires_original_removal() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER dm_privacy_before_profile_delete BEFORE DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.before_profile_dm_erasure();
CREATE CONSTRAINT TRIGGER erasure_archive_atomic AFTER INSERT ON hoop_dm_private.erasure_threads DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.archive_requires_original_removal();
CREATE FUNCTION public.fixture_noop() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW;END$$;
CREATE TRIGGER enforce_player_profile_locks BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.fixture_noop();
CREATE TRIGGER enforce_private_nonplayer_profiles BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.fixture_noop();
CREATE TRIGGER profile_text_safety BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.fixture_noop();
CREATE TRIGGER protect_profile_moderation_fields BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.fixture_noop();
CREATE CONSTRAINT TRIGGER messages_require_content AFTER INSERT OR UPDATE OF body ON hoop_dm_private.messages DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fixture_noop();
