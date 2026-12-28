-- REVIEW ONLY: companion replacement, EXACT BOUND SOURCE REVIEW ONLY.
-- Requires independently approved exact provisioning and post-provenance terminal contract.
-- Requires independent source review, actual Test lane release, fresh read-only lock/catalog pins and separate owner-approved install.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $pre$ BEGIN
 IF current_user<>'postgres' OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.release_scheduler_fence(uuid,text,text,text)') AND md5(prosrc)='e0dd21eb5bed5c8ef40fa50c85938e78' AND proowner='postgres'::regrole AND NOT prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text)') AND md5(prosrc)='6f4cb8893b924aa24243720092c15e25' AND proowner='postgres'::regrole AND NOT prosecdef AND proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_provision_private.provenance_terminal_matches(uuid,text,text,text)') AND md5(prosrc)='32f7001c899f3598e32a333eeb5dd5c1' AND proowner='postgres'::regrole AND proacl::text='{postgres=X/postgres}')
 OR (SELECT count(*)=57 FROM (VALUES
 ('hoopcheck_export_private.work_one()','c696c55083880fb5dd8779140c7ecee8',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_v9_provision_private.dark_controls()','1ddacbef8da754629e75610983994ce5',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.exact_entitlement(hoopcheck_v9_provision_private.permit)','6959f2c9313bfd49c7ccc45f2b9b70cb',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.manual_catalog_ok()','8d1ac3761241329af5033f0951c6b350',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.manual_fixture_exact(uuid,text,text,text)','06ae43c090767f096fb36617fba61fc1',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text)','6f4cb8893b924aa24243720092c15e25',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.preserved_provision_sha(hoopcheck_v9_provision_private.permit)','f69e5880a7b08135670a56bfd6c6022f',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.preserved_qualification_sha(hoopcheck_v9_qualification_private.permits)','44e5ad8661ee666bbf0111125782b24e',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_actors_terminal(hoopcheck_v9_provision_private.permit)','a282b141626e8153142016b922a0dba5',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_job_terminal(hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','bd573486ad748f6d7e66d7a904d79625',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_manual_revoked(hoopcheck_v9_provision_private.permit)','332482c8e5ed546732ecae216f7bd379',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_recovery_controls(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','2c14b5722395145de730f07bea720c44',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_source_terminal(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','0b1e1d361cef0dbd07dd84bf63c92c31',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_terminal_digest(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','d10da53ad465970e15dab5e4d5621524',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_terminal_matches(uuid,text,text,text)','32f7001c899f3598e32a333eeb5dd5c1',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.record_startup_abort(uuid,text,text,text,timestamptz,text,text)','fe55d4517f95041674d7f2fb0e361096',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.recovery_actors(hoopcheck_v9_provision_private.permit)','c05fe7d5bdeff871360cd6dcad88550f',false,'s',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.retirement_catalog_sha()','beba9667c0c68f5244e8b8cc662f9419',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.source_catalog_ok()','bef75c7564d541f5fa116fcea24392dc',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.source_cleanup_graph_ok()','7a7984d1fe28788881a023cf1356784c',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.startup_abort_no_effect(uuid,text,text)','21527a61d9c6763b6195fe1e356ff696',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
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
 ('hoopcheck_v9_qualification_private.publish_exact(uuid,uuid,uuid,uuid,text,text,text)','72018bc71546fc858494787612bff1ae',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.qual_transport_exact()','590b92d6d14fcb18efb4f6d911390cdf',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.record_approval_exact(uuid,uuid,uuid,uuid)','72b1ed914d782efcb4c9f26d38a76bea',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.record_text_exact(uuid,uuid,uuid,uuid,text)','a0620cee15cbc71687157379f66d845d',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.resolve_exact(uuid,uuid,uuid,uuid)','d660934b9e14c08a694b2e101203a764',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.seal_absent(uuid,text,text)','3a25c97d8ce666bd36f9f6b5bafb41d7',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.work_one_exact(uuid,text,text)','8ba93f64ec595f58da9c523080859b3e',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.run_account_export_worker()','e1e347c1d8bc73a55fd79475ee2d51a1',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.v9_provenance_bind_owner_exact(uuid,text,text,text,text)','1f0fdc017bda0e3af4d8e119d990cace',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_cancel_queued_exact(uuid,text,text,text,text)','3560ece4f58c036c29efc57a7948f998',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_recovery_exact(uuid,text,text,text,text,text,text)','970c2e7b1c81275e96449e77a62ca4bb',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_seal_exact(uuid,text,text,text,text,text,text)','013b4d61f4550749eab46dfcb33ecda1',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_bind_cleanup_owner(uuid,text,text,text)','f8d3b681ba0e92d8660091f9132abd32',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_provision_exact(uuid,text,text,text,jsonb)','b88201f6e8e33379dcd49c4363a95c8c',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_recovery_exact(uuid,text,text,text,text,text,text)','7342d10fd857147853ebfb2165583e7c',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_remove_source_exact(uuid,text,text,text)','5f218ae329013b99c2159e952b170ae2',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_write_source_exact(uuid,text,text)','d2569b781a80f0661f88ed77f65fe451',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_qualification_cleanup_exact(uuid,text,text,text,text)','182e694607a381f9edb0cb30bd905ed9',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_cleanup_preflight(uuid,text,text,text)','c2cbd0245f5ea2413e6ef61f885e666c',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_observer_exact(uuid,text,text,uuid,uuid)','f6780a14d49d056025125835c22d23fc',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_owner_exact(uuid,text,text,text,uuid,uuid,text,text)','6ccba6f1152a33b45d1361b466e03a40',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_record_provider_exact(uuid,uuid,uuid,text,text,text,int,text,text,text,text,text,text,text,text)','5f2f1cf3694564815560a30009977058',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_reserve_exact(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,text,text)','c9568905ebcef1ff5e7a4efa133a19fb',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_reviewing_exact(uuid,uuid,uuid,text,text)','4a623d9cca5b835fd7142cab2dba4d7a',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_worker_exact(uuid,text,text,text,text,integer,text,text)','e7a33109135667ca802e0eecf4f8f493',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}')
 ) AS pin(sig,body,definer,vol,config,acl) JOIN pg_proc f ON f.oid=to_regprocedure(pin.sig)
 WHERE md5(f.prosrc)=pin.body AND f.proowner='postgres'::regrole AND f.prosecdef=pin.definer AND f.provolatile::text=pin.vol AND f.proconfig=pin.config AND f.proacl::text=pin.acl) IS DISTINCT FROM true
 OR (SELECT count(*)=93 FROM (VALUES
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
 AND (v.mode='access_share' OR (has_table_privilege('postgres',c.oid,'UPDATE') AND has_table_privilege('postgres',c.oid,'DELETE') AND has_table_privilege('postgres',c.oid,'TRUNCATE') AND has_table_privilege('postgres',c.oid,'MAINTAIN')))) IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.retirement_catalog_sha() IS DISTINCT FROM 'efcdceed57a2f110491bce139dfb83adee3d90b7217d45af852581ce8c76ba13'
 THEN RAISE EXCEPTION 'Exact terminal release dependency held'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION hoopcheck_v9_qualification_private.release_scheduler_fence(p_id uuid,p_run text,p_revision text,p_terminal_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits; has_v boolean;
BEGIN
 IF current_user<>'postgres' OR p_terminal_sha IS NULL OR p_terminal_sha !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 IF (SELECT count(*)=57 FROM (VALUES
 ('hoopcheck_export_private.work_one()','c696c55083880fb5dd8779140c7ecee8',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_v9_provision_private.dark_controls()','1ddacbef8da754629e75610983994ce5',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.exact_entitlement(hoopcheck_v9_provision_private.permit)','6959f2c9313bfd49c7ccc45f2b9b70cb',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.manual_catalog_ok()','8d1ac3761241329af5033f0951c6b350',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.manual_fixture_exact(uuid,text,text,text)','06ae43c090767f096fb36617fba61fc1',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text)','6f4cb8893b924aa24243720092c15e25',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.preserved_provision_sha(hoopcheck_v9_provision_private.permit)','f69e5880a7b08135670a56bfd6c6022f',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.preserved_qualification_sha(hoopcheck_v9_qualification_private.permits)','44e5ad8661ee666bbf0111125782b24e',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_actors_terminal(hoopcheck_v9_provision_private.permit)','a282b141626e8153142016b922a0dba5',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_job_terminal(hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','bd573486ad748f6d7e66d7a904d79625',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_manual_revoked(hoopcheck_v9_provision_private.permit)','332482c8e5ed546732ecae216f7bd379',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_recovery_controls(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','2c14b5722395145de730f07bea720c44',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_source_terminal(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','0b1e1d361cef0dbd07dd84bf63c92c31',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_terminal_digest(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','d10da53ad465970e15dab5e4d5621524',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_terminal_matches(uuid,text,text,text)','32f7001c899f3598e32a333eeb5dd5c1',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.record_startup_abort(uuid,text,text,text,timestamptz,text,text)','fe55d4517f95041674d7f2fb0e361096',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.recovery_actors(hoopcheck_v9_provision_private.permit)','c05fe7d5bdeff871360cd6dcad88550f',false,'s',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.retirement_catalog_sha()','beba9667c0c68f5244e8b8cc662f9419',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.source_catalog_ok()','bef75c7564d541f5fa116fcea24392dc',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.source_cleanup_graph_ok()','7a7984d1fe28788881a023cf1356784c',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.startup_abort_no_effect(uuid,text,text)','21527a61d9c6763b6195fe1e356ff696',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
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
 ('hoopcheck_v9_qualification_private.publish_exact(uuid,uuid,uuid,uuid,text,text,text)','72018bc71546fc858494787612bff1ae',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.qual_transport_exact()','590b92d6d14fcb18efb4f6d911390cdf',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.record_approval_exact(uuid,uuid,uuid,uuid)','72b1ed914d782efcb4c9f26d38a76bea',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.record_text_exact(uuid,uuid,uuid,uuid,text)','a0620cee15cbc71687157379f66d845d',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.resolve_exact(uuid,uuid,uuid,uuid)','d660934b9e14c08a694b2e101203a764',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.seal_absent(uuid,text,text)','3a25c97d8ce666bd36f9f6b5bafb41d7',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.work_one_exact(uuid,text,text)','8ba93f64ec595f58da9c523080859b3e',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.run_account_export_worker()','e1e347c1d8bc73a55fd79475ee2d51a1',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.v9_provenance_bind_owner_exact(uuid,text,text,text,text)','1f0fdc017bda0e3af4d8e119d990cace',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_cancel_queued_exact(uuid,text,text,text,text)','3560ece4f58c036c29efc57a7948f998',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_recovery_exact(uuid,text,text,text,text,text,text)','970c2e7b1c81275e96449e77a62ca4bb',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_seal_exact(uuid,text,text,text,text,text,text)','013b4d61f4550749eab46dfcb33ecda1',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_bind_cleanup_owner(uuid,text,text,text)','f8d3b681ba0e92d8660091f9132abd32',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_provision_exact(uuid,text,text,text,jsonb)','b88201f6e8e33379dcd49c4363a95c8c',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_recovery_exact(uuid,text,text,text,text,text,text)','7342d10fd857147853ebfb2165583e7c',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_remove_source_exact(uuid,text,text,text)','5f218ae329013b99c2159e952b170ae2',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_write_source_exact(uuid,text,text)','d2569b781a80f0661f88ed77f65fe451',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_qualification_cleanup_exact(uuid,text,text,text,text)','182e694607a381f9edb0cb30bd905ed9',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_cleanup_preflight(uuid,text,text,text)','c2cbd0245f5ea2413e6ef61f885e666c',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_observer_exact(uuid,text,text,uuid,uuid)','f6780a14d49d056025125835c22d23fc',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_owner_exact(uuid,text,text,text,uuid,uuid,text,text)','6ccba6f1152a33b45d1361b466e03a40',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_record_provider_exact(uuid,uuid,uuid,text,text,text,int,text,text,text,text,text,text,text,text)','5f2f1cf3694564815560a30009977058',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_reserve_exact(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,text,text)','c9568905ebcef1ff5e7a4efa133a19fb',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_reviewing_exact(uuid,uuid,uuid,text,text)','4a623d9cca5b835fd7142cab2dba4d7a',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_worker_exact(uuid,text,text,text,text,integer,text,text)','e7a33109135667ca802e0eecf4f8f493',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}')
 ) AS pin(sig,body,definer,vol,config,acl) JOIN pg_proc f ON f.oid=to_regprocedure(pin.sig)
 WHERE md5(f.prosrc)=pin.body AND f.proowner='postgres'::regrole AND f.prosecdef=pin.definer AND f.provolatile::text=pin.vol AND f.proconfig=pin.config AND f.proacl::text=pin.acl) IS DISTINCT FROM true OR (SELECT count(*)=93 FROM (VALUES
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
 LOCK TABLE hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval,hoopcheck_v9_provision_private.manual_entitlement_approval,hoopcheck_v9_provision_private.source_cleanup_receipt,hoopcheck_v9_provision_private.provenance_recovery,hoopcheck_v9_provision_private.startup_abort_receipt IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.inline_comment_items,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,public.account_deletion_requests IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RETURN false; END IF;
 LOCK TABLE auth.users,auth.sessions,auth.refresh_tokens,public.feed_posts,public.feed_post_comments,public.feed_posting_activity IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p_id AND run_id=p_run AND revision=p_revision) THEN RETURN false; END IF;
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
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.permit WHERE id<>p_id AND state<>'sealed')
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN ('queued','ready'))
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.startup_abort_receipt WHERE permit_id<>p_id) THEN RETURN false; END IF;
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
END $f$;
ROLLBACK;
