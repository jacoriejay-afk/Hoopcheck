-- REVIEW ONLY: isolated Test oibsppyngtbfaitlxlvl, no product or data activation.
-- Correct a confirmed PL/pgSQL name ambiguity, never rewrite prior migrations/receipts.
-- This candidate ends ROLLBACK. Do not execute or install without separate exact review.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s'; SET LOCAL timezone='UTC'; SET LOCAL search_path='';
LOCK TABLE hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery,hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.jobs,hoopcheck_export_private.policy,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,public.account_deletion_requests,hoopcheck_v9_provision_private.closed_fence_history,hoopcheck_v9_provision_private.failed_seal_authority_history,hoopcheck_v9_provision_private.startup_abort_receipt,hoopcheck_export_private.records,hoopcheck_export_private.inline_comment_items IN SHARE MODE NOWAIT;
DO $before$
DECLARE p hoopcheck_v9_provision_private.permit; v hoopcheck_v9_qualification_private.permits; r hoopcheck_v9_provision_private.provenance_recovery;
BEGIN
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id='bbcfefb1-c7b6-4140-8070-a8339cc5646b' AND run_id='52440121614' AND revision='bb46314035895a53bbe39e86585e0a28038ed6af' AND state='sealed';
 SELECT * INTO STRICT v FROM hoopcheck_v9_qualification_private.permits WHERE id=p.id AND state='sealed' AND phase='queued' AND transport_attested_at IS NULL;
 SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.provenance_recovery WHERE permit_id=p.id AND original_run=p.run_id AND revision=p.revision AND seal_run='52443564802' AND terminal_sha='de4b17b42624b3f48039fae68c662226403c92681bedb62ce9ddd8913daaf3da';
 IF current_user<>'postgres'
 OR encode(sha256(convert_to((to_jsonb(p)||jsonb_build_object('state','provenance-bound'))::text,'UTF8')),'hex') IS DISTINCT FROM '4aba04526d938923a96ce723d76769dce7bfad88ac55f6c4a147e4545c0d61e6'
 OR encode(sha256(convert_to((to_jsonb(v)||jsonb_build_object('state','held'))::text,'UTF8')),'hex') IS DISTINCT FROM '1acdb0b9528cc5a6c82b6905586953fd6a05eb99c9a707aed5cf463344427dac'
 OR encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') IS DISTINCT FROM '998dbff6008f87c98fae7af2f890554b220613bc2795d69b76c577c57b33d7a7'
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence f WHERE singleton AND state='released' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision AND terminal_sha=r.terminal_sha AND released_at='2026-12-29T03:52:41.899217Z'::timestamptz)
 OR hoopcheck_v9_provision_private.closed_fence_history_matches(p.id,p.run_id,p.revision) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.provenance_terminal_digest(p,v,r) IS DISTINCT FROM r.terminal_sha
 OR hoopcheck_v9_provision_private.provenance_job_terminal(v,r) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.provenance_source_terminal(p,v,r) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.provenance_actors_terminal(p) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.provenance_manual_revoked(p) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.retirement_catalog_sha() IS DISTINCT FROM 'efcdceed57a2f110491bce139dfb83adee3d90b7217d45af852581ce8c76ba13'
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media) OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN('queued','ready')) OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR v.project_ref IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR v.cleanup_catalog_sha IS NULL OR v.cleanup_authorized_at IS NULL OR v.cleanup_run_id IS NULL OR v.cleanup_revision IS NULL
 OR hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true
 OR hoopcheck_v9_qualification_private.app_review_broker_no_effect() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy cp WHERE cp.singleton AND NOT cp.enabled AND NOT cp.lifecycle_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits il WHERE il.singleton AND NOT il.accepted AND il.used_bytes=0)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy ep WHERE ep.singleton AND NOT ep.enabled AND ep.scope_version IS NULL AND ep.download_ttl IS NULL AND ep.max_attempts IS NULL AND ep.retry_delay IS NULL AND ep.request_interval IS NULL AND ep.max_rows IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy ic WHERE ic.singleton AND NOT ic.enabled AND ic.accepted_scope IS NULL AND ic.max_objects IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.media_policy mp WHERE mp.singleton AND NOT mp.enabled AND mp.max_objects IS NULL AND mp.max_file_bytes IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy lm WHERE lm.singleton AND NOT lm.enabled)
 OR hoopcheck_deletion_private.apple_step6_fresh_history_matches() IS DISTINCT FROM true
 OR (SELECT count(*) FROM public.account_deletion_requests WHERE status IN ('pending','processing','failed'))<>2
 OR EXISTS(SELECT FROM public.account_deletion_requests prq WHERE prq.status IN ('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit a WHERE a.request_id=prq.id AND a.owner_id=prq.user_id) AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit a WHERE a.request_id=prq.id AND a.owner_id=prq.user_id))
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled AND NOT signed_transport_accepted AND NOT client_compatibility_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 OR NOT EXISTS(SELECT FROM pg_proc f WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.work_one_exact(uuid,text,text)') AND md5(prosrc)='8ba93f64ec595f58da9c523080859b3e' AND md5(pg_get_functiondef(oid))='e14dd8478602e085dc122271b591c629' AND proacl::text='{postgres=X/postgres}' AND prosecdef)
 OR NOT EXISTS(SELECT FROM pg_proc f WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.release_scheduler_fence(uuid,text,text,text)') AND md5(prosrc)='084ede7c9adec290faf05a1329087deb' AND md5(pg_get_functiondef(oid))='34f1256e0910b37287426c58abac2c56' AND proacl::text='{postgres=X/postgres}' AND NOT prosecdef)
 OR EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace WHERE ((n.nspname='public' AND (f.proname LIKE 'v9_qualification_%' OR f.proname LIKE 'v9_provision_%' OR f.proname LIKE 'v9_provenance_%' OR f.oid=to_regprocedure('public.hoopfeed_comment_attachment_target(uuid,uuid)'))) OR n.nspname IN('hoopcheck_v9_provision_private','hoopcheck_v9_qualification_private')) AND (has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE') OR has_function_privilege('service_role',f.oid,'EXECUTE')))
 OR (SELECT count(*) FROM hoopcheck_v9_provision_private.permit)<>7 OR (SELECT count(*) FROM hoopcheck_v9_qualification_private.permits)<>3 OR (SELECT count(*) FROM hoopcheck_v9_provision_private.closed_fence_history)<>6
 OR (SELECT md5(jsonb_agg(to_jsonb(hp) ORDER BY hp.id)::text) FROM hoopcheck_v9_provision_private.permit hp) IS DISTINCT FROM '849b36b7af200aba93f802a5c950a8dc'
 OR (SELECT md5(jsonb_agg(to_jsonb(hv) ORDER BY hv.id)::text) FROM hoopcheck_v9_qualification_private.permits hv) IS DISTINCT FROM 'f39318ad0953cb51bfcd36dcf105c215'
 OR (SELECT md5(jsonb_agg(to_jsonb(hr) ORDER BY hr.original_run)::text) FROM hoopcheck_v9_provision_private.provenance_recovery hr) IS DISTINCT FROM 'b20745d7d6c69f24f137b4586dcda1bd'
 OR (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(hf) ORDER BY hf.old_permit)::text,'UTF8')),'hex') FROM hoopcheck_v9_provision_private.closed_fence_history hf) IS DISTINCT FROM 'ae2cb70126fb0c2058254d676ba889df0d07dd20b194969dc9b55b27687aa876'
 OR (SELECT md5(jsonb_agg(to_jsonb(hf) ORDER BY hf.failed_run)::text) FROM hoopcheck_v9_provision_private.failed_seal_authority_history hf) IS DISTINCT FROM 'b454a600adac05df1915e8696fb95df9'
 OR (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(ha) ORDER BY ha.permit_id)::text,'UTF8')),'hex') FROM hoopcheck_v9_provision_private.startup_abort_receipt ha) IS DISTINCT FROM 'fb66ad19760511b9da831c4c0aa21094123029f4998c54f732fabb03f8e14d8a'
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence hf WHERE singleton AND encode(sha256(convert_to(to_jsonb(hf)::text,'UTF8')),'hex')='14c71c8e49d25e8bd13ab65bac8560053f2af1fce48ea26f10c292751b6d86ec')
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.id='8483e1e0-0c9c-416b-a819-e6fc7000c777' AND j.state='cancelled' AND j.attempts=0 AND j.row_count=0 AND encode(sha256(convert_to(to_jsonb(j)::text,'UTF8')),'hex')='0d7b8a7c9cf41cedb924f333566f56fbe90355b89f2831e619f990a41f8008f9')
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id='8483e1e0-0c9c-416b-a819-e6fc7000c777') OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id='8483e1e0-0c9c-416b-a819-e6fc7000c777')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.publish_exact(uuid,uuid,uuid,uuid,text,text,text)') AND md5(prosrc)='30b4c5d1d2245b36136311029bb49f5e' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres}')
 THEN RAISE EXCEPTION 'Exact closed seventh alias correction preimage held'; END IF;
