-- REVIEW ONLY: exact table-only dormant predecessor from canonical main
-- blob be269a637a9ba3da20cff935413bc4343b6c5f46 (privacy companion #1537).
-- No functions, provider, grants, backfill, activation, or existing row edits.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s'; SET LOCAL search_path=pg_catalog,public;
LOCK TABLE hoopcheck_v9_qualification_private.permits,hoopcheck_v9_qualification_private.scheduler_fence IN SHARE ROW EXCLUSIVE MODE NOWAIT;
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
DO $scheduler_pins$ BEGIN
 IF EXISTS(SELECT FROM (VALUES ('public.run_account_export_worker()','e1e347c1d8bc73a55fd79475ee2d51a1'),('hoopcheck_export_private.work_one()','c696c55083880fb5dd8779140c7ecee8')) v(sig,h) WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(v.sig) AND md5(p.prosrc)=v.h AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='v' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}' AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE') AND has_function_privilege('service_role',p.oid,'EXECUTE'))) THEN RAISE EXCEPTION 'Exact scheduler body/ACL held'; END IF;
END $scheduler_pins$;
DO $history$ BEGIN
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true OR hoopcheck_v9_qualification_private.app_review_broker_no_effect() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Exact V4 history/broker invariant held'; END IF;
END $history$;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR to_regclass('hoopcheck_comment_attachment_private.privacy_teardown') IS NOT NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL OR to_regclass('public.feed_post_comments') IS NULL
 OR NOT EXISTS(SELECT FROM pg_namespace WHERE nspname='hoopcheck_comment_attachment_private' AND nspowner='postgres'::regrole AND nspacl::text='{postgres=UC/postgres}')
 OR EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace WHERE n.nspname='hoopcheck_comment_attachment_private' AND f.proname IN ('privacy_object_key','owned_binding','owned_export_projection','owned_original_locator','claim_frozen_teardown','settle_frozen_teardown','frozen_erasure_preflight','purge_frozen_receipts'))
 THEN RAISE EXCEPTION 'Exact dormant privacy predecessor preimage held'; END IF;
 LOCK TABLE hoopcheck_export_private.jobs,hoopcheck_export_private.records,hoopcheck_export_private.events,hoopcheck_export_private.inline_comment_items,hoopcheck_export_private.media_inventory,hoopcheck_export_private.media_items,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_comment_attachment_private.policy,hoopcheck_export_private.policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF (SELECT count(*) FROM hoopcheck_comment_attachment_private.policy)<>1 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy WHERE singleton AND NOT enabled AND NOT lifecycle_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.media_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled AND NOT signed_transport_accepted AND NOT client_compatibility_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=0)
 OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN('queued','ready'))
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid=to_regclass('hoopcheck_comment_attachment_private.journal') AND conname='journal_admission_id_key' AND pg_get_constraintdef(oid,true)='UNIQUE (admission_id)')
 OR (SELECT count(*) FROM pg_class WHERE oid IN(to_regclass('hoopcheck_comment_attachment_private.journal'),to_regclass('hoopcheck_comment_attachment_private.inline_media')) AND relowner='postgres'::regrole AND relrowsecurity AND NOT relforcerowsecurity AND relacl::text='{postgres=arwdDxtm/postgres}')<>2
 THEN RAISE EXCEPTION 'Dormant privacy predecessor controls held'; END IF;
 IF EXISTS(SELECT FROM (VALUES
 ('hoopcheck_export_private.expire_job(uuid)','b324027f6ebc57451ac1f9e092adc761',true),('hoopcheck_export_private.scrub_inline_comment_job()','6777444e77bb66595d6be908183bb357',true),('hoopcheck_export_private.scrub_media_inventory()','a50af96374c4d2464e557195b9c9df75',true),('hoopcheck_comment_attachment_private.prune_expired_inline_receipts()','0d7e0a6f8bb283a3ce09038d6dd6803c',false)
 ) v(sig,h,d) WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(v.sig) AND md5(p.prosrc)=v.h AND p.proowner='postgres'::regrole AND p.prosecdef=v.d AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres}' AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE') AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')))
 THEN RAISE EXCEPTION 'Canonical retirement body or ACL held'; END IF;
