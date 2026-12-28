-- REVIEW ONLY exact Test ref oibsppyngtbfaitlxlvl. Independently verify exclusive lane.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s'; SET LOCAL timezone='UTC';
SET LOCAL search_path='';
DO $lock_capability$ BEGIN IF NOT ((SELECT current_user='postgres' AND count(*)=66 FROM (VALUES
 ('auth.refresh_tokens','supabase_auth_admin','strong'),
 ('auth.sessions','supabase_auth_admin','strong'),
 ('auth.users','supabase_auth_admin','strong'),
 ('hoop_dm_private.notice_config','postgres','strong'),
 ('hoopcheck_comment_attachment_private.inline_limits','postgres','strong'),
 ('hoopcheck_comment_attachment_private.inline_media','postgres','strong'),
 ('hoopcheck_comment_attachment_private.journal','postgres','strong'),
 ('hoopcheck_comment_attachment_private.policy','postgres','strong'),
 ('hoopcheck_deletion_private.worker_config','postgres','strong'),
 ('hoopcheck_deletion_private.worker_state','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_legacy_media_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_release_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_worker_policy','postgres','strong'),
 ('hoopcheck_export_private.events','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_items','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_policy','postgres','strong'),
 ('hoopcheck_export_private.jobs','postgres','strong'),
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
 ('hoopcheck_private_group.notification_config','postgres','strong'),
 ('hoopcheck_push_private.dm2_config','postgres','strong'),
 ('hoopcheck_push_private.group_config','postgres','strong'),
 ('hoopfeed_check_alert_private.config','postgres','strong'),
 ('hoopfeed_comment_alert_private.config','postgres','strong'),
 ('hoopfeed_text_receipt_private.policy','postgres','strong'),
 ('public.account_deletion_requests','postgres','strong'),
 ('public.feed_post_comments','postgres','strong'),
 ('public.feed_posting_activity','postgres','strong'),
 ('public.feed_posts','postgres','strong'),
 ('public.notifications','postgres','strong'),
 ('hoopcheck_app_review_private.apple_operations','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.enrollments','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.lease_keys','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.resources','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.sessions','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.settings','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.subjects','hoopcheck_app_review_broker','access_share'),
 ('auth.mfa_factors','supabase_auth_admin','strong'),
 ('hoop_dm_private.conversations','postgres','strong'),
 ('hoop_dm_private.message_attachments','postgres','strong'),
 ('hoop_dm_private.message_checks','postgres','strong'),
 ('hoop_dm_private.message_hidden','postgres','strong'),
 ('hoop_dm_private.messages','postgres','strong'),
 ('hoopcheck_deletion_private.frozen_accounts','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.actor','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.history_pin','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.permit','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.physical_proof','postgres','strong'),
 ('hoopcheck_push_private.deliveries','postgres','strong'),
 ('public.admin_roles','postgres','strong'),
 ('public.hoop_dm_signals','postgres','strong'),
 ('public.player_contact_messages','postgres','strong'),
 ('public.player_contact_requests','postgres','strong'),
 ('public.profiles','postgres','strong'),
 ('public.user_blocks','postgres','strong')
 ) AS v(relation,owner,mode) JOIN pg_class c ON c.oid=to_regclass(v.relation)
 WHERE pg_get_userbyid(c.relowner)=v.owner AND has_table_privilege('postgres',c.oid,'SELECT')
 AND (v.mode='access_share' OR (has_table_privilege('postgres',c.oid,'UPDATE') AND has_table_privilege('postgres',c.oid,'DELETE') AND has_table_privilege('postgres',c.oid,'TRUNCATE') AND has_table_privilege('postgres',c.oid,'MAINTAIN')))) IS TRUE) THEN RAISE EXCEPTION 'Exact V9 lock privilege preflight held'; END IF; END $lock_capability$;
DO $absent$ BEGIN
 IF current_user<>'postgres' OR to_regnamespace('hoopcheck_v9_qualification_private') IS NOT NULL
 OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid='hoopcheck_comment_attachment_private.journal'::regclass AND tgname='zz_v9_qualification_transport')
 OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'v9_qualification_%')
 THEN RAISE EXCEPTION 'Dormant V9 catalog already exists or drifted';END IF;END $absent$;
LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.inline_comment_items,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,public.account_deletion_requests IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_export_private.v5_qualification_permit,hoopcheck_export_private.events,hoopcheck_export_private.records,hoopcheck_notification_qualification_private.permit,hoopcheck_notification_qualification_private.actor,hoopcheck_notification_qualification_private.physical_proof,hoopcheck_notification_qualification_private.recovery_approval,hoopcheck_notification_retry_private.history_pin,hoopcheck_notification_retry_private.permit,hoopcheck_notification_retry_private.actor,hoopcheck_notification_retry_private.physical_proof,public.notifications,hoop_dm_private.notice_config,hoopcheck_push_private.dm2_config,hoopcheck_push_private.group_config,hoopcheck_private_group.notification_config,hoopcheck_follow_alert_private.config,hoopfeed_check_alert_private.config,hoopfeed_text_receipt_private.policy,hoopfeed_comment_alert_private.config IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_notification_web_compat_private.history_pin,hoopcheck_notification_web_compat_private.permit,hoopcheck_notification_web_compat_private.actor,hoopcheck_notification_web_compat_private.physical_proof,auth.users,auth.sessions,auth.refresh_tokens,auth.mfa_factors,public.profiles,public.admin_roles,public.player_contact_requests,public.player_contact_messages,public.user_blocks,public.hoop_dm_signals,hoop_dm_private.conversations,hoop_dm_private.messages,hoop_dm_private.message_attachments,hoop_dm_private.message_checks,hoop_dm_private.message_hidden,hoopcheck_push_private.deliveries,hoopcheck_deletion_private.frozen_accounts IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_app_review_private.settings,hoopcheck_app_review_private.subjects,hoopcheck_app_review_private.enrollments,hoopcheck_app_review_private.lease_keys,hoopcheck_app_review_private.resources,hoopcheck_app_review_private.sessions,hoopcheck_app_review_private.apple_operations IN ACCESS SHARE MODE NOWAIT;
DO $preflight$ BEGIN IF (WITH
v5_bad AS (
 SELECT * FROM hoopcheck_export_private.v5_qualification_permit
 WHERE permit_id='2f6f1704-589b-43bc-857b-05dd94b7ecf6'
 AND job_id='46a1c7f4-e1fa-4b97-8ad5-73d8ad9f7e7a'
 AND github_run=52136583568 AND revision='a4091db906216a6f4851fb7115929beaa5ba0fdc'
 AND state='failed' AND owner_id IS NULL AND session_id IS NULL AND NOT ready_ttl_checked
 AND expires_at='2026-12-27 16:35:08.916615+00'::timestamptz
), v5_good AS (
 SELECT * FROM hoopcheck_export_private.v5_qualification_permit
 WHERE permit_id='4b269144-998a-4d3a-a517-38fe38922b99'
 AND job_id='e7779833-cb1a-4605-afac-a1df76991eca'
 AND github_run=52146242029 AND revision='3fc38748afead8bc22c8bb7a52f463b2563178ef'
 AND state='qualified' AND owner_id IS NOT NULL AND session_id IS NULL AND ready_ttl_checked
 AND expires_at<=clock_timestamp()
), v5_job AS (
 SELECT j.* FROM hoopcheck_export_private.jobs j JOIN v5_good g ON g.job_id=j.id AND g.owner_id=j.owner_id
 WHERE j.scope_version='owned-records-v5-comment-checks' AND j.state='cancelled' AND j.row_count=0 AND j.attempts=1
), dm2_good AS (
 SELECT * FROM hoopcheck_notification_retry_private.permit
 WHERE singleton AND permit_id='5e1e6751-10fd-4a75-aad2-2301e322be85'
 AND github_run=52241359460 AND revision='b3cc1a517bb5edc596381429f78528fabebf2554'
 AND expires_at='2026-12-28T06:53:37.356Z'::timestamptz
 AND state='sealed' AND proof_complete AND NOT scope_installed AND conversation_id IS NOT NULL
), pins(sig,body,definer,vol,acl) AS (VALUES
 ('public.account_export_v5_qualification_once(uuid,bigint,text,text,uuid,uuid)','2fba3a5555f7bbef20851b84058d4199',true,'v','{postgres=X/postgres}'),
 ('hoopcheck_export_private.v5_qualification_job_guard()','bc1262bd19733f6af0634c8b94c85c7a',true,'v','{postgres=X/postgres}'),
 ('hoopcheck_export_private.work_one()','10995aee34cf78b7f7f7628e61d7ccd6',true,'v','{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_export_private.work_one_comment_v9()','7e2ab9ba705f5a5fc794cf2e375b7e6f',true,'v','{postgres=X/postgres}'),
 ('hoopcheck_export_private.notification_activity_owned(uuid)','c012ef661eee97c90a2259b0a55f3c3a',false,'s','{postgres=X/postgres}'),
 ('public.run_account_export_worker()','2804775630ebcd1fb86a894159787f74',true,'v','{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_export_private.comment_v9_ready()','18dccd5b0054e1b4478f40b0a3238c77',false,'s','{postgres=X/postgres}'),
 ('public.account_export_job_v9(text,uuid,bigint,text)','a2368b940b09b403e8cd561540e9bcbe',true,'v','{postgres=X/postgres}'),
 ('hoopcheck_comment_attachment_private.inline_allowed()','2bce8c194c2585b15c4c4b2d1b7f013f',false,'s','{postgres=X/postgres}'),
 ('hoopcheck_comment_attachment_private.inline_admission_mode()','1ef69302faa9205c44295fe318a17f13',false,'v','{postgres=X/postgres}'),
 ('hoopcheck_comment_attachment_private.prune_expired_inline_receipts()','0d7e0a6f8bb283a3ce09038d6dd6803c',false,'v','{postgres=X/postgres}'),
 ('public.notification_dm2_qualification_once(uuid,bigint,text,text,jsonb)','ba9adb2786ea7914c33d8809b8cd19f4',true,'v','{postgres=X/postgres}'),
 ('public.notification_dm2_recovery_authorize(bigint,text,text)','2d00fba632b2905af10416c80a902e2f',true,'v','{postgres=X/postgres}'),
 ('public.notification_dm2_qualification_retry_once(uuid,bigint,text,text,jsonb)','d0530e6590eec1cd035ff69151b76ca5',true,'v','{postgres=X/postgres}')
), checks(name,ok) AS (
 SELECT 'sealed_utc_whole_history_digest', current_setting('timezone')='UTC'
  AND (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY p.permit_id)::text) FROM hoopcheck_export_private.v5_qualification_permit p)='5fd8633976d0acd9f12894458464d61e'
  AND (SELECT md5(to_jsonb(j)::text) FROM hoopcheck_export_private.jobs j WHERE j.id='e7779833-cb1a-4605-afac-a1df76991eca')='b6cd2fdc682c0628475b138d992b5fa0'
  AND (SELECT md5(jsonb_agg(to_jsonb(e) ORDER BY e.id)::text) FROM hoopcheck_export_private.events e WHERE e.job_id='e7779833-cb1a-4605-afac-a1df76991eca')='422ffc22c618a96e4f93b39cf3415c7a'
  AND (SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_retry_private.permit p WHERE singleton)='44c9c1db231a284530a0f2e42ca21ea0'
  AND (SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_retry_private.actor a)='23505303a0bc37b91d3031313340350d'
  AND (SELECT md5(jsonb_agg(to_jsonb(q) ORDER BY q.message_id)::text) FROM hoopcheck_notification_retry_private.physical_proof q)='9c9e15bad25fb3b8117ca80989a5cfb5'
 UNION ALL SELECT 'prior_signed_v5_history', (SELECT count(*) FROM v5_bad)=1 AND (SELECT count(*) FROM v5_good)=1
  AND (SELECT count(*) FROM hoopcheck_export_private.v5_qualification_permit)=2 AND (SELECT count(*) FROM v5_job)=1
  AND (SELECT count(*) FROM hoopcheck_export_private.jobs)=1 AND NOT EXISTS(SELECT FROM hoopcheck_export_private.records)
  AND (SELECT count(*) FROM hoopcheck_export_private.events)=4
  AND (SELECT array_agg(e.event ORDER BY e.id) FROM hoopcheck_export_private.events e JOIN v5_job j ON j.id=e.job_id)=ARRAY['queued','ready','download','cancelled']
  AND EXISTS(SELECT FROM auth.users u JOIN v5_good g ON u.id=g.owner_id WHERE u.email='export-v5-4b269144-998a-4d3a-a517-38fe38922b99@example.invalid' AND u.banned_until>clock_timestamp())
  AND NOT EXISTS(SELECT FROM auth.sessions s JOIN v5_good g ON g.owner_id=s.user_id)
  AND NOT EXISTS(SELECT FROM auth.users WHERE email='export-v5-2f6f1704-589b-43bc-857b-05dd94b7ecf6@example.invalid')
  AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='hoopcheck_export_private.jobs'::regclass AND tgname='v5_qualification_job_guard')
 UNION ALL SELECT 'notification_owner_history_sealed', (SELECT count(*) FROM dm2_good)=1
  AND hoopcheck_notification_retry_private.history_unchanged() IS TRUE
  AND (WITH a AS (
 SELECT 'old_retry' AS lane,a.slot,a.owner_id,a.expected_email,'5e1e6751-10fd-4a75-aad2-2301e322be85' AS permit FROM hoopcheck_notification_retry_private.actor a
 UNION ALL SELECT 'web',a.slot,a.owner_id,a.expected_email,'de76d7dc-3599-4981-892a-27942a94058a' FROM hoopcheck_notification_web_compat_private.actor a
 UNION ALL SELECT 'old_failed','A',r.owner_id,'hc-notification-bd6fdac8-81dd-4055-925b-dfe9acc20568-a@example.invalid','bd6fdac8-81dd-4055-925b-dfe9acc20568' FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton),
 u AS(SELECT a.*,u.id AS actual,u.email=a.expected_email AS email_match,u.raw_app_meta_data->>'hc_notification_fixture_permit'=a.permit AS permit_match,u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot AS slot_match,u.banned_until,u.email_confirmed_at IS NOT NULL AS confirmed,u.role,u.is_anonymous FROM a LEFT JOIN auth.users u ON u.id=a.owner_id),
 pr AS(SELECT a.lane,a.slot,p.id,p.profile_visibility,p.account_type,p.is_adult,p.moderation_status FROM a JOIN public.profiles p ON p.id=a.owner_id),
 mf AS(SELECT a.lane,a.slot,f.id,f.factor_type::text,f.status::text FROM a JOIN auth.mfa_factors f ON f.user_id=a.owner_id),
 expected(lane,n,profiles,mfa,actor_sha,profile_sha,mfa_sha) AS (VALUES
 ('old_failed',1,0,0,'ab1bbd4c969f0bb9df953c1368daf60b','d751713988987e9331980363e24189ce','d751713988987e9331980363e24189ce'),
 ('old_retry',3,3,3,'fd297c3f59e43ca91e95c82fa8283bb6','f973dd775a225c8d344b54f5d824513c','cf2256cf20a8c10b2e7a192d7994d473'),
 ('web',3,3,3,'b0cc35674c7ef6faa8680aa0c08abbf8','a914674e60e8a5ece7674af76d1e6fc5','90e22053e56133720ebde31a949fe965')),
 actual AS (
 SELECT u.lane,count(*) AS n,count(*) FILTER(WHERE actual IS NOT NULL AND email_match AND permit_match AND slot_match AND banned_until>clock_timestamp() AND confirmed AND role='authenticated' AND NOT is_anonymous) AS exact_banned,
 (SELECT count(*) FROM pr WHERE pr.lane=u.lane AND profile_visibility='private' AND account_type='player' AND is_adult AND moderation_status='normal') AS profiles,
 (SELECT count(*) FROM mf WHERE mf.lane=u.lane AND factor_type='totp' AND status='verified') AS mfa,
 md5(jsonb_agg(jsonb_build_array(slot,actual,email_match,permit_match,slot_match,banned_until,confirmed,role,is_anonymous) ORDER BY slot)::text) AS actor_sha,
 (SELECT md5(coalesce(jsonb_agg(jsonb_build_array(slot,id,profile_visibility,account_type,is_adult,moderation_status) ORDER BY slot),'[]'::jsonb)::text) FROM pr WHERE pr.lane=u.lane) AS profile_sha,
 (SELECT md5(coalesce(jsonb_agg(jsonb_build_array(slot,id,factor_type,status) ORDER BY slot,id),'[]'::jsonb)::text) FROM mf WHERE mf.lane=u.lane) AS mfa_sha
 FROM u GROUP BY u.lane),
 ids AS (SELECT permit_id,conversation_id,message_ids FROM hoopcheck_notification_retry_private.permit UNION ALL SELECT permit_id,conversation_id,message_ids FROM hoopcheck_notification_web_compat_private.permit UNION ALL SELECT permit_id,conversation_id,message_ids FROM hoopcheck_notification_qualification_private.permit),
 pins(sig,body,definer,vol,config) AS (VALUES
 ('hoopcheck_notification_web_compat_private.block_guard()','a2dc6ee2e3e35d691545c50bb6970783',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.conversation_guard()','aeaf9abb4b421bcb22d102e0e9c66bcb',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.core_ok()','ac59ef908572035dccdd0f81ef9e0849',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.fences_ok()','b8a531e487ed26f8681e4e79491a84ca',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.history_preimage_ok()','933bb1955cba2864c4036803fa1334e0',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.history_unchanged()','aa3a8273a05ed3b52aed9b9132edcc4b',false,'s',ARRAY['search_path=""','TimeZone=UTC']),
 ('hoopcheck_notification_web_compat_private.legacy_contact_guard()','3380cac4570570615a7c4419bbcb4197',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.marker_scope_ok(uuid)','b67e65e7c418def92db34cd13c68853a',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.message_guard()','f912ae940ec0066b73ef562c01b985f9',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.notice_guard()','bf1fc021e0464f73d287ed4b26d211fa',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.only_historical_marker()','2f46736df4ce27e92e9c78be061d845b',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.other_holds()','19ab65207d7fa541a3e1b294fda98fbd',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.policy_digest(text)','cc9ecb624de44f038367ed4fdd8c3bea',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.policy_pins_ok(boolean)','8f8c7d5d8756d7078dcf167c1dccffa7',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.retirement_graph_ok()','5619b96cee055e7437a6a641c64bd8ba',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.signed_slot(text)','1d9aa8a371ec3ff589500348b5ae2a7b',true,'s',ARRAY['search_path=""']),
 ('public.notification_dm2_web_compat_once(uuid, bigint, text, text, jsonb)','038c49c2a743a3bbde2430e84f1cd649',true,'v',ARRAY['search_path=""'])
 )
 SELECT (SELECT count(*) FROM actual x JOIN expected e ON x.lane=e.lane AND x.n=e.n AND x.exact_banned=e.n AND x.profiles=e.profiles AND x.mfa=e.mfa AND x.actor_sha=e.actor_sha AND x.profile_sha=e.profile_sha AND x.mfa_sha=e.mfa_sha)=3
 AND (SELECT count(*) FROM a)=7 AND (SELECT count(DISTINCT owner_id) FROM a)=7
 AND (SELECT count(*) FROM auth.users z WHERE z.raw_app_meta_data?'hc_notification_fixture_permit' OR z.raw_app_meta_data?'hc_notification_fixture_slot')=7
 AND hoopcheck_notification_web_compat_private.marker_scope_ok('de76d7dc-3599-4981-892a-27942a94058a') IS TRUE
 AND NOT EXISTS(SELECT FROM auth.sessions s JOIN a ON a.owner_id=s.user_id)
 AND NOT EXISTS(SELECT FROM auth.refresh_tokens t JOIN a ON a.owner_id::text=t.user_id::text)
 AND EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.permit p WHERE singleton AND p.permit_id='de76d7dc-3599-4981-892a-27942a94058a'
  AND p.github_run=52254966888 AND p.revision='1cb9ac10155dfdf4ff9e159faadb8887a54ea7dc' AND p.expires_at='2026-12-28T08:29:41.363Z'::timestamptz
  AND p.state='sealed' AND p.proof_complete AND p.browser_passed AND NOT p.recovery_claimed AND NOT p.scope_installed AND p.conversation_id IS NOT NULL AND cardinality(p.message_ids)=1
  AND md5(to_jsonb(p)::text)='adff83ec400d3e6479cc5dfeb12d4793'
  AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.physical_proof q WHERE q.message_id=p.message_ids[1] AND q.source_present AND q.notice_present)=1)
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.permit)=1
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.actor)=3
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.physical_proof)=1
 AND (SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_web_compat_private.actor a)='df8c97a9bd1d560c4f9fc6dc6c76057d'
 AND (SELECT md5(jsonb_agg(to_jsonb(q) ORDER BY q.message_id)::text) FROM hoopcheck_notification_web_compat_private.physical_proof q)='6d163e823c8e13120f19bc424d3e6eff'
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.history_pin)=1
 AND EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.history_pin h WHERE singleton AND md5(to_jsonb(h)::text)='f5dc0c13c88174f951b04e5b97d23fbe'
  AND h.permit_md5=(SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_qualification_private.permit p WHERE singleton)
  AND h.actor_md5=(SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_qualification_private.actor a)
  AND h.recovery_md5=(SELECT md5(to_jsonb(r)::text) FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton)
  AND h.signed_permit_md5=(SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_retry_private.permit p WHERE singleton)
  AND h.signed_actor_md5=(SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_retry_private.actor a)
  AND h.signed_proof_md5=(SELECT md5(jsonb_agg(to_jsonb(q) ORDER BY q.message_id)::text) FROM hoopcheck_notification_retry_private.physical_proof q)
  AND h.signed_history_pin_md5=(SELECT md5(to_jsonb(hp)::text) FROM hoopcheck_notification_retry_private.history_pin hp WHERE singleton))
 AND to_regclass('hoopcheck_notification_web_compat_private.recovery_approval') IS NULL
 AND to_regprocedure('public.notification_dm2_web_compat_recovery_authorize(bigint,text,text)') IS NULL
 AND EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='hoopcheck_notification_web_compat_private' AND n.nspowner='postgres'::regrole AND n.nspacl::text='{postgres=UC/postgres}')
 AND (SELECT count(*) FROM pg_class c WHERE c.relnamespace=to_regnamespace('hoopcheck_notification_web_compat_private') AND c.relkind IN('r','p','v','m','f'))=4
 AND (SELECT count(*) FROM pg_class c WHERE c.relnamespace=to_regnamespace('hoopcheck_notification_web_compat_private') AND c.relkind='r' AND c.relname IN('history_pin','permit','actor','physical_proof') AND c.relowner='postgres'::regrole AND c.relrowsecurity AND c.relacl::text='{postgres=arwdDxtm/postgres}'
  AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)
  AND NOT EXISTS(SELECT FROM pg_policy p WHERE p.polrelid=c.oid) AND NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal))=4
 AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_notification_web_compat_private' OR (n.nspname='public' AND p.proname LIKE 'notification_dm2_web_compat_%'))=17
 AND (SELECT count(*) FROM pins v JOIN pg_proc f ON f.oid=to_regprocedure(v.sig) WHERE md5(f.prosrc)=v.body AND f.proowner='postgres'::regrole AND f.prosecdef=v.definer AND f.provolatile::text=v.vol AND f.proconfig=v.config AND f.proacl::text='{postgres=X/postgres}' AND NOT has_function_privilege('anon',f.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',f.oid,'EXECUTE') AND NOT has_function_privilege('service_role',f.oid,'EXECUTE'))=17
 AND NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal AND (t.tgname LIKE 'aa_notification_fixture_%' OR f.pronamespace=to_regnamespace('hoopcheck_notification_web_compat_private')))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id IN(SELECT conversation_id FROM ids) OR EXISTS(SELECT FROM a WHERE a.owner_id IN(c.participant_a_id,c.participant_b_id,c.started_by)))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.messages m WHERE EXISTS(SELECT FROM ids i WHERE m.id=ANY(i.message_ids)) OR m.sender_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.notifications n WHERE EXISTS(SELECT FROM ids i WHERE n.id=ANY(i.message_ids)) OR n.user_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE EXISTS(SELECT FROM a WHERE a.owner_id IN(b.blocker_id,b.blocked_id)))
 AND NOT EXISTS(SELECT FROM public.player_contact_requests c WHERE EXISTS(SELECT FROM a WHERE a.owner_id IN(c.requester_id,c.player_id)))
 AND NOT EXISTS(SELECT FROM public.player_contact_messages m WHERE m.sender_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.hoop_dm_signals h WHERE h.member_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.admin_roles d WHERE d.user_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts d WHERE d.owner_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_attachments t WHERE EXISTS(SELECT FROM ids i WHERE t.message_id=ANY(i.message_ids) OR t.conversation_id=i.conversation_id))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_checks t WHERE EXISTS(SELECT FROM ids i WHERE t.message_id=ANY(i.message_ids)))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_hidden t WHERE EXISTS(SELECT FROM ids i WHERE t.message_id=ANY(i.message_ids)))
 AND NOT EXISTS(SELECT FROM hoopcheck_push_private.deliveries d WHERE EXISTS(SELECT FROM ids i WHERE d.notice_id=ANY(i.message_ids)))
 AND hoopcheck_notification_web_compat_private.policy_pins_ok(false) IS TRUE
 AND hoopcheck_notification_web_compat_private.core_ok() IS TRUE
 AND hoopcheck_notification_web_compat_private.retirement_graph_ok() IS TRUE
 ) IS TRUE
  AND (SELECT count(*) FROM hoopcheck_notification_retry_private.actor)=3
  AND (SELECT count(*) FROM auth.users u JOIN hoopcheck_notification_retry_private.actor a ON u.id=a.owner_id
       JOIN dm2_good p ON u.raw_app_meta_data->>'hc_notification_fixture_permit'=p.permit_id::text
       JOIN public.profiles pr ON pr.id=u.id
       WHERE u.email=a.expected_email AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot
       AND u.banned_until>clock_timestamp() AND pr.profile_visibility='private'
       AND NOT EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=u.id)
       AND NOT EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id::text=u.id::text))=3
  AND (SELECT count(*) FROM hoopcheck_notification_retry_private.physical_proof)=5
  AND NOT EXISTS(SELECT FROM hoopcheck_notification_retry_private.physical_proof q CROSS JOIN dm2_good p
      WHERE NOT q.message_id=ANY(p.message_ids) OR q.source_present IS DISTINCT FROM (q.message_id<>p.message_ids[5])
      OR q.notice_present IS DISTINCT FROM (q.message_id IN (p.message_ids[1],p.message_ids[2],p.message_ids[4])))
  AND NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal
      AND f.pronamespace IN(to_regnamespace('hoopcheck_notification_qualification_private'),to_regnamespace('hoopcheck_notification_retry_private')))
  AND NOT EXISTS(SELECT FROM public.notifications)
 UNION ALL SELECT 'post_hook_exact_catalog', (SELECT count(*) FROM pins v JOIN pg_proc p ON p.oid=to_regprocedure(v.sig)
  WHERE md5(p.prosrc)=v.body AND p.proowner='postgres'::regrole AND p.prosecdef=v.definer
  AND p.provolatile::text=v.vol AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text=v.acl)=14
 UNION ALL SELECT 'scheduler_drained_and_direct_helpers_closed',
  NOT EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR jobname ILIKE '%push%' OR jobname ILIKE '%story%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%' OR command ILIKE '%hoopcheck_export_private%' OR command ILIKE '%prune_expired_inline_receipts%'))
  AND NOT EXISTS(SELECT FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND datname=current_database() AND state='active' AND (query ILIKE '%run_account_export_worker%' OR query ILIKE '%hoopcheck_export_private.work_one%' OR query ILIKE '%expire_job(%' OR query ILIKE '%prune_expired_inline_receipts%' OR query ILIKE '%v9_qualification_%'))
  AND (SELECT count(*) FROM (VALUES ('hoopcheck_export_private.expire_job(uuid)'),('hoopcheck_export_private.work_one_comment_v9()'),('hoopcheck_comment_attachment_private.prune_expired_inline_receipts()')) h(sig) JOIN pg_proc f ON f.oid=to_regprocedure(h.sig) WHERE f.proowner='postgres'::regrole AND NOT has_function_privilege('anon',f.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',f.oid,'EXECUTE') AND NOT has_function_privilege('service_role',f.oid,'EXECUTE'))=3
 UNION ALL SELECT 'exact_lock_target_privileges', (SELECT current_user='postgres' AND count(*)=66 FROM (VALUES
 ('auth.refresh_tokens','supabase_auth_admin','strong'),
 ('auth.sessions','supabase_auth_admin','strong'),
 ('auth.users','supabase_auth_admin','strong'),
 ('hoop_dm_private.notice_config','postgres','strong'),
 ('hoopcheck_comment_attachment_private.inline_limits','postgres','strong'),
 ('hoopcheck_comment_attachment_private.inline_media','postgres','strong'),
 ('hoopcheck_comment_attachment_private.journal','postgres','strong'),
 ('hoopcheck_comment_attachment_private.policy','postgres','strong'),
 ('hoopcheck_deletion_private.worker_config','postgres','strong'),
 ('hoopcheck_deletion_private.worker_state','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_legacy_media_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_release_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_worker_policy','postgres','strong'),
 ('hoopcheck_export_private.events','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_items','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_policy','postgres','strong'),
 ('hoopcheck_export_private.jobs','postgres','strong'),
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
 ('hoopcheck_private_group.notification_config','postgres','strong'),
 ('hoopcheck_push_private.dm2_config','postgres','strong'),
 ('hoopcheck_push_private.group_config','postgres','strong'),
 ('hoopfeed_check_alert_private.config','postgres','strong'),
 ('hoopfeed_comment_alert_private.config','postgres','strong'),
 ('hoopfeed_text_receipt_private.policy','postgres','strong'),
 ('public.account_deletion_requests','postgres','strong'),
 ('public.feed_post_comments','postgres','strong'),
 ('public.feed_posting_activity','postgres','strong'),
 ('public.feed_posts','postgres','strong'),
 ('public.notifications','postgres','strong'),
 ('hoopcheck_app_review_private.apple_operations','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.enrollments','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.lease_keys','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.resources','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.sessions','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.settings','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.subjects','hoopcheck_app_review_broker','access_share'),
 ('auth.mfa_factors','supabase_auth_admin','strong'),
 ('hoop_dm_private.conversations','postgres','strong'),
 ('hoop_dm_private.message_attachments','postgres','strong'),
 ('hoop_dm_private.message_checks','postgres','strong'),
 ('hoop_dm_private.message_hidden','postgres','strong'),
 ('hoop_dm_private.messages','postgres','strong'),
 ('hoopcheck_deletion_private.frozen_accounts','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.actor','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.history_pin','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.permit','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.physical_proof','postgres','strong'),
 ('hoopcheck_push_private.deliveries','postgres','strong'),
 ('public.admin_roles','postgres','strong'),
 ('public.hoop_dm_signals','postgres','strong'),
 ('public.player_contact_messages','postgres','strong'),
 ('public.player_contact_requests','postgres','strong'),
 ('public.profiles','postgres','strong'),
 ('public.user_blocks','postgres','strong')
 ) AS v(relation,owner,mode) JOIN pg_class c ON c.oid=to_regclass(v.relation)
 WHERE pg_get_userbyid(c.relowner)=v.owner AND has_table_privilege('postgres',c.oid,'SELECT')
 AND (v.mode='access_share' OR (has_table_privilege('postgres',c.oid,'UPDATE') AND has_table_privilege('postgres',c.oid,'DELETE') AND has_table_privilege('postgres',c.oid,'TRUNCATE') AND has_table_privilege('postgres',c.oid,'MAINTAIN')))) IS TRUE
 UNION ALL SELECT 'app_review_broker_no_effect', (current_user='postgres' AND ( WITH pins(sig,owner,definer,vol,body,acl) AS (VALUES
 ('hoopcheck_app_review_private.apple_lock_auth_caller()','postgres',true,'v','6aaebe8a83295ce0c801762b287bfeea','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.apple_lock_business_caller()','postgres',true,'v','a02a12c045e8c75e73a93219192434fb','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.apple_operation_key(text, bigint)','hoopcheck_app_review_broker',true,'v','5a6348499d4593edde1e80b397d24380','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.caller_active_non_staff_mfa()','postgres',true,'s','539eced0b57dc65161a1a1e76c2432e8','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.caller_claims()','postgres',true,'s','ca4e41c5c3b6b44df584c7e1c371fe80','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.caller_uid()','postgres',true,'s','0fd7e44fab4fb8930faa78f5b2224802','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.current_generation()','hoopcheck_app_review_broker',true,'s','5a9998fec673291001796dd5542340cf','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.lease_key_terminal()','hoopcheck_app_review_broker',false,'v','daea85cec5afb9f9977b2e4924a9eab9','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.record_apple_membership(uuid, text, text, jsonb, jsonb)','postgres',true,'v','8f77b12d3881475edf55790bd3a50ff6','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.registry_terminal()','hoopcheck_app_review_broker',false,'v','ead54680fe35890028a549ba1a1058d9','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.take_apple_intent(uuid)','postgres',true,'v','7bf7c30f6e1aa8ad574db5ae28dca6de','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('public.app_review_begin_apple_operation(uuid, text, text, bigint)','hoopcheck_app_review_broker',true,'v','2b7ffd4c1abe773130264e9a5bc2a69c','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_bind_session_lease(text)','hoopcheck_app_review_broker',true,'v','48fac0692f164574de9bb7ff0a0f90dc','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_commit_apple_operation(uuid, text, text)','hoopcheck_app_review_broker',true,'v','4e0015d4ae4180c8f40926b9cb447063','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_has_session_lease(text, bigint)','hoopcheck_app_review_broker',true,'s','9b5ca227d6b59b1de38a1e7a4965f67f','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_is_subject()','hoopcheck_app_review_broker',true,'s','dec6448cc8dcb469664472a633bd9c2b','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_resource_authorized(text, uuid, uuid)','hoopcheck_app_review_broker',true,'s','ba8b23978d5d4850cf916b3ad2ee769a','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}')
 ), rels AS (
 SELECT c.oid,c.relname,c.relowner,c.relacl,c.relrowsecurity,c.relkind
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='hoopcheck_app_review_private' AND c.relkind IN ('r','p','v','m','f')
 ), attribute_pins(relname,attnum,attname) AS (VALUES
 ('apple_operations',1,'ticket'),
 ('apple_operations',2,'owner_id'),
 ('apple_operations',3,'generation'),
 ('apple_operations',4,'session_id'),
 ('apple_operations',5,'operation'),
 ('apple_operations',6,'expires_at_ms'),
 ('apple_operations',7,'consumed_at'),
 ('apple_operations',8,'payload_hash'),
 ('enrollments',1,'singleton'),
 ('enrollments',2,'owner_id'),
 ('enrollments',3,'generation'),
 ('enrollments',4,'issuer'),
 ('enrollments',5,'created_at'),
 ('enrollments',6,'expires_at'),
 ('enrollments',7,'revoked_at'),
 ('lease_keys',1,'owner_id'),
 ('lease_keys',2,'generation'),
 ('lease_keys',3,'api_origin'),
 ('lease_keys',4,'signing_key'),
 ('lease_keys',5,'revoked_at'),
 ('resources',1,'owner_id'),
 ('resources',2,'generation'),
 ('resources',3,'kind'),
 ('resources',4,'resource_id'),
 ('resources',5,'resource_owner'),
 ('resources',6,'expires_at'),
 ('resources',7,'revoked_at'),
 ('sessions',1,'owner_id'),
 ('sessions',2,'generation'),
 ('sessions',3,'session_id'),
 ('sessions',4,'bound_at'),
 ('sessions',5,'expires_at'),
 ('sessions',6,'revoked_at'),
 ('settings',1,'singleton'),
 ('settings',2,'enabled'),
 ('subjects',1,'owner_id'),
 ('subjects',2,'designated_at'),
 ('subjects',3,'retired_at')
 ), actual_attributes AS (
 SELECT r.relname,a.attname,a.attacl,row_number() OVER(PARTITION BY r.relname ORDER BY a.attnum) AS position
 FROM rels r JOIN pg_attribute a ON a.attrelid=r.oid WHERE a.attnum>0 AND NOT a.attisdropped
 ), trigger_pins(relname,tgname,enabled,signature,body,definition) AS (VALUES
 ('enrollments','enrollments_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER enrollments_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.enrollments FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('enrollments','enrollments_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER enrollments_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.enrollments FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('lease_keys','lease_key_terminal','O','hoopcheck_app_review_private.lease_key_terminal()','daea85cec5afb9f9977b2e4924a9eab9','CREATE TRIGGER lease_key_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.lease_keys FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.lease_key_terminal()'),
 ('lease_keys','lease_key_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER lease_key_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.lease_keys FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('resources','resources_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER resources_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.resources FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('resources','resources_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER resources_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.resources FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('sessions','sessions_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER sessions_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.sessions FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('sessions','sessions_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER sessions_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.sessions FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('subjects','subjects_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER subjects_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.subjects FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('subjects','subjects_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER subjects_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.subjects FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()')
 ), accessible_definers AS (
 SELECT p.oid,p.proowner,md5(p.prosrc) AS body,p.proacl::text AS acl,p.proconfig::text AS config
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE p.prosecdef
 AND ((has_function_privilege('anon',p.oid,'EXECUTE') AND has_schema_privilege('anon',n.oid,'USAGE'))
 OR (has_function_privilege('authenticated',p.oid,'EXECUTE') AND has_schema_privilege('authenticated',n.oid,'USAGE'))
 OR (has_function_privilege('service_role',p.oid,'EXECUTE') AND has_schema_privilege('service_role',n.oid,'USAGE')))
 AND EXISTS(SELECT FROM rels r WHERE has_table_privilege(p.proowner,r.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR has_any_column_privilege(p.proowner,r.oid,'INSERT,UPDATE'))
 )
 SELECT EXISTS(SELECT FROM pg_roles WHERE rolname='hoopcheck_app_review_broker' AND NOT rolsuper AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolcanlogin AND NOT rolreplication AND NOT rolbypassrls)
 AND (SELECT count(*) FROM pg_auth_members WHERE roleid='hoopcheck_app_review_broker'::regrole)=2
 AND EXISTS(SELECT FROM pg_auth_members WHERE roleid='hoopcheck_app_review_broker'::regrole AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option)
 AND EXISTS(SELECT FROM pg_auth_members WHERE roleid='hoopcheck_app_review_broker'::regrole AND member='postgres'::regrole AND grantor='postgres'::regrole AND NOT admin_option AND NOT inherit_option AND set_option)
 AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member='hoopcheck_app_review_broker'::regrole)
 AND EXISTS(SELECT FROM pg_namespace WHERE nspname='hoopcheck_app_review_private' AND nspowner='postgres'::regrole AND nspacl::text='{postgres=UC/postgres,hoopcheck_app_review_broker=U/postgres}')
 AND (SELECT count(*) FROM rels)=7
 AND (SELECT count(*) FROM rels r WHERE r.relname=ANY(ARRAY['settings','subjects','enrollments','lease_keys','resources','sessions','apple_operations']) AND r.relkind='r' AND r.relowner='hoopcheck_app_review_broker'::regrole AND r.relrowsecurity AND r.relacl::text='{hoopcheck_app_review_broker=arwdDxtm/hoopcheck_app_review_broker}' AND has_table_privilege('postgres',r.oid,'SELECT') AND NOT has_table_privilege('postgres',r.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') AND NOT has_any_column_privilege('postgres',r.oid,'INSERT,UPDATE'))=7
 AND NOT EXISTS(SELECT FROM rels r CROSS JOIN (VALUES ('anon'),('authenticated'),('service_role')) roles(rol) WHERE has_table_privilege(roles.rol,r.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR has_any_column_privilege(roles.rol,r.oid,'INSERT,UPDATE') OR pg_has_role(roles.rol,'hoopcheck_app_review_broker','MEMBER'))
 AND (SELECT count(*) FROM actual_attributes)=38
 AND (SELECT count(*) FROM attribute_pins p JOIN actual_attributes a ON a.relname=p.relname AND a.position=p.attnum AND a.attname=p.attname WHERE a.attacl IS NULL)=38
 AND NOT EXISTS(SELECT FROM rels r JOIN pg_policy p ON p.polrelid=r.oid)
 AND (SELECT count(*) FROM rels r JOIN pg_trigger t ON t.tgrelid=r.oid WHERE NOT t.tgisinternal)=10
 AND (SELECT count(*) FROM trigger_pins p JOIN rels r ON r.relname=p.relname JOIN pg_trigger t ON t.tgrelid=r.oid AND t.tgname=p.tgname JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal AND t.tgenabled::text=p.enabled AND f.oid=to_regprocedure(p.signature) AND md5(f.prosrc)=p.body AND pg_get_triggerdef(t.oid)=p.definition)=10
 AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proowner='hoopcheck_app_review_broker'::regrole OR n.nspname='hoopcheck_app_review_private')=17
 AND (SELECT count(*) FROM pins v JOIN pg_proc p ON p.oid=to_regprocedure(v.sig) WHERE pg_get_userbyid(p.proowner)=v.owner AND p.prosecdef=v.definer AND p.provolatile::text=v.vol AND p.proconfig=ARRAY['search_path=""'] AND md5(p.prosrc)=v.body AND p.proacl::text=v.acl)=17
 -- The only other directly exposed definer owners with potential table-write
 -- privilege are two static Supabase Vault routines. They write only
 -- vault.secrets, with no user trigger. No Vault calls or records.
 AND (SELECT count(*) FROM accessible_definers d WHERE d.proowner<>'hoopcheck_app_review_broker'::regrole)=2
 AND (SELECT count(*) FROM accessible_definers d WHERE d.proowner='supabase_admin'::regrole
 AND ((d.oid=to_regprocedure('vault.create_secret(text,text,text,uuid)') AND d.body='db64516e2717e986a5f997783b5b9c20')
 OR (d.oid=to_regprocedure('vault.update_secret(uuid,text,text,text,uuid)') AND d.body='650d4c4b9939ea49ed73bdb3bfde1d39'))
 AND d.acl='{supabase_admin=X/supabase_admin,postgres=X*/supabase_admin,service_role=X/supabase_admin}' AND d.config='{"search_path=pg_catalog, pg_temp"}')=2
 AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid=to_regclass('vault.secrets') AND NOT tgisinternal)
 AND (SELECT count(*) FROM hoopcheck_app_review_private.settings)=1
 AND EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.subjects)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.enrollments)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.lease_keys)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.resources)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 ) IS TRUE)
 UNION ALL SELECT 'current_test_product_and_worker_holds',
  EXISTS(SELECT FROM hoopcheck_export_private.policy p WHERE singleton AND NOT enabled AND scope_version IS NULL AND download_ttl IS NULL AND max_attempts IS NULL AND retry_delay IS NULL AND request_interval IS NULL AND max_rows IS NULL)
  AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled AND NOT signed_transport_accepted AND NOT client_compatibility_accepted)
  AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
  AND EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND NOT enabled AND accepted_scope IS NULL AND max_objects IS NULL)
  AND EXISTS(SELECT FROM hoopcheck_export_private.media_policy WHERE singleton AND NOT enabled AND max_objects IS NULL AND max_file_bytes IS NULL)
  AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy WHERE singleton AND NOT enabled)
  AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy WHERE singleton AND NOT enabled)
  AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=0)
  AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
  AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items)
  AND hoopcheck_notification_retry_private.other_holds() IS TRUE AND hoopcheck_notification_retry_private.policy_pins_ok(false) IS TRUE
  AND hoopcheck_notification_retry_private.core_ok() IS TRUE AND hoopcheck_notification_retry_private.retirement_graph_ok() IS TRUE
  AND EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
)
SELECT count(*)=8 AND bool_and(ok IS TRUE) FROM checks) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Exact V9 preflight held'; END IF; END $preflight$;
-- EXACT BODY: supabase/candidates/hoopfeed_comment_attachment_v9_qualification_provenance_review_only.sql
-- Review only: no grants, no readiness change, no scheduler, no product routes.
-- Candidate is intentionally terminal ROLLBACK. Exact Test installer/review is separate.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
CREATE SCHEMA hoopcheck_v9_qualification_private;
REVOKE ALL ON SCHEMA hoopcheck_v9_qualification_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_v9_qualification_private.permits(
 id uuid PRIMARY KEY, project_ref text NOT NULL CHECK(project_ref='oibsppyngtbfaitlxlvl'),
 run_id text NOT NULL UNIQUE CHECK(run_id ~ '^[0-9]+$'),
 revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{40}$'),
 owner_id uuid NOT NULL UNIQUE, session_id uuid NOT NULL UNIQUE, post_id uuid NOT NULL UNIQUE,
 request_id uuid NOT NULL UNIQUE, job_id uuid NOT NULL UNIQUE,
 source_sha text NOT NULL CHECK(source_sha ~ '^[0-9a-f]{64}$'),
 text_sha text NOT NULL CHECK(text_sha ~ '^[0-9a-f]{64}$'),
 submission_sha text NOT NULL CHECK(submission_sha ~ '^[0-9a-f]{64}$'),
 issued_at timestamptz NOT NULL DEFAULT statement_timestamp(), expires_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'prepared' CHECK(state IN('prepared','reviewing','provider-reviewed','held','sealed')),
 canonical_sha text CHECK(canonical_sha ~ '^[0-9a-f]{64}$'),
 media_bytes int CHECK(media_bytes BETWEEN 1 AND 65536),
 text_request_sha text CHECK(text_request_sha ~ '^[0-9a-f]{64}$'),
 text_id_sha text UNIQUE CHECK(text_id_sha ~ '^[0-9a-f]{64}$'),
 text_response_sha text CHECK(text_response_sha ~ '^[0-9a-f]{64}$'),
 text_model text CHECK(text_model ~ '^omni-moderation-(latest|[0-9]{4}-[0-9]{2}-[0-9]{2})$'),
 image_request_sha text CHECK(image_request_sha ~ '^[0-9a-f]{64}$'),
 image_id_sha text UNIQUE CHECK(image_id_sha ~ '^[0-9a-f]{64}$'),
 image_response_sha text CHECK(image_response_sha ~ '^[0-9a-f]{64}$'),
 image_model text CHECK(image_model ~ '^omni-moderation-(latest|[0-9]{4}-[0-9]{2}-[0-9]{2})$'),
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes'),
 CHECK(text_id_sha IS NULL OR image_id_sha IS NULL OR text_id_sha<>image_id_sha),
 CHECK(state<>'provider-reviewed' OR num_nonnulls(canonical_sha,media_bytes,text_request_sha,text_id_sha,text_response_sha,text_model,image_request_sha,image_id_sha,image_response_sha,image_model)=10)
);
CREATE UNIQUE INDEX v9_qualification_one_live ON hoopcheck_v9_qualification_private.permits ((true)) WHERE state IN ('prepared','reviewing','provider-reviewed');
ALTER TABLE hoopcheck_v9_qualification_private.permits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_v9_qualification_private.permits FROM PUBLIC,anon,authenticated,service_role;

