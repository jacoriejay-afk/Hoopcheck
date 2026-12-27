-- REVIEW ONLY. Exact isolated catalog origin; no automatic migration or activation.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
SET LOCAL search_path=public;
LOCK TABLE public.notifications,public.feed_posts IN ACCESS EXCLUSIVE MODE NOWAIT;
LOCK TABLE hoopcheck_push_private.group_config,hoopcheck_export_private.policy,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.jobs,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state IN SHARE MODE NOWAIT;
LOCK TABLE cron.job IN ACCESS SHARE MODE NOWAIT;
DO $isolated_privacy_hold$
BEGIN
 IF (SELECT count(*) FROM hoopcheck_export_private.policy)<>1 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND enabled IS FALSE AND scope_version IS NULL AND download_ttl IS NULL AND max_attempts IS NULL AND retry_delay IS NULL AND request_interval IS NULL AND max_rows IS NULL)
 OR (SELECT count(*) FROM hoopcheck_export_private.comment_v9_worker_policy)<>1 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND enabled IS FALSE)
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_config)<>1 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND worker_enabled IS FALSE)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state NOT IN('cancelled','failed','expired'))
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 THEN RAISE EXCEPTION 'Exact isolated privacy worker hold required'; END IF;
END $isolated_privacy_hold$;
DO $isolated_notification_origin$
BEGIN
 IF EXISTS(SELECT FROM (VALUES
 ('hoop_dm_private.actor()','dcbf3c53ecc27e6df6bb8d749ea3ad22','682eabd96440f390ff0abe748bb17f78','postgres',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.blocked(uuid,uuid)','3cea672e47f1b9c0e36a7804b8084aab','56fbc838343aced128545e722594a1ee','postgres',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.member_ok(uuid)','b3b39e32c3edd93518cd6ec4f0697014','93db46884d1303b4b7908fed9f843c60','postgres',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.pair_lock(uuid,uuid)','35d7036e295da04af7802f6a8246487f','7fd6a705ba035923fdf9429d310c03f6','postgres',false,'v','{postgres=X/postgres}'),
 ('hoop_dm_private.peer(uuid,uuid,boolean)','a77a1c4cf7943f22f943bcae8fe911d7','9414b8b311d4a7943272002be1c8f6ce','postgres',false,'s','{postgres=X/postgres}'),
 ('hoopcheck_push_private.eligible(uuid,uuid,uuid)','f23f9e52642be808c90f2db7d8a32b18','e06a6a425ad2c117f066443776aedb16','postgres',false,'s','{postgres=X/postgres}'),
 ('private.hoopfeed_can_read_author(uuid)','7f2721560de03908e105bc109312a6d2','bae8073c15898b246d1edf738d6d77d5','postgres',true,'s','{postgres=X/postgres,authenticated=X/postgres}'),
 ('private.hoopfeed_can_read_reshare_source(uuid)','f048a438207cd98bec2acd5c04091a67','c92309a7fbffb877f11d93739683265b','postgres',true,'s','{postgres=X/postgres,authenticated=X/postgres}'),
 ('private.post16_account_interaction_allowed(uuid)','77e94576e9f26a1e16fc921a945acb0e','b5d9e7a4e1fb4f3829631f5416a29b30','postgres',true,'s','{postgres=X/postgres,authenticated=X/postgres}')
 ) x(sig,body,definition,owner,definer,volatility,acl)
 WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_proc p
 WHERE p.oid=pg_catalog.to_regprocedure(x.sig)
 AND pg_catalog.md5(p.prosrc)=x.body
 AND pg_catalog.md5(pg_catalog.pg_get_functiondef(p.oid))=x.definition
 AND pg_catalog.pg_get_userbyid(p.proowner)=x.owner
 AND p.prosecdef=x.definer AND p.provolatile::text=x.volatility
 AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text=x.acl))
 OR pg_catalog.to_regnamespace('hoopcheck_follow_private') IS NOT NULL
 OR pg_catalog.to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NOT NULL
 OR pg_catalog.to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)') IS NOT NULL
 OR pg_catalog.to_regprocedure('public.hoopcheck_account_privacy_policy_active()') IS NOT NULL
 OR pg_catalog.to_regprocedure('public.hoopcheck_account_privacy_enabled()') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact isolated notification origin required'; END IF;