END $guard$;
DO $graph$ DECLARE d text; n integer; g integer; BEGIN
WITH RECURSIVE seed(oid) AS (SELECT to_regclass(x)::oid FROM unnest(ARRAY['hoopcheck_export_private.jobs','hoopcheck_export_private.records','hoopcheck_export_private.events','hoopcheck_export_private.inline_comment_items','hoopcheck_export_private.media_inventory','hoopcheck_export_private.media_items','hoopcheck_comment_attachment_private.journal','hoopcheck_comment_attachment_private.inline_media','hoopcheck_comment_attachment_private.privacy_teardown']) x),
 rels(oid) AS (SELECT oid FROM seed WHERE oid IS NOT NULL UNION SELECT c.conrelid FROM pg_constraint c JOIN rels r ON c.confrelid=r.oid WHERE c.contype='f'),
 graph AS (SELECT jsonb_build_array('relation',c.oid::regclass::text,c.relowner::regrole::text,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text) v FROM pg_class c JOIN rels r ON c.oid=r.oid
 UNION ALL SELECT jsonb_build_array('constraint',c.conrelid::regclass::text,c.conname,pg_get_constraintdef(c.oid,true)) FROM pg_constraint c WHERE c.conrelid IN(SELECT oid FROM rels) OR c.confrelid IN(SELECT oid FROM rels)
 UNION ALL SELECT jsonb_build_array('trigger',t.tgrelid::regclass::text,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,true),md5(p.prosrc),pg_get_functiondef(p.oid)) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE NOT t.tgisinternal AND t.tgrelid IN(SELECT oid FROM rels)
 UNION ALL SELECT jsonb_build_array('column',a.attrelid::regclass::text,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl::text) FROM pg_attribute a WHERE a.attrelid IN(SELECT oid FROM rels) AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL SELECT jsonb_build_array('policy',p.polrelid::regclass::text,p.polname,p.polpermissive,p.polcmd,p.polroles::text,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) FROM pg_policy p WHERE p.polrelid IN(SELECT oid FROM rels))
 SELECT encode(sha256(convert_to((SELECT jsonb_agg(v ORDER BY v::text)::text FROM graph),'UTF8')),'hex'),(SELECT count(*) FROM seed WHERE oid IS NOT NULL),(SELECT count(*) FROM rels) INTO d,n,g;
 IF d IS DISTINCT FROM '38c207fb525e7242f8df94f6939ab295c5b89c02547d6b036b03dc434e677c1f' OR n<>8 OR g<>8 THEN RAISE EXCEPTION 'Exact post-V4 retirement preimage differs'; END IF;
END $graph$;

CREATE TABLE hoopcheck_comment_attachment_private.privacy_teardown (
 admission_id uuid PRIMARY KEY REFERENCES hoopcheck_comment_attachment_private.journal(admission_id) ON DELETE CASCADE,
 provider_fence uuid NOT NULL UNIQUE,
 lease uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 provider_proof uuid UNIQUE
);
ALTER TABLE hoopcheck_comment_attachment_private.privacy_teardown ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_comment_attachment_private.privacy_teardown FROM PUBLIC,anon,authenticated,service_role;