-- Private hard fence: no ambient global or caller-set GUC is an authorization.
-- The install must be independently project-pinned; project_ref is ledger
-- binding, not a database-origin attestation.
-- Exact Test-only history and gate fence following signed DM2 qualification.
-- This does not claim current V5 notification rows received genuine signed
-- export. It preserves existing successful prior V5 evidence and prevents
-- reviving either old DM2 permit. Do not call retry.history_unchanged() during
-- the intended V9 job: its other_holds() refuses all active export jobs.
-- SOURCE REVIEW ONLY. No managed-role impersonation or grants. This checks
-- ordinary application no-effect, not a malicious/parallel privileged operator.
-- Exclusive Test operator lane is mandatory from dormant install through release.
-- ACCESS SHARE is solely relation-DDL stability, NOT a DML exclusion claim.
CREATE FUNCTION hoopcheck_v9_qualification_private.app_review_broker_no_effect()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF current_user<>'postgres' THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_app_review_private.settings,hoopcheck_app_review_private.subjects,hoopcheck_app_review_private.enrollments,hoopcheck_app_review_private.lease_keys,hoopcheck_app_review_private.resources,hoopcheck_app_review_private.sessions,hoopcheck_app_review_private.apple_operations IN ACCESS SHARE MODE NOWAIT;
 RETURN (
 WITH pins(sig,owner,definer,vol,body,acl) AS (VALUES
 ('hoopcheck_app_review_private.apple_lock_auth_caller()','postgres',true,'v','6aaebe8a83295ce0c801762b287bfeea','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.apple_lock_business_caller()','postgres',true,'v','a02a12c045e8c75e73a93219192434fb','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.apple_operation_key(text, bigint)','hoopcheck_app_review_broker',true,'v','5a6348499d4593edde1e80b397d24380','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.caller_active_non_staff_mfa()','postgres',true,'s','539eced0b57dc65161a1a1e76c2432e8','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.caller_claims()','postgres',true,'s','ca4e41c5c3b6b44df584c7e1c371fe80','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.caller_uid()','postgres',true,'s','0fd7e44fab4fb8930faa78f5b2224802','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.current_generation()','hoopcheck_app_review_broker',true,'s','5a9998fec673291001796dd5542340cf','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.lease_key_terminal()','hoopcheck_app_review_broker',false,'v','daea85cec5afb9f9977b2e4924a9eab9','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.record_apple_membership(uuid, text, text, jsonb, jsonb)','postgres',true,'v','8f77b12d3881475edf55790bd3a50ff6','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.registry_terminal()','hoopcheck_app_review_broker',false,'v','ead54680fe35890028a549ba1a1058d9','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.take_apple_intent(uuid)','postgres',true,'v','7bf7c30f6e1aa8ad574db5ae28dca6de','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('public.app_review_begin_apple_operation(uuid, text, text, bigint)','hoopcheck_app_review_broker',true,'v','2b7ffd4c1abe773130264e9a5bc2a69c','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_bind_session_lease(text)','hoopcheck_app_review_broker',true,'v','48fac0692f164574de9bb7ff0a0f90dc','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_commit_apple_operation(uuid, text, text)','hoopcheck_app_review_broker',true,'v','4e0015d4ae4180c8f40926b9cb447063','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_has_session_lease(text, bigint)','hoopcheck_app_review_broker',true,'s','9b5ca227d6b59b1de38a1e7a4965f67f','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_is_subject()','hoopcheck_app_review_broker',true,'s','dec6448cc8dcb469664472a633bd9c2b','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_resource_authorized(text, uuid, uuid)','hoopcheck_app_review_broker',true,'s','ba8b23978d5d4850cf916b3ad2ee769a','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}')
 ), rels AS (
 SELECT c.oid,c.relname,c.relowner,c.relacl,c.relrowsecurity,c.relkind
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='hoopcheck_app_review_private' AND c.relkind IN ('r','p','v','m','f')
 ), attribute_pins(relname,attnum,attname) AS (VALUES
 ('apple_operations',1,'ticket'),
 ('apple_operations',2,'owner_id'),
 ('apple_operations',3,'generation'),
 ('apple_operations',4,'session_id'),
 ('apple_operations',5,'operation'),
 ('apple_operations',6,'expires_at_ms'),
 ('apple_operations',7,'consumed_at'),
 ('apple_operations',8,'payload_hash'),
 ('enrollments',1,'singleton'),
 ('enrollments',2,'owner_id'),
 ('enrollments',3,'generation'),
 ('enrollments',4,'issuer'),
 ('enrollments',5,'created_at'),
 ('enrollments',6,'expires_at'),
 ('enrollments',7,'revoked_at'),
 ('lease_keys',1,'owner_id'),
 ('lease_keys',2,'generation'),
 ('lease_keys',3,'api_origin'),
 ('lease_keys',4,'signing_key'),
 ('lease_keys',5,'revoked_at'),
 ('resources',1,'owner_id'),
 ('resources',2,'generation'),
 ('resources',3,'kind'),
 ('resources',4,'resource_id'),
 ('resources',5,'resource_owner'),
 ('resources',6,'expires_at'),
 ('resources',7,'revoked_at'),
 ('sessions',1,'owner_id'),
 ('sessions',2,'generation'),
 ('sessions',3,'session_id'),
 ('sessions',4,'bound_at'),
 ('sessions',5,'expires_at'),
 ('sessions',6,'revoked_at'),
 ('settings',1,'singleton'),
 ('settings',2,'enabled'),
 ('subjects',1,'owner_id'),
 ('subjects',2,'designated_at'),
 ('subjects',3,'retired_at')
 ), actual_attributes AS (
 SELECT r.relname,a.attname,a.attacl,row_number() OVER(PARTITION BY r.relname ORDER BY a.attnum) AS position
 FROM rels r JOIN pg_attribute a ON a.attrelid=r.oid WHERE a.attnum>0 AND NOT a.attisdropped
 ), trigger_pins(relname,tgname,enabled,signature,body,definition) AS (VALUES
 ('enrollments','enrollments_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER enrollments_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.enrollments FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('enrollments','enrollments_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER enrollments_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.enrollments FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('lease_keys','lease_key_terminal','O','hoopcheck_app_review_private.lease_key_terminal()','daea85cec5afb9f9977b2e4924a9eab9','CREATE TRIGGER lease_key_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.lease_keys FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.lease_key_terminal()'),
 ('lease_keys','lease_key_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER lease_key_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.lease_keys FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('resources','resources_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER resources_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.resources FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('resources','resources_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER resources_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.resources FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('sessions','sessions_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER sessions_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.sessions FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('sessions','sessions_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER sessions_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.sessions FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('subjects','subjects_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER subjects_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.subjects FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('subjects','subjects_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER subjects_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.subjects FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()')
 ), accessible_definers AS (
 SELECT p.oid,p.proowner,md5(p.prosrc) AS body,p.proacl::text AS acl,p.proconfig::text AS config
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE p.prosecdef
 AND ((has_function_privilege('anon',p.oid,'EXECUTE') AND has_schema_privilege('anon',n.oid,'USAGE'))
 OR (has_function_privilege('authenticated',p.oid,'EXECUTE') AND has_schema_privilege('authenticated',n.oid,'USAGE'))
 OR (has_function_privilege('service_role',p.oid,'EXECUTE') AND has_schema_privilege('service_role',n.oid,'USAGE')))
 AND EXISTS(SELECT FROM rels r WHERE has_table_privilege(p.proowner,r.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR has_any_column_privilege(p.proowner,r.oid,'INSERT,UPDATE'))
 )
 SELECT EXISTS(SELECT FROM pg_roles WHERE rolname='hoopcheck_app_review_broker' AND NOT rolsuper AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolcanlogin AND NOT rolreplication AND NOT rolbypassrls)
 AND (SELECT count(*) FROM pg_auth_members WHERE roleid='hoopcheck_app_review_broker'::regrole)=2
 AND EXISTS(SELECT FROM pg_auth_members WHERE roleid='hoopcheck_app_review_broker'::regrole AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option)
 AND EXISTS(SELECT FROM pg_auth_members WHERE roleid='hoopcheck_app_review_broker'::regrole AND member='postgres'::regrole AND grantor='postgres'::regrole AND NOT admin_option AND NOT inherit_option AND set_option)
 AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member='hoopcheck_app_review_broker'::regrole)
 AND EXISTS(SELECT FROM pg_namespace WHERE nspname='hoopcheck_app_review_private' AND nspowner='postgres'::regrole AND nspacl::text='{postgres=UC/postgres,hoopcheck_app_review_broker=U/postgres}')
 AND (SELECT count(*) FROM rels)=7
 AND (SELECT count(*) FROM rels r WHERE r.relname=ANY(ARRAY['settings','subjects','enrollments','lease_keys','resources','sessions','apple_operations']) AND r.relkind='r' AND r.relowner='hoopcheck_app_review_broker'::regrole AND r.relrowsecurity AND r.relacl::text='{hoopcheck_app_review_broker=arwdDxtm/hoopcheck_app_review_broker}' AND has_table_privilege('postgres',r.oid,'SELECT') AND NOT has_table_privilege('postgres',r.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') AND NOT has_any_column_privilege('postgres',r.oid,'INSERT,UPDATE'))=7
 AND NOT EXISTS(SELECT FROM rels r CROSS JOIN (VALUES ('anon'),('authenticated'),('service_role')) roles(rol) WHERE has_table_privilege(roles.rol,r.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR has_any_column_privilege(roles.rol,r.oid,'INSERT,UPDATE') OR pg_has_role(roles.rol,'hoopcheck_app_review_broker','MEMBER'))
 AND (SELECT count(*) FROM actual_attributes)=38
 AND (SELECT count(*) FROM attribute_pins p JOIN actual_attributes a ON a.relname=p.relname AND a.position=p.attnum AND a.attname=p.attname WHERE a.attacl IS NULL)=38
 AND NOT EXISTS(SELECT FROM rels r JOIN pg_policy p ON p.polrelid=r.oid)
 AND (SELECT count(*) FROM rels r JOIN pg_trigger t ON t.tgrelid=r.oid WHERE NOT t.tgisinternal)=10
 AND (SELECT count(*) FROM trigger_pins p JOIN rels r ON r.relname=p.relname JOIN pg_trigger t ON t.tgrelid=r.oid AND t.tgname=p.tgname JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal AND t.tgenabled::text=p.enabled AND f.oid=to_regprocedure(p.signature) AND md5(f.prosrc)=p.body AND pg_get_triggerdef(t.oid)=p.definition)=10
 AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proowner='hoopcheck_app_review_broker'::regrole OR n.nspname='hoopcheck_app_review_private')=17
 AND (SELECT count(*) FROM pins v JOIN pg_proc p ON p.oid=to_regprocedure(v.sig) WHERE pg_get_userbyid(p.proowner)=v.owner AND p.prosecdef=v.definer AND p.provolatile::text=v.vol AND p.proconfig=ARRAY['search_path=""'] AND md5(p.prosrc)=v.body AND p.proacl::text=v.acl)=17
 -- The only other directly exposed definer owners with potential table-write
 -- privilege are two static Supabase Vault routines. They write only
 -- vault.secrets, with no user trigger. No Vault calls or records.
 AND (SELECT count(*) FROM accessible_definers d WHERE d.proowner<>'hoopcheck_app_review_broker'::regrole)=2
 AND (SELECT count(*) FROM accessible_definers d WHERE d.proowner='supabase_admin'::regrole
 AND ((d.oid=to_regprocedure('vault.create_secret(text,text,text,uuid)') AND d.body='db64516e2717e986a5f997783b5b9c20')
 OR (d.oid=to_regprocedure('vault.update_secret(uuid,text,text,text,uuid)') AND d.body='650d4c4b9939ea49ed73bdb3bfde1d39'))
 AND d.acl='{supabase_admin=X/supabase_admin,postgres=X*/supabase_admin,service_role=X/supabase_admin}' AND d.config='{"search_path=pg_catalog, pg_temp"}')=2
 AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid=to_regclass('vault.secrets') AND NOT tgisinternal)
 AND (SELECT count(*) FROM hoopcheck_app_review_private.settings)=1
 AND EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.subjects)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.enrollments)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.lease_keys)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.resources)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 ) IS TRUE;
EXCEPTION WHEN lock_not_available OR insufficient_privilege OR undefined_table OR undefined_function OR undefined_object THEN RETURN false;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.app_review_broker_no_effect() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_v9_qualification_private.notification_history_held()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
BEGIN
 LOCK TABLE hoopcheck_export_private.v5_qualification_permit,hoopcheck_export_private.events,hoopcheck_export_private.records,hoopcheck_notification_qualification_private.permit,hoopcheck_notification_qualification_private.actor,hoopcheck_notification_qualification_private.physical_proof,hoopcheck_notification_qualification_private.recovery_approval,hoopcheck_notification_retry_private.history_pin,hoopcheck_notification_retry_private.permit,hoopcheck_notification_retry_private.actor,hoopcheck_notification_retry_private.physical_proof,public.notifications,hoop_dm_private.notice_config,hoopcheck_push_private.dm2_config,hoopcheck_push_private.group_config,hoopcheck_private_group.notification_config,hoopcheck_follow_alert_private.config,hoopfeed_check_alert_private.config,hoopfeed_text_receipt_private.policy,hoopfeed_comment_alert_private.config IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_notification_web_compat_private.history_pin,hoopcheck_notification_web_compat_private.permit,hoopcheck_notification_web_compat_private.actor,hoopcheck_notification_web_compat_private.physical_proof,auth.users,auth.sessions,auth.refresh_tokens,auth.mfa_factors,public.profiles,public.admin_roles,public.player_contact_requests,public.player_contact_messages,public.user_blocks,public.hoop_dm_signals,hoop_dm_private.conversations,hoop_dm_private.messages,hoop_dm_private.message_attachments,hoop_dm_private.message_checks,hoop_dm_private.message_hidden,hoopcheck_push_private.deliveries,hoopcheck_deletion_private.frozen_accounts IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_qualification_private.app_review_broker_no_effect() IS DISTINCT FROM true THEN RETURN false; END IF;
 RETURN (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY p.permit_id)::text) FROM hoopcheck_export_private.v5_qualification_permit p)='5fd8633976d0acd9f12894458464d61e'
 AND (SELECT md5(to_jsonb(j)::text) FROM hoopcheck_export_private.jobs j WHERE j.id='e7779833-cb1a-4605-afac-a1df76991eca')='b6cd2fdc682c0628475b138d992b5fa0'
 AND (SELECT md5(jsonb_agg(to_jsonb(e) ORDER BY e.id)::text) FROM hoopcheck_export_private.events e WHERE e.job_id='e7779833-cb1a-4605-afac-a1df76991eca')='422ffc22c618a96e4f93b39cf3415c7a'
 AND NOT EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id='e7779833-cb1a-4605-afac-a1df76991eca')
 AND EXISTS(SELECT FROM hoopcheck_notification_retry_private.history_pin h WHERE singleton
    AND h.permit_md5='234688114eacda509a7159b667c39cd7'
    AND h.actor_md5='2cac2eab17468911ad46370e75f1bf6c'
    AND h.recovery_md5='1fd863a5af82abaab9160790c6e46bd9'
    AND h.permit_md5=(SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_qualification_private.permit p WHERE singleton)
    AND h.actor_md5=(SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_qualification_private.actor a)
    AND h.recovery_md5=(SELECT md5(to_jsonb(r)::text) FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton))
 AND EXISTS(SELECT FROM hoopcheck_notification_qualification_private.permit WHERE singleton AND permit_id='bd6fdac8-81dd-4055-925b-dfe9acc20568'
   AND github_run=52234814218 AND revision='956dfb5825fdbb1648165c65b9bf008ec38fd58f' AND state='sealed' AND NOT proof_complete AND NOT scope_installed AND conversation_id IS NULL)
 AND (SELECT md5(coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.message_id),'[]'::jsonb)::text) FROM hoopcheck_notification_qualification_private.physical_proof q)='d751713988987e9331980363e24189ce'
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_qualification_private.physical_proof)
 AND (SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_retry_private.permit p WHERE singleton)='44c9c1db231a284530a0f2e42ca21ea0'
 AND (SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_retry_private.actor a)='23505303a0bc37b91d3031313340350d'
 AND (SELECT md5(jsonb_agg(to_jsonb(q) ORDER BY q.message_id)::text) FROM hoopcheck_notification_retry_private.physical_proof q)='9c9e15bad25fb3b8117ca80989a5cfb5'
 AND (SELECT count(*) FROM hoopcheck_notification_qualification_private.actor WHERE owner_id IS NULL AND session_id IS NULL)=3
 AND EXISTS(SELECT FROM hoopcheck_notification_qualification_private.recovery_approval r JOIN auth.users u ON u.id=r.owner_id
   WHERE r.singleton AND r.github_run=52238010582 AND r.revision='b23816139e4942a0f812c38f35378bcd089c433d' AND r.claimed_at IS NOT NULL
   AND md5(u.id::text)='1a12c0496738a5dd1ac71a0bcfdd7920'
   AND u.raw_app_meta_data->>'hc_notification_fixture_permit'='bd6fdac8-81dd-4055-925b-dfe9acc20568'
   AND u.raw_app_meta_data->>'hc_notification_fixture_slot'='A' AND u.banned_until>clock_timestamp()
   AND NOT EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=u.id)
   AND NOT EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id::text=u.id::text)
   AND NOT EXISTS(SELECT FROM public.profiles pr WHERE pr.id=u.id)
   AND NOT EXISTS(SELECT FROM auth.mfa_factors f WHERE f.user_id=u.id))
 AND EXISTS(SELECT FROM hoopcheck_notification_retry_private.permit p WHERE singleton AND permit_id='5e1e6751-10fd-4a75-aad2-2301e322be85'
   AND github_run=52241359460 AND revision='b3cc1a517bb5edc596381429f78528fabebf2554'
   AND expires_at='2026-12-28T06:53:37.356Z'::timestamptz AND state='sealed' AND proof_complete AND NOT scope_installed AND conversation_id IS NOT NULL
   AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id=p.conversation_id)
   AND NOT EXISTS(SELECT FROM hoop_dm_private.messages m WHERE m.id=ANY(p.message_ids))
   AND NOT EXISTS(SELECT FROM hoopcheck_notification_retry_private.physical_proof q WHERE NOT q.message_id=ANY(p.message_ids)
      OR q.source_present IS DISTINCT FROM (q.message_id<>p.message_ids[5]) OR q.notice_present IS DISTINCT FROM (q.message_id IN(p.message_ids[1],p.message_ids[2],p.message_ids[4]))))
 AND (SELECT count(*) FROM hoopcheck_notification_retry_private.physical_proof)=5
 AND (SELECT count(*) FROM hoopcheck_notification_retry_private.actor)=3
 AND (SELECT count(*) FROM auth.users u JOIN hoopcheck_notification_retry_private.actor a ON u.id=a.owner_id
   JOIN public.profiles pr ON pr.id=u.id WHERE u.email=a.expected_email AND u.banned_until>clock_timestamp()
   AND u.raw_app_meta_data->>'hc_notification_fixture_permit'='5e1e6751-10fd-4a75-aad2-2301e322be85'
   AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot AND pr.profile_visibility='private'
   AND NOT EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=u.id)
   AND NOT EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id::text=u.id::text)
   AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE u.id IN(c.participant_a_id,c.participant_b_id,c.started_by))
   AND NOT EXISTS(SELECT FROM hoop_dm_private.messages m WHERE m.sender_id=u.id)
   AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE u.id IN(b.blocker_id,b.blocked_id)))=3
 AND (WITH a AS (
 SELECT 'old_retry' AS lane,a.slot,a.owner_id,a.expected_email,'5e1e6751-10fd-4a75-aad2-2301e322be85' AS permit FROM hoopcheck_notification_retry_private.actor a
 UNION ALL SELECT 'web',a.slot,a.owner_id,a.expected_email,'de76d7dc-3599-4981-892a-27942a94058a' FROM hoopcheck_notification_web_compat_private.actor a
 UNION ALL SELECT 'old_failed','A',r.owner_id,'hc-notification-bd6fdac8-81dd-4055-925b-dfe9acc20568-a@example.invalid','bd6fdac8-81dd-4055-925b-dfe9acc20568' FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton),
 u AS(SELECT a.*,u.id AS actual,u.email=a.expected_email AS email_match,u.raw_app_meta_data->>'hc_notification_fixture_permit'=a.permit AS permit_match,u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot AS slot_match,u.banned_until,u.email_confirmed_at IS NOT NULL AS confirmed,u.role,u.is_anonymous FROM a LEFT JOIN auth.users u ON u.id=a.owner_id),
 pr AS(SELECT a.lane,a.slot,p.id,p.profile_visibility,p.account_type,p.is_adult,p.moderation_status FROM a JOIN public.profiles p ON p.id=a.owner_id),
 mf AS(SELECT a.lane,a.slot,f.id,f.factor_type::text,f.status::text FROM a JOIN auth.mfa_factors f ON f.user_id=a.owner_id),
 expected(lane,n,profiles,mfa,actor_sha,profile_sha,mfa_sha) AS (VALUES
 ('old_failed',1,0,0,'ab1bbd4c969f0bb9df953c1368daf60b','d751713988987e9331980363e24189ce','d751713988987e9331980363e24189ce'),
 ('old_retry',3,3,3,'fd297c3f59e43ca91e95c82fa8283bb6','f973dd775a225c8d344b54f5d824513c','cf2256cf20a8c10b2e7a192d7994d473'),
 ('web',3,3,3,'b0cc35674c7ef6faa8680aa0c08abbf8','a914674e60e8a5ece7674af76d1e6fc5','90e22053e56133720ebde31a949fe965')),
 actual AS (
 SELECT u.lane,count(*) AS n,count(*) FILTER(WHERE actual IS NOT NULL AND email_match AND permit_match AND slot_match AND banned_until>clock_timestamp() AND confirmed AND role='authenticated' AND NOT is_anonymous) AS exact_banned,
 (SELECT count(*) FROM pr WHERE pr.lane=u.lane AND profile_visibility='private' AND account_type='player' AND is_adult AND moderation_status='normal') AS profiles,
 (SELECT count(*) FROM mf WHERE mf.lane=u.lane AND factor_type='totp' AND status='verified') AS mfa,
 md5(jsonb_agg(jsonb_build_array(slot,actual,email_match,permit_match,slot_match,banned_until,confirmed,role,is_anonymous) ORDER BY slot)::text) AS actor_sha,
 (SELECT md5(coalesce(jsonb_agg(jsonb_build_array(slot,id,profile_visibility,account_type,is_adult,moderation_status) ORDER BY slot),'[]'::jsonb)::text) FROM pr WHERE pr.lane=u.lane) AS profile_sha,
 (SELECT md5(coalesce(jsonb_agg(jsonb_build_array(slot,id,factor_type,status) ORDER BY slot,id),'[]'::jsonb)::text) FROM mf WHERE mf.lane=u.lane) AS mfa_sha
 FROM u GROUP BY u.lane),
 ids AS (SELECT permit_id,conversation_id,message_ids FROM hoopcheck_notification_retry_private.permit UNION ALL SELECT permit_id,conversation_id,message_ids FROM hoopcheck_notification_web_compat_private.permit UNION ALL SELECT permit_id,conversation_id,message_ids FROM hoopcheck_notification_qualification_private.permit),
 pins(sig,body,definer,vol,config) AS (VALUES
 ('hoopcheck_notification_web_compat_private.block_guard()','a2dc6ee2e3e35d691545c50bb6970783',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.conversation_guard()','aeaf9abb4b421bcb22d102e0e9c66bcb',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.core_ok()','ac59ef908572035dccdd0f81ef9e0849',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.fences_ok()','b8a531e487ed26f8681e4e79491a84ca',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.history_preimage_ok()','933bb1955cba2864c4036803fa1334e0',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.history_unchanged()','aa3a8273a05ed3b52aed9b9132edcc4b',false,'s',ARRAY['search_path=""','TimeZone=UTC']),
 ('hoopcheck_notification_web_compat_private.legacy_contact_guard()','3380cac4570570615a7c4419bbcb4197',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.marker_scope_ok(uuid)','b67e65e7c418def92db34cd13c68853a',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.message_guard()','f912ae940ec0066b73ef562c01b985f9',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.notice_guard()','bf1fc021e0464f73d287ed4b26d211fa',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.only_historical_marker()','2f46736df4ce27e92e9c78be061d845b',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.other_holds()','19ab65207d7fa541a3e1b294fda98fbd',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.policy_digest(text)','cc9ecb624de44f038367ed4fdd8c3bea',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.policy_pins_ok(boolean)','8f8c7d5d8756d7078dcf167c1dccffa7',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.retirement_graph_ok()','5619b96cee055e7437a6a641c64bd8ba',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.signed_slot(text)','1d9aa8a371ec3ff589500348b5ae2a7b',true,'s',ARRAY['search_path=""']),
 ('public.notification_dm2_web_compat_once(uuid, bigint, text, text, jsonb)','038c49c2a743a3bbde2430e84f1cd649',true,'v',ARRAY['search_path=""'])
 )
 SELECT (SELECT count(*) FROM actual x JOIN expected e ON x.lane=e.lane AND x.n=e.n AND x.exact_banned=e.n AND x.profiles=e.profiles AND x.mfa=e.mfa AND x.actor_sha=e.actor_sha AND x.profile_sha=e.profile_sha AND x.mfa_sha=e.mfa_sha)=3
 AND (SELECT count(*) FROM a)=7 AND (SELECT count(DISTINCT owner_id) FROM a)=7
 AND (SELECT count(*) FROM auth.users z WHERE z.raw_app_meta_data?'hc_notification_fixture_permit' OR z.raw_app_meta_data?'hc_notification_fixture_slot')=7
 AND hoopcheck_notification_web_compat_private.marker_scope_ok('de76d7dc-3599-4981-892a-27942a94058a') IS TRUE
 AND NOT EXISTS(SELECT FROM auth.sessions s JOIN a ON a.owner_id=s.user_id)
 AND NOT EXISTS(SELECT FROM auth.refresh_tokens t JOIN a ON a.owner_id::text=t.user_id::text)
 AND EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.permit p WHERE singleton AND p.permit_id='de76d7dc-3599-4981-892a-27942a94058a'
  AND p.github_run=52254966888 AND p.revision='1cb9ac10155dfdf4ff9e159faadb8887a54ea7dc' AND p.expires_at='2026-12-28T08:29:41.363Z'::timestamptz
  AND p.state='sealed' AND p.proof_complete AND p.browser_passed AND NOT p.recovery_claimed AND NOT p.scope_installed AND p.conversation_id IS NOT NULL AND cardinality(p.message_ids)=1
  AND md5(to_jsonb(p)::text)='adff83ec400d3e6479cc5dfeb12d4793'
  AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.physical_proof q WHERE q.message_id=p.message_ids[1] AND q.source_present AND q.notice_present)=1)
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.permit)=1
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.actor)=3
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.physical_proof)=1
 AND (SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_web_compat_private.actor a)='df8c97a9bd1d560c4f9fc6dc6c76057d'
 AND (SELECT md5(jsonb_agg(to_jsonb(q) ORDER BY q.message_id)::text) FROM hoopcheck_notification_web_compat_private.physical_proof q)='6d163e823c8e13120f19bc424d3e6eff'
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.history_pin)=1
 AND EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.history_pin h WHERE singleton AND md5(to_jsonb(h)::text)='f5dc0c13c88174f951b04e5b97d23fbe'
  AND h.permit_md5=(SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_qualification_private.permit p WHERE singleton)
  AND h.actor_md5=(SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_qualification_private.actor a)
  AND h.recovery_md5=(SELECT md5(to_jsonb(r)::text) FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton)
  AND h.signed_permit_md5=(SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_retry_private.permit p WHERE singleton)
  AND h.signed_actor_md5=(SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_retry_private.actor a)
  AND h.signed_proof_md5=(SELECT md5(jsonb_agg(to_jsonb(q) ORDER BY q.message_id)::text) FROM hoopcheck_notification_retry_private.physical_proof q)
  AND h.signed_history_pin_md5=(SELECT md5(to_jsonb(hp)::text) FROM hoopcheck_notification_retry_private.history_pin hp WHERE singleton))
 AND to_regclass('hoopcheck_notification_web_compat_private.recovery_approval') IS NULL
 AND to_regprocedure('public.notification_dm2_web_compat_recovery_authorize(bigint,text,text)') IS NULL
 AND EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='hoopcheck_notification_web_compat_private' AND n.nspowner='postgres'::regrole AND n.nspacl::text='{postgres=UC/postgres}')
 AND (SELECT count(*) FROM pg_class c WHERE c.relnamespace=to_regnamespace('hoopcheck_notification_web_compat_private') AND c.relkind IN('r','p','v','m','f'))=4
 AND (SELECT count(*) FROM pg_class c WHERE c.relnamespace=to_regnamespace('hoopcheck_notification_web_compat_private') AND c.relkind='r' AND c.relname IN('history_pin','permit','actor','physical_proof') AND c.relowner='postgres'::regrole AND c.relrowsecurity AND c.relacl::text='{postgres=arwdDxtm/postgres}'
  AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)
  AND NOT EXISTS(SELECT FROM pg_policy p WHERE p.polrelid=c.oid) AND NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal))=4
 AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_notification_web_compat_private' OR (n.nspname='public' AND p.proname LIKE 'notification_dm2_web_compat_%'))=17
 AND (SELECT count(*) FROM pins v JOIN pg_proc f ON f.oid=to_regprocedure(v.sig) WHERE md5(f.prosrc)=v.body AND f.proowner='postgres'::regrole AND f.prosecdef=v.definer AND f.provolatile::text=v.vol AND f.proconfig=v.config AND f.proacl::text='{postgres=X/postgres}' AND NOT has_function_privilege('anon',f.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',f.oid,'EXECUTE') AND NOT has_function_privilege('service_role',f.oid,'EXECUTE'))=17
 AND NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal AND (t.tgname LIKE 'aa_notification_fixture_%' OR f.pronamespace=to_regnamespace('hoopcheck_notification_web_compat_private')))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id IN(SELECT conversation_id FROM ids) OR EXISTS(SELECT FROM a WHERE a.owner_id IN(c.participant_a_id,c.participant_b_id,c.started_by)))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.messages m WHERE EXISTS(SELECT FROM ids i WHERE m.id=ANY(i.message_ids)) OR m.sender_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.notifications n WHERE EXISTS(SELECT FROM ids i WHERE n.id=ANY(i.message_ids)) OR n.user_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE EXISTS(SELECT FROM a WHERE a.owner_id IN(b.blocker_id,b.blocked_id)))
 AND NOT EXISTS(SELECT FROM public.player_contact_requests c WHERE EXISTS(SELECT FROM a WHERE a.owner_id IN(c.requester_id,c.player_id)))
 AND NOT EXISTS(SELECT FROM public.player_contact_messages m WHERE m.sender_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.hoop_dm_signals h WHERE h.member_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.admin_roles d WHERE d.user_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts d WHERE d.owner_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_attachments t WHERE EXISTS(SELECT FROM ids i WHERE t.message_id=ANY(i.message_ids) OR t.conversation_id=i.conversation_id))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_checks t WHERE EXISTS(SELECT FROM ids i WHERE t.message_id=ANY(i.message_ids)))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_hidden t WHERE EXISTS(SELECT FROM ids i WHERE t.message_id=ANY(i.message_ids)))
 AND NOT EXISTS(SELECT FROM hoopcheck_push_private.deliveries d WHERE EXISTS(SELECT FROM ids i WHERE d.notice_id=ANY(i.message_ids)))
 AND hoopcheck_notification_web_compat_private.policy_pins_ok(false) IS TRUE
 AND hoopcheck_notification_web_compat_private.core_ok() IS TRUE
 AND hoopcheck_notification_web_compat_private.retirement_graph_ok() IS TRUE
 ) IS TRUE
 AND NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal
   AND f.pronamespace IN(to_regnamespace('hoopcheck_notification_qualification_private'),to_regnamespace('hoopcheck_notification_retry_private')))
 AND (SELECT count(*) FROM (VALUES
 ('public.notification_dm2_qualification_once(uuid,bigint,text,text,jsonb)','ba9adb2786ea7914c33d8809b8cd19f4'),
 ('public.notification_dm2_recovery_authorize(bigint,text,text)','2d00fba632b2905af10416c80a902e2f'),
 ('public.notification_dm2_qualification_retry_once(uuid,bigint,text,text,jsonb)','d0530e6590eec1cd035ff69151b76ca5')
 ) v(sig,body) JOIN pg_proc f ON f.oid=to_regprocedure(v.sig)
 WHERE md5(f.prosrc)=v.body AND f.proowner='postgres'::regrole AND f.prosecdef AND f.proconfig=ARRAY['search_path=""']
 AND f.proacl::text='{postgres=X/postgres}')=3
 AND hoopcheck_notification_retry_private.policy_pins_ok(false) IS TRUE
 AND hoopcheck_notification_retry_private.core_ok() IS TRUE
 AND hoopcheck_notification_retry_private.retirement_graph_ok() IS TRUE
 AND NOT EXISTS(SELECT FROM public.notifications)
 AND EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_follow_alert_private.config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND NOT comment_enabled AND NOT reply_enabled)
 AND EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 AND NOT EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%push%' OR jobname ILIKE '%story%'));
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.notification_history_held() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_v9_qualification_private.exact_live(p hoopcheck_v9_qualification_private.permits)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision) THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.inline_comment_items,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RETURN false; END IF;
 RETURN p.project_ref='oibsppyngtbfaitlxlvl' AND p.expires_at>statement_timestamp()
    AND hoopcheck_comment_attachment_private.live(p.owner_id,p.session_id)
    AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p.owner_id AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS FALSE AND u.email='export-v9-'||p.id::text||'@example.invalid')
    AND EXISTS(SELECT FROM public.feed_posts f WHERE f.id=p.post_id AND f.author_id=p.owner_id AND f.post_kind='discussion' AND f.status='approved' AND f.expires_at IS NULL)
    AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy q WHERE q.singleton AND NOT q.enabled)
    AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits q WHERE q.singleton AND NOT q.accepted AND q.used_bytes=0)
    AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy q WHERE q.singleton AND NOT q.enabled AND NOT q.signed_transport_accepted AND NOT q.client_compatibility_accepted)
    AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy q WHERE q.singleton AND NOT q.enabled)
    AND EXISTS(SELECT FROM hoopcheck_export_private.policy q WHERE q.singleton AND NOT q.enabled AND q.scope_version IS NULL AND q.download_ttl IS NULL AND q.max_attempts IS NULL AND q.retry_delay IS NULL AND q.request_interval IS NULL AND q.max_rows IS NULL)
    AND EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy q WHERE q.singleton AND NOT q.enabled AND q.accepted_scope IS NULL AND q.max_objects IS NULL)
    AND EXISTS(SELECT FROM hoopcheck_export_private.media_policy q WHERE q.singleton AND NOT q.enabled AND q.max_objects IS NULL AND q.max_file_bytes IS NULL)
    AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy q WHERE q.singleton AND NOT q.enabled)
    AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config q WHERE q.singleton AND NOT q.worker_enabled)
    AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
    AND coalesce(hoopcheck_deletion_private.apple_step6_fresh_history_matches(),false)
    AND (SELECT count(*) FROM public.account_deletion_requests WHERE status IN ('pending','processing','failed'))=2
    AND NOT EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.status IN ('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id) AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id))
    AND NOT EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
    AND NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN ('queued','ready'))
    AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
    AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
    AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.exact_live(hoopcheck_v9_qualification_private.permits) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.v9_qualification_reserve_exact(p_permit uuid,p_owner uuid,p_session uuid,p_run text,p_revision text,p_post uuid,p_request uuid,p_job uuid,p_source_sha text,p_text_sha text,p_submission_sha text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF auth.uid() IS DISTINCT FROM p_owner OR auth.jwt()->>'session_id' IS DISTINCT FROM p_session::text OR
    auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR auth.jwt() ? 'client_id' OR
    coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR
    public.confirm_active_account_session() IS DISTINCT FROM true OR
    public.hoopfeed_comment_attachment_target(p_post,NULL) IS DISTINCT FROM true THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p_permit AND run_id=p_run AND revision=p_revision) THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.inline_comment_items,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state IN SHARE MODE NOWAIT;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE;
 IF NOT FOUND OR p.state<>'prepared' OR p.owner_id IS DISTINCT FROM p_owner OR p.session_id IS DISTINCT FROM p_session OR
    p.run_id IS DISTINCT FROM p_run OR p.revision IS DISTINCT FROM p_revision OR p.post_id IS DISTINCT FROM p_post OR
    p.request_id IS DISTINCT FROM p_request OR p.job_id IS DISTINCT FROM p_job OR p.source_sha IS DISTINCT FROM p_source_sha OR
    p.text_sha IS DISTINCT FROM p_text_sha OR p.submission_sha IS DISTINCT FROM p_submission_sha OR
    hoopcheck_v9_qualification_private.exact_live(p) IS DISTINCT FROM true THEN RETURN false; END IF;
 UPDATE hoopcheck_v9_qualification_private.permits SET state='reviewing' WHERE id=p.id;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION public.v9_qualification_reserve_exact(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;

-- Recheck before EACH real provider request; no renewal or replay.
CREATE FUNCTION public.v9_qualification_reviewing_exact(p_permit uuid,p_owner uuid,p_session uuid,p_run text,p_revision text)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT auth.uid()=p_owner AND auth.jwt()->>'session_id'=p_session::text
   AND auth.jwt()->>'role'='authenticated' AND NOT (auth.jwt() ? 'client_id')
   AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
   AND public.confirm_active_account_session() IS TRUE
   AND EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits p
     WHERE p.id=p_permit AND p.owner_id=p_owner AND p.session_id=p_session AND p.run_id=p_run AND p.revision=p_revision
       AND p.state='reviewing' AND hoopcheck_v9_qualification_private.exact_live(p)
       AND public.hoopfeed_comment_attachment_target(p.post_id,NULL) IS TRUE)