END $isolated_notification_origin$;
DO $isolated_notification_constraints$
BEGIN
 IF EXISTS(SELECT FROM (VALUES
 ('group_discussion_notice_pair','CHECK (((target_type = ''group_discussion''::text) = (notification_type = ''group_channel_message''::text)))',true),
 ('group_invite_notice_pair','CHECK (((target_type = ''group_invite''::text) = (notification_type = ''group_invitation''::text)))',true),
 ('hoopchat_notification_pair_check','CHECK (((target_type = ''conversation''::text) = (notification_type = ''chat_message''::text)))',true),
 ('hoopcheck_follow_alert_pair','CHECK ((((notification_type = ''new_follower''::text) = (target_type = ''follow_event''::text)) AND ((target_type <> ''follow_event''::text) OR ((title = ''New follower''::text) AND (body = ''You have a new follower on HoopCheck.''::text)))))',true),
 ('notifications_notification_type_check','CHECK ((notification_type = ANY (ARRAY[''review''::text, ''rating''::text, ''update''::text, ''game_reminder''::text, ''group_request''::text, ''group_approved''::text, ''group_report''::text])))',true),
 ('notifications_pkey','PRIMARY KEY (id)',true),
 ('notifications_target_type_check','CHECK ((target_type = ANY (ARRAY[''team''::text, ''coach''::text, ''league''::text, ''game''::text])))',true),
 ('notifications_user_id_fkey','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',true),
 ('private_group_notice_generic_fields','CHECK (((target_type <> ''private_group_event''::text) OR ((target_id = id) AND (title = ''New HoopChat group message''::text) AND (body = ''Open HoopChat to view your private message.''::text))))',true),
 ('private_group_notice_pair','CHECK (((target_type = ''private_group_event''::text) = (notification_type = ''private_group_message''::text)))',true),
 ('trust_score_notification_target_check','CHECK (((notification_type <> ''trust_score''::text) OR (target_type = ANY (ARRAY[''team''::text, ''coach''::text]))))',true)
 ) x(name,definition,valid) WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_constraint p WHERE p.conrelid='public.notifications'::regclass AND p.conname=x.name AND p.convalidated=x.valid AND pg_catalog.pg_get_constraintdef(p.oid)=x.definition))
 OR (SELECT count(*) FROM pg_catalog.pg_constraint WHERE conrelid='public.notifications'::regclass)<>11
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_class c WHERE c.oid='public.notifications'::regclass AND c.relrowsecurity AND c.relowner='postgres'::regrole AND c.relacl::text='{postgres=arwdDxtm/postgres}')
 OR EXISTS(SELECT FROM pg_catalog.pg_attribute WHERE attrelid='public.notifications'::regclass AND attnum>0 AND NOT attisdropped AND attacl IS NOT NULL)
 OR (SELECT count(*) FROM hoopcheck_push_private.group_config)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 THEN RAISE EXCEPTION 'Exact Test legacy notification constraints or hold drift'; END IF;
