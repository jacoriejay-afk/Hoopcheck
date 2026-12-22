-- REVIEW ONLY: append owner comment attachments to the exact active v5 coverage.
-- Incompatible with the alternate v6/v7/v8-dependent v9 candidate. Never install both.
-- Every admission, public grant, scheduler and production mutation stays out of this file.
-- When held off, the legacy active v5 selector and jobs remain unchanged.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks')
 OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass AND conname='account_export_scope_comment_checks_check')
 OR to_regprocedure('hoopcheck_export_private.work_one()') IS NULL
 OR NOT EXISTS (SELECT FROM pg_catalog.pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_export_private.verified_owner()') AND md5(p.prosrc)='3eebcb373696fc7e202bad329c647d68')
 OR NOT EXISTS (SELECT FROM pg_catalog.pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_export_private.owner_action(text,uuid,bigint)') AND md5(p.prosrc)='81485c8022914260ed76c429b8cd5af1')
 OR to_regprocedure('hoopcheck_export_private.resolve_inline_comment_export(uuid,uuid,uuid)') IS NULL
 OR to_regclass('hoopcheck_comment_attachment_private.inline_media') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 THEN RAISE EXCEPTION 'Cumulative comment-media v9 baseline incomplete'; END IF;
END $guard$;
-- Keep old job handling intact except for the queue selector. Both workers may
-- coexist; the installed V5 worker must never claim a queued V9 job.
DO $exact$
DECLARE src text; f text; old text:='WHERE state=''queued'' AND next_attempt<=clock_timestamp()';
BEGIN
 SELECT p.prosrc,pg_catalog.pg_get_functiondef(p.oid) INTO STRICT src,f FROM pg_catalog.pg_proc p
 WHERE p.oid=to_regprocedure('hoopcheck_export_private.work_one()') AND p.prosecdef
 AND p.proconfig=ARRAY['search_path=""'] AND pg_get_userbyid(p.proowner)='postgres';
 IF md5(src)<>'c7c010e3e9d60b7d047be8c808906221'
 OR (length(src)-length(replace(src,old,'')))<>length(old)
 THEN RAISE EXCEPTION 'Active V5 worker mismatch; no install'; END IF;
 EXECUTE replace(f,old,'WHERE scope_version IS DISTINCT FROM ''owned-records-v9-comment-media'' AND state=''queued'' AND next_attempt<=clock_timestamp()');
END $exact$;
CREATE TABLE hoopcheck_export_private.comment_v9_worker_policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_export_private.comment_v9_worker_policy DEFAULT VALUES;
ALTER TABLE hoopcheck_export_private.comment_v9_worker_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_export_private.comment_v9_worker_policy FROM PUBLIC,anon,authenticated,service_role;

-- Owned-records metadata only. Original bytes require their separately
-- approved exact item, live job/owner proof and digest at download time.
CREATE FUNCTION hoopcheck_export_private.own_inline_comment_records_v9(p_owner uuid)
RETURNS TABLE(section text,payload jsonb) LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT 'own_comment_attachments',jsonb_build_object('post_id',m.post_id,'comment_id',m.comment_id,
   'attachment_id',j.object_id,'media_type',m.media_type)
 FROM hoopcheck_comment_attachment_private.inline_media m
 JOIN hoopcheck_comment_attachment_private.journal j ON j.admission_id=m.admission_id
  AND j.owner=m.owner AND j.post_id=m.post_id AND j.comment_id=m.comment_id
  AND j.stage='committed' AND j.inline_transport AND j.media_type=m.media_type AND j.canonical_sha=m.canonical_sha
 JOIN public.feed_post_comments c ON c.id=m.comment_id AND c.post_id=m.post_id AND c.author_id=m.owner
  AND c.parent_id IS NOT DISTINCT FROM m.parent_id
 WHERE m.owner=p_owner
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.own_inline_comment_records_v9(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION hoopcheck_export_private.inline_comment_job(p_owner uuid,p_job uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT p_owner IS NOT NULL AND p_job IS NOT NULL
 AND EXISTS(SELECT FROM hoopcheck_export_private.jobs j
  JOIN hoopcheck_export_private.policy p ON p.singleton AND p.enabled AND p.scope_version='owned-records-v5-comment-checks'
  JOIN hoopcheck_export_private.comment_v9_worker_policy w ON w.singleton AND w.enabled
  JOIN hoopcheck_export_private.inline_comment_policy q ON q.singleton AND q.enabled AND q.accepted_scope=j.scope_version
  WHERE j.id=p_job AND j.owner_id=p_owner AND j.scope_version='owned-records-v9-comment-media' AND j.state='ready' AND j.expires_at>clock_timestamp())
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.inline_comment_job(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_export_private.work_one_comment_v9() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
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
END $f$;

REVOKE ALL ON FUNCTION hoopcheck_export_private.work_one_comment_v9() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_export_private.comment_v9_owner_action(p_action text,p_job uuid,p_after bigint DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=hoopcheck_export_private.verified_owner(); pol hoopcheck_export_private.policy%ROWTYPE;
 j hoopcheck_export_private.jobs%ROWTYPE; page jsonb; last_ordinal bigint;
BEGIN
 IF p_job IS NULL OR p_after IS NULL OR p_after<0 OR p_action IS NULL OR p_action NOT IN ('request','status','cancel','download') OR (p_action<>'download' AND p_after<>0)
 THEN RAISE EXCEPTION 'Invalid export action'; END IF;
 SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 IF NOT pol.enabled OR pol.scope_version IS DISTINCT FROM 'owned-records-v5-comment-checks'
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND enabled FOR SHARE) THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,771));
 IF hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
 FOR j IN SELECT * FROM hoopcheck_export_private.jobs WHERE owner_id=uid AND scope_version='owned-records-v9-comment-media' AND state='ready' AND expires_at<=clock_timestamp() LOOP
  PERFORM hoopcheck_export_private.expire_job(j.id);
 END LOOP;
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE id=p_job AND owner_id=uid AND scope_version='owned-records-v9-comment-media' FOR UPDATE;
 IF NOT FOUND AND p_action='request' THEN
  SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE owner_id=uid AND state IN ('queued','ready') FOR UPDATE;
  IF FOUND AND j.scope_version IS DISTINCT FROM 'owned-records-v9-comment-media' THEN
   RAISE EXCEPTION 'Finish the existing export first' USING ERRCODE='42501'; END IF;
  IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs WHERE owner_id=uid AND created_at>clock_timestamp()-pol.request_interval)
   THEN RAISE EXCEPTION 'Export request unavailable' USING ERRCODE='42501'; END IF;
   INSERT INTO hoopcheck_export_private.jobs(id,owner_id,scope_version,state) VALUES(p_job,uid,'owned-records-v9-comment-media','queued') ON CONFLICT(id) DO NOTHING RETURNING * INTO j;
   IF NOT FOUND THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
   INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'queued');
  END IF;
 ELSIF NOT FOUND THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501';
 END IF;
 IF p_action='cancel' AND j.state IN ('queued','ready') THEN
  UPDATE hoopcheck_export_private.jobs SET state='cancelled',finished_at=clock_timestamp(),row_count=0 WHERE id=j.id RETURNING * INTO j;
  DELETE FROM hoopcheck_export_private.records WHERE job_id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'cancelled');
 END IF;
 IF p_action='download' THEN
  IF j.state<>'ready' OR j.scope_version IS DISTINCT FROM 'owned-records-v9-comment-media' OR j.expires_at<=clock_timestamp() OR p_after>j.row_count
  THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('ordinal',r.ordinal,'section',r.section,'data',r.payload) ORDER BY r.ordinal),'[]'::jsonb),max(r.ordinal)
  INTO page,last_ordinal FROM (SELECT ordinal,section,payload FROM hoopcheck_export_private.records WHERE job_id=j.id AND ordinal>p_after ORDER BY ordinal LIMIT 50) r;
  IF jsonb_array_length(page)<>least(50,j.row_count-p_after) OR (last_ordinal IS NOT NULL AND last_ordinal<>p_after+jsonb_array_length(page))
  THEN RAISE EXCEPTION 'Export integrity check failed'; END IF;
  IF j.expires_at<=clock_timestamp() OR hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid
  THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.events WHERE job_id=j.id AND event='download') THEN
   INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'download');
  END IF;
  RETURN jsonb_build_object('id',j.id,'scope',j.scope_version,'complete',false,'rows',page,'next_after',CASE WHEN last_ordinal<j.row_count THEN last_ordinal ELSE NULL END,'row_count',j.row_count,'expires_at',j.expires_at);
 END IF;
 RETURN jsonb_build_object('id',j.id,'state',j.state,'scope',j.scope_version,'complete',false,'row_count',j.row_count,'expires_at',j.expires_at);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.comment_v9_owner_action(text,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
-- Public wrapper is defined without grants. Add an authenticated grant only
-- in a separately-reviewed cutover; a request never falls back to V5 after error.
CREATE FUNCTION public.account_export_job_v9(p_action text,p_job uuid,p_after bigint,p_supported_scope text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $rpc$
DECLARE uid uuid; old_job uuid; v9_on boolean;
BEGIN
 IF p_supported_scope IS DISTINCT FROM 'owned-records-v9-comment-media'
 THEN RAISE EXCEPTION 'Compatible export client required' USING ERRCODE='42501'; END IF;
 uid:=hoopcheck_export_private.verified_owner();
 -- Match the legacy lock order: shared policy, then per-owner request lock.
 PERFORM FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;
 SELECT enabled INTO v9_on FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton FOR SHARE;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,771));
 IF hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid
 THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
 IF p_job IS NULL OR p_after IS NULL OR p_after<0 OR p_action IS NULL OR p_action NOT IN ('request','status','cancel','download') OR (p_action<>'download' AND p_after<>0)
 THEN RAISE EXCEPTION 'Invalid export action'; END IF;
 SELECT j.id INTO old_job FROM hoopcheck_export_private.jobs j
 WHERE j.owner_id=uid AND j.scope_version='owned-records-v5-comment-checks' AND
  ((p_action='request' AND (j.state='queued' OR (j.state='ready' AND j.expires_at>clock_timestamp())))
    OR (p_action<>'request' AND j.id=p_job))
 LIMIT 1;
 IF FOUND THEN
  -- Return the actual existing job ID, never the unadmitted request UUID.
  RETURN hoopcheck_export_private.owner_action(p_action,old_job,p_after);
 END IF;
 -- A paused V9 lane must not block the existing owner-scoped V5 artifact.
 IF v9_on IS NOT TRUE THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;
 RETURN hoopcheck_export_private.comment_v9_owner_action(p_action,p_job,p_after);
END $rpc$;
REVOKE ALL ON FUNCTION public.account_export_job_v9(text,uuid,bigint,text) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
