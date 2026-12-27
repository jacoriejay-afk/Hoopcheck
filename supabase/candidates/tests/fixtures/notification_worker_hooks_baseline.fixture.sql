-- Disposable fixture only. Restore exact production worker bodies after the
-- composed review's synthetic prerequisite stubs have served their purpose.
-- Minimal unrelated tables allow the actual D5 functions and disabled export
-- entrypoints to execute; this is not a full export schema or a migration.
DROP FUNCTION hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid);
DROP FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean);
DROP FUNCTION hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid);
DROP FUNCTION hoopcheck_export_private.work_one();
DROP FUNCTION hoopcheck_export_private.work_one_comment_v9();
ALTER TABLE hoopcheck_deletion_private.private_rows_receipts
 ADD COLUMN notifications bigint NOT NULL, ADD COLUMN saved_posts bigint NOT NULL,
 ADD COLUMN archived_posts bigint NOT NULL, ADD COLUMN group_memberships bigint NOT NULL,
 ADD COLUMN apple_receipts bigint NOT NULL, ADD PRIMARY KEY(request_id);
ALTER TABLE hoopcheck_deletion_private.private_rows_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.private_rows_receipts FROM PUBLIC,anon,authenticated,service_role;
GRANT ALL ON hoopcheck_deletion_private.private_rows_receipts TO postgres;
CREATE TABLE public.feed_post_bookmarks(user_id uuid);
CREATE TABLE public.feed_post_archives(user_id uuid);
CREATE TABLE public.hoop_group_members(user_id uuid);
CREATE TABLE hoopcheck_deletion_private.apple_revocation_receipts(request_id uuid);
CREATE TABLE hoopcheck_deletion_private.export_cleanup_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.review_retention_receipts(request_id uuid,policy_version text);
CREATE TABLE hoopcheck_deletion_private.reel_erasure_receipts(request_id uuid,policy_version text);
CREATE TABLE auth.identities(user_id uuid);
CREATE TABLE public.reviews(author_id uuid);
CREATE TABLE public.womens_team_reviews(author_id uuid);
CREATE TABLE public.fan_feed_archives(user_id uuid);
CREATE TABLE public.fan_live_game_reminders(user_id uuid);
CREATE TABLE public.user_watchlists(user_id uuid);
CREATE SCHEMA hoopcheck_reel_submission_private;
CREATE TABLE hoopcheck_reel_submission_private.work(owner_id uuid);
CREATE TABLE hoopcheck_reel_submission_private.requests(owner_id uuid);
CREATE TABLE hoopcheck_export_private.jobs(id uuid,owner_id uuid,state text,expires_at timestamptz,scope_version text,next_attempt timestamptz,created_at timestamptz,attempts int,finished_at timestamptz);
CREATE TABLE hoopcheck_export_private.policy(singleton boolean,enabled boolean,scope_version text,max_attempts int);
INSERT INTO hoopcheck_export_private.policy VALUES(true,false,'owned-records-v5-comment-checks',3);
CREATE TABLE hoopcheck_export_private.comment_v9_worker_policy(singleton boolean,enabled boolean);
INSERT INTO hoopcheck_export_private.comment_v9_worker_policy VALUES(true,false);
CREATE TABLE hoopcheck_export_private.inline_comment_policy(singleton boolean,enabled boolean,accepted_scope text,max_objects int);
INSERT INTO hoopcheck_export_private.inline_comment_policy VALUES(true,false,'owned-records-v9-comment-media',5);
CREATE TABLE hoopcheck_export_private.records(job_id uuid,ordinal bigint,section text,payload jsonb);
ALTER TABLE hoopcheck_export_private.records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_export_private.records FROM PUBLIC,anon,authenticated,service_role;
GRANT ALL ON hoopcheck_export_private.records TO postgres;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.restricted_rows_absent(p_request uuid, p_owner uuid)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 SELECT NOT EXISTS(SELECT FROM public.notifications WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.feed_post_bookmarks WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.feed_post_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.hoop_group_members WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request)
 AND NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