END $isolated_notification_constraints$;
DO $isolated_policy_origin$
BEGIN
 IF EXISTS(SELECT FROM (VALUES
 ('eligible community photo stories read','r',false,'((status = ''approved''::text) AND (post_kind = ''story''::text) AND (community_visible IS TRUE) AND (expires_at > now()) AND (shared_post_id IS NULL) AND (video_url IS NULL) AND (image_url IS NOT NULL) AND ( SELECT can_use_unified_hoopfeed() AS can_use_unified_hoopfeed) AND private.hoopfeed_community_story_author(author_id))',NULL),
 ('hoopcheck_deletion_freeze','*',true,'( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
 ('player experience feed insert','a',false,NULL,'((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM (profiles p
     JOIN subscriptions s ON ((s.user_id = p.id)))
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND (p.account_type = ''player''::text) AND (s.plan = ANY (ARRAY[''pro''::text, ''premium''::text])) AND (s.status = ANY (ARRAY[''active''::text, ''trialing''::text])) AND (COALESCE(s.access_status, ''active''::text) = ANY (ARRAY[''active''::text, ''trialing''::text]))))))'),
 ('player experience feed read','r',false,'((expires_at > now()) AND can_view_player_feed_post(author_id))',NULL),
 ('player feed post delete own','d',false,'(author_id = ( SELECT auth.uid() AS uid))',NULL),
 ('player feed post update own','w',false,'(author_id = ( SELECT auth.uid() AS uid))','(author_id = ( SELECT auth.uid() AS uid))'),
 ('reviewed_story_video_read_guard','r',true,'
CASE
    WHEN (((post_kind = ''story''::text) AND (video_url IS NOT NULL)) OR (COALESCE(video_url, ''''::text) ~~ ''%story-processed/%''::text)) THEN ((post_kind = ''story''::text) AND (status = ''approved''::text) AND (community_visible = false) AND (shared_post_id IS NULL) AND (body = ''Video Story''::text) AND (image_url IS NULL) AND (image_urls = ''[]''::jsonb) AND private.reviewed_story_video_visible(id, author_id, video_url, expires_at))
    ELSE true
END',NULL),
 ('unified hoopfeed approved posts read','r',false,'(((status = ''approved''::text) AND ((expires_at IS NULL) OR (expires_at > now())) AND ( SELECT can_use_unified_hoopfeed() AS can_use_unified_hoopfeed) AND private.hoopfeed_can_read_author(author_id) AND ((shared_post_id IS NULL) OR private.hoopfeed_can_read_reshare_source(shared_post_id))) OR ((status <> ''approved''::text) AND ((author_id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_current_user_admin_or_moderator() AS is_current_user_admin_or_moderator))))',NULL)
 ) x(name,cmd,restrictive,qual,check_expr) WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_policy p WHERE p.polrelid='public.feed_posts'::regclass AND p.polname=x.name AND p.polcmd::text=x.cmd AND (NOT p.polpermissive)=x.restrictive AND p.polroles=ARRAY['authenticated'::regrole::oid] AND pg_catalog.pg_get_expr(p.polqual,p.polrelid) IS NOT DISTINCT FROM x.qual AND pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid) IS NOT DISTINCT FROM x.check_expr)) OR (SELECT count(*) FROM pg_catalog.pg_policy WHERE polrelid='public.feed_posts'::regclass)<>8
 THEN RAISE EXCEPTION 'Exact isolated public.feed_posts policies drift'; END IF;
END $isolated_policy_origin$;
DO $isolated_policy_origin$
BEGIN
 IF EXISTS(SELECT FROM (VALUES
 ('hoopchat_notification_visibility','*',true,'((target_type <> ''conversation''::text) OR ((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT confirm_active_account_session() AS confirm_active_account_session) AND ( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied) AND (EXISTS ( SELECT
   FROM (player_contact_messages m
     JOIN player_contact_requests r ON ((r.id = m.request_id)))
  WHERE ((m.id = notifications.id) AND (m.request_id = notifications.target_id) AND (m.sender_id <> notifications.user_id) AND (r.status = ''accepted''::text) AND ((notifications.user_id = r.requester_id) OR (notifications.user_id = r.player_id)))))))','((target_type <> ''conversation''::text) OR ((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT confirm_active_account_session() AS confirm_active_account_session) AND ( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied) AND (EXISTS ( SELECT
   FROM (player_contact_messages m
     JOIN player_contact_requests r ON ((r.id = m.request_id)))
  WHERE ((m.id = notifications.id) AND (m.request_id = notifications.target_id) AND (m.sender_id <> notifications.user_id) AND (r.status = ''accepted''::text) AND ((notifications.user_id = r.requester_id) OR (notifications.user_id = r.player_id)))))))'),
 ('hoopcheck_deletion_freeze','*',true,'( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)','( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)'),
 ('hoopcheck_opted_in_mfa','*',true,'( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)','( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)'),
 ('isolated_conversation_only','*',true,'((target_type = ''conversation''::text) AND (notification_type = ''chat_message''::text))','((target_type = ''conversation''::text) AND (notification_type = ''chat_message''::text))'),
 ('notifications_select_own','r',false,'(( SELECT auth.uid() AS uid) = user_id)',NULL),
 ('notifications_update_own','w',false,'(( SELECT auth.uid() AS uid) = user_id)','(( SELECT auth.uid() AS uid) = user_id)'),
 ('private_group_notice_guard','*',true,'((target_type <> ''private_group_event''::text) OR ((user_id = ( SELECT auth.uid() AS uid)) AND (hoopchat_private_group_notification_target(target_id) IS NOT NULL)))','((target_type <> ''private_group_event''::text) OR ((user_id = ( SELECT auth.uid() AS uid)) AND (hoopchat_private_group_notification_target(target_id) IS NOT NULL)))')
 ) x(name,cmd,restrictive,qual,check_expr) WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_policy p WHERE p.polrelid='public.notifications'::regclass AND p.polname=x.name AND p.polcmd::text=x.cmd AND (NOT p.polpermissive)=x.restrictive AND p.polroles=ARRAY['authenticated'::regrole::oid] AND pg_catalog.pg_get_expr(p.polqual,p.polrelid) IS NOT DISTINCT FROM x.qual AND pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid) IS NOT DISTINCT FROM x.check_expr)) OR (SELECT count(*) FROM pg_catalog.pg_policy WHERE polrelid='public.notifications'::regclass)<>7
 THEN RAISE EXCEPTION 'Exact isolated public.notifications policies drift'; END IF;
END $isolated_policy_origin$;
DO $isolated_feed_acl$
BEGIN
 IF EXISTS(SELECT FROM (VALUES
 ('public.feed_post_checks','{postgres=arwdDxtm/postgres}'),
 ('public.feed_post_comments','{postgres=arwdDxtm/postgres,anon=rwdDxtm/postgres,authenticated=rwdDxtm/postgres,service_role=arwdDxtm/postgres}'),
 ('public.feed_posts','{postgres=arwdDxtm/postgres,authenticated=r/postgres}')
 ) x(sig,acl) WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_class c WHERE c.oid=pg_catalog.to_regclass(x.sig) AND c.relrowsecurity AND NOT c.relforcerowsecurity AND c.relowner='postgres'::regrole AND c.relacl::text=x.acl AND NOT EXISTS(SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)))
 THEN RAISE EXCEPTION 'Exact isolated Feed grant boundary drift'; END IF;
END $isolated_feed_acl$;
ROLLBACK;