$f$;
REVOKE ALL ON FUNCTION public.v9_qualification_reviewing_exact(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.v9_qualification_record_provider_exact(p_permit uuid,p_owner uuid,p_session uuid,p_run text,p_revision text,p_canonical_sha text,p_media_bytes int,p_text_request_sha text,p_text_id_sha text,p_text_response_sha text,p_text_model text,p_image_request_sha text,p_image_id_sha text,p_image_response_sha text,p_image_model text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR num_nonnulls(p_canonical_sha,p_media_bytes,p_text_request_sha,p_text_id_sha,p_text_response_sha,p_text_model,p_image_request_sha,p_image_id_sha,p_image_response_sha,p_image_model)<>10 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p_permit AND run_id=p_run AND revision=p_revision) THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.inline_comment_items,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state IN SHARE MODE NOWAIT;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE;
 IF NOT FOUND OR p.state<>'reviewing' OR p.owner_id IS DISTINCT FROM p_owner OR p.session_id IS DISTINCT FROM p_session OR
    p.run_id IS DISTINCT FROM p_run OR p.revision IS DISTINCT FROM p_revision OR
    hoopcheck_v9_qualification_private.exact_live(p) IS DISTINCT FROM true THEN RETURN false; END IF;
 UPDATE hoopcheck_v9_qualification_private.permits SET state='provider-reviewed',canonical_sha=p_canonical_sha,media_bytes=p_media_bytes,
   text_request_sha=p_text_request_sha,text_id_sha=p_text_id_sha,text_response_sha=p_text_response_sha,text_model=p_text_model,
   image_request_sha=p_image_request_sha,image_id_sha=p_image_id_sha,image_response_sha=p_image_response_sha,image_model=p_image_model WHERE id=p.id;
 RETURN true;
EXCEPTION WHEN check_violation OR unique_violation THEN RETURN false;
END $f$;
REVOKE ALL ON FUNCTION public.v9_qualification_record_provider_exact(uuid,uuid,uuid,text,text,text,int,text,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
-- Expired or ambiguous attempts cannot be replayed. Explicit terminal sealing
-- requires the disposable Auth identity already disabled, no sessions and
-- no canonical artifacts. This function never deletes or changes Auth/data.
CREATE FUNCTION hoopcheck_v9_qualification_private.seal_absent(p_permit uuid,p_run text,p_revision text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits;
BEGIN
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p_permit AND run_id=p_run AND revision=p_revision) THEN RETURN false; END IF;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR p.state='sealed' OR p.run_id IS DISTINCT FROM p_run OR p.revision IS DISTINCT FROM p_revision OR
    NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.owner_id AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.banned_until>clock_timestamp())
    OR EXISTS(SELECT FROM auth.sessions WHERE user_id=p.owner_id)
    OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal WHERE owner=p.owner_id OR request_id=p.request_id)
    OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media WHERE owner=p.owner_id)
    OR EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id)
    OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE (id=p.job_id AND (owner_id IS DISTINCT FROM p.owner_id OR state NOT IN ('cancelled','expired') OR row_count IS DISTINCT FROM 0::bigint)) OR (owner_id=p.owner_id AND state IN ('queued','ready')))
    OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=p.job_id)
    OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
 THEN RETURN false; END IF;
 UPDATE hoopcheck_v9_qualification_private.permits SET state='sealed' WHERE id=p.id;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.seal_absent(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
-- No permit is inserted. No authorization to mutate old qualification history.

-- EXACT BODY: supabase/candidates/hoopfeed_comment_attachment_v9_qualification_phase_guards_review_only.sql
-- REVIEW ONLY. Requires provenance foundation reviewed and installed separately.
-- No grant, no product enable, no Test or production execution authorized.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
ALTER TABLE hoopcheck_v9_qualification_private.permits ADD COLUMN phase text NOT NULL DEFAULT 'provenance'
 CHECK(phase IN ('provenance','admitted','claimed','published','queued','ready')),
 ADD COLUMN admission_id uuid UNIQUE, ADD COLUMN object_id uuid UNIQUE, ADD COLUMN comment_id uuid UNIQUE, ADD COLUMN item_id uuid UNIQUE,
 ADD CONSTRAINT v9_qual_phase_ids CHECK(
   (phase='provenance' AND num_nonnulls(admission_id,object_id,comment_id,item_id)=0)
   OR (phase IN ('admitted','claimed') AND num_nonnulls(admission_id,object_id)=2 AND num_nonnulls(comment_id,item_id)=0)
   OR (phase='published' AND num_nonnulls(admission_id,object_id,comment_id)=3 AND item_id IS NULL)
   OR (phase='queued' AND num_nonnulls(admission_id,object_id,comment_id)=3)
   OR (phase='ready' AND num_nonnulls(admission_id,object_id,comment_id,item_id)=4));
DROP INDEX hoopcheck_v9_qualification_private.v9_qualification_one_live;
CREATE UNIQUE INDEX v9_qualification_one_live ON hoopcheck_v9_qualification_private.permits ((true)) WHERE state IN ('prepared','reviewing','provider-reviewed','held');
-- Exact source bound for a Test-only permit. All product-acceptance controls
-- remain false; mode is derived from concrete privately stored identities.
CREATE FUNCTION hoopcheck_v9_qualification_private.bound_phase(p hoopcheck_v9_qualification_private.permits,p_phase text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF p.state IS DISTINCT FROM 'provider-reviewed' OR p.phase IS DISTINCT FROM p_phase OR
    p.project_ref IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR p.expires_at<=clock_timestamp() OR
    num_nonnulls(p.canonical_sha,p.media_bytes,p.text_request_sha,p.text_id_sha,p.text_response_sha,p.text_model,p.image_request_sha,p.image_id_sha,p.image_response_sha,p.image_model)<>10 OR
    NOT coalesce(hoopcheck_comment_attachment_private.live(p.owner_id,p.session_id),false) OR
    NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.owner_id AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS FALSE) OR
    NOT EXISTS(SELECT FROM public.feed_posts f WHERE f.id=p.post_id AND f.author_id=p.owner_id AND f.post_kind='discussion' AND f.status='approved' AND f.expires_at IS NULL)
 THEN RETURN false; END IF;
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' AND
   (auth.uid() IS DISTINCT FROM p.owner_id OR auth.jwt()->>'session_id' IS DISTINCT FROM p.session_id::text OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR auth.jwt() ? 'client_id' OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR public.confirm_active_account_session() IS DISTINCT FROM true)
 THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision) THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy q WHERE q.singleton AND NOT q.enabled AND NOT q.lifecycle_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits q WHERE q.singleton AND NOT q.accepted AND q.used_bytes=CASE WHEN p_phase IN('published','queued','ready') THEN p.media_bytes ELSE 0 END)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy q WHERE q.singleton AND NOT q.enabled AND q.scope_version IS NULL AND q.download_ttl IS NULL AND q.max_attempts IS NULL AND q.retry_delay IS NULL AND q.request_interval IS NULL AND q.max_rows IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy q WHERE q.singleton AND NOT q.enabled AND NOT q.signed_transport_accepted AND NOT q.client_compatibility_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy q WHERE q.singleton AND NOT q.enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy q WHERE q.singleton AND NOT q.enabled AND q.accepted_scope IS NULL AND q.max_objects IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.media_policy q WHERE q.singleton AND NOT q.enabled AND q.max_objects IS NULL AND q.max_file_bytes IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy q WHERE q.singleton AND NOT q.enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config q WHERE q.singleton AND NOT q.worker_enabled)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT coalesce(hoopcheck_deletion_private.apple_step6_fresh_history_matches(),false)
 OR (SELECT count(*) FROM public.account_deletion_requests WHERE status IN ('pending','processing','failed'))<>2
 OR EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.status IN ('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id) AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id))
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.state IN ('queued','ready') AND (j.id IS DISTINCT FROM p.job_id OR j.owner_id IS DISTINCT FROM p.owner_id OR j.scope_version IS DISTINCT FROM 'owned-records-v9-comment-media'))
 THEN RETURN false; END IF;
 IF p_phase='provenance' THEN
  RETURN NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
     AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
     AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items)
     AND NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id);
 END IF;
 IF (SELECT count(*) FROM hoopcheck_comment_attachment_private.journal)<>1 OR NOT EXISTS(
  SELECT FROM hoopcheck_comment_attachment_private.journal j WHERE j.admission_id=p.admission_id AND j.object_id=p.object_id AND j.owner=p.owner_id
    AND j.session_id=p.session_id AND j.request_id=p.request_id AND j.post_id=p.post_id AND j.parent_id IS NULL AND j.inline_transport
    AND j.submitted_sha=p.submission_sha AND j.expires_at>clock_timestamp() AND j.stage=CASE p_phase WHEN 'admitted' THEN 'admitted' WHEN 'claimed' THEN 'claimed' ELSE 'committed' END
    AND (p_phase='admitted' OR (j.canonical_sha=p.canonical_sha AND j.media_type='image/jpeg' AND j.review_proof=p.id))
    AND (p_phase IN ('admitted','claimed') OR (j.comment_id=p.comment_id AND j.reviewed_text_sha=p.text_sha)))
 THEN RETURN false; END IF;
 IF p_phase IN ('admitted','claimed') THEN
  RETURN NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media) AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items) AND NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id);
 END IF;
 IF (SELECT count(*) FROM hoopcheck_comment_attachment_private.inline_media)<>1 OR NOT EXISTS(
  SELECT FROM hoopcheck_comment_attachment_private.inline_media m JOIN public.feed_post_comments c ON c.id=m.comment_id AND c.author_id=m.owner AND c.post_id=m.post_id AND c.parent_id IS NULL
  WHERE m.admission_id=p.admission_id AND m.owner=p.owner_id AND m.post_id=p.post_id AND m.comment_id=p.comment_id AND m.parent_id IS NULL
  AND m.media_type='image/jpeg' AND m.canonical_sha=p.canonical_sha AND octet_length(m.media)=p.media_bytes AND pg_catalog.encode(pg_catalog.sha256(m.media),'hex')=p.canonical_sha
  AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(c.body,'UTF8')),'hex')=p.text_sha)
 THEN RETURN false; END IF;
 IF p_phase='published' THEN
  RETURN NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items) AND NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id);
 END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.id=p.job_id AND j.owner_id=p.owner_id AND j.scope_version='owned-records-v9-comment-media'
   AND j.attempts BETWEEN 0 AND 1 AND ((p_phase='queued' AND j.state='queued') OR (j.state='ready' AND j.expires_at>clock_timestamp())))
 THEN RETURN false; END IF;
 IF p.item_id IS NULL THEN RETURN p_phase='queued' AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items); END IF;
 RETURN (SELECT count(*) FROM hoopcheck_export_private.inline_comment_items)=1 AND EXISTS(
  SELECT FROM hoopcheck_export_private.inline_comment_items k WHERE k.id=p.item_id AND k.job_id=p.job_id AND k.attachment_id=p.object_id AND k.post_id=p.post_id AND k.comment_id=p.comment_id AND k.media_type='image/jpeg' AND k.canonical_sha=p.canonical_sha AND k.byte_count=p.media_bytes);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.bound_phase(hoopcheck_v9_qualification_private.permits,text) FROM PUBLIC,anon,authenticated,service_role;

-- EXACT BODY: supabase/candidates/hoopfeed_comment_attachment_v9_qualification_canonical_integration_review_only.sql
-- REVIEW ONLY SOURCE DERIVATION. DO NOT EXECUTE: companion phase guards and exact sidecar/owner action are required.
-- Terminal rollback; no grants; original publication/worker functions unchanged.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $trigger_guard$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_comment_attachment_private.inline_admission_mode()')) IS DISTINCT FROM '1ef69302faa9205c44295fe318a17f13'
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='hoopcheck_comment_attachment_private.journal'::regclass AND tgname='inline_admission_mode' AND tgenabled='O' AND NOT tgisinternal)
 THEN RAISE EXCEPTION 'Canonical inline admission trigger drift'; END IF;
