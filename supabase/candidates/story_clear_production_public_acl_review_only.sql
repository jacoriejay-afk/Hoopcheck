-- REVIEW ONLY exact six pre-existing PostgreSQL PUBLIC EXECUTE ACLs, 2026-12-25.
-- Never apply to Test or by a generic migration runner. No actual DDL authorized.
-- These six SECURITY INVOKER functions currently grant EXECUTE explicitly to
-- postgres, anon, authenticated, service_role as well as PUBLIC. Retain all named
-- grants, function bodies/settings, trigger definitions, owner, and default ACLs.
-- Hold on any catalog, dependency or access drift; no global PUBLIC revocation.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
-- Fingerprint pg_get_function_identity_arguments in this exact context:
-- extension types are schema-qualified when extensions is not on search_path.
SET LOCAL search_path=public,pg_catalog;
DO $guard$
DECLARE target record; observed record; n integer; fp text; default_fp text;
BEGIN
 FOR target IN SELECT * FROM (VALUES
  ('public.can_view_player_feed_post(uuid)','0a5d4fd7910a02931f36ec52a4785467','boolean','s'::"char",ARRAY['search_path=""']),
  ('public.check_profile_text_safety()','20f14628383a68ee4c9ed622bfd04f35','trigger','v'::"char",ARRAY['search_path=public']),
  ('public.lock_player_identity_fields()','17b3ffe1e51f17f40a15148f16d58fd3','trigger','v'::"char",ARRAY['search_path=public, pg_catalog']),
  ('public.prevent_user_moderation_fields()','029db73b2d30e2340f7c05ceea6616e4','trigger','v'::"char",ARRAY['search_path=public']),
  ('public.prevent_user_privileged_profile_fields()','137ed9730b02ccb14b2639e9373c87ca','trigger','v'::"char",ARRAY['search_path=pg_catalog, public']),
  ('public.touch_last_seen()','5438f550e697f991d05413be4d63c2f9','void','v'::"char",ARRAY['search_path=public'])
 ) AS target(sig,body_hash,result_type,volatility,settings) LOOP
  SELECT md5(p.prosrc) body_hash,pg_get_function_result(p.oid) result_type,p.provolatile volatility,p.proconfig settings,p.prosecdef definer,pg_get_userbyid(p.proowner) owner,p.proacl::text acl
  INTO observed FROM pg_proc p WHERE p.oid=to_regprocedure(target.sig);
  IF NOT FOUND OR (observed.body_hash,observed.result_type,observed.volatility,observed.settings,observed.definer,observed.owner,observed.acl)
   IS DISTINCT FROM (target.body_hash,target.result_type,target.volatility,target.settings,false,'postgres','{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
  THEN RAISE EXCEPTION 'Story PUBLIC function contract drift';END IF;
 END LOOP;
 -- Every known dependent trigger is postgres-owned, active and exact.
 IF (SELECT count(*) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('can_view_player_feed_post','check_profile_text_safety','lock_player_identity_fields','prevent_user_moderation_fields','prevent_user_privileged_profile_fields','touch_last_seen'))<>4 THEN RAISE EXCEPTION 'Story PUBLIC trigger inventory drift';END IF;
 FOR target IN SELECT * FROM (VALUES
  ('check_profile_text_safety','profile_text_safety',23,'890efafa4773736bd806f80aab1dec29'),
  ('lock_player_identity_fields','profiles_lock_player_identity_fields',19,'3e5d8c03bab1a607d95d47f029501f78'),
  ('prevent_user_moderation_fields','protect_profile_moderation_fields',19,'3ba2566b4470081c7344f20b2065a5e7'),
  ('prevent_user_privileged_profile_fields','prevent_user_privileged_profile_fields',19,'cd9f8cecd68bad4c4ced52edaf9d4863')
 ) AS t(function_name,trigger_name,trigger_type,trigger_hash) LOOP
  IF NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_class c ON c.oid=t.tgrelid
   WHERE n.nspname='public' AND c.oid='public.profiles'::regclass AND pg_get_userbyid(c.relowner)='postgres' AND p.proname=target.function_name
   AND t.tgname=target.trigger_name AND t.tgtype=target.trigger_type AND t.tgenabled='O' AND md5(pg_get_triggerdef(t.oid))=target.trigger_hash)
  THEN RAISE EXCEPTION 'Story PUBLIC trigger contract drift';END IF;
 END LOOP;
 -- Source- and catalog-audited no other SQL function or RLS caller. Trigger
 -- calls remain intact; live application access uses explicit named app roles.
 IF EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN pg_proc t JOIN pg_namespace tn ON tn.oid=t.pronamespace
  WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_' AND tn.nspname='public'
  AND t.proname IN ('can_view_player_feed_post','check_profile_text_safety','lock_player_identity_fields','prevent_user_moderation_fields','prevent_user_privileged_profile_fields','touch_last_seen') AND p.oid<>t.oid AND strpos(lower(p.prosrc),lower(t.proname))>0)
 OR EXISTS(SELECT FROM pg_policies p CROSS JOIN pg_proc t JOIN pg_namespace n ON n.oid=t.pronamespace WHERE n.nspname='public'
  AND t.proname IN ('can_view_player_feed_post','check_profile_text_safety','lock_player_identity_fields','prevent_user_moderation_fields','prevent_user_privileged_profile_fields','touch_last_seen') AND strpos(lower(coalesce(p.qual,'')||' '||coalesce(p.with_check,'')),lower(t.proname))>0)
 THEN RAISE EXCEPTION 'Story PUBLIC caller dependency drift';END IF;
 SELECT count(*),md5(jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),pg_get_userbyid(p.proowner),coalesce(p.proacl,acldefault('f',p.proowner))::text,n.nspacl::text) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid))::text)
 INTO n,fp FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_' AND EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE');
 SELECT md5(jsonb_agg(jsonb_build_array(pg_get_userbyid(d.defaclrole),coalesce(n.nspname,''),d.defaclobjtype::text,d.defaclacl::text) ORDER BY pg_get_userbyid(d.defaclrole),coalesce(n.nspname,''),d.defaclobjtype)::text) INTO default_fp FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace;
 IF n<>140 OR fp IS DISTINCT FROM '2aa9f31af3d0e86f00dbc99516d1319d' OR default_fp IS DISTINCT FROM 'ff15822edbd1bf55b147e0e3ef3b679f' THEN RAISE EXCEPTION 'Story PUBLIC baseline drift';END IF;