$function$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.restricted_rows_step(p_request uuid, p_owner uuid, p_fence uuid, p_policy text, p_verify boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE version text; notif bigint; saved bigint; archived bigint; groups_count bigint; apple_count bigint;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_verify IS NULL OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=(CASE WHEN p_verify THEN 10 ELSE 8 END)
 FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_receipts e WHERE e.request_id=p_request AND e.policy_version=version) THEN
  RETURN hoopcheck_deletion_private.restricted_rows_absent(p_request,p_owner)
    AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
 END IF;
 IF p_verify THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.private_rows_approvals a WHERE a.request_id=p_request AND a.policy_version=version
 AND a.owner_rows_cleared AND a.dependency_review_cleared AND a.apple_receipt_retention_cleared AND a.legal_hold_cleared FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts r
  WHERE r.request_id=p_request AND r.step_number=6 AND r.receipt='apple_revocations_verified')
 OR EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 THEN RETURN false; END IF;
 -- Exactly the four existing owner-local categories. Never erase a group's
 -- content, records about other users, subscriptions, or lawful billing history.
 DELETE FROM public.notifications WHERE user_id=p_owner;
 GET DIAGNOSTICS notif=ROW_COUNT;
 DELETE FROM public.feed_post_bookmarks WHERE user_id=p_owner;
 GET DIAGNOSTICS saved=ROW_COUNT;
 DELETE FROM public.feed_post_archives WHERE user_id=p_owner;
 GET DIAGNOSTICS archived=ROW_COUNT;
 DELETE FROM public.hoop_group_members WHERE user_id=p_owner;
 GET DIAGNOSTICS groups_count=ROW_COUNT;
 -- Apple already acknowledged every authorization in step 6. Keep the
 -- aggregate count, never the private provider subject or envelope digest.
 DELETE FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request;
 GET DIAGNOSTICS apple_count=ROW_COUNT;
 IF NOT hoopcheck_deletion_private.restricted_rows_absent(p_request,p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Restricted erasure not verified'; END IF;
 INSERT INTO hoopcheck_deletion_private.private_rows_receipts VALUES(p_request,version,notif,saved,archived,groups_count,apple_count);
 DELETE FROM hoopcheck_deletion_private.private_rows_approvals WHERE request_id=p_request;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_known_account_absence(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE version text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=10 FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.review_retention_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.reel_erasure_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,771));
 RETURN
 NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM auth.identities WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.womens_team_reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_bookmarks WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.hoop_group_members WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_feed_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_live_game_reminders WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.user_preferences WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.user_watchlists WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner)
 AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
END $function$;