END $trigger_guard$;
CREATE FUNCTION hoopcheck_v9_qualification_private.qual_transport_exact()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF NEW.inline_transport IS TRUE THEN RETURN NEW; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits r
 WHERE r.owner_id=NEW.owner AND r.session_id=NEW.session_id AND r.request_id=NEW.request_id AND r.post_id=NEW.post_id
   AND NEW.parent_id IS NULL AND r.submission_sha=NEW.submitted_sha AND NEW.stage='admitted'
   AND auth.uid()=r.owner_id AND auth.jwt()->>'session_id'=r.session_id::text;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF hoopcheck_v9_qualification_private.bound_phase(p,'provenance') IS TRUE THEN NEW.inline_transport:=true; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER zz_v9_qualification_transport BEFORE INSERT ON hoopcheck_comment_attachment_private.journal
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_v9_qualification_private.qual_transport_exact();
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.qual_transport_exact() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_v9_qualification_private.admit_exact(p_permit uuid,p_request uuid,p_post uuid,p_parent uuid,p_sha text)
RETURNS TABLE(outcome text, admission_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); raw_session text:=auth.jwt()->>'session_id'; sid uuid; j hoopcheck_comment_attachment_private.journal; p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF actor IS NULL OR raw_session IS NULL OR raw_session !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 OR p_request IS NULL OR p_post IS NULL OR p_sha IS NULL OR p_sha !~ '^[0-9a-f]{64}$' THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid; RETURN; END IF;
 sid:=raw_session::uuid;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR p.owner_id IS DISTINCT FROM actor OR p.session_id IS DISTINCT FROM sid OR p.request_id IS DISTINCT FROM p_request
 OR p.post_id IS DISTINCT FROM p_post OR p_parent IS NOT NULL OR p.submission_sha IS DISTINCT FROM p_sha
 OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'provenance')
 OR NOT hoopcheck_comment_attachment_private.live(actor,sid)
 OR public.hoopfeed_comment_attachment_target(p_post,p_parent) IS DISTINCT FROM true THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid; RETURN; END IF;
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=actor AND w.request_id=p_request FOR UPDATE;
 IF FOUND THEN
  IF j.session_id<>sid OR j.post_id<>p_post OR j.parent_id IS DISTINCT FROM p_parent OR j.submitted_sha<>p_sha
  THEN RETURN QUERY SELECT 'conflict'::text,NULL::uuid;
  ELSE RETURN QUERY SELECT 'existing'::text,j.admission_id; END IF;
  RETURN;
 END IF;
 IF (SELECT count(*) FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=actor
    AND w.created_at>statement_timestamp()-interval '1 hour')>=8 THEN RETURN QUERY SELECT 'limited'::text,NULL::uuid; RETURN; END IF;
 INSERT INTO hoopcheck_comment_attachment_private.journal(owner,session_id,request_id,post_id,parent_id,submitted_sha)
 VALUES(actor,sid,p_request,p_post,p_parent,p_sha) RETURNING * INTO j;
 IF NOT j.inline_transport THEN RAISE EXCEPTION 'Qualification transport fence lost'; END IF;
 UPDATE hoopcheck_v9_qualification_private.permits SET phase='admitted',admission_id=j.admission_id,object_id=j.object_id WHERE id=p.id AND phase='provenance';
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification fence lost'; END IF;
 RETURN QUERY SELECT 'admitted'::text,j.admission_id;
END $f$;
CREATE FUNCTION hoopcheck_v9_qualification_private.claim_exact(p_permit uuid,p_owner uuid,p_admission uuid,p_submitted_sha text,p_canonical_sha text,p_media_type text,p_proof uuid)
RETURNS TABLE(outcome text, object_id uuid, review_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal; p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF p_owner IS NULL OR p_admission IS NULL OR p_proof IS NULL OR p_submitted_sha IS NULL OR p_canonical_sha IS NULL
 OR p_media_type IS NULL OR p_canonical_sha !~ '^[0-9a-f]{64}$' OR p_media_type NOT IN ('image/jpeg','image/png','image/gif')
 THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid,NULL::uuid;RETURN;END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'admitted')
 OR p.owner_id IS DISTINCT FROM p_owner OR p.admission_id IS DISTINCT FROM p_admission OR p.submission_sha IS DISTINCT FROM p_submitted_sha
 OR p.canonical_sha IS DISTINCT FROM p_canonical_sha OR p_media_type IS DISTINCT FROM 'image/jpeg' OR p_proof IS DISTINCT FROM p.id
 THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid,NULL::uuid; RETURN; END IF;
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=p_owner AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT j.inline_transport OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'admitted') OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 OR j.expires_at<=statement_timestamp() OR j.stage NOT IN ('admitted','claimed') THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid,NULL::uuid;RETURN;END IF;
 IF j.submitted_sha<>p_submitted_sha OR (j.stage='claimed' AND (j.canonical_sha<>p_canonical_sha OR j.media_type<>p_media_type))
 THEN RETURN QUERY SELECT 'conflict'::text,NULL::uuid,NULL::uuid;RETURN;END IF;
 IF j.stage='claimed' THEN RETURN QUERY SELECT 'existing'::text,j.object_id,j.review_proof;RETURN;END IF;
 UPDATE hoopcheck_comment_attachment_private.journal w SET stage='claimed', canonical_sha=p_canonical_sha,media_type=p_media_type,review_proof=p_proof
 WHERE w.admission_id=j.admission_id;
 UPDATE hoopcheck_v9_qualification_private.permits SET phase='claimed' WHERE id=p.id AND phase='admitted';
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification fence lost'; END IF;
 RETURN QUERY SELECT 'claimed'::text,j.object_id,p_proof;
EXCEPTION WHEN unique_violation THEN RETURN QUERY SELECT 'conflict'::text,NULL::uuid,NULL::uuid;
END $f$;
CREATE FUNCTION hoopcheck_v9_qualification_private.record_text_exact(p_permit uuid,p_owner uuid,p_admission uuid,p_proof uuid,p_text_sha text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal; p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF p_owner IS NULL OR p_proof IS NULL OR p_text_sha IS NULL OR p_text_sha !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'claimed') OR p.owner_id IS DISTINCT FROM p_owner
 OR p.admission_id IS DISTINCT FROM p_admission OR p.id IS DISTINCT FROM p_proof OR p.text_sha IS DISTINCT FROM p_text_sha THEN RETURN false; END IF;
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=p_owner AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT j.inline_transport OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'claimed')
 OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 OR j.stage<>'claimed' OR j.review_proof IS DISTINCT FROM p_proof OR j.expires_at<=statement_timestamp() THEN RETURN false; END IF;
 IF j.reviewed_text_sha IS NOT NULL THEN RETURN j.reviewed_text_sha=p_text_sha; END IF;
 UPDATE hoopcheck_comment_attachment_private.journal w SET reviewed_text_sha=p_text_sha WHERE w.admission_id=j.admission_id;
 RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_v9_qualification_private.publish_exact(
 p_permit uuid,
 p_admission uuid,p_post uuid,p_parent uuid,p_submission_sha text,p_text text,p_bytes text
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); j hoopcheck_comment_attachment_private.journal; b bytea; new_comment uuid;
 n int; lim hoopcheck_comment_attachment_private.inline_limits; p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF actor IS NULL OR p_post IS NULL OR p_text IS NULL OR btrim(p_text)='' OR char_length(p_text)>1000
  OR p_submission_sha IS NULL OR (p_bytes IS NOT NULL AND octet_length(p_bytes)>2796204) THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'claimed') THEN RETURN NULL; END IF;
 IF p.owner_id IS DISTINCT FROM actor OR p.admission_id IS DISTINCT FROM p_admission OR p.post_id IS DISTINCT FROM p_post OR p_parent IS NOT NULL OR p.submission_sha IS DISTINCT FROM p_submission_sha
 OR p.text_sha IS DISTINCT FROM pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_text,'UTF8')),'hex') THEN RETURN NULL; END IF;
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal q WHERE q.owner=actor AND q.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT j.inline_transport OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'claimed')
   OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
   OR (auth.jwt()->>'session_id') IS DISTINCT FROM j.session_id::text
   OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=actor AND u.email_confirmed_at IS NOT NULL)
   OR j.post_id IS DISTINCT FROM p_post OR j.parent_id IS DISTINCT FROM p_parent OR j.submitted_sha IS DISTINCT FROM p_submission_sha
   OR j.reviewed_text_sha IS DISTINCT FROM pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_text,'UTF8')),'hex')
   OR public.hoopfeed_comment_attachment_target(j.post_id,j.parent_id) IS DISTINCT FROM true THEN RETURN NULL; END IF;
 IF j.stage='committed' THEN
  IF EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media m
   JOIN LATERAL public.hoopfeed_exact_comment(j.post_id,j.comment_id) c ON c.author_id=j.owner AND c.parent_id IS NOT DISTINCT FROM j.parent_id
   WHERE m.admission_id=j.admission_id AND m.comment_id=j.comment_id) THEN RETURN j.comment_id; END IF;
  RETURN NULL;
 END IF;
 IF p_bytes IS NULL OR j.stage<>'claimed' OR j.storage_version IS NOT NULL OR j.comment_id IS NOT NULL OR j.review_proof IS NULL
  OR j.expires_at<=statement_timestamp() THEN RETURN NULL; END IF;
 BEGIN
  b:=pg_catalog.decode(p_bytes,'base64');
 EXCEPTION WHEN invalid_parameter_value THEN RETURN NULL;
 END;
 n:=octet_length(b);
 IF n NOT BETWEEN 1 AND 65536 OR n IS DISTINCT FROM p.media_bytes OR j.canonical_sha IS DISTINCT FROM p.canonical_sha OR j.media_type IS DISTINCT FROM 'image/jpeg' OR pg_catalog.encode(pg_catalog.sha256(b),'hex') IS DISTINCT FROM j.canonical_sha THEN RETURN NULL; END IF;
 -- Post deapproval and parent removal serialize with this transaction.
 PERFORM 1 FROM public.feed_posts p WHERE p.id=p_post AND p.status='approved' AND p.post_kind='discussion' AND p.expires_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF p_parent IS NOT NULL THEN
  PERFORM 1 FROM public.feed_post_comments c WHERE c.id=p_parent AND c.post_id=p_post FOR KEY SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 SELECT * INTO lim FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton FOR UPDATE;
 IF NOT FOUND OR lim.accepted OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'claimed') OR lim.used_bytes+n>lim.total_max OR
  n+(SELECT coalesce(sum(octet_length(m.media)),0) FROM hoopcheck_comment_attachment_private.inline_media m WHERE m.owner=actor)>lim.account_max
 THEN RETURN NULL; END IF;
 INSERT INTO public.feed_post_comments(post_id,author_id,parent_id,body)
 VALUES(j.post_id,j.owner,j.parent_id,p_text) RETURNING id INTO new_comment;
 INSERT INTO hoopcheck_comment_attachment_private.inline_media(admission_id,owner,post_id,comment_id,parent_id,media_type,canonical_sha,media)
 VALUES(j.admission_id,j.owner,j.post_id,new_comment,j.parent_id,j.media_type,j.canonical_sha,b);
 UPDATE hoopcheck_comment_attachment_private.journal SET stage='committed',comment_id=new_comment WHERE admission_id=j.admission_id;
 UPDATE hoopcheck_v9_qualification_private.permits SET phase='published',comment_id=new_comment WHERE id=p.id AND phase='claimed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification fence lost'; END IF;
 RETURN new_comment;
END $f$;
CREATE FUNCTION hoopcheck_v9_qualification_private.record_approval_exact(p_permit uuid,p_owner uuid,p_job uuid,p_attachment uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE cap integer:=1; receipt uuid; binding record; n integer; p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF p_owner IS NULL OR p_attachment IS NULL OR p_job IS NULL THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'queued')
 OR p.owner_id IS DISTINCT FROM p_owner OR p.job_id IS DISTINCT FROM p_job OR p.object_id IS DISTINCT FROM p_attachment
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.id=p_job AND j.owner_id=p_owner AND j.scope_version='owned-records-v9-comment-media' AND j.state='ready' AND j.expires_at>clock_timestamp())
 THEN RETURN NULL; END IF;
 SELECT m.* INTO binding FROM hoopcheck_comment_attachment_private.inline_owned_export(p_owner,p_attachment) m;
 IF NOT FOUND OR binding.attachment_id IS DISTINCT FROM p_attachment OR binding.post_id IS NULL OR binding.comment_id IS NULL
 OR binding.canonical_sha IS NULL OR binding.canonical_sha !~ '^[0-9a-f]{64}$'
 OR binding.media_type IS NULL OR binding.media_type NOT IN ('image/jpeg','image/png','image/gif')
 OR binding.media_base64 IS NULL OR length(binding.media_base64) NOT BETWEEN 4 AND 2835000 THEN RETURN NULL; END IF;
 n:=octet_length(decode(binding.media_base64,'base64'));
 IF n NOT BETWEEN 1 AND 65536 OR n IS DISTINCT FROM p.media_bytes OR binding.canonical_sha IS DISTINCT FROM p.canonical_sha OR binding.post_id IS DISTINCT FROM p.post_id OR binding.comment_id IS DISTINCT FROM p.comment_id OR binding.media_type IS DISTINCT FROM 'image/jpeg' THEN RETURN NULL; END IF;
 SELECT i.id INTO receipt FROM hoopcheck_export_private.inline_comment_items i
 WHERE i.job_id=p_job AND i.attachment_id=p_attachment AND i.post_id=binding.post_id AND i.comment_id=binding.comment_id
  AND i.media_type=binding.media_type AND i.canonical_sha=binding.canonical_sha AND i.byte_count=n;
 IF FOUND THEN RETURN receipt; END IF;
 IF EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items i WHERE i.job_id=p_job AND i.attachment_id=p_attachment)
 OR (SELECT count(*) FROM hoopcheck_export_private.inline_comment_items i WHERE i.job_id=p_job)>=cap
 OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'queued') THEN RETURN NULL; END IF;
 INSERT INTO hoopcheck_export_private.inline_comment_items(job_id,attachment_id,post_id,comment_id,media_type,canonical_sha,byte_count)
 VALUES(p_job,p_attachment,binding.post_id,binding.comment_id,binding.media_type,binding.canonical_sha,n) RETURNING id INTO receipt;
 UPDATE hoopcheck_v9_qualification_private.permits SET item_id=receipt WHERE id=p.id AND phase='queued' AND item_id IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification item fence lost'; END IF;
 RETURN receipt;
END $f$;
CREATE FUNCTION hoopcheck_v9_qualification_private.work_one_exact(p_permit uuid,p_run text,p_revision text)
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
  IF NOT EXISTS(SELECT FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=j.owner_id AND p.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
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
CREATE FUNCTION hoopcheck_v9_qualification_private.owner_action_exact(p_permit uuid,p_action text,p_job uuid,p_after bigint DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=hoopcheck_export_private.verified_owner(); pol hoopcheck_export_private.policy%ROWTYPE;
 j hoopcheck_export_private.jobs%ROWTYPE; page jsonb; last_ordinal bigint; p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF p_job IS NULL OR p_after IS NULL OR p_after<0 OR p_action IS NULL OR p_action NOT IN ('request','status','cancel','download') OR (p_action<>'download' AND p_after<>0)
 THEN RAISE EXCEPTION 'Invalid export action'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,771));
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR p.owner_id IS DISTINCT FROM uid OR p.job_id IS DISTINCT FROM p_job OR auth.jwt()->>'session_id' IS DISTINCT FROM p.session_id::text
 OR NOT hoopcheck_v9_qualification_private.bound_phase(p,p.phase)
 OR (p_action='request' AND p.phase<>'published')
 OR (p_action IN ('status','cancel') AND p.phase NOT IN ('queued','ready'))
 OR (p_action='download' AND p.phase<>'ready')
 THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
 IF hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='request' THEN
  INSERT INTO hoopcheck_export_private.jobs(id,owner_id,scope_version,state) VALUES(p.job_id,p.owner_id,'owned-records-v9-comment-media','queued') ON CONFLICT(id) DO NOTHING RETURNING * INTO j;
  IF NOT FOUND THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'queued');
  UPDATE hoopcheck_v9_qualification_private.permits SET phase='queued' WHERE id=p.id AND phase='published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Qualification fence lost'; END IF;
 ELSE
  SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND owner_id=p.owner_id AND scope_version='owned-records-v9-comment-media' FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_action='cancel' AND j.state IN ('queued','ready') THEN
  UPDATE hoopcheck_export_private.jobs SET state='cancelled',finished_at=clock_timestamp(),row_count=0 WHERE id=j.id RETURNING * INTO j;
  DELETE FROM hoopcheck_export_private.records WHERE job_id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'cancelled');
  UPDATE hoopcheck_v9_qualification_private.permits SET state='held' WHERE id=p.id;
 END IF;
 IF p_action='download' THEN
  IF j.state<>'ready' OR j.scope_version IS DISTINCT FROM 'owned-records-v9-comment-media' OR j.expires_at<=clock_timestamp() OR p_after>j.row_count
  THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('ordinal',r.ordinal,'section',r.section,'data',r.payload) ORDER BY r.ordinal),'[]'::jsonb),max(r.ordinal)
  INTO page,last_ordinal FROM (SELECT ordinal,section,payload FROM hoopcheck_export_private.records WHERE job_id=j.id AND ordinal>p_after ORDER BY ordinal LIMIT 50) r;
  IF jsonb_array_length(page)<>least(50,j.row_count-p_after) OR (last_ordinal IS NOT NULL AND last_ordinal<>p_after+jsonb_array_length(page))
  THEN RAISE EXCEPTION 'Export integrity check failed'; END IF;
  IF j.expires_at<=clock_timestamp() OR hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'ready')
  THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.events WHERE job_id=j.id AND event='download') THEN
   INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'download');
  END IF;
  RETURN jsonb_build_object('id',j.id,'scope',j.scope_version,'complete',false,'rows',page,'next_after',CASE WHEN last_ordinal<j.row_count THEN last_ordinal ELSE NULL END,'row_count',j.row_count,'expires_at',j.expires_at);
 END IF;
 RETURN jsonb_build_object('id',j.id,'state',j.state,'scope',j.scope_version,'complete',false,'row_count',j.row_count,'expires_at',j.expires_at);
END $f$;
CREATE FUNCTION hoopcheck_v9_qualification_private.manifest_exact(p_permit uuid,p_job uuid,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=hoopcheck_export_private.verified_owner(); page jsonb; last_id uuid; has_more boolean; p hoopcheck_v9_qualification_private.permits;
BEGIN
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR p.owner_id IS DISTINCT FROM uid OR p.job_id IS DISTINCT FROM p_job OR auth.jwt()->>'session_id' IS DISTINCT FROM p.session_id::text OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'ready')
 THEN RAISE EXCEPTION 'Export media unavailable' USING ERRCODE='42501'; END IF;
 WITH reviewed AS (
  SELECT i.id,i.media_type,i.byte_count FROM hoopcheck_export_private.inline_comment_items i
  JOIN hoopcheck_comment_attachment_private.journal j ON j.object_id=i.attachment_id
   AND j.owner=uid AND j.stage='committed' AND j.comment_id=i.comment_id AND j.inline_transport
  JOIN hoopcheck_comment_attachment_private.inline_media m ON m.admission_id=j.admission_id
   AND m.owner=uid AND m.comment_id=i.comment_id AND m.post_id=i.post_id
   AND m.canonical_sha=i.canonical_sha AND m.media_type=i.media_type AND pg_catalog.octet_length(m.media)=i.byte_count
  JOIN public.feed_post_comments c ON c.id=m.comment_id AND c.author_id=uid
   AND c.post_id=m.post_id AND c.parent_id IS NOT DISTINCT FROM m.parent_id
  WHERE i.job_id=p_job AND (p_after IS NULL OR i.id>p_after)
  ORDER BY i.id LIMIT 51
 ), first_page AS (
  SELECT * FROM reviewed ORDER BY id LIMIT 50
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'media_type',media_type,'bytes',byte_count) ORDER BY id),'[]'::jsonb),
        (SELECT f.id FROM first_page f ORDER BY f.id DESC LIMIT 1), (SELECT count(*)>50 FROM reviewed)
 INTO page,last_id,has_more FROM first_page;
 IF hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid
 OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'ready')
 THEN RAISE EXCEPTION 'Export media unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('version','inline-comment-media-v1','job_id',p_job,'complete',false,
   'items',page,'next_after',CASE WHEN has_more THEN last_id ELSE NULL END);