DO $post$
DECLARE rel oid:=to_regclass('hoopcheck_comment_attachment_private.privacy_teardown');
BEGIN
 IF rel IS NULL OR NOT EXISTS(SELECT FROM pg_class WHERE oid=rel AND relkind='r' AND relowner='postgres'::regrole AND relrowsecurity AND NOT relforcerowsecurity AND relacl::text='{postgres=arwdDxtm/postgres}')
 OR EXISTS(SELECT FROM pg_policy WHERE polrelid=rel) OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid=rel AND NOT tgisinternal)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.privacy_teardown)
 OR EXISTS(SELECT FROM unnest(ARRAY['anon','authenticated','service_role']) r WHERE has_table_privilege(r,rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r,rel,'SELECT,INSERT,UPDATE,REFERENCES'))
 OR (SELECT count(*) FROM pg_attribute WHERE attrelid=rel AND attnum>0 AND NOT attisdropped)<>4
 OR EXISTS(SELECT FROM (VALUES('admission_id',true,NULL),('provider_fence',true,NULL),('lease',true,'gen_random_uuid()'),('provider_proof',false,NULL)) v(n,nn,d) WHERE NOT EXISTS(SELECT FROM pg_attribute a LEFT JOIN pg_attrdef b ON b.adrelid=a.attrelid AND b.adnum=a.attnum WHERE a.attrelid=rel AND a.attname=v.n AND format_type(a.atttypid,a.atttypmod)='uuid' AND a.attnotnull=v.nn AND a.attacl IS NULL AND pg_get_expr(b.adbin,b.adrelid) IS NOT DISTINCT FROM v.d))
 OR (SELECT count(*) FROM pg_constraint WHERE conrelid=rel)<>5
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid=rel AND contype='p' AND pg_get_constraintdef(oid,true)='PRIMARY KEY (admission_id)')
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid=rel AND contype='f' AND confrelid=to_regclass('hoopcheck_comment_attachment_private.journal') AND confdeltype='c' AND pg_get_constraintdef(oid,true)='FOREIGN KEY (admission_id) REFERENCES hoopcheck_comment_attachment_private.journal(admission_id) ON DELETE CASCADE')
 OR EXISTS(SELECT FROM (VALUES('UNIQUE (provider_fence)'),('UNIQUE (lease)'),('UNIQUE (provider_proof)')) v(d) WHERE NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid=rel AND contype='u' AND pg_get_constraintdef(oid,true)=v.d))
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy WHERE enabled OR lifecycle_accepted)
 THEN RAISE EXCEPTION 'Exact dormant privacy predecessor postimage held'; END IF;
END $post$;
DO $exact$ DECLARE d text; BEGIN
WITH RECURSIVE seed(oid) AS (SELECT to_regclass(x)::oid FROM unnest(ARRAY['hoopcheck_export_private.jobs','hoopcheck_export_private.records','hoopcheck_export_private.events','hoopcheck_export_private.inline_comment_items','hoopcheck_export_private.media_inventory','hoopcheck_export_private.media_items','hoopcheck_comment_attachment_private.journal','hoopcheck_comment_attachment_private.inline_media','hoopcheck_comment_attachment_private.privacy_teardown']) x),
 rels(oid) AS (SELECT oid FROM seed WHERE oid IS NOT NULL UNION SELECT c.conrelid FROM pg_constraint c JOIN rels r ON c.confrelid=r.oid WHERE c.contype='f'),
 graph AS (SELECT jsonb_build_array('relation',c.oid::regclass::text,c.relowner::regrole::text,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text) v FROM pg_class c JOIN rels r ON c.oid=r.oid
 UNION ALL SELECT jsonb_build_array('constraint',c.conrelid::regclass::text,c.conname,pg_get_constraintdef(c.oid,true)) FROM pg_constraint c WHERE c.conrelid IN(SELECT oid FROM rels) OR c.confrelid IN(SELECT oid FROM rels)
 UNION ALL SELECT jsonb_build_array('trigger',t.tgrelid::regclass::text,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,true),md5(p.prosrc),pg_get_functiondef(p.oid)) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE NOT t.tgisinternal AND t.tgrelid IN(SELECT oid FROM rels)
 UNION ALL SELECT jsonb_build_array('column',a.attrelid::regclass::text,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl::text) FROM pg_attribute a WHERE a.attrelid IN(SELECT oid FROM rels) AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL SELECT jsonb_build_array('policy',p.polrelid::regclass::text,p.polname,p.polpermissive,p.polcmd,p.polroles::text,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) FROM pg_policy p WHERE p.polrelid IN(SELECT oid FROM rels))
 SELECT CASE WHEN (SELECT count(*) FROM seed WHERE oid IS NOT NULL)=9 AND NOT EXISTS(SELECT FROM rels WHERE oid NOT IN(SELECT oid FROM seed))
 AND EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.expire_job(uuid)') AND md5(prosrc)='b324027f6ebc57451ac1f9e092adc761' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 AND EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.scrub_inline_comment_job()') AND md5(prosrc)='6777444e77bb66595d6be908183bb357' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 AND EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_comment_attachment_private.prune_expired_inline_receipts()') AND md5(prosrc)='0d7e0a6f8bb283a3ce09038d6dd6803c' AND proowner='postgres'::regrole AND NOT prosecdef AND proconfig=ARRAY['search_path=""'])
 AND EXISTS(SELECT FROM pg_trigger WHERE tgrelid=to_regclass('hoopcheck_export_private.jobs') AND tgname='scrub_inline_comment_job' AND tgenabled='O' AND tgfoid=to_regprocedure('hoopcheck_export_private.scrub_inline_comment_job()'))
 THEN encode(sha256(convert_to((SELECT jsonb_agg(v ORDER BY v::text)::text FROM graph),'UTF8')),'hex') END INTO d;
 IF d IS NULL THEN RAISE EXCEPTION 'Retirement graph remains unqualified'; END IF;
