-- REVIEW ONLY. Correct the V10 Test account projection for the installed sponsor schema.
-- Existing V5/V9, production and qualification permissions remain unchanged.
-- Apply the guarded function definition only after review. This file rolls back.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR NOT coalesce(hoopcheck_v10_qualification_private.dark_catalog(false),false)
 OR has_function_privilege('service_role','public.account_export_v10_qualification_once(uuid,bigint,text,text,uuid,uuid,uuid,uuid)','EXECUTE')
 OR EXISTS(SELECT FROM hoopcheck_v10_qualification_private.permit WHERE state IN('reserved','bound','worked','disarmed') OR (state='prepared' AND expires_at>now()))
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_export_private.account_records_v10_owned(text,uuid)'::regprocedure) IS DISTINCT FROM '75fd1e5122fbb59b31979ac87072cc45'
 THEN RAISE EXCEPTION 'Exact disabled Test projection precondition held'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION hoopcheck_export_private.account_records_v10_owned(p_scope text, p_owner uuid)
 RETURNS TABLE(section text, payload jsonb)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE reward_sources integer;
BEGIN
 IF p_scope IS DISTINCT FROM 'owned-records-v10-private-chat' THEN RETURN; END IF;
 IF p_owner IS NULL OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
 THEN RAISE EXCEPTION 'Export owner unavailable' USING ERRCODE='42501'; END IF;

 RETURN QUERY
 SELECT 'account_contact'::text,to_jsonb(r) FROM (
  SELECT id,email,phone,created_at,email_confirmed_at,phone_confirmed_at FROM auth.users WHERE id=p_owner
 ) r
 UNION ALL
 SELECT 'profile_notification_settings'::text,to_jsonb(r) FROM (
  SELECT notification_preferences FROM public.profiles WHERE id=p_owner
 ) r
 UNION ALL
 SELECT 'account_preferences'::text,to_jsonb(r) FROM (
  SELECT language,notifications_enabled,reduced_motion,theme,updated_at FROM public.user_preferences WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'profile_account_fields'::text,to_jsonb(r) FROM (
  SELECT is_adult,position,player_verified,profile_claimed,claimed_at,professional_experience,
   interests,favorite_leagues,favorite_teams,experience_summary,basketball_type,display_name_changed_at,
   selected_team_id,selected_team_verified,selected_womens_team_id,identity_verification_status,
   coach_profile_id,coach_verified,coach_verified_at,experience_goal,research_preferences,
   current_country_public,preferred_basketball_side
  FROM public.profiles WHERE id=p_owner
 ) r
 UNION ALL
 SELECT 'profile_media_metadata'::text,jsonb_build_object('avatar_present',p.avatar_url IS NOT NULL)
 FROM public.profiles p WHERE p.id=p_owner
 UNION ALL
 SELECT 'fan_checks'::text,to_jsonb(r) FROM (
  SELECT post_id,created_at FROM public.fan_feed_checks WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'fan_likes'::text,to_jsonb(r) FROM (
  SELECT post_id,created_at FROM public.fan_feed_likes WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'review_likes'::text,to_jsonb(r) FROM (
  SELECT review_id,created_at FROM public.review_likes WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'feed_archives'::text,to_jsonb(r) FROM (
  SELECT post_id,created_at FROM public.feed_post_archives WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'fan_feed_archives'::text,to_jsonb(r) FROM (
  SELECT post_id,created_at FROM public.fan_feed_archives WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'display_name_changes'::text,to_jsonb(r) FROM (
  SELECT changed_at FROM public.display_name_changes WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'user_watchlists'::text,to_jsonb(r) FROM (
  SELECT target_type,target_id,notify,follow,alert_reviews,alert_ratings,alert_updates,muted,
   alert_trust_score,alert_roster_spots,alert_pay_warning,created_at
  FROM public.user_watchlists WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'fan_live_game_reminders'::text,to_jsonb(r) FROM (
  SELECT game_id,created_at,notified_at FROM public.fan_live_game_reminders WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'fan_live_chat_controls'::text,to_jsonb(r) FROM (
  SELECT target_user_id,is_blocked,is_muted,updated_at FROM public.fan_live_chat_user_controls WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'user_blocks'::text,to_jsonb(r) FROM (
  SELECT blocked_id,created_at FROM public.user_blocks WHERE blocker_id=p_owner
 ) r
 UNION ALL
 SELECT 'private_chat_settings'::text,to_jsonb(r) FROM (
  SELECT who_can_message,presence_visible,typing_visible,read_receipts,updated_at
  FROM hoop_dm_private.privacy_settings WHERE member_id=p_owner
 ) r
 UNION ALL
 SELECT 'private_chat_thread_settings'::text,to_jsonb(r) FROM (
  SELECT conversation_id,pinned_at,pin_rank,muted,archived,hidden_at,declined_at
  FROM hoop_dm_private.participant_state WHERE member_id=p_owner
 ) r
 UNION ALL
 SELECT 'story_checks'::text,to_jsonb(r) FROM (
  SELECT post_id FROM private.story_checks WHERE viewer_id=p_owner
 ) r
 UNION ALL
 SELECT 'story_reactions'::text,to_jsonb(r) FROM (
  SELECT post_id,reaction FROM private.story_reactions WHERE viewer_id=p_owner
 ) r
 UNION ALL
 SELECT 'travel_preferences'::text,to_jsonb(r) FROM (
  SELECT enabled,country_code,selection_mode,updated_at
  FROM public.native2_travel_preferences WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'billing_membership_sources'::text,to_jsonb(r) FROM (
  SELECT plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,provider
  FROM public.membership_sources WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'google_play_memberships'::text,to_jsonb(r) FROM (
  SELECT product_id,plan,status,current_period_end,cancel_at_period_end,billing_interval,verified_at,updated_at
  FROM public.play_memberships WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'support_requests'::text,to_jsonb(r) FROM (
  SELECT id,subject,body,status,created_at FROM public.support_requests WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'sponsor_inquiries'::text,to_jsonb(r) FROM (
  SELECT id,type,message,created_at FROM public.sponsor_inquiries WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'privacy_request_details'::text,to_jsonb(r) FROM (
  SELECT id,details FROM public.privacy_requests WHERE requester_id=p_owner
 ) r
 UNION ALL
 SELECT 'profile_claim_requests'::text,to_jsonb(r) FROM (
  SELECT id,entity_type,entity_id,organization_email,verification_method,status,created_at,reviewed_at
  FROM public.profile_claim_requests WHERE requester_id=p_owner
 ) r
 UNION ALL
 SELECT 'player_verification_requests'::text,to_jsonb(r) FROM (
  SELECT id,current_team,current_country,league,note,status,created_at,reviewed_at,team_id,womens_team_id
  FROM public.player_verification_requests WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'team_fan_group_join_requests'::text,to_jsonb(r) FROM (
  SELECT team_id,status,created_at,reviewed_at FROM public.team_fan_group_join_requests WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'owned_highlight_metadata'::text,to_jsonb(r) FROM (
  SELECT id,status,watermark_applied,end_card_applied,created_at
  FROM public.native2_highlight_assets WHERE owner_id=p_owner
 ) r
 UNION ALL
 SELECT 'owned_story_upload_metadata'::text,to_jsonb(r) FROM (
  SELECT content_type,size_bytes,declared_duration_ms,state,created_at,uploaded_at
  FROM public.hoop_story_video_jobs WHERE owner_id=p_owner
 ) r
 UNION ALL
 SELECT 'owned_verification_media_metadata'::text,to_jsonb(r) FROM (
  SELECT created_at,expires_at FROM public.native2_verification_video_assets WHERE owner_id=p_owner
 ) r
 UNION ALL
 SELECT 'player_post_details'::text,to_jsonb(r) FROM (
  SELECT id,topic_tag,game_day_team,game_day_opponent,game_day_score_for,game_day_score_against,
   shared_post_id,club_id,womens_club_id,league_id,womens_league_id,is_pinned,pinned_at,
   community_pinned_at,community_visible
  FROM public.feed_posts WHERE author_id=p_owner
 ) r
 UNION ALL
 SELECT 'player_post_media_metadata'::text,jsonb_build_object(
  'post_id',p.id,
  'image_count',CASE WHEN jsonb_typeof(p.image_urls)='array' THEN jsonb_array_length(p.image_urls)
                     WHEN p.image_url IS NOT NULL THEN 1 ELSE 0 END,
  'video_present',p.video_url IS NOT NULL)
 FROM public.feed_posts p WHERE p.author_id=p_owner
 UNION ALL
 SELECT 'fan_post_media_metadata'::text,jsonb_build_object(
  'post_id',p.id,'image_present',p.image_url IS NOT NULL,'video_present',p.video_url IS NOT NULL)
 FROM public.fan_feed_posts p WHERE p.author_id=p_owner
 UNION ALL
 SELECT 'account_scope_v10_receipt'::text,jsonb_build_object(
  'scope',p_scope,
  'account_wide_complete',
   (to_regclass('public.team_fanfeed_posts') IS NOT NULL AND to_regclass('public.fan_connection_requests') IS NOT NULL
    AND to_regclass('public.player_team_season_claims') IS NOT NULL AND to_regclass('public.player_team_affiliations') IS NOT NULL
    AND to_regclass('public.coach_team_requests') IS NOT NULL AND to_regclass('public.directory_team_requests') IS NOT NULL
    AND to_regclass('public.game_winner_picks') IS NOT NULL),
  'optional_sources_present',jsonb_build_object(
   'team_fanfeed_posts',to_regclass('public.team_fanfeed_posts') IS NOT NULL,
   'fan_connection_requests',to_regclass('public.fan_connection_requests') IS NOT NULL,
   'player_team_season_claims',to_regclass('public.player_team_season_claims') IS NOT NULL,
   'player_team_affiliations',to_regclass('public.player_team_affiliations') IS NOT NULL,
   'coach_team_requests',to_regclass('public.coach_team_requests') IS NOT NULL,
   'directory_team_requests',to_regclass('public.directory_team_requests') IS NOT NULL,
   'game_winner_picks',to_regclass('public.game_winner_picks') IS NOT NULL),
  'original_media_included',false,'private_chat_text_included',true,
  'attachment_metadata_included',true,'storage_paths_included',false,
  'credentials_or_provider_secrets_included',false,
  'account_record_scope_version','owned-records-v10-private-chat',
  'volume01_rewards_schema_state',
   CASE
    WHEN to_regclass('hoopcheck_rewards.days') IS NULL
     AND to_regclass('hoopcheck_rewards.ledger') IS NULL
     AND to_regclass('hoopcheck_rewards.unlocks') IS NULL
     AND to_regclass('hoopcheck_rewards.preferences') IS NULL
     AND to_regclass('hoopcheck_rewards.protection_used') IS NULL
     THEN 'schema_absent'
    WHEN to_regclass('hoopcheck_rewards.days') IS NOT NULL
     AND to_regclass('hoopcheck_rewards.ledger') IS NOT NULL
     AND to_regclass('hoopcheck_rewards.unlocks') IS NOT NULL
     AND to_regclass('hoopcheck_rewards.preferences') IS NOT NULL
     AND to_regclass('hoopcheck_rewards.protection_used') IS NOT NULL
     AND to_regprocedure('hoopcheck_rewards.export_owned(uuid)') IS NOT NULL
     THEN 'complete'
    ELSE 'incomplete'
   END);

 -- Production-only account tables are included by exact owner when installed.
 -- A present but incompatible table errors the job, preventing a partial export.
 IF to_regclass('public.team_fanfeed_posts') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''team_fanfeed_posts''::text,jsonb_build_object(''id'',id,''team_id'',team_id,''body'',body,''status'',status,''created_at'',created_at,''updated_at'',updated_at,''image_present'',image_url IS NOT NULL) FROM public.team_fanfeed_posts WHERE author_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.fan_connection_requests') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''fan_connection_requests''::text,jsonb_build_object(''id'',id,''message'',message,''status'',status,''responded_at'',responded_at,''created_at'',created_at) FROM public.fan_connection_requests WHERE requester_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.player_team_season_claims') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''player_team_season_claims''::text,jsonb_build_object(''team_id'',team_id,''womens_team_id'',womens_team_id,''season_start_year'',season_start_year,''season_end_year'',season_end_year,''start_date'',start_date,''end_date'',end_date,''verification_status'',verification_status,''created_at'',created_at) FROM public.player_team_season_claims WHERE player_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.player_team_affiliations') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''player_team_affiliations''::text,jsonb_build_object(''team_id'',team_id,''relationship'',relationship,''start_date'',start_date,''end_date'',end_date,''verified'',verified,''created_at'',created_at) FROM public.player_team_affiliations WHERE user_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.coach_team_requests') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''coach_team_requests''::text,jsonb_build_object(''team_id'',team_id,''requested_role'',requested_role,''note'',note,''status'',status,''created_at'',created_at,''reviewed_at'',reviewed_at) FROM public.coach_team_requests WHERE user_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.directory_team_requests') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''directory_team_requests''::text,jsonb_build_object(''team_name'',team_name,''country'',country,''city'',city,''league_name'',league_name,''note'',note,''status'',status,''created_at'',created_at,''reviewed_at'',reviewed_at) FROM public.directory_team_requests WHERE requester_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.game_winner_picks') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''game_winner_picks''::text,jsonb_build_object(''game_id'',game_id,''picked_team_id'',picked_team_id,''created_at'',created_at,''updated_at'',updated_at) FROM public.game_winner_picks WHERE user_id=$1'
   USING p_owner;
 END IF;
 SELECT count(*) INTO reward_sources
 FROM (VALUES
  (to_regclass('hoopcheck_rewards.days') IS NOT NULL),
  (to_regclass('hoopcheck_rewards.ledger') IS NOT NULL),
  (to_regclass('hoopcheck_rewards.unlocks') IS NOT NULL),
  (to_regclass('hoopcheck_rewards.preferences') IS NOT NULL),
  (to_regclass('hoopcheck_rewards.protection_used') IS NOT NULL)
 ) AS reward_source(present) WHERE present;
 IF reward_sources NOT IN (0,5) THEN
  RAISE EXCEPTION 'Volume 01 reward export schema incomplete';
 END IF;
 IF reward_sources=5 THEN
  IF to_regprocedure('hoopcheck_rewards.export_owned(uuid)') IS NULL THEN
   RAISE EXCEPTION 'Volume 01 reward export function missing';
  END IF;
  RETURN QUERY SELECT 'volume01_rewards'::text,hoopcheck_rewards.export_owned(p_owner);
 END IF;
END $function$;
ROLLBACK;