END $f$;
CREATE FUNCTION hoopcheck_v9_qualification_private.resolve_exact(p_permit uuid,p_owner uuid,p_job uuid,p_item uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE i hoopcheck_export_private.inline_comment_items; d timestamptz; binding record; p hoopcheck_v9_qualification_private.permits;
BEGIN
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit FOR UPDATE NOWAIT;
 IF NOT FOUND OR auth.uid() IS DISTINCT FROM p_owner OR hoopcheck_export_private.verified_owner() IS DISTINCT FROM p_owner OR auth.jwt()->>'session_id' IS DISTINCT FROM p.session_id::text OR p.owner_id IS DISTINCT FROM p_owner OR p.job_id IS DISTINCT FROM p_job OR p.item_id IS DISTINCT FROM p_item OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'ready') THEN RETURN NULL; END IF;
 SELECT * INTO i FROM hoopcheck_export_private.inline_comment_items x WHERE x.id=p_item AND x.job_id=p_job;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT m.* INTO binding FROM hoopcheck_comment_attachment_private.inline_owned_export(p_owner,i.attachment_id) m;
 IF NOT FOUND OR binding.attachment_id IS DISTINCT FROM i.attachment_id OR binding.post_id IS DISTINCT FROM i.post_id
 OR binding.comment_id IS DISTINCT FROM i.comment_id OR binding.media_type IS DISTINCT FROM i.media_type
 OR binding.canonical_sha IS DISTINCT FROM i.canonical_sha OR binding.media_base64 IS NULL
 OR length(binding.media_base64) NOT BETWEEN 4 AND 2835000 OR octet_length(decode(binding.media_base64,'base64'))<>i.byte_count
 OR pg_catalog.encode(pg_catalog.sha256(decode(binding.media_base64,'base64')),'hex') IS DISTINCT FROM p.canonical_sha OR NOT hoopcheck_v9_qualification_private.bound_phase(p,'ready') OR hoopcheck_export_private.verified_owner() IS DISTINCT FROM p_owner THEN RETURN NULL; END IF;
 SELECT expires_at INTO d FROM hoopcheck_export_private.jobs j WHERE j.id=p_job AND j.owner_id=p_owner AND j.expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('item_id',p_item,'owner_id',p_owner,'job_id',p_job,'attachment_id',i.attachment_id,
   'comment_id',i.comment_id,'post_id',i.post_id,'media_type',i.media_type,'canonical_sha',i.canonical_sha,
   'bytes',i.byte_count,'expires_at',d,'media_base64',binding.media_base64);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.admit_exact(uuid,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.claim_exact(uuid,uuid,uuid,text,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.record_text_exact(uuid,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.publish_exact(uuid,uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.record_approval_exact(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.work_one_exact(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.owner_action_exact(uuid,text,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.manifest_exact(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.resolve_exact(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- EXACT BODY: supabase/candidates/hoopfeed_comment_attachment_v9_qualification_wrappers_review_only.sql
-- REVIEW ONLY: protected exact Test qualification transport boundary.
-- No grants, permit/actor inserts, product policy changes, scheduler or effects.
-- Requires both previous reviewed local candidates and an independently
-- project-pinned Test installer. This file ends ROLLBACK.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
ALTER TABLE hoopcheck_v9_qualification_private.permits
 ADD COLUMN expected_posting_activity boolean NOT NULL DEFAULT false,
 ADD COLUMN observer_id uuid UNIQUE,
 ADD COLUMN observer_session_id uuid UNIQUE,
 ADD COLUMN observer_denied_at timestamptz,
 ADD COLUMN owner_manifest_at timestamptz,
 ADD COLUMN owner_resolve_count integer NOT NULL DEFAULT 0 CHECK(owner_resolve_count BETWEEN 0 AND 2),
 ADD COLUMN transport_attested_at timestamptz,
 ADD CONSTRAINT v9_qual_distinct_observer CHECK(
  (observer_id IS NULL AND observer_session_id IS NULL) OR
  (observer_id IS NOT NULL AND observer_session_id IS NOT NULL AND observer_id<>owner_id AND observer_session_id<>session_id)),
 ADD CONSTRAINT v9_qual_transport_evidence CHECK(transport_attested_at IS NULL OR
  (observer_denied_at IS NOT NULL AND owner_manifest_at IS NOT NULL AND observer_denied_at<=owner_manifest_at AND owner_resolve_count=2));

-- A single explicitly user-bound owner RPC. Unknown actions/arguments denied,
-- never adopt another job or accept client-supplied owner or source selectors.
CREATE FUNCTION public.v9_qualification_owner_exact(
 p_permit uuid,p_run text,p_revision text,p_action text,p_job uuid,
 p_item uuid DEFAULT NULL,p_text text DEFAULT NULL,p_bytes text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits; uid uuid; r jsonb; a record; c uuid;
BEGIN
 uid:=hoopcheck_export_private.verified_owner();
 IF uid IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits
 WHERE id=p_permit AND run_id=p_run AND revision=p_revision AND owner_id=uid AND job_id=p_job FOR UPDATE NOWAIT;
 IF NOT FOUND OR auth.jwt()->>'session_id' IS DISTINCT FROM p.session_id::text OR
   NOT hoopcheck_v9_qualification_private.bound_phase(p,p.phase) OR
   p_action IS NULL OR p_action NOT IN ('admit','publish','request','status','rows','manifest','resolve','cancel') OR
   (p_action='resolve') IS DISTINCT FROM (p_item IS NOT NULL) OR
   (p_action='publish') IS DISTINCT FROM (p_text IS NOT NULL AND p_bytes IS NOT NULL) OR
   (p_action<>'publish' AND (p_text IS NOT NULL OR p_bytes IS NOT NULL))
 THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
 CASE p_action
 WHEN 'admit' THEN
  IF p.phase<>'provenance' THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO a FROM hoopcheck_v9_qualification_private.admit_exact(p.id,p.request_id,p.post_id,NULL,p.submission_sha);
  IF a.outcome IS DISTINCT FROM 'admitted' OR a.admission_id IS NULL THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('status','admitted','admission_id',a.admission_id);
 WHEN 'publish' THEN
  IF p.phase<>'claimed' OR octet_length(p_bytes)>90000 OR char_length(p_text)>1000 THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  c:=hoopcheck_v9_qualification_private.publish_exact(p.id,p.admission_id,p.post_id,NULL,p.submission_sha,p_text,p_bytes);
  IF c IS NULL THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('status','published','comment_id',c);
 WHEN 'request','status','rows','cancel' THEN
  IF p_action='cancel' AND p.transport_attested_at IS NULL
  THEN RAISE EXCEPTION 'Qualification cleanup requires exact recovery' USING ERRCODE='42501'; END IF;
  RETURN hoopcheck_v9_qualification_private.owner_action_exact(p.id,CASE WHEN p_action='rows' THEN 'download' ELSE p_action END,p.job_id,0);
 WHEN 'manifest' THEN
  IF p.phase<>'ready' OR p.owner_manifest_at IS NOT NULL THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  r:=hoopcheck_v9_qualification_private.manifest_exact(p.id,p.job_id,NULL);
  IF jsonb_array_length(r->'items')<>1 OR r->'items'->0->>'id' IS DISTINCT FROM p.item_id::text OR r->'items'->0->>'media_type' IS DISTINCT FROM 'image/jpeg'
  OR (r->'items'->0->>'bytes')::int IS DISTINCT FROM p.media_bytes OR r->>'next_after' IS NOT NULL
  THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  UPDATE hoopcheck_v9_qualification_private.permits SET owner_manifest_at=clock_timestamp() WHERE id=p.id AND owner_manifest_at IS NULL;
  RETURN r;
 WHEN 'resolve' THEN
  -- Exact owner may resolve before manifest if it already knows the bound item.
  -- Attestation still requires observer proof before any owner consumption.
  IF p.phase<>'ready' OR p.owner_resolve_count>=2 OR p.item_id IS DISTINCT FROM p_item
  THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  r:=hoopcheck_v9_qualification_private.resolve_exact(p.id,p.owner_id,p.job_id,p.item_id);
  IF r IS NULL THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  UPDATE hoopcheck_v9_qualification_private.permits SET owner_resolve_count=owner_resolve_count+1 WHERE id=p.id AND owner_resolve_count=p.owner_resolve_count;
  IF NOT FOUND THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  RETURN r;
 END CASE;
 RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501';
END $f$;
REVOKE ALL ON FUNCTION public.v9_qualification_owner_exact(uuid,text,text,text,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

-- This authentic signed outsider is independently verified; it must be the
-- exact preauthorized disposable observer. Actual owner wrapper calls are
-- exercised internally and must raise 42501, no payload is returned.
CREATE FUNCTION public.v9_qualification_observer_exact(p_permit uuid,p_run text,p_revision text,p_job uuid,p_item uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits; uid uuid; denied_manifest boolean:=false; denied_resolve boolean:=false;
BEGIN
 uid:=hoopcheck_export_private.verified_owner();
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p_permit AND run_id=p_run AND revision=p_revision) THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit AND run_id=p_run AND revision=p_revision AND job_id=p_job AND item_id=p_item FOR UPDATE NOWAIT;
 IF NOT FOUND OR uid IS NULL OR uid IS DISTINCT FROM p.observer_id OR uid=p.owner_id OR
   auth.jwt()->>'session_id' IS DISTINCT FROM p.observer_session_id::text OR
   auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR p.state<>'provider-reviewed' OR p.phase<>'ready' OR p.expires_at<=clock_timestamp()
 OR p.owner_resolve_count<>0 OR p.owner_manifest_at IS NOT NULL OR p.observer_denied_at IS NOT NULL
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=uid AND u.email='export-v9-observer-'||p.id::text||'@example.invalid' AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS FALSE)
 OR NOT coalesce(hoopcheck_comment_attachment_private.live(uid,p.observer_session_id),false)
 THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
 BEGIN
  PERFORM public.v9_qualification_owner_exact(p.id,p.run_id,p.revision,'manifest',p.job_id,NULL,NULL,NULL);
 EXCEPTION WHEN insufficient_privilege THEN denied_manifest:=true; END;
 BEGIN
  PERFORM public.v9_qualification_owner_exact(p.id,p.run_id,p.revision,'resolve',p.job_id,p.item_id,NULL,NULL);
 EXCEPTION WHEN insufficient_privilege THEN denied_resolve:=true; END;
 IF NOT denied_manifest OR NOT denied_resolve OR hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid
 THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
 UPDATE hoopcheck_v9_qualification_private.permits SET observer_denied_at=clock_timestamp() WHERE id=p.id AND observer_denied_at IS NULL;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION public.v9_qualification_observer_exact(uuid,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Service calls carry no mutable owner, object, text, media or job selector.
-- Exact reviewed runner must separately attest signed transport outcome.
CREATE FUNCTION public.v9_qualification_worker_exact(p_permit uuid,p_run text,p_revision text,p_action text,
 p_receipt_sha text DEFAULT NULL,p_receipt_bytes integer DEFAULT NULL,p_manifest_denied text DEFAULT NULL,p_resolve_denied text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits; r record;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit AND run_id=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 IF NOT FOUND OR p_action IS NULL OR p_action NOT IN ('claim','text','work','bound-item','attest') OR
 NOT hoopcheck_v9_qualification_private.bound_phase(p,p.phase) OR
 (p_action<>'attest' AND num_nonnulls(p_receipt_sha,p_receipt_bytes,p_manifest_denied,p_resolve_denied)<>0)
 THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
 CASE p_action
 WHEN 'claim' THEN
  SELECT * INTO r FROM hoopcheck_v9_qualification_private.claim_exact(p.id,p.owner_id,p.admission_id,p.submission_sha,p.canonical_sha,'image/jpeg',p.id);
  IF r.outcome IS DISTINCT FROM 'claimed' OR r.object_id IS DISTINCT FROM p.object_id OR r.review_id IS DISTINCT FROM p.id THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  RETURN 'claimed';
 WHEN 'text' THEN
  IF hoopcheck_v9_qualification_private.record_text_exact(p.id,p.owner_id,p.admission_id,p.id,p.text_sha) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  RETURN 'recorded';
 WHEN 'work' THEN RETURN hoopcheck_v9_qualification_private.work_one_exact(p.id,p.run_id,p.revision);
 WHEN 'bound-item' THEN
  -- Exact service metadata only, before owner consumes either signed read.
  -- Do not condition the owner's read on observer completion: the outsider
  -- must be refused while the actual owner is still independently eligible.
  IF p.phase<>'ready' OR p.item_id IS NULL OR p.owner_manifest_at IS NOT NULL OR p.owner_resolve_count<>0 OR p.observer_denied_at IS NOT NULL
  THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  RETURN p.item_id::text;
 WHEN 'attest' THEN
  IF p.phase<>'ready' OR p.transport_attested_at IS NOT NULL OR p.owner_resolve_count<>2 OR p.owner_manifest_at IS NULL OR p.observer_denied_at IS NULL OR p.observer_denied_at>p.owner_manifest_at OR
   p_receipt_sha IS DISTINCT FROM p.canonical_sha OR p_receipt_bytes IS DISTINCT FROM p.media_bytes OR p_manifest_denied IS DISTINCT FROM '42501' OR p_resolve_denied IS DISTINCT FROM '42501'
   OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=p.job_id)<>(CASE WHEN p.expected_posting_activity THEN 6 ELSE 5 END)
   OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=p.job_id AND section='profile' AND payload->>'id'=p.owner_id::text)<>1
   OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=p.job_id AND section='player_posts' AND payload->>'id'=p.post_id::text)<>1
   OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=p.job_id AND section='feed_comments' AND payload->>'id'=p.comment_id::text AND payload->>'post_id'=p.post_id::text AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(payload->>'body','UTF8')),'hex')=p.text_sha)<>1
   OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=p.job_id AND section='own_comment_attachments' AND payload->>'attachment_id'=p.object_id::text AND payload->>'post_id'=p.post_id::text AND payload->>'comment_id'=p.comment_id::text AND payload->>'media_type'='image/jpeg')<>1
   OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=p.job_id AND section='chat_attachment_scope_receipt' AND payload->>'owned_dm_count'='0' AND payload->>'owned_group_count'='0' AND payload->>'attachment_metadata_complete'='true' AND payload->>'original_media_included'='false' AND payload->>'account_wide_complete'='false')<>1
   OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=p.job_id AND section='posting_activity')<>(CASE WHEN p.expected_posting_activity THEN 1 ELSE 0 END)
  THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  UPDATE hoopcheck_v9_qualification_private.permits SET transport_attested_at=clock_timestamp() WHERE id=p.id AND transport_attested_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501'; END IF;
  RETURN 'attested';
 END CASE;
 RAISE EXCEPTION 'Qualification unavailable' USING ERRCODE='42501';
END $f$;
REVOKE ALL ON FUNCTION public.v9_qualification_worker_exact(uuid,text,text,text,text,integer,text,text) FROM PUBLIC,anon,authenticated,service_role;

-- EXACT BODY: supabase/candidates/hoopfeed_comment_attachment_v9_qualification_cleanup_review_only.sql
-- REVIEW ONLY: no real deletion, no forced expiry, no grants.
-- Supported canonical signed owner post/comment deletion requires independently
-- verified live Test cascade graph and separate exact approval. This candidate
-- supplies only read-only preflight, exact natural expiry/receipt maintenance,
-- and terminal evidence preserving all historical permit/provider facts.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
ALTER TABLE hoopcheck_v9_qualification_private.permits
 ADD COLUMN cleanup_catalog_sha text CHECK(cleanup_catalog_sha ~ '^[0-9a-f]{64}$'),
 ADD COLUMN cleanup_authorized_at timestamptz,
 ADD COLUMN cleanup_run_id text UNIQUE CHECK(cleanup_run_id ~ '^[0-9]+$'),
 ADD COLUMN cleanup_revision text CHECK(cleanup_revision ~ '^[0-9a-f]{40}$'),
 ADD COLUMN seal_run_id text UNIQUE CHECK(seal_run_id ~ '^[0-9]+$'),
 ADD COLUMN seal_revision text CHECK(seal_revision ~ '^[0-9a-f]{40}$'),
 ADD CONSTRAINT v9_qual_cleanup_approval CHECK(num_nonnulls(cleanup_catalog_sha,cleanup_authorized_at,cleanup_run_id,cleanup_revision) IN (0,4)),
 ADD CONSTRAINT v9_qual_seal_approval CHECK(num_nonnulls(seal_run_id,seal_revision) IN (0,2) AND (seal_run_id IS NULL OR (cleanup_run_id IS NOT NULL AND seal_run_id<>cleanup_run_id)));
-- Approval/cascade digest has NO public write route. No arbitrary caller
-- assertion or generic schema hash permits owner deletion. Future operator
-- must bind the independently reviewed exact Test FK/RLS/grant graph and
-- exact synthetic artifact identity before supplying separate approval.
CREATE FUNCTION hoopcheck_v9_qualification_private.cleanup_controls(p hoopcheck_v9_qualification_private.permits)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF p.project_ref IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR p.state NOT IN ('held','provider-reviewed')
 OR p.cleanup_catalog_sha IS NULL OR p.cleanup_authorized_at IS NULL OR p.cleanup_run_id IS NULL OR p.cleanup_revision IS NULL
 THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision) THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,public.account_deletion_requests IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RETURN false; END IF;
 RETURN EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy q WHERE q.singleton AND NOT q.enabled AND NOT q.lifecycle_accepted)
 AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits q WHERE q.singleton AND NOT q.accepted)
 AND EXISTS(SELECT FROM hoopcheck_export_private.policy q WHERE q.singleton AND NOT q.enabled AND q.scope_version IS NULL AND q.download_ttl IS NULL AND q.max_attempts IS NULL AND q.retry_delay IS NULL AND q.request_interval IS NULL AND q.max_rows IS NULL)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy q WHERE q.singleton AND NOT q.enabled AND NOT q.signed_transport_accepted AND NOT q.client_compatibility_accepted)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy q WHERE q.singleton AND NOT q.enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy q WHERE q.singleton AND NOT q.enabled AND q.accepted_scope IS NULL AND q.max_objects IS NULL)
 AND EXISTS(SELECT FROM hoopcheck_export_private.media_policy q WHERE q.singleton AND NOT q.enabled AND q.max_objects IS NULL AND q.max_file_bytes IS NULL)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy q WHERE q.singleton AND NOT q.enabled)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config q WHERE q.singleton AND NOT q.worker_enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 AND coalesce(hoopcheck_deletion_private.apple_step6_fresh_history_matches(),false)
 AND (SELECT count(*) FROM public.account_deletion_requests WHERE status IN ('pending','processing','failed'))=2
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.status IN ('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id) AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id))
 AND NOT EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 AND NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.state IN ('queued','ready') AND (j.id IS DISTINCT FROM p.job_id OR j.owner_id IS DISTINCT FROM p.owner_id OR j.scope_version IS DISTINCT FROM 'owned-records-v9-comment-media'));
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.cleanup_controls(hoopcheck_v9_qualification_private.permits) FROM PUBLIC,anon,authenticated,service_role;

-- Read-only known exact artifact preflight. Does NOT establish full FK/ACL
-- cascade safety; installer must independently verify catalog digest and
-- ensure only synthetic rows are affected. No raw records/bytes exposed.
CREATE FUNCTION public.v9_qualification_cleanup_preflight(p_permit uuid,p_run text,p_revision text,p_catalog_sha text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits; uid uuid;
BEGIN
 uid:=hoopcheck_export_private.verified_owner();
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit AND cleanup_run_id=p_run AND cleanup_revision=p_revision AND owner_id=uid FOR UPDATE NOWAIT;
 IF NOT FOUND OR uid IS NULL OR auth.jwt()->>'session_id' IS DISTINCT FROM p.session_id::text OR p.cleanup_catalog_sha IS DISTINCT FROM p_catalog_sha OR
 NOT hoopcheck_v9_qualification_private.cleanup_controls(p) OR
 NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.id=p.job_id AND j.owner_id=p.owner_id AND j.scope_version='owned-records-v9-comment-media' AND j.state IN ('cancelled','expired') AND j.row_count=0)
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM public.feed_posts f WHERE f.id=p.post_id AND f.author_id IS DISTINCT FROM uid)
 OR EXISTS(SELECT FROM public.feed_post_comments c WHERE c.post_id=p.post_id AND (c.id IS DISTINCT FROM p.comment_id OR c.author_id IS DISTINCT FROM uid OR c.parent_id IS NOT NULL))
 OR EXISTS(SELECT FROM public.feed_post_comments c WHERE c.parent_id=p.comment_id)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media m WHERE m.owner IS DISTINCT FROM uid OR m.admission_id IS DISTINCT FROM p.admission_id OR m.comment_id IS DISTINCT FROM p.comment_id)
 THEN RAISE EXCEPTION 'Qualification cleanup held' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('status','known-scope-only','post_id',p.post_id,'comment_id',p.comment_id,
  'post_present',EXISTS(SELECT FROM public.feed_posts f WHERE f.id=p.post_id AND f.author_id=uid),
  'comment_present',EXISTS(SELECT FROM public.feed_post_comments c WHERE c.id=p.comment_id AND c.post_id=p.post_id AND c.author_id=uid));
END $f$;
REVOKE ALL ON FUNCTION public.v9_qualification_cleanup_preflight(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.v9_qualification_cleanup_exact(p_permit uuid,p_run text,p_revision text,p_catalog_sha text,p_action text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits; n integer;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Qualification cleanup held' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_permit AND ((cleanup_run_id=p_run AND cleanup_revision=p_revision) OR (p_action='prune-seal' AND seal_run_id=p_run AND seal_revision=p_revision)) FOR UPDATE NOWAIT;
 IF NOT FOUND OR p.cleanup_catalog_sha IS DISTINCT FROM p_catalog_sha OR NOT hoopcheck_v9_qualification_private.cleanup_controls(p)
 THEN RAISE EXCEPTION 'Qualification cleanup held' USING ERRCODE='42501'; END IF;
 IF p_action='authorize-lockdown' THEN
  -- Read-only control proof for the separately approved exact Auth action.
  -- Never authorize disabling an arbitrary user or while owned source remains.
  IF NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.owner_id AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.email_confirmed_at IS NOT NULL)
  OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.observer_id AND u.email='export-v9-observer-'||p.id::text||'@example.invalid' AND u.email_confirmed_at IS NOT NULL)
  OR p.owner_id=p.observer_id OR EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id)
  OR EXISTS(SELECT FROM public.feed_post_comments WHERE id=p.comment_id OR post_id=p.post_id)
  OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
  OR EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.id=p.job_id AND (j.owner_id IS DISTINCT FROM p.owner_id OR j.state NOT IN ('cancelled','expired') OR j.row_count IS DISTINCT FROM 0::bigint))
  OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
  OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=p.job_id)
  THEN RETURN 'held'; END IF;
  RETURN 'lockdown-ready';
 ELSIF p_action='expire-job' THEN
  -- Only canonical natural expiry of exact already-ready job. Queued jobs
  -- never expire here; they require separately approved exact cancellation.
  IF NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND owner_id=p.owner_id AND scope_version='owned-records-v9-comment-media' AND state='ready' AND expires_at<=clock_timestamp() FOR UPDATE NOWAIT)
  THEN RETURN 'held'; END IF;
  PERFORM hoopcheck_export_private.expire_job(p.job_id);
  IF NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND owner_id=p.owner_id AND state='expired' AND row_count=0)
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=p.job_id)
  THEN RAISE EXCEPTION 'Qualification expiry not confirmed'; END IF;
  UPDATE hoopcheck_v9_qualification_private.permits SET state='held' WHERE id=p.id;
  RETURN 'expired';
 ELSIF p_action='prune-seal' THEN
  -- No forced expiry, no generic cleanup of other rows. Canonical prune is
  -- permitted only when at most one exact journal remains, naturally expired.
  LOCK TABLE hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media IN ACCESS EXCLUSIVE MODE NOWAIT;
  IF NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=0)
  OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
  OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal j WHERE j.admission_id IS DISTINCT FROM p.admission_id OR j.owner IS DISTINCT FROM p.owner_id OR j.request_id IS DISTINCT FROM p.request_id OR j.object_id IS DISTINCT FROM p.object_id OR NOT j.inline_transport OR j.expires_at>statement_timestamp())
  OR (SELECT count(*) FROM hoopcheck_comment_attachment_private.journal)>1
  OR EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id)
  OR EXISTS(SELECT FROM public.feed_post_comments WHERE id=p.comment_id OR post_id=p.post_id)
  OR EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.id=p.job_id AND (j.owner_id IS DISTINCT FROM p.owner_id OR j.state NOT IN ('cancelled','expired') OR j.row_count IS DISTINCT FROM 0::bigint))
  OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
  OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=p.job_id)
  OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.owner_id AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.banned_until>clock_timestamp())
  OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.observer_id AND u.email='export-v9-observer-'||p.id::text||'@example.invalid' AND u.banned_until>clock_timestamp())
  OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(p.owner_id,p.observer_id))
  THEN RETURN 'held'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_comment_attachment_private.prune_expired_inline_receipts()')) IS DISTINCT FROM '0d7e0a6f8bb283a3ce09038d6dd6803c'
  THEN RAISE EXCEPTION 'Canonical cleanup source mismatch'; END IF;
  n:=hoopcheck_comment_attachment_private.prune_expired_inline_receipts();
  IF n NOT BETWEEN 0 AND 1 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
  OR hoopcheck_v9_qualification_private.seal_absent(p.id,p.run_id,p.revision) IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Qualification cleanup not confirmed'; END IF;
  -- Terminal cleanup status is separate from signed transport attestation; a
  -- failed attempt may eventually seal without ever becoming qualified.
  RETURN CASE WHEN p.transport_attested_at IS NULL THEN 'sealed-unqualified' ELSE 'sealed-attested' END;
 END IF;
 RAISE EXCEPTION 'Qualification cleanup held' USING ERRCODE='42501';
END $f$;
REVOKE ALL ON FUNCTION public.v9_qualification_cleanup_exact(uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;

-- EXACT REVIEWED MANAGED-CRON FENCE V2 (no activation or grants).
DO $pre$
BEGIN
 IF current_user<>'postgres' OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NULL OR to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NOT NULL
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits)
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('public.run_account_export_worker()')
 AND md5(prosrc)='2804775630ebcd1fb86a894159787f74' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()') AND md5(prosrc)='10995aee34cf78b7f7f7628e61d7ccd6' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 THEN RAISE EXCEPTION 'V9 scheduler preimage held';END IF;
END $pre$;
CREATE TABLE hoopcheck_v9_qualification_private.scheduler_fence(
 singleton boolean PRIMARY KEY CHECK(singleton),state text NOT NULL DEFAULT 'off' CHECK(state IN('off','held','released')),
 permit_id uuid UNIQUE,run_id text CHECK(run_id~'^[0-9]+$'),revision text CHECK(revision~'^[0-9a-f]{40}$'),
 approval_sha text CHECK(approval_sha~'^[0-9a-f]{64}$'),armed_at timestamptz,terminal_sha text CHECK(terminal_sha~'^[0-9a-f]{64}$'),released_at timestamptz,
 CHECK((state='off' AND num_nonnulls(permit_id,run_id,revision,approval_sha,armed_at,terminal_sha,released_at)=0)
 OR (state='held' AND num_nonnulls(permit_id,run_id,revision,approval_sha,armed_at)=5 AND terminal_sha IS NULL AND released_at IS NULL)
 OR (state='released' AND num_nonnulls(permit_id,run_id,revision,approval_sha,armed_at,terminal_sha,released_at)=7 AND released_at>=armed_at))
);
INSERT INTO hoopcheck_v9_qualification_private.scheduler_fence(singleton) VALUES(true);
ALTER TABLE hoopcheck_v9_qualification_private.scheduler_fence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_v9_qualification_private.scheduler_fence FROM PUBLIC,anon,authenticated,service_role;
-- Only the owner/operator after separate explicit reviewed approval. No actor,
-- permit or provider action is created. This one-use fence must precede provisioning.
CREATE FUNCTION hoopcheck_v9_qualification_private.arm_scheduler_fence(p_id uuid,p_run text,p_revision text,p_approval_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF current_user<>'postgres' OR p_id IS NULL OR p_run IS NULL OR p_run !~ '^[0-9]+$' OR p_revision IS NULL OR p_revision !~ '^[0-9a-f]{40}$' OR p_approval_sha IS NULL OR p_approval_sha !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN ('queued','ready'))
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 THEN RETURN false;END IF;
 UPDATE hoopcheck_v9_qualification_private.scheduler_fence SET state='held',permit_id=p_id,run_id=p_run,revision=p_revision,approval_sha=p_approval_sha,armed_at=clock_timestamp()
 WHERE singleton AND state='off'; RETURN FOUND;