END $before$;
CREATE OR REPLACE FUNCTION hoopcheck_v9_qualification_private.work_one_exact(p_permit uuid, p_run text, p_revision text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pol hoopcheck_export_private.policy%ROWTYPE; v9_on boolean; j hoopcheck_export_private.jobs%ROWTYPE; n bigint; attachment_receipt jsonb; expired_id uuid; comment_item record; cap integer:=1; p hoopcheck_v9_qualification_private.permits; max_rows integer:=1000;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR p.run_id IS DISTINCT FROM p_run OR p.revision IS DISTINCT FROM p_revision OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'queued') THEN RETURN 'disabled'; END IF;
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND owner_id=p.owner_id AND scope_version='owned-records-v9-comment-media' AND state='queued' AND attempts=0 AND next_attempt<=clock_timestamp() FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN 'idle'; END IF;
 -- Cleanup takes the owner fence BEFORE job rows. The snapshot already
 -- holds a job row, so try rather than wait and invert lock order.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(j.owner_id::text,17001))
 THEN RETURN 'idle'; END IF;
 IF j.scope_version IS DISTINCT FROM 'owned-records-v9-comment-media'
 OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id)
 OR NOT EXISTS(SELECT 1 FROM public.profiles profilerow JOIN auth.users u ON u.id=profilerow.id WHERE profilerow.id=j.owner_id AND profilerow.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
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
 SELECT x.section,x.payload FROM hoopcheck_export_private.notification_activity_owned(j.owner_id) x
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
  ) q LIMIT max_rows+1;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n>max_rows THEN RAISE EXCEPTION 'Export exceeds approved row limit'; END IF;
  -- Keep the exact earlier photo/chat attachment receipt and total cap.
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='chat_attachment_scope_receipt';
   IF (attachment_receipt->>'owned_dm_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_dm_attachment_metadata')
   OR (attachment_receipt->>'owned_group_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_group_attachment_metadata')
   OR (SELECT sum(octet_length(section)+octet_length(payload::text)) FROM hoopcheck_export_private.records WHERE job_id=j.id)>16777216
   THEN RAISE EXCEPTION 'Export attachment receipt or total byte bound not verified'; END IF;
  IF NOT EXISTS(SELECT FROM public.profiles profilerow JOIN auth.users u ON u.id=profilerow.id WHERE profilerow.id=j.owner_id AND profilerow.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id)
  THEN RAISE EXCEPTION 'Export owner unavailable'; END IF;
  UPDATE hoopcheck_export_private.jobs SET state='ready',row_count=n,finished_at=clock_timestamp(),expires_at=least(clock_timestamp()+interval '7 days',p.expires_at) WHERE id=j.id;
  -- Same transaction as snapshot; failed receipts roll back the job row, records,
  -- and sidecar together. Never accept a locator or attachment from the client.
  IF (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='own_comment_attachments')<>cap
  THEN RAISE EXCEPTION 'Exactly one qualification attachment required'; END IF;
  FOR comment_item IN SELECT payload FROM hoopcheck_export_private.records
    WHERE job_id=j.id AND section='own_comment_attachments' ORDER BY ordinal LOOP
   IF hoopcheck_v9_qualification_private.record_approval_exact(p.id,j.owner_id,j.id,(comment_item.payload->>'attachment_id')::uuid) IS NULL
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
  UPDATE hoopcheck_v9_qualification_private.permits SET phase='ready' WHERE id=p.id AND phase='queued';
  IF NOT FOUND THEN RAISE EXCEPTION 'Qualification fence lost'; END IF;
  RETURN 'ready';
 EXCEPTION WHEN OTHERS THEN
  -- Inner transaction rolls back all records. Never log SQLERRM or payload.
  UPDATE hoopcheck_export_private.jobs SET state='failed',finished_at=clock_timestamp() WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'failed');
  UPDATE hoopcheck_v9_qualification_private.permits SET state='held' WHERE id=p.id;
  RETURN 'failed';
 END;
