-- REVIEW ONLY. Stage a cumulative private-chat record projection on the exact
-- installed V5 worker baseline. Does not enable a scope, change flags or read
-- media bytes. Existing V5 jobs retain their original projection.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoopcheck_export_private.policy IN ACCESS EXCLUSIVE MODE;
DO $guard$
DECLARE fenced_test boolean:=false;
BEGIN
 -- A disabled empty Test baseline is staged only behind the released Test fence.
 IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NOT NULL
 OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NOT NULL THEN
  IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NULL
  OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NULL THEN
   RAISE EXCEPTION 'Private chat export Test fence incomplete';
  END IF;
  EXECUTE 'SELECT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state=''released'') AND NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>''sealed'')'
   INTO fenced_test;
 END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND
   ((enabled AND scope_version='owned-records-v5-comment-checks') OR
    (NOT enabled AND scope_version IS NULL AND fenced_test)))
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()')
 AND md5(prosrc) IN ('10995aee34cf78b7f7f7628e61d7ccd6','c696c55083880fb5dd8779140c7ecee8','99dc5c74a4d0500c5a6bdc5c7b8830fd')
 AND prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'])
 OR to_regprocedure('hoop_dm_private.export_owned(text,uuid)') IS NULL
 OR to_regclass('hoop_dm_private.message_attachments') IS NULL
 OR to_regprocedure('hoopcheck_export_private.group_chat_owned(text,uuid)') IS NULL
 OR to_regprocedure('hoopcheck_export_private.chat_attachments_owned(text,uuid)') IS NULL
 THEN RAISE EXCEPTION 'Private chat export baseline changed'; END IF;
 IF fenced_test THEN
  UPDATE hoopcheck_export_private.policy SET scope_version='owned-records-v5-comment-checks',
   max_rows=1000,download_ttl='7 days',max_attempts=3,retry_delay='1 hour',request_interval='24 hours'
   WHERE singleton AND NOT enabled AND scope_version IS NULL;
 END IF;