EXCEPTION WHEN lock_not_available THEN RETURN false;
END $f$;
-- Terminal proof is an independently approved digest, never evidence by itself.
-- Unknown/no permit and expired/failed/held attempts STAY HELD, no auto-release.
CREATE FUNCTION hoopcheck_v9_qualification_private.release_scheduler_fence(p_id uuid,p_run text,p_revision text,p_terminal_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits;
BEGIN
 IF current_user<>'postgres' OR p_terminal_sha IS NULL OR p_terminal_sha !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.inline_comment_items,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,public.account_deletion_requests IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RETURN false; END IF;
 LOCK TABLE auth.users,auth.sessions,auth.refresh_tokens,public.feed_posts,public.feed_post_comments,public.feed_posting_activity IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p_id AND run_id=p_run AND revision=p_revision) THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_id AND run_id=p_run AND revision=p_revision AND state='sealed';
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
 IF p.id IS NULL OR p.cleanup_run_id IS NULL OR p.seal_run_id IS NULL OR p.observer_id IS NULL OR p.owner_id=p.observer_id
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.owner_id AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.banned_until>clock_timestamp())
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.observer_id AND u.email='export-v9-observer-'||p.id::text||'@example.invalid' AND u.banned_until>clock_timestamp())
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id::text IN(p.owner_id::text,p.observer_id::text))
 OR EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id)
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE id=p.comment_id OR post_id=p.post_id)
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE id<>p.id AND state<>'sealed')
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN ('queued','ready') OR (id=p.job_id AND (owner_id IS DISTINCT FROM p.owner_id OR state NOT IN ('cancelled','expired') OR row_count IS DISTINCT FROM 0::bigint)))
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=p.job_id)
 THEN RETURN false; END IF;
 -- Explicit ACL scan includes every new public and private qualification function.
 IF EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
 WHERE ((n.nspname='public' AND f.proname LIKE 'v9_qualification_%') OR n.nspname='hoopcheck_v9_qualification_private')
 AND (has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE') OR has_function_privilege('service_role',f.oid,'EXECUTE')))
 THEN RETURN false;END IF;
 UPDATE hoopcheck_v9_qualification_private.scheduler_fence SET state='released',terminal_sha=p_terminal_sha,released_at=clock_timestamp()
 WHERE singleton AND state='held'; RETURN FOUND;
EXCEPTION WHEN lock_not_available THEN RETURN false;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_qualification_private.arm_scheduler_fence(uuid,text,text,text),hoopcheck_v9_qualification_private.release_scheduler_fence(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.run_account_export_worker() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE legacy text; additional text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;

 -- Exact Test-only scheduler fence: hold before legacy expiry or any prune.
 BEGIN
  LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE MODE NOWAIT;
 EXCEPTION WHEN lock_not_available THEN RETURN 'disabled'; END;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state IN ('off','released'))
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>'sealed') THEN RETURN 'disabled'; END IF;
 legacy:=hoopcheck_export_private.work_one();
 -- Retention still runs if V9 intake was paused. A v9 cleanup error must not
 -- roll back a correctly completed v5 job.
 BEGIN
  PERFORM hoopcheck_comment_attachment_private.prune_expired_inline_receipts();
 EXCEPTION WHEN OTHERS THEN NULL;
 END;
 IF NOT hoopcheck_export_private.comment_v9_ready() THEN RETURN legacy; END IF;
 BEGIN
  additional:=hoopcheck_export_private.work_one_comment_v9();
 EXCEPTION WHEN OTHERS THEN additional:='retry';
 END;
 IF additional IN ('failed','retry') AND legacy NOT IN ('failed','retry') THEN RETURN additional; END IF;
 IF legacy='idle' AND additional='ready' THEN RETURN additional; END IF;
 RETURN legacy;
END $f$;
-- Existing direct service-role entry must obey the same pre-effect barrier.
CREATE OR REPLACE FUNCTION hoopcheck_export_private.work_one() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE pol hoopcheck_export_private.policy%ROWTYPE; j hoopcheck_export_private.jobs%ROWTYPE; n bigint; attachment_receipt jsonb; expired_id uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 -- Exact Test-only scheduler fence: hold before legacy expiry or any prune.
 BEGIN
  LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE MODE NOWAIT;
 EXCEPTION WHEN lock_not_available THEN RETURN 'disabled'; END;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state IN ('off','released'))
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>'sealed') THEN RETURN 'disabled'; END IF;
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
 SELECT x.section,x.payload FROM hoopcheck_export_private.notification_activity_owned(j.owner_id) x WHERE j.scope_version='owned-records-v5-comment-checks'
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
END $f$;

DO $installed$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='hoopcheck_v9_qualification_private' AND pg_get_userbyid(n.nspowner)='postgres' AND NOT has_schema_privilege('anon',n.oid,'USAGE') AND NOT has_schema_privilege('authenticated',n.oid,'USAGE') AND NOT has_schema_privilege('service_role',n.oid,'USAGE'))
 OR NOT EXISTS(SELECT FROM pg_class c WHERE c.oid='hoopcheck_v9_qualification_private.permits'::regclass AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres' AND c.relacl::text='{postgres=arwdDxtm/postgres}') OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits)
 OR NOT EXISTS(SELECT FROM pg_class c WHERE c.oid='hoopcheck_v9_qualification_private.scheduler_fence'::regclass AND c.relrowsecurity AND c.relowner='postgres'::regrole AND c.relacl::text='{postgres=arwdDxtm/postgres}')
 OR (SELECT count(*) FROM hoopcheck_v9_qualification_private.scheduler_fence)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='off' AND num_nonnulls(permit_id,run_id,revision,approval_sha,armed_at,terminal_sha,released_at)=0)
 OR (SELECT count(*) FROM (VALUES
 ('hoopcheck_v9_qualification_private','notification_history_held','66ccb58fce0d8745abc40b19a20e0296'),
 ('hoopcheck_v9_qualification_private','exact_live','7ee750b79456c9d41216250cec9ac798'),
 ('public','v9_qualification_reserve_exact','c9568905ebcef1ff5e7a4efa133a19fb'),
 ('public','v9_qualification_reviewing_exact','4a623d9cca5b835fd7142cab2dba4d7a'),
 ('public','v9_qualification_record_provider_exact','5f2f1cf3694564815560a30009977058'),
 ('hoopcheck_v9_qualification_private','seal_absent','3a25c97d8ce666bd36f9f6b5bafb41d7'),
 ('hoopcheck_v9_qualification_private','bound_phase','3bcb54f916706dc19d90c30a6b6aeaa2'),
 ('hoopcheck_v9_qualification_private','qual_transport_exact','590b92d6d14fcb18efb4f6d911390cdf'),
 ('hoopcheck_v9_qualification_private','admit_exact','8ddee88755439ae9f5caa77cc67baddd'),
 ('hoopcheck_v9_qualification_private','claim_exact','968ed33d610ad94fd9eae7f5e0ba714c'),
 ('hoopcheck_v9_qualification_private','record_text_exact','a0620cee15cbc71687157379f66d845d'),
 ('hoopcheck_v9_qualification_private','publish_exact','72018bc71546fc858494787612bff1ae'),
 ('hoopcheck_v9_qualification_private','record_approval_exact','72b1ed914d782efcb4c9f26d38a76bea'),
 ('hoopcheck_v9_qualification_private','work_one_exact','8ba93f64ec595f58da9c523080859b3e'),
 ('hoopcheck_v9_qualification_private','owner_action_exact','54ac5793856bb0b99f9af75935d88df0'),
 ('hoopcheck_v9_qualification_private','manifest_exact','f731798313413935b448a9b050b91250'),
 ('hoopcheck_v9_qualification_private','resolve_exact','d660934b9e14c08a694b2e101203a764'),
 ('public','v9_qualification_owner_exact','6ccba6f1152a33b45d1361b466e03a40'),
 ('public','v9_qualification_observer_exact','f6780a14d49d056025125835c22d23fc'),
 ('public','v9_qualification_worker_exact','e7a33109135667ca802e0eecf4f8f493'),
 ('hoopcheck_v9_qualification_private','cleanup_controls','785c02136a6750b8c83f66267d0f59e8'),
 ('public','v9_qualification_cleanup_preflight','c2cbd0245f5ea2413e6ef61f885e666c'),
 ('public','v9_qualification_cleanup_exact','182e694607a381f9edb0cb30bd905ed9')
,
 ('hoopcheck_v9_qualification_private','arm_scheduler_fence','e65aef7dc83a4eb513ebded3dd1d5d30')
,
 ('hoopcheck_v9_qualification_private','release_scheduler_fence','e0dd21eb5bed5c8ef40fa50c85938e78')
,
 ('hoopcheck_v9_qualification_private','app_review_broker_no_effect','7fb873197ff319540038dade5ae542c9')
 ) v(schema_name,function_name,body_md5) JOIN pg_namespace n ON n.nspname=v.schema_name JOIN pg_proc p ON p.pronamespace=n.oid AND p.proname=v.function_name WHERE md5(p.prosrc)=v.body_md5 AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres}' AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE') AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))<>26
 OR NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc f ON f.oid=t.tgfoid JOIN pg_namespace n ON n.oid=f.pronamespace WHERE t.tgrelid='hoopcheck_comment_attachment_private.journal'::regclass AND t.tgname='zz_v9_qualification_transport' AND t.tgenabled='O' AND NOT t.tgisinternal AND n.nspname='hoopcheck_v9_qualification_private' AND f.proname='qual_transport_exact')
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='hoopcheck_comment_attachment_private.journal'::regclass AND tgname='inline_admission_mode' AND tgenabled='O' AND NOT tgisinternal)
 THEN RAISE EXCEPTION 'V9 dormant catalog proof mismatch'; END IF; END $installed$;