END $function$;
CREATE OR REPLACE FUNCTION hoopcheck_v9_qualification_private.release_scheduler_fence(p_id uuid, p_run text, p_revision text, p_terminal_sha text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p hoopcheck_v9_qualification_private.permits; has_v boolean;
BEGIN
 IF current_user<>'postgres' OR p_terminal_sha IS NULL OR p_terminal_sha !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 IF (SELECT count(*)=60 FROM (VALUES
 ('hoopcheck_v9_provision_private.closed_fence_history_matches(uuid,text,text)','bcaee8fe14304528d0ef8b1ec6981a3b',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_export_private.work_one()','c696c55083880fb5dd8779140c7ecee8',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_v9_provision_private.dark_controls()','1ddacbef8da754629e75610983994ce5',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.exact_entitlement(hoopcheck_v9_provision_private.permit)','6959f2c9313bfd49c7ccc45f2b9b70cb',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.manual_catalog_ok()','8d1ac3761241329af5033f0951c6b350',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.manual_fixture_exact(uuid,text,text,text)','06ae43c090767f096fb36617fba61fc1',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text)','e7b831c916d66f009da21507b831d718',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.preserved_provision_sha(hoopcheck_v9_provision_private.permit)','f69e5880a7b08135670a56bfd6c6022f',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.preserved_qualification_sha(hoopcheck_v9_qualification_private.permits)','44e5ad8661ee666bbf0111125782b24e',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_actors_terminal(hoopcheck_v9_provision_private.permit)','a282b141626e8153142016b922a0dba5',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_job_terminal(hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','bd573486ad748f6d7e66d7a904d79625',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_manual_revoked(hoopcheck_v9_provision_private.permit)','332482c8e5ed546732ecae216f7bd379',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_recovery_controls(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','2c14b5722395145de730f07bea720c44',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_source_terminal(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','0b1e1d361cef0dbd07dd84bf63c92c31',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_terminal_digest(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','d10da53ad465970e15dab5e4d5621524',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_terminal_matches(uuid,text,text,text)','32f7001c899f3598e32a333eeb5dd5c1',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.record_startup_abort(uuid,text,text,text,timestamptz,text,text)','abecddd2fd848e5d8048181761a4955c',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.recovery_actors(hoopcheck_v9_provision_private.permit)','c05fe7d5bdeff871360cd6dcad88550f',false,'s',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.second_failed_recovery_revision_authorized(hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval)','f445bc2d7fe8c68289d0c4ee8301cb51',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.recovery_revision_authorized(hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval)','37ab366ea793250b729829336442e8b7',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.retirement_catalog_sha()','beba9667c0c68f5244e8b8cc662f9419',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.source_catalog_ok()','bef75c7564d541f5fa116fcea24392dc',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.source_cleanup_graph_ok()','7a7984d1fe28788881a023cf1356784c',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.startup_abort_no_effect(uuid,text,text)','db90590fb59ffc95607adf2e5f231fca',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.startup_abort_terminal_digest(uuid,text,text)','1af6d33a00223f3eafe0e4b1f5486752',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.admit_exact(uuid,uuid,uuid,uuid,text)','8ddee88755439ae9f5caa77cc67baddd',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.app_review_broker_no_effect()','7fb873197ff319540038dade5ae542c9',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.arm_scheduler_fence(uuid,text,text,text)','e65aef7dc83a4eb513ebded3dd1d5d30',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.bound_phase(hoopcheck_v9_qualification_private.permits,text)','3bcb54f916706dc19d90c30a6b6aeaa2',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.claim_exact(uuid,uuid,uuid,text,text,text,uuid)','968ed33d610ad94fd9eae7f5e0ba714c',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.cleanup_controls(hoopcheck_v9_qualification_private.permits)','785c02136a6750b8c83f66267d0f59e8',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.exact_live(hoopcheck_v9_qualification_private.permits)','7ee750b79456c9d41216250cec9ac798',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.manifest_exact(uuid,uuid,uuid)','f731798313413935b448a9b050b91250',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.notification_history_held()','66ccb58fce0d8745abc40b19a20e0296',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.owner_action_exact(uuid,text,uuid,bigint)','54ac5793856bb0b99f9af75935d88df0',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.publish_exact(uuid,uuid,uuid,uuid,text,text,text)','30b4c5d1d2245b36136311029bb49f5e',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.qual_transport_exact()','590b92d6d14fcb18efb4f6d911390cdf',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.record_approval_exact(uuid,uuid,uuid,uuid)','72b1ed914d782efcb4c9f26d38a76bea',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.record_text_exact(uuid,uuid,uuid,uuid,text)','a0620cee15cbc71687157379f66d845d',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.resolve_exact(uuid,uuid,uuid,uuid)','d660934b9e14c08a694b2e101203a764',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.seal_absent(uuid,text,text)','3a25c97d8ce666bd36f9f6b5bafb41d7',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.work_one_exact(uuid,text,text)','fb8580feee3cac404640f2d5b0cd34e4',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.run_account_export_worker()','e1e347c1d8bc73a55fd79475ee2d51a1',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.v9_provenance_bind_owner_exact(uuid,text,text,text,text)','1f0fdc017bda0e3af4d8e119d990cace',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_cancel_queued_exact(uuid,text,text,text,text)','3560ece4f58c036c29efc57a7948f998',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_recovery_exact(uuid,text,text,text,text,text,text)','e1cd98728942cb07743be9bd14cee9cd',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_seal_exact(uuid,text,text,text,text,text,text)','013b4d61f4550749eab46dfcb33ecda1',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_bind_cleanup_owner(uuid,text,text,text)','f8d3b681ba0e92d8660091f9132abd32',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_provision_exact(uuid,text,text,text,jsonb)','4de1ef71c66cde9c8827a121b86cee92',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_recovery_exact(uuid,text,text,text,text,text,text)','7af3f1451d0025cc11d40f233c2f6c87',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_remove_source_exact(uuid,text,text,text)','5f218ae329013b99c2159e952b170ae2',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_write_source_exact(uuid,text,text)','d2569b781a80f0661f88ed77f65fe451',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_qualification_cleanup_exact(uuid,text,text,text,text)','182e694607a381f9edb0cb30bd905ed9',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_cleanup_preflight(uuid,text,text,text)','c2cbd0245f5ea2413e6ef61f885e666c',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_observer_exact(uuid,text,text,uuid,uuid)','f6780a14d49d056025125835c22d23fc',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_owner_exact(uuid,text,text,text,uuid,uuid,text,text)','6ccba6f1152a33b45d1361b466e03a40',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_record_provider_exact(uuid,uuid,uuid,text,text,text,int,text,text,text,text,text,text,text,text)','5f2f1cf3694564815560a30009977058',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_reserve_exact(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,text,text)','c9568905ebcef1ff5e7a4efa133a19fb',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_reviewing_exact(uuid,uuid,uuid,text,text)','4a623d9cca5b835fd7142cab2dba4d7a',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_worker_exact(uuid,text,text,text,text,integer,text,text)','6a24bed685d1cbbfcf3d7b9fd7f8f569',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}')
 ) AS pin(sig,body,definer,vol,config,acl) JOIN pg_proc f ON f.oid=to_regprocedure(pin.sig)
 WHERE md5(f.prosrc)=pin.body AND f.proowner='postgres'::regrole AND f.prosecdef=pin.definer AND f.provolatile::text=pin.vol AND f.proconfig=pin.config AND f.proacl::text=pin.acl) IS DISTINCT FROM true OR (SELECT count(*)=95 FROM (VALUES
 ('auth.mfa_factors','supabase_auth_admin','strong'),
 ('auth.refresh_tokens','supabase_auth_admin','strong'),
 ('auth.sessions','supabase_auth_admin','strong'),
 ('auth.users','supabase_auth_admin','strong'),
 ('hoop_dm_private.conversations','postgres','strong'),
 ('hoop_dm_private.message_attachments','postgres','strong'),
 ('hoop_dm_private.message_checks','postgres','strong'),
 ('hoop_dm_private.message_hidden','postgres','strong'),
 ('hoop_dm_private.messages','postgres','strong'),
 ('hoop_dm_private.notice_config','postgres','strong'),
 ('hoopcheck_app_review_private.apple_operations','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.enrollments','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.lease_keys','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.resources','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.sessions','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.settings','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.subjects','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_comment_attachment_private.inline_limits','postgres','strong'),
 ('hoopcheck_comment_attachment_private.inline_media','postgres','strong'),
 ('hoopcheck_comment_attachment_private.journal','postgres','strong'),
 ('hoopcheck_comment_attachment_private.policy','postgres','strong'),
 ('hoopcheck_comment_attachment_private.privacy_teardown','postgres','strong'),
 ('hoopcheck_comment_checks_private.hoopfeed_checks','postgres','strong'),
 ('hoopcheck_deletion_private.frozen_accounts','postgres','strong'),
 ('hoopcheck_deletion_private.worker_config','postgres','strong'),
 ('hoopcheck_deletion_private.worker_state','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_legacy_media_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_release_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_worker_policy','postgres','strong'),
 ('hoopcheck_export_private.events','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_items','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_policy','postgres','strong'),
 ('hoopcheck_export_private.jobs','postgres','strong'),
 ('hoopcheck_export_private.media_inventory','postgres','strong'),
 ('hoopcheck_export_private.media_items','postgres','strong'),
 ('hoopcheck_export_private.media_policy','postgres','strong'),
 ('hoopcheck_export_private.policy','postgres','strong'),
 ('hoopcheck_export_private.records','postgres','strong'),
 ('hoopcheck_export_private.v5_qualification_permit','postgres','strong'),
 ('hoopcheck_follow_alert_private.config','postgres','strong'),
 ('hoopcheck_notification_qualification_private.actor','postgres','strong'),
 ('hoopcheck_notification_qualification_private.permit','postgres','strong'),
 ('hoopcheck_notification_qualification_private.physical_proof','postgres','strong'),
 ('hoopcheck_notification_qualification_private.recovery_approval','postgres','strong'),
 ('hoopcheck_notification_retry_private.actor','postgres','strong'),
 ('hoopcheck_notification_retry_private.history_pin','postgres','strong'),
 ('hoopcheck_notification_retry_private.permit','postgres','strong'),
 ('hoopcheck_notification_retry_private.physical_proof','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.actor','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.history_pin','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.permit','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.physical_proof','postgres','strong'),
 ('hoopcheck_private_group.notification_config','postgres','strong'),
 ('hoopcheck_push_private.deliveries','postgres','strong'),
 ('hoopcheck_push_private.dm2_config','postgres','strong'),
 ('hoopcheck_push_private.group_config','postgres','strong'),
 ('hoopcheck_reel_submission_private.approved_sources','postgres','strong'),
 ('hoopcheck_reel_submission_private.requests','postgres','strong'),
 ('hoopcheck_story_inspection.publications','postgres','strong'),
 ('hoopcheck_v9_provision_private.cleanup_approval','postgres','strong'),
 ('hoopcheck_v9_provision_private.manual_entitlement_approval','postgres','strong'),
 ('hoopcheck_v9_provision_private.permit','postgres','strong'),
 ('hoopcheck_v9_provision_private.provenance_recovery','postgres','strong'),
 ('hoopcheck_v9_provision_private.source_cleanup_receipt','postgres','strong'),
 ('hoopcheck_v9_provision_private.startup_abort_receipt','postgres','strong'),
 ('hoopcheck_v9_qualification_private.permits','postgres','strong'),
 ('hoopcheck_v9_provision_private.unused_cleanup_history','postgres','strong'),
 ('hoopcheck_v9_provision_private.closed_fence_history','postgres','strong'),
 ('hoopcheck_v9_qualification_private.scheduler_fence','postgres','strong'),
 ('hoopfeed_check_alert_private.config','postgres','strong'),
 ('hoopfeed_check_alert_private.source','postgres','strong'),
 ('hoopfeed_comment_alert_private.config','postgres','strong'),
 ('hoopfeed_comment_alert_private.source','postgres','strong'),
 ('hoopfeed_text_receipt_private.claim','postgres','strong'),
 ('hoopfeed_text_receipt_private.policy','postgres','strong'),
 ('private.story_checks','postgres','strong'),
 ('private.story_reactions','postgres','strong'),
 ('public.account_deletion_requests','postgres','strong'),
 ('public.admin_roles','postgres','strong'),
 ('public.apple_memberships','postgres','strong'),
 ('public.feed_poll_votes','postgres','strong'),
 ('public.feed_post_archives','postgres','strong'),
 ('public.feed_post_bookmarks','postgres','strong'),
 ('public.feed_post_checks','postgres','strong'),
 ('public.feed_post_comments','postgres','strong'),
 ('public.feed_posting_activity','postgres','strong'),
 ('public.feed_posts','postgres','strong'),
 ('public.hoop_dm_signals','postgres','strong'),
 ('public.notifications','postgres','strong'),
 ('public.play_memberships','postgres','strong'),
 ('public.player_contact_messages','postgres','strong'),
 ('public.player_contact_requests','postgres','strong'),
 ('public.profiles','postgres','strong'),
 ('public.subscriptions','postgres','strong'),
 ('public.user_blocks','postgres','strong')
 ) AS v(rel,owner,mode) JOIN pg_class c ON c.oid=to_regclass(v.rel)
 WHERE pg_get_userbyid(c.relowner)=v.owner AND has_table_privilege('postgres',c.oid,'SELECT')
 AND (v.mode='access_share' OR (has_table_privilege('postgres',c.oid,'UPDATE') AND has_table_privilege('postgres',c.oid,'DELETE') AND has_table_privilege('postgres',c.oid,'TRUNCATE') AND has_table_privilege('postgres',c.oid,'MAINTAIN')))) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.retirement_catalog_sha() IS DISTINCT FROM 'efcdceed57a2f110491bce139dfb83adee3d90b7217d45af852581ce8c76ba13' THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE hoopcheck_v9_provision_private.unused_cleanup_history,hoopcheck_v9_provision_private.closed_fence_history,hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval,hoopcheck_v9_provision_private.manual_entitlement_approval,hoopcheck_v9_provision_private.source_cleanup_receipt,hoopcheck_v9_provision_private.provenance_recovery,hoopcheck_v9_provision_private.startup_abort_receipt IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.inline_comment_items,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,public.account_deletion_requests IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RETURN false; END IF;
 LOCK TABLE auth.users,auth.sessions,auth.refresh_tokens,public.feed_posts,public.feed_post_comments,public.feed_posting_activity IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p_id AND run_id=p_run AND revision=p_revision) THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.closed_fence_history) AND hoopcheck_v9_provision_private.closed_fence_history_matches(p_id,p_run,p_revision) IS DISTINCT FROM true THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_id;
 has_v:=FOUND;
 IF has_v AND (p.run_id IS DISTINCT FROM p_run OR p.revision IS DISTINCT FROM p_revision OR p.state<>'sealed' OR p.project_ref IS DISTINCT FROM 'oibsppyngtbfaitlxlvl') THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.policy q WHERE q.singleton AND NOT q.enabled AND q.scope_version IS NULL AND q.download_ttl IS NULL AND q.max_attempts IS NULL AND q.retry_delay IS NULL AND q.request_interval IS NULL AND q.max_rows IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy q WHERE q.singleton AND NOT q.enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy q WHERE q.singleton AND NOT q.enabled AND NOT q.signed_transport_accepted AND NOT q.client_compatibility_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy q WHERE q.singleton AND NOT q.enabled AND q.accepted_scope IS NULL AND q.max_objects IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.media_policy q WHERE q.singleton AND NOT q.enabled AND q.max_objects IS NULL AND q.max_file_bytes IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy q WHERE q.singleton AND NOT q.enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy q WHERE q.singleton AND NOT q.enabled AND NOT q.lifecycle_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits q WHERE q.singleton AND NOT q.accepted AND q.used_bytes=0)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config q WHERE q.singleton AND NOT q.worker_enabled)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT coalesce(hoopcheck_deletion_private.apple_step6_fresh_history_matches(),false)
 OR (SELECT count(*) FROM public.account_deletion_requests WHERE status IN ('pending','processing','failed'))<>2
 OR EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.status IN ('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id) AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id))
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 THEN RETURN false; END IF;
 -- Common terminal controls are unchanged; this independent receipt helper
 -- additionally proves provisioning/late-recovery evidence and exact fixture
 -- cleanup. A failed/no-provenance seal never becomes a qualification pass.
 IF EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>'sealed')
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.permit WHERE id<>p_id AND state<>'sealed' AND NOT (((p_id='29fc0285-5694-4170-bc77-2b92c2461d3a'::uuid AND p_run='52388750265' AND p_revision='7748e104eaf19c748e838946ee29421b740decaa') OR (p_id='bbcfefb1-c7b6-4140-8070-a8339cc5646b'::uuid AND p_run='52440121614' AND p_revision='bb46314035895a53bbe39e86585e0a28038ed6af')) AND id='7875c032-1791-4825-b626-8791a021b624'::uuid AND state='prepared' AND hoopcheck_v9_provision_private.closed_fence_history_matches(p_id,p_run,p_revision) IS TRUE))
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN ('queued','ready'))
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.startup_abort_receipt WHERE permit_id<>p_id AND NOT (((p_id='29fc0285-5694-4170-bc77-2b92c2461d3a'::uuid AND p_run='52388750265' AND p_revision='7748e104eaf19c748e838946ee29421b740decaa') OR (p_id='bbcfefb1-c7b6-4140-8070-a8339cc5646b'::uuid AND p_run='52440121614' AND p_revision='bb46314035895a53bbe39e86585e0a28038ed6af')) AND permit_id='7875c032-1791-4825-b626-8791a021b624'::uuid AND hoopcheck_v9_provision_private.closed_fence_history_matches(p_id,p_run,p_revision) IS TRUE)) THEN RETURN false; END IF;
 IF has_v THEN
 IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.startup_abort_receipt WHERE permit_id=p_id) THEN RETURN false; END IF;
 IF hoopcheck_v9_provision_private.provenance_terminal_matches(p_id,p_run,p_revision,p_terminal_sha) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF p.cleanup_run_id IS NULL OR p.observer_id IS NULL OR p.owner_id=p.observer_id
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.owner_id AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.banned_until>clock_timestamp())
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.observer_id AND u.email='export-v9-observer-'||p.id::text||'@example.invalid' AND u.banned_until>clock_timestamp())
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id::text IN(p.owner_id::text,p.observer_id::text))
 OR EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id)
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE id=p.comment_id OR post_id=p.post_id)
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE id<>p.id AND state<>'sealed')
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN ('queued','ready') OR (id=p.job_id AND (owner_id IS DISTINCT FROM p.owner_id OR state NOT IN ('cancelled','expired','failed') OR row_count IS DISTINCT FROM 0::bigint)))
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=p.job_id)
 THEN RETURN false; END IF;
 ELSE
 IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.startup_abort_receipt WHERE permit_id=p_id) THEN
  IF hoopcheck_v9_provision_private.startup_abort_terminal_digest(p_id,p_run,p_revision) IS DISTINCT FROM p_terminal_sha THEN RETURN false; END IF;
 ELSE
  IF hoopcheck_v9_provision_private.pre_provenance_terminal_digest(p_id,p_run,p_revision) IS DISTINCT FROM p_terminal_sha THEN RETURN false; END IF;
 END IF;
 END IF;
 -- Explicit ACL scan includes every new public and private qualification and provisioning function.
 IF EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
 WHERE ((n.nspname='public' AND (f.proname LIKE 'v9_qualification_%' OR f.proname LIKE 'v9_provision_%' OR f.proname LIKE 'v9_provenance_%')) OR n.nspname IN ('hoopcheck_v9_qualification_private','hoopcheck_v9_provision_private'))
 AND (has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE') OR has_function_privilege('service_role',f.oid,'EXECUTE')))
 THEN RETURN false;END IF;
 -- Refuse an unrecognized remaining private table grant or namespace
 -- exposure, including column-specific DML and SELECT grants.
 IF EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN('hoopcheck_v9_qualification_private','hoopcheck_v9_provision_private') AND c.relkind IN ('r','p','v','m','f')
 AND (c.relowner<>'postgres'::regrole OR NOT c.relrowsecurity OR c.relacl::text IS DISTINCT FROM '{postgres=arwdDxtm/postgres}'
 OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)))
 OR EXISTS(SELECT FROM pg_namespace n WHERE n.nspname IN('hoopcheck_v9_qualification_private','hoopcheck_v9_provision_private')
 AND (n.nspowner<>'postgres'::regrole OR has_schema_privilege('anon',n.oid,'USAGE') OR has_schema_privilege('authenticated',n.oid,'USAGE') OR has_schema_privilege('service_role',n.oid,'USAGE')))
 THEN RETURN false; END IF;
 IF hoopcheck_v9_provision_private.retirement_catalog_sha() IS DISTINCT FROM 'efcdceed57a2f110491bce139dfb83adee3d90b7217d45af852581ce8c76ba13' THEN RETURN false; END IF;
 UPDATE hoopcheck_v9_qualification_private.scheduler_fence SET state='released',terminal_sha=p_terminal_sha,released_at=clock_timestamp()
 WHERE singleton AND state='held'; RETURN FOUND;
