-- REVIEW ONLY / exact isolated synthetic residual profile, never production.
BEGIN; SET LOCAL search_path=''; SET LOCAL lock_timeout='4s';
CREATE TABLE hoopcheck_deletion_private.isolated_residual_profile_grant(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), grant_id uuid UNIQUE NOT NULL,
 prior_grant uuid UNIQUE NOT NULL, peer_sha256 text NOT NULL CHECK(peer_sha256~'^[a-f0-9]{64}$'),
 run_id text NOT NULL CHECK(run_id~'^[1-9][0-9]{0,29}$'), revision text NOT NULL CHECK(revision~'^[a-f0-9]{40}$'),
 expires_at timestamptz NOT NULL, finished_at timestamptz, fence uuid,
 CHECK((finished_at IS NULL)=(fence IS NULL)), CHECK(finished_at IS NULL OR finished_at<expires_at)
);
ALTER TABLE hoopcheck_deletion_private.isolated_residual_profile_grant ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.isolated_residual_profile_grant FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.finish_isolated_residual_profile(p_grant uuid,p_run text,p_revision text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE g hoopcheck_deletion_private.isolated_residual_profile_grant%ROWTYPE;
 old hoopcheck_deletion_private.isolated_exact_step8_grant%ROWTYPE;
 p hoopcheck_deletion_private.isolated_restricted_remaining_permit%ROWTYPE;
 thread uuid; peer uuid; peer_message uuid; subject_message uuid; peer_hash text; start_at timestamptz; f uuid;
 n bigint; fk_n bigint; tr_n bigint; fk_hash text; tr_hash text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false;END IF;
 IF NOT EXISTS(SELECT FROM pg_proc a WHERE a.oid=to_regprocedure('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)') AND md5(a.prosrc)='d7f86e9e4d6240bee08ccc56ad319d8d' AND pg_get_userbyid(a.proowner)='postgres' AND a.prosecdef AND a.proconfig=ARRAY['search_path=""'] AND a.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc a WHERE a.oid=to_regprocedure('hoopcheck_deletion_private.checkpoint_account_deletion_worker(uuid,uuid,uuid,text,text)') AND md5(a.prosrc)='09358a51ec32ff651a440022ebebda2f' AND pg_get_userbyid(a.proowner)='postgres' AND a.prosecdef AND a.proconfig=ARRAY['search_path=""'] AND a.proacl::text='{postgres=X/postgres,service_role=X/postgres}') THEN RETURN false;END IF;
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO g FROM hoopcheck_deletion_private.isolated_residual_profile_grant a WHERE a.singleton AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision FOR UPDATE;
 IF NOT FOUND OR g.finished_at IS NOT NULL OR g.expires_at<=clock_timestamp() OR g.expires_at>clock_timestamp()+interval '10 minutes' THEN RETURN false;END IF;
 SELECT * INTO old FROM hoopcheck_deletion_private.isolated_exact_step8_grant a WHERE a.singleton AND a.grant_id=g.prior_grant AND a.claimed_at IS NOT NULL AND a.fence IS NOT NULL AND a.checkpointed_at IS NULL FOR SHARE;
 IF NOT FOUND OR old.expires_at>clock_timestamp() THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_deletion_private.isolated_restricted_remaining_permit a WHERE a.singleton AND a.request_id=old.request_id AND a.owner_id=old.owner_id AND a.post_id=old.post_id AND a.erased_at IS NOT NULL AND a.erased_at>=old.claimed_at AND a.erased_at<old.expires_at FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(old.owner_id::text,17001));
 PERFORM 1 FROM hoopcheck_deletion_private.worker_config c WHERE c.singleton AND c.worker_enabled AND c.policy_version=p.policy_version FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.lease_until>clock_timestamp()) THEN RETURN false;END IF;
 PERFORM 1 FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE r.id=old.request_id AND r.user_id=old.owner_id AND r.status='processing' AND r.scheduled_for<=clock_timestamp() AND w.next_step=8 AND w.policy_version=p.policy_version AND w.fence=old.fence AND w.lease_until<=clock_timestamp() AND w.retry_after<=clock_timestamp() FOR UPDATE OF r,w;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.frozen_accounts z WHERE z.request_id=old.request_id AND z.owner_id=old.owner_id FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 PERFORM 1 FROM auth.users u WHERE u.id=old.owner_id AND u.created_at=p.owner_created_at AND encode(sha256(convert_to(lower(u.email),'UTF8')),'hex')=p.owner_email_sha256 AND u.email_confirmed_at IS NOT NULL AND u.banned_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT FROM auth.sessions WHERE user_id=old.owner_id) OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=old.owner_id::text AND NOT revoked) THEN RETURN false;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.owner_residual_approvals a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version AND a.owner_residuals_cleared AND a.dependency_review_cleared AND a.related_writes_frozen AND a.legal_hold_cleared FOR SHARE;
 IF NOT FOUND OR (SELECT array_agg(a.receipt ORDER BY a.step_number) FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=old.request_id) IS DISTINCT FROM ARRAY['approved_full_deletion_scope','completion_contact_captured','full_account_write_freeze_verified','auth_sessions_absent_and_login_blocked','lawful_billing_retention_proof_verified','apple_revocations_verified','approved_storage_and_provider_media_absent']::text[]
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.owner_residual_receipts a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.shared_group_receipts a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.feed_comment_receipts a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.export_cleanup_receipts a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.review_retention_receipts a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_receipts a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.arena_erasure_receipts a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.arena_venue_erasure_receipts a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.reel_erasure_receipts a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version) THEN RETURN false;END IF;
 LOCK TABLE hoop_dm_private.conversations,
 hoop_dm_private.erasure_messages,
 hoop_dm_private.erasure_threads,
 hoop_dm_private.message_attachments,
 hoop_dm_private.message_checks,
 hoop_dm_private.message_hidden,
 hoop_dm_private.messages,
 hoop_dm_private.participant_state,
 hoop_dm_private.privacy_settings,
 hoop_dm_private.report_dispositions,
 hoop_dm_private.requests,
 hoop_dm_private.retained_cases,
 hoopcheck_arena_personal.entries,
 hoopcheck_arena_personal.quota_receipts,
 hoopcheck_chat_private.read_markers,
 hoopcheck_player_market.alert_preferences,
 hoopcheck_player_market.applications,
 hoopcheck_player_market.availability,
 hoopcheck_player_market.dismissed_alerts,
 hoopcheck_player_market.operation_background_counters,
 hoopcheck_player_market.operation_quota_counters,
 hoopcheck_player_market.recruiter_authorizations,
 hoopcheck_player_market.recruiter_publish_opt_in,
 hoopcheck_player_market.saved_opportunities,
 hoopcheck_player_market.saved_players,
 hoopcheck_private_group.groups,
 hoopcheck_private_group.invites,
 hoopcheck_private_group.media,
 hoopcheck_private_group.members,
 hoopcheck_private_group.messages,
 hoopcheck_private_group.quota,
 hoopcheck_reel_submission_private.requests,
 hoopcheck_reel_submission_private.reviews,
 public.display_name_changes,
 public.fan_feed_archives,
 public.fan_feed_checks,
 public.fan_feed_comments,
 public.fan_feed_likes,
 public.fan_live_chat_presence,
 public.fan_live_chat_reports,
 public.fan_live_chat_user_controls,
 public.fan_live_game_reminders,
 public.feed_poll_votes,
 public.feed_post_archives,
 public.feed_post_bookmarks,
 public.feed_post_checks,
 public.feed_post_comments,
 public.feed_posts,
 public.hoop_dm_signals,
 public.identity_verification_sessions,
 public.native2_arena_attendance_decisions,
 public.native2_arena_attestations,
 public.native2_arena_checkins,
 public.native2_arena_self_checkins,
 public.native2_arena_self_quota,
 public.native2_highlight_assets,
 public.native2_travel_preferences,
 public.native2_verification_video_assets,
 public.player_career_stops,
 public.player_contact_messages,
 public.player_contact_requests,
 public.profile_claim_requests,
 public.profile_reports,
 public.profiles, public.hoop_group_posts, public.user_blocks, public.user_watchlists,
 public.review_comments,
 public.review_likes,
 public.review_official_responses,
 public.review_reports,
 public.reviews,
 public.sponsor_inquiries,
 public.subscriptions,
 public.support_requests,
 public.support_tickets,
 public.team_fan_group_comments,
 public.team_fan_group_join_requests,
 public.team_fan_group_members,
 public.team_fan_group_moderators,
 public.team_fan_group_posts,
 public.team_fan_group_reports,
 public.team_roster_spots,
 public.womens_team_reviews IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 WITH t AS(SELECT c.oid,n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' AND c.relname='profiles') OR (n.nspname='hoop_dm_private' AND c.relname IN('conversations','messages','erasure_threads','erasure_messages'))), fk AS(SELECT jsonb_build_array(t.nspname,t.relname,sn.nspname,sc.relname,k.conname,pg_get_constraintdef(k.oid),k.convalidated,k.condeferrable,k.condeferred)::text line FROM t JOIN pg_constraint k ON k.confrelid=t.oid AND k.contype='f' JOIN pg_class sc ON sc.oid=k.conrelid JOIN pg_namespace sn ON sn.oid=sc.relnamespace), tr AS(SELECT jsonb_build_array(t.nspname,t.relname,tg.tgname,pg_get_triggerdef(tg.oid),tg.tgenabled,md5(fn.prosrc),pg_get_userbyid(fn.proowner),fn.prosecdef,fn.proconfig,fn.proacl::text)::text line FROM t JOIN pg_trigger tg ON tg.tgrelid=t.oid AND NOT tg.tgisinternal JOIN pg_proc fn ON fn.oid=tg.tgfoid)
 SELECT (SELECT count(*) FROM fk),(SELECT md5(string_agg(line,E'\n' ORDER BY line COLLATE "C")) FROM fk),(SELECT count(*) FROM tr),(SELECT md5(string_agg(line,E'\n' ORDER BY line COLLATE "C")) FROM tr) INTO fk_n,fk_hash,tr_n,tr_hash;
 IF fk_n<>97 OR fk_hash IS DISTINCT FROM 'fd62035d02e5e87b62fa0f24c0e6c667' OR tr_n<>7 OR tr_hash IS DISTINCT FROM '879f717d74f9d13c12f37a2b713fe37b' OR NOT EXISTS(SELECT FROM pg_proc a WHERE a.oid=to_regprocedure('hoop_dm_private.prepare_reviewed_erasure(uuid)') AND md5(a.prosrc)='22213846e9eec9c1f50b17601ef54d83' AND NOT a.prosecdef AND pg_get_userbyid(a.proowner)='postgres' AND a.proconfig=ARRAY['search_path=""'] AND a.proacl::text='{postgres=X/postgres}') THEN RETURN false;END IF;
 IF (SELECT count(*) FROM public.profiles WHERE id=old.owner_id)<>1 OR EXISTS(SELECT FROM public.feed_posts WHERE id=old.post_id OR author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_posts WHERE author_id=old.owner_id) OR EXISTS(SELECT FROM public.user_blocks WHERE blocker_id=old.owner_id OR blocked_id=old.owner_id) OR EXISTS(SELECT FROM public.user_watchlists WHERE user_id=old.owner_id) OR EXISTS(SELECT FROM public.support_tickets WHERE requester_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.conversations WHERE participant_a_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.erasure_threads WHERE owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.message_attachments WHERE sender_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.message_checks WHERE member_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.message_hidden WHERE member_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.participant_state WHERE member_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.privacy_settings WHERE member_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.requests WHERE recipient=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.requests WHERE sender=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_arena_personal.entries WHERE owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_chat_private.read_markers WHERE reader_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.alert_preferences WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.applications WHERE player_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.availability WHERE player_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.dismissed_alerts WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.operation_background_counters WHERE actor_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.operation_quota_counters WHERE actor_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.recruiter_authorizations WHERE recruiter_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.recruiter_publish_opt_in WHERE recruiter_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.saved_opportunities WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.saved_players WHERE player_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_player_market.saved_players WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE creator_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_private_group.invites WHERE inviter_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_private_group.invites WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_private_group.media WHERE owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_private_group.members WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_private_group.messages WHERE sender_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_private_group.quota WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE reviewer_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.reviews WHERE revoked_by=old.owner_id)
 OR EXISTS(SELECT FROM public.display_name_changes WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_feed_archives WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_feed_checks WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_feed_comments WHERE author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_feed_likes WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_live_chat_presence WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_live_chat_reports WHERE reported_user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_live_chat_reports WHERE reporter_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_live_chat_user_controls WHERE target_user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_live_chat_user_controls WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_live_game_reminders WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.feed_poll_votes WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.feed_post_archives WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.feed_post_bookmarks WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.feed_post_checks WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.feed_posts WHERE author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_dm_signals WHERE member_id=old.owner_id)
 OR EXISTS(SELECT FROM public.identity_verification_sessions WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.native2_arena_attendance_decisions WHERE reviewer_id=old.owner_id)
 OR EXISTS(SELECT FROM public.native2_arena_attestations WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.native2_arena_checkins WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.native2_arena_self_checkins WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.native2_arena_self_quota WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.native2_highlight_assets WHERE owner_id=old.owner_id)
 OR EXISTS(SELECT FROM public.native2_travel_preferences WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.native2_verification_video_assets WHERE owner_id=old.owner_id)
 OR EXISTS(SELECT FROM public.player_career_stops WHERE player_id=old.owner_id)
 OR EXISTS(SELECT FROM public.player_contact_messages WHERE sender_id=old.owner_id)
 OR EXISTS(SELECT FROM public.player_contact_requests WHERE player_id=old.owner_id)
 OR EXISTS(SELECT FROM public.player_contact_requests WHERE requester_id=old.owner_id)
 OR EXISTS(SELECT FROM public.profile_claim_requests WHERE requester_id=old.owner_id)
 OR EXISTS(SELECT FROM public.profile_claim_requests WHERE reviewed_by=old.owner_id)
 OR EXISTS(SELECT FROM public.profile_reports WHERE profile_id=old.owner_id)
 OR EXISTS(SELECT FROM public.profile_reports WHERE reporter_id=old.owner_id)
 OR EXISTS(SELECT FROM public.review_comments WHERE author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.review_likes WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.review_official_responses WHERE responder_id=old.owner_id)
 OR EXISTS(SELECT FROM public.review_reports WHERE reporter_id=old.owner_id)
 OR EXISTS(SELECT FROM public.reviews WHERE author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.sponsor_inquiries WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.subscriptions WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.support_requests WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.team_fan_group_comments WHERE author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.team_fan_group_join_requests WHERE reviewed_by=old.owner_id)
 OR EXISTS(SELECT FROM public.team_fan_group_join_requests WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.team_fan_group_members WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.team_fan_group_moderators WHERE user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.team_fan_group_posts WHERE author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.team_fan_group_reports WHERE reporter_id=old.owner_id)
 OR EXISTS(SELECT FROM public.team_roster_spots WHERE created_by=old.owner_id)
 OR EXISTS(SELECT FROM public.womens_team_reviews WHERE author_id=old.owner_id) THEN RETURN false;END IF;
 SELECT c.id,c.participant_a_id INTO STRICT thread,peer FROM hoop_dm_private.conversations c WHERE c.participant_b_id=old.owner_id AND c.started_by=old.owner_id AND c.participant_a_id<>old.owner_id;
 IF (SELECT count(*) FROM hoop_dm_private.conversations c WHERE old.owner_id IN(c.participant_a_id,c.participant_b_id,c.started_by))<>1 OR (SELECT count(*) FROM hoop_dm_private.messages m WHERE m.conversation_id=thread)<>2 OR (SELECT count(*) FROM hoop_dm_private.messages m WHERE m.sender_id=old.owner_id)<>1 OR NOT EXISTS(SELECT FROM public.profiles a WHERE a.id=peer) THEN RETURN false;END IF;
 SELECT m.id INTO STRICT subject_message FROM hoop_dm_private.messages m WHERE m.conversation_id=thread AND m.sender_id=old.owner_id;
 SELECT m.id,encode(sha256(convert_to(jsonb_build_array(m.id,thread,peer,m.body,to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US'))::text,'UTF8')),'hex') INTO STRICT peer_message,peer_hash FROM hoop_dm_private.messages m WHERE m.conversation_id=thread AND m.sender_id=peer;
 IF peer_hash IS DISTINCT FROM g.peer_sha256 OR EXISTS(SELECT FROM hoop_dm_private.erasure_threads WHERE id=thread) OR EXISTS(SELECT FROM hoop_dm_private.erasure_messages WHERE id IN(peer_message,subject_message) OR thread_id=thread)
 OR EXISTS(SELECT FROM hoop_dm_private.message_attachments WHERE conversation_id=thread OR message_id IN(peer_message,subject_message))
 OR EXISTS(SELECT FROM hoop_dm_private.participant_state WHERE conversation_id=thread) OR EXISTS(SELECT FROM public.hoop_dm_signals WHERE conversation_id=thread)
 OR EXISTS(SELECT FROM hoop_dm_private.message_checks WHERE message_id IN(peer_message,subject_message)) OR EXISTS(SELECT FROM hoop_dm_private.message_hidden WHERE message_id IN(peer_message,subject_message)) OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE reply_to_id IN(peer_message,subject_message)) THEN RETURN false;END IF;
 start_at:=clock_timestamp(); IF g.expires_at<start_at+interval '5 minutes' THEN RETURN false;END IF;
 f:=gen_random_uuid(); UPDATE hoopcheck_deletion_private.worker_state w SET fence=f,lease_until=start_at+interval '5 minutes',failure_code=NULL WHERE w.request_id=old.request_id;
 IF NOT coalesce(public.assert_account_deletion_worker(old.request_id,old.owner_id,f),false) THEN RAISE EXCEPTION 'Residual profile held';END IF;
 DELETE FROM public.profiles WHERE id=old.owner_id; GET DIAGNOSTICS n=ROW_COUNT;
 -- Preserve the existing deferred invariant, but execute it before leaving the
 -- trusted definer context. Original conversation must already be removed.
 SET CONSTRAINTS hoop_dm_private.erasure_archive_atomic IMMEDIATE;
 IF n<>1 OR EXISTS(SELECT FROM public.profiles WHERE id=old.owner_id) OR NOT EXISTS(SELECT FROM public.profiles WHERE id=peer)
 OR EXISTS(SELECT FROM hoop_dm_private.conversations WHERE id=thread OR old.owner_id IN(participant_a_id,participant_b_id,started_by))
 OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE conversation_id=thread OR id IN(peer_message,subject_message) OR sender_id=old.owner_id)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.erasure_threads WHERE id=thread AND owner_id=peer)
 OR (SELECT count(*) FROM hoop_dm_private.erasure_messages WHERE thread_id=thread)<>1
 OR EXISTS(SELECT FROM hoop_dm_private.erasure_messages WHERE id=subject_message)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.erasure_messages m WHERE m.id=peer_message AND m.thread_id=thread AND encode(sha256(convert_to(jsonb_build_array(m.id,thread,peer,m.body,to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US'))::text,'UTF8')),'hex')=g.peer_sha256)
 OR g.expires_at<=clock_timestamp() OR NOT coalesce(public.assert_account_deletion_worker(old.request_id,old.owner_id,f),false) THEN RAISE EXCEPTION 'Residual profile proof held';END IF;
 IF NOT coalesce(public.checkpoint_account_deletion_worker(old.request_id,old.owner_id,f,'remove_or_anonymize_user_data','arena_and_approved_relational_erasure_verified'),false) THEN RAISE EXCEPTION 'Residual profile checkpoint held';END IF;
 IF g.expires_at<=clock_timestamp() OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=old.request_id AND w.next_step=9 AND w.fence=f) OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=old.request_id AND a.step_number=8 AND a.receipt='arena_and_approved_relational_erasure_verified') THEN RAISE EXCEPTION 'Residual profile checkpoint held';END IF;
 UPDATE hoopcheck_deletion_private.isolated_residual_profile_grant SET finished_at=clock_timestamp(),fence=f WHERE singleton AND finished_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Residual profile grant held';END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.finish_isolated_residual_profile(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.finish_isolated_residual_profile(uuid,text,text) TO service_role;
CREATE FUNCTION public.finish_isolated_residual_profile(p_grant uuid,p_run text,p_revision text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.finish_isolated_residual_profile(p_grant,p_run,p_revision) $f$;
REVOKE ALL ON FUNCTION public.finish_isolated_residual_profile(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.finish_isolated_residual_profile(uuid,text,text) TO service_role;
CREATE FUNCTION hoopcheck_deletion_private.ready_isolated_residual_profile(p_grant uuid,p_run text,p_revision text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.jwt()->>'role'='service_role' AND auth.jwt()->>'ref'='oibsppyngtbfaitlxlvl' AND auth.jwt()->>'iss'='supabase',false)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.isolated_residual_profile_grant a WHERE a.singleton AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision AND a.finished_at IS NULL AND a.expires_at>=clock_timestamp()+interval '5 minutes' AND a.expires_at<=clock_timestamp()+interval '10 minutes')
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ready_isolated_residual_profile(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.ready_isolated_residual_profile(uuid,text,text) TO service_role;
CREATE FUNCTION public.ready_isolated_residual_profile(p_grant uuid,p_run text,p_revision text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.ready_isolated_residual_profile(p_grant,p_run,p_revision) $f$;
REVOKE ALL ON FUNCTION public.ready_isolated_residual_profile(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ready_isolated_residual_profile(uuid,text,text) TO service_role;
ROLLBACK;