DO $after$ BEGIN IF (WITH
v5_bad AS (
 SELECT * FROM hoopcheck_export_private.v5_qualification_permit
 WHERE permit_id='2f6f1704-589b-43bc-857b-05dd94b7ecf6'
 AND job_id='46a1c7f4-e1fa-4b97-8ad5-73d8ad9f7e7a'
 AND github_run=52136583568 AND revision='a4091db906216a6f4851fb7115929beaa5ba0fdc'
 AND state='failed' AND owner_id IS NULL AND session_id IS NULL AND NOT ready_ttl_checked
 AND expires_at='2026-12-27 16:35:08.916615+00'::timestamptz
), v5_good AS (
 SELECT * FROM hoopcheck_export_private.v5_qualification_permit
 WHERE permit_id='4b269144-998a-4d3a-a517-38fe38922b99'
 AND job_id='e7779833-cb1a-4605-afac-a1df76991eca'
 AND github_run=52146242029 AND revision='3fc38748afead8bc22c8bb7a52f463b2563178ef'
 AND state='qualified' AND owner_id IS NOT NULL AND session_id IS NULL AND ready_ttl_checked
 AND expires_at<=clock_timestamp()
), v5_job AS (
 SELECT j.* FROM hoopcheck_export_private.jobs j JOIN v5_good g ON g.job_id=j.id AND g.owner_id=j.owner_id
 WHERE j.scope_version='owned-records-v5-comment-checks' AND j.state='cancelled' AND j.row_count=0 AND j.attempts=1
), dm2_good AS (
 SELECT * FROM hoopcheck_notification_retry_private.permit
 WHERE singleton AND permit_id='5e1e6751-10fd-4a75-aad2-2301e322be85'
 AND github_run=52241359460 AND revision='b3cc1a517bb5edc596381429f78528fabebf2554'
 AND expires_at='2026-12-28T06:53:37.356Z'::timestamptz
 AND state='sealed' AND proof_complete AND NOT scope_installed AND conversation_id IS NOT NULL
), pins(sig,body,definer,vol,acl) AS (VALUES
 ('public.account_export_v5_qualification_once(uuid,bigint,text,text,uuid,uuid)','2fba3a5555f7bbef20851b84058d4199',true,'v','{postgres=X/postgres}'),
 ('hoopcheck_export_private.v5_qualification_job_guard()','bc1262bd19733f6af0634c8b94c85c7a',true,'v','{postgres=X/postgres}'),
 ('hoopcheck_export_private.work_one()','c696c55083880fb5dd8779140c7ecee8',true,'v','{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_export_private.work_one_comment_v9()','7e2ab9ba705f5a5fc794cf2e375b7e6f',true,'v','{postgres=X/postgres}'),
 ('hoopcheck_export_private.notification_activity_owned(uuid)','c012ef661eee97c90a2259b0a55f3c3a',false,'s','{postgres=X/postgres}'),
 ('public.run_account_export_worker()','e1e347c1d8bc73a55fd79475ee2d51a1',true,'v','{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_export_private.comment_v9_ready()','18dccd5b0054e1b4478f40b0a3238c77',false,'s','{postgres=X/postgres}'),
 ('public.account_export_job_v9(text,uuid,bigint,text)','a2368b940b09b403e8cd561540e9bcbe',true,'v','{postgres=X/postgres}'),
 ('hoopcheck_comment_attachment_private.inline_allowed()','2bce8c194c2585b15c4c4b2d1b7f013f',false,'s','{postgres=X/postgres}'),
 ('hoopcheck_comment_attachment_private.inline_admission_mode()','1ef69302faa9205c44295fe318a17f13',false,'v','{postgres=X/postgres}'),
 ('hoopcheck_comment_attachment_private.prune_expired_inline_receipts()','0d7e0a6f8bb283a3ce09038d6dd6803c',false,'v','{postgres=X/postgres}'),
 ('public.notification_dm2_qualification_once(uuid,bigint,text,text,jsonb)','ba9adb2786ea7914c33d8809b8cd19f4',true,'v','{postgres=X/postgres}'),
 ('public.notification_dm2_recovery_authorize(bigint,text,text)','2d00fba632b2905af10416c80a902e2f',true,'v','{postgres=X/postgres}'),
 ('public.notification_dm2_qualification_retry_once(uuid,bigint,text,text,jsonb)','d0530e6590eec1cd035ff69151b76ca5',true,'v','{postgres=X/postgres}')
), checks(name,ok) AS (
 SELECT 'sealed_utc_whole_history_digest', current_setting('timezone')='UTC'
  AND (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY p.permit_id)::text) FROM hoopcheck_export_private.v5_qualification_permit p)='5fd8633976d0acd9f12894458464d61e'
  AND (SELECT md5(to_jsonb(j)::text) FROM hoopcheck_export_private.jobs j WHERE j.id='e7779833-cb1a-4605-afac-a1df76991eca')='b6cd2fdc682c0628475b138d992b5fa0'
  AND (SELECT md5(jsonb_agg(to_jsonb(e) ORDER BY e.id)::text) FROM hoopcheck_export_private.events e WHERE e.job_id='e7779833-cb1a-4605-afac-a1df76991eca')='422ffc22c618a96e4f93b39cf3415c7a'
  AND (SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_retry_private.permit p WHERE singleton)='44c9c1db231a284530a0f2e42ca21ea0'
  AND (SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_retry_private.actor a)='23505303a0bc37b91d3031313340350d'
  AND (SELECT md5(jsonb_agg(to_jsonb(q) ORDER BY q.message_id)::text) FROM hoopcheck_notification_retry_private.physical_proof q)='9c9e15bad25fb3b8117ca80989a5cfb5'
 UNION ALL SELECT 'prior_signed_v5_history', (SELECT count(*) FROM v5_bad)=1 AND (SELECT count(*) FROM v5_good)=1
  AND (SELECT count(*) FROM hoopcheck_export_private.v5_qualification_permit)=2 AND (SELECT count(*) FROM v5_job)=1
  AND (SELECT count(*) FROM hoopcheck_export_private.jobs)=1 AND NOT EXISTS(SELECT FROM hoopcheck_export_private.records)
  AND (SELECT count(*) FROM hoopcheck_export_private.events)=4
  AND (SELECT array_agg(e.event ORDER BY e.id) FROM hoopcheck_export_private.events e JOIN v5_job j ON j.id=e.job_id)=ARRAY['queued','ready','download','cancelled']
  AND EXISTS(SELECT FROM auth.users u JOIN v5_good g ON u.id=g.owner_id WHERE u.email='export-v5-4b269144-998a-4d3a-a517-38fe38922b99@example.invalid' AND u.banned_until>clock_timestamp())
  AND NOT EXISTS(SELECT FROM auth.sessions s JOIN v5_good g ON g.owner_id=s.user_id)
  AND NOT EXISTS(SELECT FROM auth.users WHERE email='export-v5-2f6f1704-589b-43bc-857b-05dd94b7ecf6@example.invalid')
  AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='hoopcheck_export_private.jobs'::regclass AND tgname='v5_qualification_job_guard')
 UNION ALL SELECT 'notification_owner_history_sealed', (SELECT count(*) FROM dm2_good)=1
  AND hoopcheck_notification_retry_private.history_unchanged() IS TRUE
  AND (WITH a AS (
 SELECT 'old_retry' AS lane,a.slot,a.owner_id,a.expected_email,'5e1e6751-10fd-4a75-aad2-2301e322be85' AS permit FROM hoopcheck_notification_retry_private.actor a
 UNION ALL SELECT 'web',a.slot,a.owner_id,a.expected_email,'de76d7dc-3599-4981-892a-27942a94058a' FROM hoopcheck_notification_web_compat_private.actor a
 UNION ALL SELECT 'old_failed','A',r.owner_id,'hc-notification-bd6fdac8-81dd-4055-925b-dfe9acc20568-a@example.invalid','bd6fdac8-81dd-4055-925b-dfe9acc20568' FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton),
 u AS(SELECT a.*,u.id AS actual,u.email=a.expected_email AS email_match,u.raw_app_meta_data->>'hc_notification_fixture_permit'=a.permit AS permit_match,u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot AS slot_match,u.banned_until,u.email_confirmed_at IS NOT NULL AS confirmed,u.role,u.is_anonymous FROM a LEFT JOIN auth.users u ON u.id=a.owner_id),
 pr AS(SELECT a.lane,a.slot,p.id,p.profile_visibility,p.account_type,p.is_adult,p.moderation_status FROM a JOIN public.profiles p ON p.id=a.owner_id),
 mf AS(SELECT a.lane,a.slot,f.id,f.factor_type::text,f.status::text FROM a JOIN auth.mfa_factors f ON f.user_id=a.owner_id),
 expected(lane,n,profiles,mfa,actor_sha,profile_sha,mfa_sha) AS (VALUES
 ('old_failed',1,0,0,'ab1bbd4c969f0bb9df953c1368daf60b','d751713988987e9331980363e24189ce','d751713988987e9331980363e24189ce'),
 ('old_retry',3,3,3,'fd297c3f59e43ca91e95c82fa8283bb6','f973dd775a225c8d344b54f5d824513c','cf2256cf20a8c10b2e7a192d7994d473'),
 ('web',3,3,3,'b0cc35674c7ef6faa8680aa0c08abbf8','a914674e60e8a5ece7674af76d1e6fc5','90e22053e56133720ebde31a949fe965')),
 actual AS (
 SELECT u.lane,count(*) AS n,count(*) FILTER(WHERE actual IS NOT NULL AND email_match AND permit_match AND slot_match AND banned_until>clock_timestamp() AND confirmed AND role='authenticated' AND NOT is_anonymous) AS exact_banned,
 (SELECT count(*) FROM pr WHERE pr.lane=u.lane AND profile_visibility='private' AND account_type='player' AND is_adult AND moderation_status='normal') AS profiles,
 (SELECT count(*) FROM mf WHERE mf.lane=u.lane AND factor_type='totp' AND status='verified') AS mfa,
 md5(jsonb_agg(jsonb_build_array(slot,actual,email_match,permit_match,slot_match,banned_until,confirmed,role,is_anonymous) ORDER BY slot)::text) AS actor_sha,
 (SELECT md5(coalesce(jsonb_agg(jsonb_build_array(slot,id,profile_visibility,account_type,is_adult,moderation_status) ORDER BY slot),'[]'::jsonb)::text) FROM pr WHERE pr.lane=u.lane) AS profile_sha,
 (SELECT md5(coalesce(jsonb_agg(jsonb_build_array(slot,id,factor_type,status) ORDER BY slot,id),'[]'::jsonb)::text) FROM mf WHERE mf.lane=u.lane) AS mfa_sha
 FROM u GROUP BY u.lane),
 ids AS (SELECT permit_id,conversation_id,message_ids FROM hoopcheck_notification_retry_private.permit UNION ALL SELECT permit_id,conversation_id,message_ids FROM hoopcheck_notification_web_compat_private.permit UNION ALL SELECT permit_id,conversation_id,message_ids FROM hoopcheck_notification_qualification_private.permit),
 pins(sig,body,definer,vol,config) AS (VALUES
 ('hoopcheck_notification_web_compat_private.block_guard()','a2dc6ee2e3e35d691545c50bb6970783',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.conversation_guard()','aeaf9abb4b421bcb22d102e0e9c66bcb',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.core_ok()','ac59ef908572035dccdd0f81ef9e0849',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.fences_ok()','b8a531e487ed26f8681e4e79491a84ca',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.history_preimage_ok()','933bb1955cba2864c4036803fa1334e0',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.history_unchanged()','aa3a8273a05ed3b52aed9b9132edcc4b',false,'s',ARRAY['search_path=""','TimeZone=UTC']),
 ('hoopcheck_notification_web_compat_private.legacy_contact_guard()','3380cac4570570615a7c4419bbcb4197',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.marker_scope_ok(uuid)','b67e65e7c418def92db34cd13c68853a',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.message_guard()','f912ae940ec0066b73ef562c01b985f9',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.notice_guard()','bf1fc021e0464f73d287ed4b26d211fa',true,'v',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.only_historical_marker()','2f46736df4ce27e92e9c78be061d845b',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.other_holds()','19ab65207d7fa541a3e1b294fda98fbd',false,'s',ARRAY['search_path=""']),
 ('hoopcheck_notification_web_compat_private.policy_digest(text)','cc9ecb624de44f038367ed4fdd8c3bea',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.policy_pins_ok(boolean)','8f8c7d5d8756d7078dcf167c1dccffa7',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.retirement_graph_ok()','5619b96cee055e7437a6a641c64bd8ba',false,'s',ARRAY['search_path=pg_catalog, public']),
 ('hoopcheck_notification_web_compat_private.signed_slot(text)','1d9aa8a371ec3ff589500348b5ae2a7b',true,'s',ARRAY['search_path=""']),
 ('public.notification_dm2_web_compat_once(uuid, bigint, text, text, jsonb)','038c49c2a743a3bbde2430e84f1cd649',true,'v',ARRAY['search_path=""'])
 )
 SELECT (SELECT count(*) FROM actual x JOIN expected e ON x.lane=e.lane AND x.n=e.n AND x.exact_banned=e.n AND x.profiles=e.profiles AND x.mfa=e.mfa AND x.actor_sha=e.actor_sha AND x.profile_sha=e.profile_sha AND x.mfa_sha=e.mfa_sha)=3
 AND (SELECT count(*) FROM a)=7 AND (SELECT count(DISTINCT owner_id) FROM a)=7
 AND (SELECT count(*) FROM auth.users z WHERE z.raw_app_meta_data?'hc_notification_fixture_permit' OR z.raw_app_meta_data?'hc_notification_fixture_slot')=7
 AND hoopcheck_notification_web_compat_private.marker_scope_ok('de76d7dc-3599-4981-892a-27942a94058a') IS TRUE
 AND NOT EXISTS(SELECT FROM auth.sessions s JOIN a ON a.owner_id=s.user_id)
 AND NOT EXISTS(SELECT FROM auth.refresh_tokens t JOIN a ON a.owner_id::text=t.user_id::text)
 AND EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.permit p WHERE singleton AND p.permit_id='de76d7dc-3599-4981-892a-27942a94058a'
  AND p.github_run=52254966888 AND p.revision='1cb9ac10155dfdf4ff9e159faadb8887a54ea7dc' AND p.expires_at='2026-12-28T08:29:41.363Z'::timestamptz
  AND p.state='sealed' AND p.proof_complete AND p.browser_passed AND NOT p.recovery_claimed AND NOT p.scope_installed AND p.conversation_id IS NOT NULL AND cardinality(p.message_ids)=1
  AND md5(to_jsonb(p)::text)='adff83ec400d3e6479cc5dfeb12d4793'
  AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.physical_proof q WHERE q.message_id=p.message_ids[1] AND q.source_present AND q.notice_present)=1)
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.permit)=1
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.actor)=3
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.physical_proof)=1
 AND (SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_web_compat_private.actor a)='df8c97a9bd1d560c4f9fc6dc6c76057d'
 AND (SELECT md5(jsonb_agg(to_jsonb(q) ORDER BY q.message_id)::text) FROM hoopcheck_notification_web_compat_private.physical_proof q)='6d163e823c8e13120f19bc424d3e6eff'
 AND (SELECT count(*) FROM hoopcheck_notification_web_compat_private.history_pin)=1
 AND EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.history_pin h WHERE singleton AND md5(to_jsonb(h)::text)='f5dc0c13c88174f951b04e5b97d23fbe'
  AND h.permit_md5=(SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_qualification_private.permit p WHERE singleton)
  AND h.actor_md5=(SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_qualification_private.actor a)
  AND h.recovery_md5=(SELECT md5(to_jsonb(r)::text) FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton)
  AND h.signed_permit_md5=(SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_retry_private.permit p WHERE singleton)
  AND h.signed_actor_md5=(SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_retry_private.actor a)
  AND h.signed_proof_md5=(SELECT md5(jsonb_agg(to_jsonb(q) ORDER BY q.message_id)::text) FROM hoopcheck_notification_retry_private.physical_proof q)
  AND h.signed_history_pin_md5=(SELECT md5(to_jsonb(hp)::text) FROM hoopcheck_notification_retry_private.history_pin hp WHERE singleton))
 AND to_regclass('hoopcheck_notification_web_compat_private.recovery_approval') IS NULL
 AND to_regprocedure('public.notification_dm2_web_compat_recovery_authorize(bigint,text,text)') IS NULL
 AND EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='hoopcheck_notification_web_compat_private' AND n.nspowner='postgres'::regrole AND n.nspacl::text='{postgres=UC/postgres}')
 AND (SELECT count(*) FROM pg_class c WHERE c.relnamespace=to_regnamespace('hoopcheck_notification_web_compat_private') AND c.relkind IN('r','p','v','m','f'))=4
 AND (SELECT count(*) FROM pg_class c WHERE c.relnamespace=to_regnamespace('hoopcheck_notification_web_compat_private') AND c.relkind='r' AND c.relname IN('history_pin','permit','actor','physical_proof') AND c.relowner='postgres'::regrole AND c.relrowsecurity AND c.relacl::text='{postgres=arwdDxtm/postgres}'
  AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)
  AND NOT EXISTS(SELECT FROM pg_policy p WHERE p.polrelid=c.oid) AND NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal))=4
 AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_notification_web_compat_private' OR (n.nspname='public' AND p.proname LIKE 'notification_dm2_web_compat_%'))=17
 AND (SELECT count(*) FROM pins v JOIN pg_proc f ON f.oid=to_regprocedure(v.sig) WHERE md5(f.prosrc)=v.body AND f.proowner='postgres'::regrole AND f.prosecdef=v.definer AND f.provolatile::text=v.vol AND f.proconfig=v.config AND f.proacl::text='{postgres=X/postgres}' AND NOT has_function_privilege('anon',f.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',f.oid,'EXECUTE') AND NOT has_function_privilege('service_role',f.oid,'EXECUTE'))=17
 AND NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal AND (t.tgname LIKE 'aa_notification_fixture_%' OR f.pronamespace=to_regnamespace('hoopcheck_notification_web_compat_private')))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id IN(SELECT conversation_id FROM ids) OR EXISTS(SELECT FROM a WHERE a.owner_id IN(c.participant_a_id,c.participant_b_id,c.started_by)))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.messages m WHERE EXISTS(SELECT FROM ids i WHERE m.id=ANY(i.message_ids)) OR m.sender_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.notifications n WHERE EXISTS(SELECT FROM ids i WHERE n.id=ANY(i.message_ids)) OR n.user_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE EXISTS(SELECT FROM a WHERE a.owner_id IN(b.blocker_id,b.blocked_id)))
 AND NOT EXISTS(SELECT FROM public.player_contact_requests c WHERE EXISTS(SELECT FROM a WHERE a.owner_id IN(c.requester_id,c.player_id)))
 AND NOT EXISTS(SELECT FROM public.player_contact_messages m WHERE m.sender_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.hoop_dm_signals h WHERE h.member_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM public.admin_roles d WHERE d.user_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts d WHERE d.owner_id IN(SELECT owner_id FROM a))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_attachments t WHERE EXISTS(SELECT FROM ids i WHERE t.message_id=ANY(i.message_ids) OR t.conversation_id=i.conversation_id))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_checks t WHERE EXISTS(SELECT FROM ids i WHERE t.message_id=ANY(i.message_ids)))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_hidden t WHERE EXISTS(SELECT FROM ids i WHERE t.message_id=ANY(i.message_ids)))
 AND NOT EXISTS(SELECT FROM hoopcheck_push_private.deliveries d WHERE EXISTS(SELECT FROM ids i WHERE d.notice_id=ANY(i.message_ids)))
 AND hoopcheck_notification_web_compat_private.policy_pins_ok(false) IS TRUE
 AND hoopcheck_notification_web_compat_private.core_ok() IS TRUE
 AND hoopcheck_notification_web_compat_private.retirement_graph_ok() IS TRUE
 ) IS TRUE
  AND (SELECT count(*) FROM hoopcheck_notification_retry_private.actor)=3
  AND (SELECT count(*) FROM auth.users u JOIN hoopcheck_notification_retry_private.actor a ON u.id=a.owner_id
       JOIN dm2_good p ON u.raw_app_meta_data->>'hc_notification_fixture_permit'=p.permit_id::text
       JOIN public.profiles pr ON pr.id=u.id
       WHERE u.email=a.expected_email AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot
       AND u.banned_until>clock_timestamp() AND pr.profile_visibility='private'
       AND NOT EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=u.id)
       AND NOT EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id::text=u.id::text))=3
  AND (SELECT count(*) FROM hoopcheck_notification_retry_private.physical_proof)=5
  AND NOT EXISTS(SELECT FROM hoopcheck_notification_retry_private.physical_proof q CROSS JOIN dm2_good p
      WHERE NOT q.message_id=ANY(p.message_ids) OR q.source_present IS DISTINCT FROM (q.message_id<>p.message_ids[5])
      OR q.notice_present IS DISTINCT FROM (q.message_id IN (p.message_ids[1],p.message_ids[2],p.message_ids[4])))
  AND NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal
      AND f.pronamespace IN(to_regnamespace('hoopcheck_notification_qualification_private'),to_regnamespace('hoopcheck_notification_retry_private')))
  AND NOT EXISTS(SELECT FROM public.notifications)
 UNION ALL SELECT 'post_hook_exact_catalog', (SELECT count(*) FROM pins v JOIN pg_proc p ON p.oid=to_regprocedure(v.sig)
  WHERE md5(p.prosrc)=v.body AND p.proowner='postgres'::regrole AND p.prosecdef=v.definer
  AND p.provolatile::text=v.vol AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text=v.acl)=14
 UNION ALL SELECT 'scheduler_drained_and_direct_helpers_closed',
  NOT EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR jobname ILIKE '%push%' OR jobname ILIKE '%story%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%' OR command ILIKE '%hoopcheck_export_private%' OR command ILIKE '%prune_expired_inline_receipts%'))
  AND NOT EXISTS(SELECT FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND datname=current_database() AND state='active' AND (query ILIKE '%run_account_export_worker%' OR query ILIKE '%hoopcheck_export_private.work_one%' OR query ILIKE '%expire_job(%' OR query ILIKE '%prune_expired_inline_receipts%' OR query ILIKE '%v9_qualification_%'))
  AND (SELECT count(*) FROM (VALUES ('hoopcheck_export_private.expire_job(uuid)'),('hoopcheck_export_private.work_one_comment_v9()'),('hoopcheck_comment_attachment_private.prune_expired_inline_receipts()')) h(sig) JOIN pg_proc f ON f.oid=to_regprocedure(h.sig) WHERE f.proowner='postgres'::regrole AND NOT has_function_privilege('anon',f.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',f.oid,'EXECUTE') AND NOT has_function_privilege('service_role',f.oid,'EXECUTE'))=3
 UNION ALL SELECT 'exact_lock_target_privileges', (SELECT current_user='postgres' AND count(*)=68 FROM (VALUES
 ('auth.refresh_tokens','supabase_auth_admin','strong'),
 ('auth.sessions','supabase_auth_admin','strong'),
 ('auth.users','supabase_auth_admin','strong'),
 ('hoop_dm_private.notice_config','postgres','strong'),
 ('hoopcheck_comment_attachment_private.inline_limits','postgres','strong'),
 ('hoopcheck_comment_attachment_private.inline_media','postgres','strong'),
 ('hoopcheck_comment_attachment_private.journal','postgres','strong'),
 ('hoopcheck_comment_attachment_private.policy','postgres','strong'),
 ('hoopcheck_deletion_private.worker_config','postgres','strong'),
 ('hoopcheck_deletion_private.worker_state','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_legacy_media_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_release_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_worker_policy','postgres','strong'),
 ('hoopcheck_export_private.events','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_items','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_policy','postgres','strong'),
 ('hoopcheck_export_private.jobs','postgres','strong'),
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
 ('hoopcheck_private_group.notification_config','postgres','strong'),
 ('hoopcheck_push_private.dm2_config','postgres','strong'),
 ('hoopcheck_push_private.group_config','postgres','strong'),
 ('hoopfeed_check_alert_private.config','postgres','strong'),
 ('hoopfeed_comment_alert_private.config','postgres','strong'),
 ('hoopfeed_text_receipt_private.policy','postgres','strong'),
 ('public.account_deletion_requests','postgres','strong'),
 ('public.feed_post_comments','postgres','strong'),
 ('public.feed_posting_activity','postgres','strong'),
 ('public.feed_posts','postgres','strong'),
 ('public.notifications','postgres','strong'),
 ('hoopcheck_app_review_private.apple_operations','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.enrollments','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.lease_keys','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.resources','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.sessions','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.settings','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.subjects','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_v9_qualification_private.permits','postgres','strong'),
 ('hoopcheck_v9_qualification_private.scheduler_fence','postgres','strong'),
 ('auth.mfa_factors','supabase_auth_admin','strong'),
 ('hoop_dm_private.conversations','postgres','strong'),
 ('hoop_dm_private.message_attachments','postgres','strong'),
 ('hoop_dm_private.message_checks','postgres','strong'),
 ('hoop_dm_private.message_hidden','postgres','strong'),
 ('hoop_dm_private.messages','postgres','strong'),
 ('hoopcheck_deletion_private.frozen_accounts','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.actor','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.history_pin','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.permit','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.physical_proof','postgres','strong'),
 ('hoopcheck_push_private.deliveries','postgres','strong'),
 ('public.admin_roles','postgres','strong'),
 ('public.hoop_dm_signals','postgres','strong'),
 ('public.player_contact_messages','postgres','strong'),
 ('public.player_contact_requests','postgres','strong'),
 ('public.profiles','postgres','strong'),
 ('public.user_blocks','postgres','strong')
 ) AS v(relation,owner,mode) JOIN pg_class c ON c.oid=to_regclass(v.relation)
 WHERE pg_get_userbyid(c.relowner)=v.owner AND has_table_privilege('postgres',c.oid,'SELECT')
 AND (v.mode='access_share' OR (has_table_privilege('postgres',c.oid,'UPDATE') AND has_table_privilege('postgres',c.oid,'DELETE') AND has_table_privilege('postgres',c.oid,'TRUNCATE') AND has_table_privilege('postgres',c.oid,'MAINTAIN')))) IS TRUE
 UNION ALL SELECT 'app_review_broker_no_effect', (current_user='postgres' AND ( WITH pins(sig,owner,definer,vol,body,acl) AS (VALUES
 ('hoopcheck_app_review_private.apple_lock_auth_caller()','postgres',true,'v','6aaebe8a83295ce0c801762b287bfeea','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.apple_lock_business_caller()','postgres',true,'v','a02a12c045e8c75e73a93219192434fb','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.apple_operation_key(text, bigint)','hoopcheck_app_review_broker',true,'v','5a6348499d4593edde1e80b397d24380','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.caller_active_non_staff_mfa()','postgres',true,'s','539eced0b57dc65161a1a1e76c2432e8','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.caller_claims()','postgres',true,'s','ca4e41c5c3b6b44df584c7e1c371fe80','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.caller_uid()','postgres',true,'s','0fd7e44fab4fb8930faa78f5b2224802','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.current_generation()','hoopcheck_app_review_broker',true,'s','5a9998fec673291001796dd5542340cf','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.lease_key_terminal()','hoopcheck_app_review_broker',false,'v','daea85cec5afb9f9977b2e4924a9eab9','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.record_apple_membership(uuid, text, text, jsonb, jsonb)','postgres',true,'v','8f77b12d3881475edf55790bd3a50ff6','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('hoopcheck_app_review_private.registry_terminal()','hoopcheck_app_review_broker',false,'v','ead54680fe35890028a549ba1a1058d9','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker}'),
 ('hoopcheck_app_review_private.take_apple_intent(uuid)','postgres',true,'v','7bf7c30f6e1aa8ad574db5ae28dca6de','{postgres=X/postgres,hoopcheck_app_review_broker=X/postgres}'),
 ('public.app_review_begin_apple_operation(uuid, text, text, bigint)','hoopcheck_app_review_broker',true,'v','2b7ffd4c1abe773130264e9a5bc2a69c','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_bind_session_lease(text)','hoopcheck_app_review_broker',true,'v','48fac0692f164574de9bb7ff0a0f90dc','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_commit_apple_operation(uuid, text, text)','hoopcheck_app_review_broker',true,'v','4e0015d4ae4180c8f40926b9cb447063','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_has_session_lease(text, bigint)','hoopcheck_app_review_broker',true,'s','9b5ca227d6b59b1de38a1e7a4965f67f','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_is_subject()','hoopcheck_app_review_broker',true,'s','dec6448cc8dcb469664472a633bd9c2b','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}'),
 ('public.app_review_resource_authorized(text, uuid, uuid)','hoopcheck_app_review_broker',true,'s','ba8b23978d5d4850cf916b3ad2ee769a','{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}')
 ), rels AS (
 SELECT c.oid,c.relname,c.relowner,c.relacl,c.relrowsecurity,c.relkind
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='hoopcheck_app_review_private' AND c.relkind IN ('r','p','v','m','f')
 ), attribute_pins(relname,attnum,attname) AS (VALUES
 ('apple_operations',1,'ticket'),
 ('apple_operations',2,'owner_id'),
 ('apple_operations',3,'generation'),
 ('apple_operations',4,'session_id'),
 ('apple_operations',5,'operation'),
 ('apple_operations',6,'expires_at_ms'),
 ('apple_operations',7,'consumed_at'),
 ('apple_operations',8,'payload_hash'),
 ('enrollments',1,'singleton'),
 ('enrollments',2,'owner_id'),
 ('enrollments',3,'generation'),
 ('enrollments',4,'issuer'),
 ('enrollments',5,'created_at'),
 ('enrollments',6,'expires_at'),
 ('enrollments',7,'revoked_at'),
 ('lease_keys',1,'owner_id'),
 ('lease_keys',2,'generation'),
 ('lease_keys',3,'api_origin'),
 ('lease_keys',4,'signing_key'),
 ('lease_keys',5,'revoked_at'),
 ('resources',1,'owner_id'),
 ('resources',2,'generation'),
 ('resources',3,'kind'),
 ('resources',4,'resource_id'),
 ('resources',5,'resource_owner'),
 ('resources',6,'expires_at'),
 ('resources',7,'revoked_at'),
 ('sessions',1,'owner_id'),
 ('sessions',2,'generation'),
 ('sessions',3,'session_id'),
 ('sessions',4,'bound_at'),
 ('sessions',5,'expires_at'),
 ('sessions',6,'revoked_at'),
 ('settings',1,'singleton'),
 ('settings',2,'enabled'),
 ('subjects',1,'owner_id'),
 ('subjects',2,'designated_at'),
 ('subjects',3,'retired_at')
 ), actual_attributes AS (
 SELECT r.relname,a.attname,a.attacl,row_number() OVER(PARTITION BY r.relname ORDER BY a.attnum) AS position
 FROM rels r JOIN pg_attribute a ON a.attrelid=r.oid WHERE a.attnum>0 AND NOT a.attisdropped
 ), trigger_pins(relname,tgname,enabled,signature,body,definition) AS (VALUES
 ('enrollments','enrollments_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER enrollments_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.enrollments FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('enrollments','enrollments_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER enrollments_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.enrollments FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('lease_keys','lease_key_terminal','O','hoopcheck_app_review_private.lease_key_terminal()','daea85cec5afb9f9977b2e4924a9eab9','CREATE TRIGGER lease_key_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.lease_keys FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.lease_key_terminal()'),
 ('lease_keys','lease_key_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER lease_key_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.lease_keys FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('resources','resources_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER resources_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.resources FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('resources','resources_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER resources_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.resources FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('sessions','sessions_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER sessions_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.sessions FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('sessions','sessions_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER sessions_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.sessions FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('subjects','subjects_terminal','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER subjects_terminal BEFORE DELETE OR UPDATE ON hoopcheck_app_review_private.subjects FOR EACH ROW EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()'),
 ('subjects','subjects_terminal_truncate','O','hoopcheck_app_review_private.registry_terminal()','ead54680fe35890028a549ba1a1058d9','CREATE TRIGGER subjects_terminal_truncate BEFORE TRUNCATE ON hoopcheck_app_review_private.subjects FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_app_review_private.registry_terminal()')
 ), accessible_definers AS (
 SELECT p.oid,p.proowner,md5(p.prosrc) AS body,p.proacl::text AS acl,p.proconfig::text AS config
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE p.prosecdef
 AND ((has_function_privilege('anon',p.oid,'EXECUTE') AND has_schema_privilege('anon',n.oid,'USAGE'))
 OR (has_function_privilege('authenticated',p.oid,'EXECUTE') AND has_schema_privilege('authenticated',n.oid,'USAGE'))
 OR (has_function_privilege('service_role',p.oid,'EXECUTE') AND has_schema_privilege('service_role',n.oid,'USAGE')))
 AND EXISTS(SELECT FROM rels r WHERE has_table_privilege(p.proowner,r.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR has_any_column_privilege(p.proowner,r.oid,'INSERT,UPDATE'))
 )
 SELECT EXISTS(SELECT FROM pg_roles WHERE rolname='hoopcheck_app_review_broker' AND NOT rolsuper AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolcanlogin AND NOT rolreplication AND NOT rolbypassrls)
 AND (SELECT count(*) FROM pg_auth_members WHERE roleid='hoopcheck_app_review_broker'::regrole)=2
 AND EXISTS(SELECT FROM pg_auth_members WHERE roleid='hoopcheck_app_review_broker'::regrole AND member='postgres'::regrole AND grantor='supabase_admin'::regrole AND admin_option AND NOT inherit_option AND NOT set_option)
 AND EXISTS(SELECT FROM pg_auth_members WHERE roleid='hoopcheck_app_review_broker'::regrole AND member='postgres'::regrole AND grantor='postgres'::regrole AND NOT admin_option AND NOT inherit_option AND set_option)
 AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member='hoopcheck_app_review_broker'::regrole)
 AND EXISTS(SELECT FROM pg_namespace WHERE nspname='hoopcheck_app_review_private' AND nspowner='postgres'::regrole AND nspacl::text='{postgres=UC/postgres,hoopcheck_app_review_broker=U/postgres}')
 AND (SELECT count(*) FROM rels)=7
 AND (SELECT count(*) FROM rels r WHERE r.relname=ANY(ARRAY['settings','subjects','enrollments','lease_keys','resources','sessions','apple_operations']) AND r.relkind='r' AND r.relowner='hoopcheck_app_review_broker'::regrole AND r.relrowsecurity AND r.relacl::text='{hoopcheck_app_review_broker=arwdDxtm/hoopcheck_app_review_broker}' AND has_table_privilege('postgres',r.oid,'SELECT') AND NOT has_table_privilege('postgres',r.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') AND NOT has_any_column_privilege('postgres',r.oid,'INSERT,UPDATE'))=7
 AND NOT EXISTS(SELECT FROM rels r CROSS JOIN (VALUES ('anon'),('authenticated'),('service_role')) roles(rol) WHERE has_table_privilege(roles.rol,r.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR has_any_column_privilege(roles.rol,r.oid,'INSERT,UPDATE') OR pg_has_role(roles.rol,'hoopcheck_app_review_broker','MEMBER'))
 AND (SELECT count(*) FROM actual_attributes)=38
 AND (SELECT count(*) FROM attribute_pins p JOIN actual_attributes a ON a.relname=p.relname AND a.position=p.attnum AND a.attname=p.attname WHERE a.attacl IS NULL)=38
 AND NOT EXISTS(SELECT FROM rels r JOIN pg_policy p ON p.polrelid=r.oid)
 AND (SELECT count(*) FROM rels r JOIN pg_trigger t ON t.tgrelid=r.oid WHERE NOT t.tgisinternal)=10
 AND (SELECT count(*) FROM trigger_pins p JOIN rels r ON r.relname=p.relname JOIN pg_trigger t ON t.tgrelid=r.oid AND t.tgname=p.tgname JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal AND t.tgenabled::text=p.enabled AND f.oid=to_regprocedure(p.signature) AND md5(f.prosrc)=p.body AND pg_get_triggerdef(t.oid)=p.definition)=10
 AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proowner='hoopcheck_app_review_broker'::regrole OR n.nspname='hoopcheck_app_review_private')=17
 AND (SELECT count(*) FROM pins v JOIN pg_proc p ON p.oid=to_regprocedure(v.sig) WHERE pg_get_userbyid(p.proowner)=v.owner AND p.prosecdef=v.definer AND p.provolatile::text=v.vol AND p.proconfig=ARRAY['search_path=""'] AND md5(p.prosrc)=v.body AND p.proacl::text=v.acl)=17
 -- The only other directly exposed definer owners with potential table-write
 -- privilege are two static Supabase Vault routines. They write only
 -- vault.secrets, with no user trigger. No Vault calls or records.
 AND (SELECT count(*) FROM accessible_definers d WHERE d.proowner<>'hoopcheck_app_review_broker'::regrole)=2
 AND (SELECT count(*) FROM accessible_definers d WHERE d.proowner='supabase_admin'::regrole
 AND ((d.oid=to_regprocedure('vault.create_secret(text,text,text,uuid)') AND d.body='db64516e2717e986a5f997783b5b9c20')
 OR (d.oid=to_regprocedure('vault.update_secret(uuid,text,text,text,uuid)') AND d.body='650d4c4b9939ea49ed73bdb3bfde1d39'))
 AND d.acl='{supabase_admin=X/supabase_admin,postgres=X*/supabase_admin,service_role=X/supabase_admin}' AND d.config='{"search_path=pg_catalog, pg_temp"}')=2
 AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid=to_regclass('vault.secrets') AND NOT tgisinternal)
 AND (SELECT count(*) FROM hoopcheck_app_review_private.settings)=1
 AND EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.subjects)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.enrollments)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.lease_keys)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.resources)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 ) IS TRUE)
 UNION ALL SELECT 'current_test_product_and_worker_holds',
  EXISTS(SELECT FROM hoopcheck_export_private.policy p WHERE singleton AND NOT enabled AND scope_version IS NULL AND download_ttl IS NULL AND max_attempts IS NULL AND retry_delay IS NULL AND request_interval IS NULL AND max_rows IS NULL)
  AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled AND NOT signed_transport_accepted AND NOT client_compatibility_accepted)
  AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
  AND EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND NOT enabled AND accepted_scope IS NULL AND max_objects IS NULL)
  AND EXISTS(SELECT FROM hoopcheck_export_private.media_policy WHERE singleton AND NOT enabled AND max_objects IS NULL AND max_file_bytes IS NULL)
  AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy WHERE singleton AND NOT enabled)
  AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy WHERE singleton AND NOT enabled)
  AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=0)
  AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
  AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items)
  AND hoopcheck_notification_retry_private.other_holds() IS TRUE AND hoopcheck_notification_retry_private.policy_pins_ok(false) IS TRUE
  AND hoopcheck_notification_retry_private.core_ok() IS TRUE AND hoopcheck_notification_retry_private.retirement_graph_ok() IS TRUE
  AND EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
)
SELECT count(*)=8 AND bool_and(ok IS TRUE) FROM checks) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Exact V9 preflight held'; END IF; END $after$;
ROLLBACK;