CREATE OR REPLACE FUNCTION hoopcheck_export_private.work_one()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pol hoopcheck_export_private.policy%ROWTYPE; j hoopcheck_export_private.jobs%ROWTYPE; n bigint; attachment_receipt jsonb; expired_id uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 -- Expiration remains available after disabling new fulfillment.
 FOR expired_id IN SELECT id FROM hoopcheck_export_private.jobs WHERE state='ready' AND expires_at<=clock_timestamp() ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
  PERFORM hoopcheck_export_private.expire_job(expired_id);
 END LOOP;
 IF NOT pol.enabled THEN RETURN 'disabled'; END IF;
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE scope_version IS DISTINCT FROM 'owned-records-v9-comment-media' AND state='queued' AND next_attempt<=clock_timestamp() ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN 'idle'; END IF;
 -- Cleanup takes the owner fence BEFORE job rows. The snapshot already
 -- holds a job row, so try rather than wait and invert lock order.
 IF j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks')
  AND NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(j.owner_id::text,17001))
 THEN RETURN 'idle'; END IF;
 IF j.scope_version IS DISTINCT FROM pol.scope_version
 OR (j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks') AND EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id))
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
 SELECT 'subscriptions'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,created_at,updated_at FROM public.subscriptions WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'notification_metadata'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,target_type,notification_type,read_at,created_at FROM public.notifications WHERE user_id=j.owner_id) r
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
 SELECT 'arena_personal_attendance'::text, jsonb_build_object('id',e.id,'attended_on',e.attended_on,'game_label',e.game_label,'venue_label',e.venue_label,'recorded_at',e.recorded_at,'mode','personal_unverified') FROM hoopcheck_arena_personal.entries e WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks') AND e.owner_id=j.owner_id
 UNION ALL
 SELECT 'arena_self_attendance'::text, jsonb_build_object('game_id',s.game_id,'recorded_at',s.recorded_at,'mode','self_reported') FROM public.native2_arena_self_checkins s WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks') AND s.user_id=j.owner_id
 UNION ALL
 SELECT 'arena_venue_attendance'::text, jsonb_build_object('id',v.id,'game_id',v.game_id,'venue_id',v.venue_id,'checked_in_at',v.checked_in_at,'consent_recorded_at',v.consent_recorded_at,'status',v.status) FROM public.native2_arena_checkins v WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks') AND v.user_id=j.owner_id
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.group_chat_owned(CASE WHEN j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks')
   THEN 'owned-records-v3-group-chat' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.chat_attachments_owned(CASE WHEN j.scope_version='owned-records-v5-comment-checks' THEN 'owned-records-v4-chat-attachments' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.comment_checks_owned(j.scope_version,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.historical_career_v5_owned(j.scope_version,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.achievement_claims_v5_owned(j.scope_version,j.owner_id) x
  ) q LIMIT pol.max_rows+1;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n>pol.max_rows THEN RAISE EXCEPTION 'Export exceeds approved row limit'; END IF;
  IF j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks') THEN
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='chat_attachment_scope_receipt';
   IF (attachment_receipt->>'owned_dm_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_dm_attachment_metadata')
   OR (attachment_receipt->>'owned_group_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_group_attachment_metadata')
   OR (SELECT sum(octet_length(section)+octet_length(payload::text)) FROM hoopcheck_export_private.records WHERE job_id=j.id)>16777216
   THEN RAISE EXCEPTION 'Export attachment receipt or total byte bound not verified'; END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION hoopcheck_export_private.work_one_comment_v9()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pol hoopcheck_export_private.policy%ROWTYPE; v9_on boolean; j hoopcheck_export_private.jobs%ROWTYPE; n bigint; attachment_receipt jsonb; expired_id uuid; comment_item record; cap integer;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 SELECT enabled INTO v9_on FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton FOR SHARE;
 SELECT max_objects INTO cap FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND enabled AND accepted_scope='owned-records-v9-comment-media' FOR SHARE;
 IF cap IS NULL OR v9_on IS NOT TRUE OR NOT pol.enabled OR pol.scope_version IS DISTINCT FROM 'owned-records-v5-comment-checks'
 THEN RETURN 'disabled'; END IF;
 -- Expiration remains available after disabling new fulfillment.
 FOR expired_id IN SELECT id FROM hoopcheck_export_private.jobs WHERE scope_version='owned-records-v9-comment-media' AND state='ready' AND expires_at<=clock_timestamp() ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
  PERFORM hoopcheck_export_private.expire_job(expired_id);
 END LOOP;
 IF NOT pol.enabled THEN RETURN 'disabled'; END IF;
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE scope_version='owned-records-v9-comment-media' AND state='queued' AND next_attempt<=clock_timestamp() ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN 'idle'; END IF;
 -- Cleanup takes the owner fence BEFORE job rows. The snapshot already
 -- holds a job row, so try rather than wait and invert lock order.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(j.owner_id::text,17001))
 THEN RETURN 'idle'; END IF;
 IF j.scope_version IS DISTINCT FROM 'owned-records-v9-comment-media'
 OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id)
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
 SELECT 'subscriptions'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,created_at,updated_at FROM public.subscriptions WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'notification_metadata'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,target_type,notification_type,read_at,created_at FROM public.notifications WHERE user_id=j.owner_id) r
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
 SELECT 'arena_personal_attendance'::text, jsonb_build_object('id',e.id,'attended_on',e.attended_on,'game_label',e.game_label,'venue_label',e.venue_label,'recorded_at',e.recorded_at,'mode','personal_unverified') FROM hoopcheck_arena_personal.entries e WHERE e.owner_id=j.owner_id
 UNION ALL
 SELECT 'arena_self_attendance'::text, jsonb_build_object('game_id',s.game_id,'recorded_at',s.recorded_at,'mode','self_reported') FROM public.native2_arena_self_checkins s WHERE s.user_id=j.owner_id
 UNION ALL
 SELECT 'arena_venue_attendance'::text, jsonb_build_object('id',v.id,'game_id',v.game_id,'venue_id',v.venue_id,'checked_in_at',v.checked_in_at,'consent_recorded_at',v.consent_recorded_at,'status',v.status) FROM public.native2_arena_checkins v WHERE v.user_id=j.owner_id
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.group_chat_owned('owned-records-v3-group-chat',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.chat_attachments_owned('owned-records-v4-chat-attachments',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.comment_checks_owned('owned-records-v5-comment-checks',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.historical_career_v5_owned('owned-records-v5-comment-checks',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.achievement_claims_v5_owned('owned-records-v5-comment-checks',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.own_inline_comment_records_v9(j.owner_id) x
  ) q LIMIT pol.max_rows+1;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n>pol.max_rows THEN RAISE EXCEPTION 'Export exceeds approved row limit'; END IF;
  -- Keep the exact earlier photo/chat attachment receipt and total cap.
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='chat_attachment_scope_receipt';
   IF (attachment_receipt->>'owned_dm_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_dm_attachment_metadata')
   OR (attachment_receipt->>'owned_group_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_group_attachment_metadata')
   OR (SELECT sum(octet_length(section)+octet_length(payload::text)) FROM hoopcheck_export_private.records WHERE job_id=j.id)>16777216
   THEN RAISE EXCEPTION 'Export attachment receipt or total byte bound not verified'; END IF;
  IF NOT EXISTS(SELECT FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=j.owner_id AND p.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id)
  THEN RAISE EXCEPTION 'Export owner unavailable'; END IF;
  UPDATE hoopcheck_export_private.jobs SET state='ready',row_count=n,finished_at=clock_timestamp(),expires_at=clock_timestamp()+pol.download_ttl WHERE id=j.id;
  -- Same transaction as snapshot; failed receipts roll back the job row, records,
  -- and sidecar together. Never accept a locator or attachment from the client.
  IF (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='own_comment_attachments')>cap
  THEN RAISE EXCEPTION 'Comment export exceeds approved attachment limit'; END IF;
  FOR comment_item IN SELECT payload FROM hoopcheck_export_private.records
    WHERE job_id=j.id AND section='own_comment_attachments' ORDER BY ordinal LOOP
   IF hoopcheck_export_private.record_inline_comment_approval(j.owner_id,j.id,(comment_item.payload->>'attachment_id')::uuid) IS NULL
   THEN RAISE EXCEPTION 'Comment export source changed or was not approved'; END IF;
  END LOOP;
  IF (SELECT count(*) FROM hoopcheck_export_private.inline_comment_items WHERE job_id=j.id)
    <>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='own_comment_attachments')
  OR EXISTS(SELECT 1 FROM hoopcheck_export_private.records r WHERE r.job_id=j.id AND r.section='own_comment_attachments'
   AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items i WHERE i.job_id=r.job_id
    AND i.attachment_id=(r.payload->>'attachment_id')::uuid AND i.post_id=(r.payload->>'post_id')::uuid
    AND i.comment_id=(r.payload->>'comment_id')::uuid AND i.media_type=r.payload->>'media_type'))
  THEN RAISE EXCEPTION 'Comment export receipt mismatch'; END IF;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'ready');
  RETURN 'ready';
 EXCEPTION WHEN OTHERS THEN
  -- Inner transaction rolls back all records. Never log SQLERRM or payload.
  UPDATE hoopcheck_export_private.jobs SET state=CASE WHEN attempts>=pol.max_attempts THEN 'failed' ELSE 'queued' END,
    next_attempt=clock_timestamp()+pol.retry_delay,finished_at=CASE WHEN attempts>=pol.max_attempts THEN clock_timestamp() ELSE NULL END WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END);
  RETURN CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END;
 END;
END $function$;

REVOKE ALL ON FUNCTION hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid),
 hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean),
 hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid),
 hoopcheck_export_private.work_one(),
 hoopcheck_export_private.work_one_comment_v9() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean),
 hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid),
 hoopcheck_export_private.work_one() TO service_role;