END $guard$;
REVOKE EXECUTE ON FUNCTION public.can_view_player_feed_post(uuid),
 public.check_profile_text_safety(),
 public.lock_player_identity_fields(),
 public.prevent_user_moderation_fields(),
 public.prevent_user_privileged_profile_fields(),
 public.touch_last_seen() FROM PUBLIC;
DO $verify$
DECLARE target record; observed record; n integer; fp text; default_fp text;
BEGIN
 FOR target IN SELECT * FROM (VALUES
  ('public.can_view_player_feed_post(uuid)','0a5d4fd7910a02931f36ec52a4785467','boolean','s'::"char",ARRAY['search_path=""']),
  ('public.check_profile_text_safety()','20f14628383a68ee4c9ed622bfd04f35','trigger','v'::"char",ARRAY['search_path=public']),
  ('public.lock_player_identity_fields()','17b3ffe1e51f17f40a15148f16d58fd3','trigger','v'::"char",ARRAY['search_path=public, pg_catalog']),
  ('public.prevent_user_moderation_fields()','029db73b2d30e2340f7c05ceea6616e4','trigger','v'::"char",ARRAY['search_path=public']),
  ('public.prevent_user_privileged_profile_fields()','137ed9730b02ccb14b2639e9373c87ca','trigger','v'::"char",ARRAY['search_path=pg_catalog, public']),
  ('public.touch_last_seen()','5438f550e697f991d05413be4d63c2f9','void','v'::"char",ARRAY['search_path=public'])
 ) AS target(sig,body_hash,result_type,volatility,settings) LOOP
  SELECT md5(p.prosrc) body_hash,pg_get_function_result(p.oid) result_type,p.provolatile volatility,p.proconfig settings,p.prosecdef definer,pg_get_userbyid(p.proowner) owner,p.proacl::text acl
  INTO observed FROM pg_proc p WHERE p.oid=to_regprocedure(target.sig);
  IF NOT FOUND OR (observed.body_hash,observed.result_type,observed.volatility,observed.settings,observed.definer,observed.owner,observed.acl)
   IS DISTINCT FROM (target.body_hash,target.result_type,target.volatility,target.settings,false,'postgres','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
  THEN RAISE EXCEPTION 'Story PUBLIC post-revoke exact ACL drift';END IF;
 END LOOP;
 FOR target IN SELECT * FROM (VALUES
  ('check_profile_text_safety','profile_text_safety',23,'890efafa4773736bd806f80aab1dec29'),
  ('lock_player_identity_fields','profiles_lock_player_identity_fields',19,'3e5d8c03bab1a607d95d47f029501f78'),
  ('prevent_user_moderation_fields','protect_profile_moderation_fields',19,'3ba2566b4470081c7344f20b2065a5e7'),
  ('prevent_user_privileged_profile_fields','prevent_user_privileged_profile_fields',19,'cd9f8cecd68bad4c4ced52edaf9d4863')
 ) AS t(function_name,trigger_name,trigger_type,trigger_hash) LOOP
  IF NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_class c ON c.oid=t.tgrelid
   WHERE n.nspname='public' AND c.oid='public.profiles'::regclass AND pg_get_userbyid(c.relowner)='postgres' AND p.proname=target.function_name
   AND t.tgname=target.trigger_name AND t.tgtype=target.trigger_type AND t.tgenabled='O' AND md5(pg_get_triggerdef(t.oid))=target.trigger_hash)
  THEN RAISE EXCEPTION 'Story PUBLIC post-revoke trigger drift';END IF;
 END LOOP;
 SELECT count(*),md5(jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),pg_get_userbyid(p.proowner),coalesce(p.proacl,acldefault('f',p.proowner))::text,n.nspacl::text) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid))::text)
 INTO n,fp FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_' AND EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE');
 SELECT md5(jsonb_agg(jsonb_build_array(pg_get_userbyid(d.defaclrole),coalesce(n.nspname,''),d.defaclobjtype::text,d.defaclacl::text) ORDER BY pg_get_userbyid(d.defaclrole),coalesce(n.nspname,''),d.defaclobjtype)::text) INTO default_fp FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace;
 IF n<>134 OR fp IS DISTINCT FROM '982e0c1ec97f316b54824979e3710054' OR default_fp IS DISTINCT FROM 'ff15822edbd1bf55b147e0e3ef3b679f' THEN RAISE EXCEPTION 'Story PUBLIC exact post baseline drift';END IF;
 IF EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_'
  AND EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a WHERE a.grantee=0 AND a.privilege_type='USAGE')
  AND EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))
 THEN RAISE EXCEPTION 'Story PUBLIC executable function remains';END IF;
END $verify$;
COMMIT;