EXCEPTION WHEN lock_not_available THEN RETURN false;
END $function$;
DO $after$
DECLARE p hoopcheck_v9_provision_private.permit; v hoopcheck_v9_qualification_private.permits; r hoopcheck_v9_provision_private.provenance_recovery;
BEGIN
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id='bbcfefb1-c7b6-4140-8070-a8339cc5646b' AND run_id='52440121614' AND revision='bb46314035895a53bbe39e86585e0a28038ed6af' AND state='sealed';
 SELECT * INTO STRICT v FROM hoopcheck_v9_qualification_private.permits WHERE id=p.id AND state='sealed' AND phase='queued' AND transport_attested_at IS NULL;
 SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.provenance_recovery WHERE permit_id=p.id AND original_run=p.run_id AND revision=p.revision AND seal_run='52443564802' AND terminal_sha='de4b17b42624b3f48039fae68c662226403c92681bedb62ce9ddd8913daaf3da';
 IF current_user<>'postgres'
 OR encode(sha256(convert_to((to_jsonb(p)||jsonb_build_object('state','provenance-bound'))::text,'UTF8')),'hex') IS DISTINCT FROM '4aba04526d938923a96ce723d76769dce7bfad88ac55f6c4a147e4545c0d61e6'
 OR encode(sha256(convert_to((to_jsonb(v)||jsonb_build_object('state','held'))::text,'UTF8')),'hex') IS DISTINCT FROM '1acdb0b9528cc5a6c82b6905586953fd6a05eb99c9a707aed5cf463344427dac'
 OR encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') IS DISTINCT FROM '998dbff6008f87c98fae7af2f890554b220613bc2795d69b76c577c57b33d7a7'
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence f WHERE singleton AND state='released' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision AND terminal_sha=r.terminal_sha AND released_at='2026-12-29T03:52:41.899217Z'::timestamptz)
 OR hoopcheck_v9_provision_private.closed_fence_history_matches(p.id,p.run_id,p.revision) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.provenance_terminal_digest(p,v,r) IS DISTINCT FROM r.terminal_sha
 OR hoopcheck_v9_provision_private.provenance_job_terminal(v,r) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.provenance_source_terminal(p,v,r) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.provenance_actors_terminal(p) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.provenance_manual_revoked(p) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.retirement_catalog_sha() IS DISTINCT FROM 'efcdceed57a2f110491bce139dfb83adee3d90b7217d45af852581ce8c76ba13'
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media) OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN('queued','ready')) OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR v.project_ref IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR v.cleanup_catalog_sha IS NULL OR v.cleanup_authorized_at IS NULL OR v.cleanup_run_id IS NULL OR v.cleanup_revision IS NULL
 OR hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true
 OR hoopcheck_v9_qualification_private.app_review_broker_no_effect() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy cp WHERE cp.singleton AND NOT cp.enabled AND NOT cp.lifecycle_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits il WHERE il.singleton AND NOT il.accepted AND il.used_bytes=0)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy ep WHERE ep.singleton AND NOT ep.enabled AND ep.scope_version IS NULL AND ep.download_ttl IS NULL AND ep.max_attempts IS NULL AND ep.retry_delay IS NULL AND ep.request_interval IS NULL AND ep.max_rows IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy ic WHERE ic.singleton AND NOT ic.enabled AND ic.accepted_scope IS NULL AND ic.max_objects IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.media_policy mp WHERE mp.singleton AND NOT mp.enabled AND mp.max_objects IS NULL AND mp.max_file_bytes IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy lm WHERE lm.singleton AND NOT lm.enabled)
 OR hoopcheck_deletion_private.apple_step6_fresh_history_matches() IS DISTINCT FROM true
 OR (SELECT count(*) FROM public.account_deletion_requests WHERE status IN ('pending','processing','failed'))<>2
 OR EXISTS(SELECT FROM public.account_deletion_requests prq WHERE prq.status IN ('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit a WHERE a.request_id=prq.id AND a.owner_id=prq.user_id) AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit a WHERE a.request_id=prq.id AND a.owner_id=prq.user_id))
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled AND NOT signed_transport_accepted AND NOT client_compatibility_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 OR NOT EXISTS(SELECT FROM pg_proc f WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.work_one_exact(uuid,text,text)') AND md5(prosrc)='fb8580feee3cac404640f2d5b0cd34e4' AND proacl::text='{postgres=X/postgres}' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 OR NOT EXISTS(SELECT FROM pg_proc f WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.release_scheduler_fence(uuid,text,text,text)') AND md5(prosrc)='dd44bbe91ac8ddc3fa2a0627e1fcc76d' AND proacl::text='{postgres=X/postgres}' AND proowner='postgres'::regrole AND NOT prosecdef AND proconfig=ARRAY['search_path=""'])
 OR EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace WHERE ((n.nspname='public' AND (f.proname LIKE 'v9_qualification_%' OR f.proname LIKE 'v9_provision_%' OR f.proname LIKE 'v9_provenance_%' OR f.oid=to_regprocedure('public.hoopfeed_comment_attachment_target(uuid,uuid)'))) OR n.nspname IN('hoopcheck_v9_provision_private','hoopcheck_v9_qualification_private')) AND (has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE') OR has_function_privilege('service_role',f.oid,'EXECUTE')))
 OR (SELECT count(*) FROM hoopcheck_v9_provision_private.permit)<>7 OR (SELECT count(*) FROM hoopcheck_v9_qualification_private.permits)<>3 OR (SELECT count(*) FROM hoopcheck_v9_provision_private.closed_fence_history)<>6
 OR (SELECT md5(jsonb_agg(to_jsonb(hp) ORDER BY hp.id)::text) FROM hoopcheck_v9_provision_private.permit hp) IS DISTINCT FROM '849b36b7af200aba93f802a5c950a8dc'
 OR (SELECT md5(jsonb_agg(to_jsonb(hv) ORDER BY hv.id)::text) FROM hoopcheck_v9_qualification_private.permits hv) IS DISTINCT FROM 'f39318ad0953cb51bfcd36dcf105c215'
 OR (SELECT md5(jsonb_agg(to_jsonb(hr) ORDER BY hr.original_run)::text) FROM hoopcheck_v9_provision_private.provenance_recovery hr) IS DISTINCT FROM 'b20745d7d6c69f24f137b4586dcda1bd'
 OR (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(hf) ORDER BY hf.old_permit)::text,'UTF8')),'hex') FROM hoopcheck_v9_provision_private.closed_fence_history hf) IS DISTINCT FROM 'ae2cb70126fb0c2058254d676ba889df0d07dd20b194969dc9b55b27687aa876'
 OR (SELECT md5(jsonb_agg(to_jsonb(hf) ORDER BY hf.failed_run)::text) FROM hoopcheck_v9_provision_private.failed_seal_authority_history hf) IS DISTINCT FROM 'b454a600adac05df1915e8696fb95df9'
 OR (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(ha) ORDER BY ha.permit_id)::text,'UTF8')),'hex') FROM hoopcheck_v9_provision_private.startup_abort_receipt ha) IS DISTINCT FROM 'fb66ad19760511b9da831c4c0aa21094123029f4998c54f732fabb03f8e14d8a'
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence hf WHERE singleton AND encode(sha256(convert_to(to_jsonb(hf)::text,'UTF8')),'hex')='14c71c8e49d25e8bd13ab65bac8560053f2af1fce48ea26f10c292751b6d86ec')
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.id='8483e1e0-0c9c-416b-a819-e6fc7000c777' AND j.state='cancelled' AND j.attempts=0 AND j.row_count=0 AND encode(sha256(convert_to(to_jsonb(j)::text,'UTF8')),'hex')='0d7b8a7c9cf41cedb924f333566f56fbe90355b89f2831e619f990a41f8008f9')
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id='8483e1e0-0c9c-416b-a819-e6fc7000c777') OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id='8483e1e0-0c9c-416b-a819-e6fc7000c777')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.publish_exact(uuid,uuid,uuid,uuid,text,text,text)') AND md5(prosrc)='30b4c5d1d2245b36136311029bb49f5e' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres}')
 THEN RAISE EXCEPTION 'Exact isolated alias correction readback held'; END IF;
END $after$;
ROLLBACK;