END $exact$;
WITH RECURSIVE seed(oid) AS (SELECT to_regclass(x)::oid FROM unnest(ARRAY['hoopcheck_export_private.jobs','hoopcheck_export_private.records','hoopcheck_export_private.events','hoopcheck_export_private.inline_comment_items','hoopcheck_export_private.media_inventory','hoopcheck_export_private.media_items','hoopcheck_comment_attachment_private.journal','hoopcheck_comment_attachment_private.inline_media','hoopcheck_comment_attachment_private.privacy_teardown']) x),
 rels(oid) AS (SELECT oid FROM seed WHERE oid IS NOT NULL UNION SELECT c.conrelid FROM pg_constraint c JOIN rels r ON c.confrelid=r.oid WHERE c.contype='f'),
 graph AS (SELECT jsonb_build_array('relation',c.oid::regclass::text,c.relowner::regrole::text,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text) v FROM pg_class c JOIN rels r ON c.oid=r.oid
 UNION ALL SELECT jsonb_build_array('constraint',c.conrelid::regclass::text,c.conname,pg_get_constraintdef(c.oid,true)) FROM pg_constraint c WHERE c.conrelid IN(SELECT oid FROM rels) OR c.confrelid IN(SELECT oid FROM rels)
 UNION ALL SELECT jsonb_build_array('trigger',t.tgrelid::regclass::text,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,true),md5(p.prosrc),pg_get_functiondef(p.oid)) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE NOT t.tgisinternal AND t.tgrelid IN(SELECT oid FROM rels)
 UNION ALL SELECT jsonb_build_array('column',a.attrelid::regclass::text,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl::text) FROM pg_attribute a WHERE a.attrelid IN(SELECT oid FROM rels) AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL SELECT jsonb_build_array('policy',p.polrelid::regclass::text,p.polname,p.polpermissive,p.polcmd,p.polroles::text,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) FROM pg_policy p WHERE p.polrelid IN(SELECT oid FROM rels))
 SELECT CASE WHEN (SELECT count(*) FROM seed WHERE oid IS NOT NULL)=9 AND NOT EXISTS(SELECT FROM rels WHERE oid NOT IN(SELECT oid FROM seed))
 AND EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.expire_job(uuid)') AND md5(prosrc)='b324027f6ebc57451ac1f9e092adc761' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 AND EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.scrub_inline_comment_job()') AND md5(prosrc)='6777444e77bb66595d6be908183bb357' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 AND EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_comment_attachment_private.prune_expired_inline_receipts()') AND md5(prosrc)='0d7e0a6f8bb283a3ce09038d6dd6803c' AND proowner='postgres'::regrole AND NOT prosecdef AND proconfig=ARRAY['search_path=""'])
 AND EXISTS(SELECT FROM pg_trigger WHERE tgrelid=to_regclass('hoopcheck_export_private.jobs') AND tgname='scrub_inline_comment_job' AND tgenabled='O' AND tgfoid=to_regprocedure('hoopcheck_export_private.scrub_inline_comment_job()'))
 THEN encode(sha256(convert_to((SELECT jsonb_agg(v ORDER BY v::text)::text FROM graph),'UTF8')),'hex') END AS retirement_catalog_sha;
ROLLBACK;