END $guard$;
-- Owner-scoped account records added by V10. The account owner is supplied only
-- by the verified job claim. Shared content, provider identifiers, raw storage
-- paths, credentials and original media bytes are never projected here.
CREATE OR REPLACE FUNCTION hoopcheck_export_private.account_records_v10_owned(p_scope text,p_owner uuid)
RETURNS TABLE(section text,payload jsonb) LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $account_records$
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
  SELECT id,type,message,created_at,status FROM public.sponsor_inquiries WHERE user_id=p_owner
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
END $account_records$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.account_records_v10_owned(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION hoopcheck_export_private.private_chat_v10_owned(p_scope text,p_owner uuid)
RETURNS TABLE(section text,payload jsonb) LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $projection$
DECLARE messages_count bigint; attachments_count bigint;
BEGIN
 IF p_scope IS DISTINCT FROM 'owned-records-v10-private-chat' THEN RETURN; END IF;
 IF p_owner IS NULL OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
 THEN RAISE EXCEPTION 'Export owner unavailable' USING ERRCODE='42501'; END IF;
 -- The existing owner-only projection includes surviving-owner archives.
 SELECT count(*) INTO messages_count FROM hoop_dm_private.export_owned('owned-records-v7-basic-dm',p_owner);
 SELECT count(*) INTO attachments_count FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner;
 IF attachments_count<>(SELECT count(*) FROM hoop_dm_private.message_attachments a
  JOIN hoop_dm_private.messages m ON m.id=a.message_id AND m.conversation_id=a.conversation_id AND m.sender_id=a.sender_id
  JOIN hoop_dm_private.conversations c ON c.id=a.conversation_id AND a.sender_id IN(c.participant_a_id,c.participant_b_id)
  WHERE a.sender_id=p_owner AND a.kind IN ('photo','video','voice') AND a.size_bytes BETWEEN 1 AND 104857600)
 THEN RAISE EXCEPTION 'Private attachment inventory incomplete'; END IF;
 RETURN QUERY SELECT x.section,x.payload FROM hoop_dm_private.export_owned('owned-records-v7-basic-dm',p_owner) x;
 RETURN QUERY SELECT 'basic_dm_attachment_metadata'::text,jsonb_build_object(
  'message_id',a.message_id,'kind',a.kind,'bytes',a.size_bytes,'duration_seconds',a.duration_seconds,'width',a.width,'height',a.height,'created_at',a.created_at)
  FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner;
 RETURN QUERY SELECT 'private_chat_scope_receipt'::text,jsonb_build_object(
  'scope',p_scope,'dm_message_count',messages_count,'dm_attachment_count',attachments_count,
  'original_media_included',false,'account_wide_complete',false);
END $projection$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.private_chat_v10_owned(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION hoopcheck_export_private.work_one()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pol hoopcheck_export_private.policy%ROWTYPE; j hoopcheck_export_private.jobs%ROWTYPE; n bigint; attachment_receipt jsonb; expired_id uuid; v10_on boolean:=false; test_guard_ok boolean;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 -- Retain the isolated Test scheduler and permit fence whenever present.
 IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NOT NULL
 OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NOT NULL THEN
  IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NULL
  OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NULL THEN RETURN 'disabled'; END IF;
  BEGIN
   EXECUTE 'LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE MODE NOWAIT';
  EXCEPTION WHEN lock_not_available THEN RETURN 'disabled'; END;
  EXECUTE 'SELECT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state IN (''off'',''released'')) AND NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>''sealed'')'
   INTO test_guard_ok;
  IF test_guard_ok IS NOT TRUE THEN RETURN 'disabled'; END IF;
 END IF;
 SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 IF to_regclass('hoopcheck_export_private.private_chat_v10_policy') IS NOT NULL THEN
  EXECUTE 'SELECT enabled FROM hoopcheck_export_private.private_chat_v10_policy WHERE singleton FOR SHARE' INTO v10_on;
 END IF;
 -- Expiration remains available after disabling new fulfillment.
 FOR expired_id IN SELECT id FROM hoopcheck_export_private.jobs WHERE state='ready' AND expires_at<=clock_timestamp() ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
  PERFORM hoopcheck_export_private.expire_job(expired_id);
 END LOOP;
 IF NOT pol.enabled AND v10_on IS NOT TRUE THEN RETURN 'disabled'; END IF;
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE scope_version IS DISTINCT FROM 'owned-records-v9-comment-media' AND state='queued' AND next_attempt<=clock_timestamp() AND (pol.enabled OR scope_version='owned-records-v10-private-chat') ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN 'idle'; END IF;
 -- Cleanup takes the owner fence BEFORE job rows. The snapshot already
 -- holds a job row, so try rather than wait and invert lock order.
 IF j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat')
  AND NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(j.owner_id::text,17001))
 THEN RETURN 'idle'; END IF;
 IF (j.scope_version IS DISTINCT FROM pol.scope_version AND NOT (j.scope_version='owned-records-v10-private-chat' AND v10_on IS TRUE))
 OR (j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') AND EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id))
 OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=j.owner_id AND p.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
 THEN
  UPDATE hoopcheck_export_private.jobs SET state='failed',finished_at=clock_timestamp() WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'failed'); RETURN 'failed';
 END IF;
 UPDATE hoopcheck_export_private.jobs SET attempts=attempts+1 WHERE id=j.id RETURNING * INTO j;
 BEGIN
  INSERT INTO hoopcheck_export_private.records(job_id,ordinal,section,payload)
  SELECT j.id,row_number() OVER(ORDER BY q.section,q.payload::text),q.section,q.payload FROM (
 SELECT 'profile'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,display_name,username,first_name,last_name,bio,account_type,country,current_country,current_team,years_pro,profile_visibility,free_agent,hometown,nationality,birthdate,gender,created_at,updated_at,agreed_to_terms,terms_accepted_at,terms_version,theme_preference,preferred_language,height FROM public.profiles WHERE id=j.owner_id) r
 UNION ALL
 SELECT 'reviews'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,title,body,status,overall_rating,communication_rating,professionalism_rating,development_rating,payment_rating,player_season,team_id,coach_id,league_id,is_anonymous,created_at,updated_at,pay_on_time_rating,housing_rating,medical_support_rating,coaching_quality_rating,facilities_rating,playing_time_honesty_rating FROM public.reviews WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'womens_reviews'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,title,body,status,overall_rating,communication_rating,professionalism_rating,development_rating,payment_rating,womens_team_id,is_anonymous,created_at FROM public.womens_team_reviews WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'player_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,body,status,created_at,expires_at,post_kind,post_location,location_country,poll_options FROM public.feed_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'fan_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,womens_team_id,body,status,created_at,expires_at FROM public.fan_feed_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'feed_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at,parent_id FROM public.feed_post_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'fan_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at FROM public.fan_feed_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'review_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,review_id,body,status,created_at FROM public.review_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'sent_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,request_id,body,created_at FROM public.player_contact_messages WHERE sender_id=j.owner_id) r
 UNION ALL
 SELECT 'outgoing_contact_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,message,status,created_at,responded_at FROM public.player_contact_requests WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'group_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,channel_id,body,created_at FROM public.hoop_group_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'group_memberships'::text AS section, to_jsonb(r) AS payload FROM (SELECT space_id,joined_at FROM public.hoop_group_members WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'owned_groups'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,slug,name,description,category,created_at,accent_color,icon_key FROM public.hoop_group_spaces WHERE owner_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_memberships'::text AS section, to_jsonb(r) AS payload FROM (SELECT team_id,joined_at FROM public.team_fan_group_members WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,body,created_at,status FROM public.team_fan_group_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at FROM public.team_fan_group_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'subscriptions'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,created_at,updated_at FROM public.subscriptions WHERE user_id=j.owner_id AND j.scope_version IS DISTINCT FROM 'owned-records-v10-private-chat') r
 UNION ALL
 SELECT 'notification_metadata'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,target_type,notification_type,read_at,created_at FROM public.notifications WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.notification_activity_owned(j.owner_id) x WHERE j.scope_version IN ('owned-records-v5-comment-checks','owned-records-v10-private-chat')
 UNION ALL
 SELECT 'privacy_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,request_type,status,created_at,updated_at,completed_at FROM public.privacy_requests WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'support_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,subject,category,status,description,created_at,updated_at,resolved_at FROM public.support_tickets WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'support_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,ticket_id,body,created_at FROM public.support_ticket_messages WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'career_history'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,team_name,league_name,country,seasons,stop_order,is_public,created_at,updated_at FROM public.player_career_stops WHERE player_id=j.owner_id) r
 UNION ALL
 SELECT 'bookmarks'::text AS section, to_jsonb(r) AS payload FROM (SELECT post_id,created_at FROM public.feed_post_bookmarks WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'checks'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,created_at FROM public.feed_post_checks WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'poll_votes'::text AS section, to_jsonb(r) AS payload FROM (SELECT post_id,option_index,created_at FROM public.feed_poll_votes WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'posting_activity'::text AS section, to_jsonb(r) AS payload FROM (SELECT activity_date,created_at FROM public.feed_posting_activity WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'live_chat_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,game_id,body,created_at FROM public.fan_live_chat_messages WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'arena_personal_attendance'::text, jsonb_build_object('id',e.id,'attended_on',e.attended_on,'game_label',e.game_label,'venue_label',e.venue_label,'recorded_at',e.recorded_at,'mode','personal_unverified') FROM hoopcheck_arena_personal.entries e WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') AND e.owner_id=j.owner_id
 UNION ALL
 SELECT 'arena_self_attendance'::text, jsonb_build_object('game_id',s.game_id,'recorded_at',s.recorded_at,'mode','self_reported') FROM public.native2_arena_self_checkins s WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') AND s.user_id=j.owner_id
 UNION ALL
 SELECT 'arena_venue_attendance'::text, jsonb_build_object('id',v.id,'game_id',v.game_id,'venue_id',v.venue_id,'checked_in_at',v.checked_in_at,'consent_recorded_at',v.consent_recorded_at,'status',v.status) FROM public.native2_arena_checkins v WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') AND v.user_id=j.owner_id
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.group_chat_owned(CASE WHEN j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat')
   THEN 'owned-records-v3-group-chat' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.chat_attachments_owned(CASE WHEN j.scope_version IN ('owned-records-v5-comment-checks','owned-records-v10-private-chat') THEN 'owned-records-v4-chat-attachments' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.comment_checks_owned(CASE WHEN j.scope_version='owned-records-v10-private-chat' THEN 'owned-records-v5-comment-checks' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.historical_career_v5_owned(CASE WHEN j.scope_version='owned-records-v10-private-chat' THEN 'owned-records-v5-comment-checks' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.achievement_claims_v5_owned(CASE WHEN j.scope_version='owned-records-v10-private-chat' THEN 'owned-records-v5-comment-checks' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.private_chat_v10_owned(j.scope_version,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.account_records_v10_owned(j.scope_version,j.owner_id) x
  ) q LIMIT pol.max_rows+1;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n>pol.max_rows THEN RAISE EXCEPTION 'Export exceeds approved row limit'; END IF;
  IF j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') THEN
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='chat_attachment_scope_receipt';
   IF (attachment_receipt->>'owned_dm_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_dm_attachment_metadata')
   OR (attachment_receipt->>'owned_group_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_group_attachment_metadata')
   OR (SELECT sum(octet_length(section)+octet_length(payload::text)) FROM hoopcheck_export_private.records WHERE job_id=j.id)>16777216
   THEN RAISE EXCEPTION 'Export attachment receipt or total byte bound not verified'; END IF;
  END IF;
  IF j.scope_version='owned-records-v10-private-chat' THEN
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='account_scope_v10_receipt';
   IF (attachment_receipt->>'account_wide_complete') IS DISTINCT FROM 'true'
   THEN RAISE EXCEPTION 'Account record source inventory incomplete'; END IF;
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='private_chat_scope_receipt';
   IF (attachment_receipt->>'dm_message_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='basic_dm_sent_messages')
   OR (attachment_receipt->>'dm_attachment_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='basic_dm_attachment_metadata')
   OR (SELECT sum(octet_length(section)+octet_length(payload::text)) FROM hoopcheck_export_private.records WHERE job_id=j.id)>16777216
   THEN RAISE EXCEPTION 'Private chat export receipt or byte bound not verified'; END IF;
  END IF;
  UPDATE hoopcheck_export_private.jobs SET state='ready',row_count=n,finished_at=clock_timestamp(),expires_at=clock_timestamp()+pol.download_ttl WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'ready');
  RETURN 'ready';
 EXCEPTION WHEN OTHERS THEN
  -- Inner transaction rolls back all records. Never log SQLERRM or payload.
  UPDATE hoopcheck_export_private.jobs SET state=CASE WHEN attempts>=pol.max_attempts THEN 'failed' ELSE 'queued' END,
    next_attempt=clock_timestamp()+pol.retry_delay,finished_at=CASE WHEN attempts>=pol.max_attempts THEN clock_timestamp() ELSE NULL END WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END);
  RETURN CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END;
 END;
END $function$
;
-- Keep the existing policy constraint and active V5 scope until the client
-- admission, versioned request wrapper and storage lifecycle are qualified.
COMMIT;
