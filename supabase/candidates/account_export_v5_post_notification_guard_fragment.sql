-- Review-only: exact post-notification catalog and V9 holds; no new authority.
-- Expected unchanged fingerprints are the independently observed reviewed
-- ordinary/C6 definitions, NOT a claim that the exclusive Test lane matches yet.
CREATE FUNCTION hoopcheck_export_private.v5_qualification_post_notification_ready()
 RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $post_notice$
 SELECT
 (SELECT count(*) FROM (VALUES
 ('hoopcheck_export_private.comment_v9_ready()','18dccd5b0054e1b4478f40b0a3238c77','bdfbc0f2628a232286db5f9c765ff225',false,'s','{postgres=X/postgres}'),
 ('hoopcheck_export_private.owner_action(text,uuid,bigint)','81485c8022914260ed76c429b8cd5af1','d635ecdffe7cdd6adaccdf15708f0f0b',true,'v','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.account_export_job_v9(text,uuid,bigint,text)','a2368b940b09b403e8cd561540e9bcbe','30643bd77e1d12b8f65d9c95db56677d',true,'v','{postgres=X/postgres}'),
 ('public.account_export_job(text,uuid,bigint)','822550b4020f83483bc780fe041bd401','c8c28fbd5fa2cecd9ab978598c180d07',false,'v','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.run_account_export_worker()','16e462bd46a44b504dcbc621d326ffce','84a399c0fb35f1fca4b4b7fef54087c1',true,'v','{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_export_private.work_one()','10995aee34cf78b7f7f7628e61d7ccd6',NULL::text,true,'v','{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_export_private.work_one_comment_v9()','7e2ab9ba705f5a5fc794cf2e375b7e6f',NULL::text,true,'v','{postgres=X/postgres}'),
 ('hoopcheck_export_private.notification_activity_owned(uuid)','c012ef661eee97c90a2259b0a55f3c3a',NULL::text,false,'s','{postgres=X/postgres}')
 ) v(sig,body,definition,definer,vol,acl)
 JOIN pg_proc p ON p.oid=to_regprocedure(v.sig)
 WHERE md5(p.prosrc)=v.body
 AND (v.definition IS NULL OR md5(pg_get_functiondef(p.oid))=v.definition)
 AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=v.definer
 AND p.provolatile::text=v.vol AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text=v.acl)=8
 AND (SELECT count(*)=1 AND coalesce(bool_and(singleton AND enabled IS FALSE),false) FROM hoopcheck_export_private.comment_v9_release_policy)
 AND (SELECT count(*)=1 AND coalesce(bool_and(singleton AND enabled IS FALSE),false) FROM hoopcheck_export_private.comment_v9_worker_policy)
 AND (SELECT count(*)=1 AND coalesce(bool_and(singleton AND enabled IS FALSE),false) FROM hoopcheck_export_private.comment_v9_legacy_media_policy)
 AND (SELECT count(*)=1 AND coalesce(bool_and(singleton AND enabled IS FALSE),false) FROM hoopcheck_export_private.inline_comment_policy)
 AND (SELECT count(*)=1 AND coalesce(bool_and(singleton AND enabled IS FALSE),false) FROM hoopcheck_export_private.media_policy)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND signed_transport_accepted IS FALSE AND client_compatibility_accepted IS FALSE)
 AND hoopcheck_export_private.comment_v9_ready() IS FALSE
 AND NOT has_function_privilege('authenticated','public.account_export_job_v9(text,uuid,bigint,text)','EXECUTE')
 AND EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 AND EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)
$post_notice$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.v5_qualification_post_notification_ready() FROM PUBLIC,anon,authenticated,service_role;
