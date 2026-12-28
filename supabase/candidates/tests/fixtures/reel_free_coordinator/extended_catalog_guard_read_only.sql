-- Read-only catalog preflight for the extended Reel coordinator dependency pins.
-- Actual production metadata; not provider/writer/drain/multisession qualification.
SET search_path='';
WITH wanted_relations(name,digest) AS (VALUES
 ('hoopcheck_deletion_private.frozen_accounts','f22bbc6d962626fc5f3796e407970afb'),
 ('hoopcheck_reel_submission_private.approved_sources','f0693122d00274a705f9b3f66d2ba62a'),
 ('hoopcheck_reel_submission_private.config','bbfc5d4360392c2e8268add8f308ff21'),
 ('hoopcheck_reel_submission_private.creator_intake','2ad639db2122a3e3a960669a92681006'),
 ('hoopcheck_reel_submission_private.owner_pilot_intake','113c2e5d76067b8a2fa29009841b14c1'),
 ('hoopcheck_reel_submission_private.requests','94d9e0a12a60e36926ab238f9b2b8e34'),
 ('hoopcheck_reel_submission_private.work','22b8276a00df56f1a611df93ab8cd329'),
 ('public.account_deletion_requests','5880316126daa35ef7b7379144ac3f2a'),
 ('public.apple_billing_config','b43d66aad1cc596f553f383fbfa50e01'),
 ('public.apple_memberships','e22c8c91d5c2ce3266f793e2317b2ecd'),
 ('public.creator_profiles','75acedfdfd318fa5c3341a55ca19c374'),
 ('public.feed_posts','e5d7e5f892b564dd6a7ebd0388c65d4a'),
 ('public.membership_authorizations','ab1f29a028bdddf248f44f01e723182c'),
 ('public.membership_sources','bd4dc772ecc4ab6c53d7ab003771085f'),
 ('public.play_billing_config','a43f15a88305bf5fc033f96fe76e0935'),
 ('public.play_memberships','26473e247d9d376adeb607bb2e210375'),
 ('public.profiles','a972756c75fc2bad1d1e715e358deaab'),
 ('public.subscriptions','a2605dae2849a174650fb4869ef3726f'),
 ('storage.buckets','b6730b75e156fa0551e5adf4a0639428'),
 ('storage.objects','831b6f917c1d1f48c9c3fea6d75766d1')
), wanted_functions(name,digest) AS (VALUES
 ('auth.jwt()','9151b768512b985165343d5763b38bfa'),
 ('auth.role()','0b0660200569e09b02bcedc53a8937a8'),
 ('auth.uid()','d6fb5c1d2eed71d6a8027ccc3709106c'),
 ('hoopcheck_reel_submission_private.creator_intake_open(uuid)','b7fa9f19b07c5d0bcbbbc39c69d7f06b'),
 ('hoopcheck_reel_submission_private.current_source(uuid)','534173d91f882fd34f26b059789ea88c'),
 ('hoopcheck_reel_submission_private.enforce_owner_pilot_intake()','1247a1f884fb7c31795add2319bb3d39'),
 ('hoopcheck_reel_submission_private.source(uuid,uuid)','b92a5aa3496204853ad551638e0e985d'),
 ('hoopcheck_reel_submission_private.worker(text,uuid,uuid,text,text,text,text)','6b70cd3dc14cca44f41a1dd1a8788300')
), observed AS (
 SELECT w.name,w.digest AS expected,md5(jsonb_build_object(
 'kind',c.relkind,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'acl',c.relacl::text,'options',c.reloptions,
 'view',CASE WHEN c.relkind IN ('v','m') THEN pg_get_viewdef(c.oid) END,
 'view_deps',CASE WHEN c.relkind IN ('v','m') THEN (SELECT jsonb_agg(DISTINCT d.refobjid::regclass::text ORDER BY d.refobjid::regclass::text) FROM pg_rewrite rw JOIN pg_depend d ON d.classid='pg_rewrite'::regclass AND d.objid=rw.oid AND d.refclassid='pg_class'::regclass WHERE rw.ev_class=c.oid) END,
 'cols',(SELECT coalesce(jsonb_agg(jsonb_build_object('attnum',a.attnum,'name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'notnull',a.attnotnull,'acl',a.attacl::text,'identity',a.attidentity,'generated',a.attgenerated,'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum),'[]') FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
 'constraints',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',x.conname,'def',pg_get_constraintdef(x.oid),'validated',x.convalidated) ORDER BY x.conname),'[]') FROM pg_constraint x WHERE x.conrelid=c.oid),
 'indexes',(SELECT coalesce(jsonb_agg(jsonb_build_object('def',pg_get_indexdef(i.indexrelid),'valid',i.indisvalid,'ready',i.indisready) ORDER BY pg_get_indexdef(i.indexrelid)),'[]') FROM pg_index i WHERE i.indrelid=c.oid),
 'policies',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',p.polname,'command',p.polcmd,'permissive',p.polpermissive,'roles',(SELECT jsonb_agg(CASE WHEN r=0 THEN 'PUBLIC' ELSE pg_get_userbyid(r) END ORDER BY CASE WHEN r=0 THEN 'PUBLIC' ELSE pg_get_userbyid(r) END) FROM unnest(p.polroles) r),'using',pg_get_expr(p.polqual,p.polrelid),'check',pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY p.polname),'[]') FROM pg_policy p WHERE p.polrelid=c.oid),
 'triggers',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',g.tgname,'def',pg_get_triggerdef(g.oid),'enabled',g.tgenabled,'fn_body',md5(p.prosrc),'fn_def',md5(pg_get_functiondef(p.oid)),'fn_acl',p.proacl::text,'fn_owner',pg_get_userbyid(p.proowner),'fn_definer',p.prosecdef,'fn_volatility',p.provolatile,'fn_config',p.proconfig) ORDER BY g.tgname),'[]') FROM pg_trigger g JOIN pg_proc p ON p.oid=g.tgfoid WHERE g.tgrelid=c.oid AND NOT g.tgisinternal))::text) AS observed FROM wanted_relations w LEFT JOIN pg_class c ON c.oid=to_regclass(w.name)
 UNION ALL
 SELECT w.name,w.digest AS expected,md5(jsonb_build_object('body',md5(p.prosrc),'definition',md5(pg_get_functiondef(p.oid)),'owner',pg_get_userbyid(p.proowner),'acl',p.proacl::text,'definer',p.prosecdef,'volatility',p.provolatile,'config',p.proconfig)::text) AS observed FROM wanted_functions w LEFT JOIN pg_proc p ON p.oid=to_regprocedure(w.name)
),
cases AS (
 SELECT 'exact' AS test, count(*)=28 AND count(*) FILTER (WHERE expected=observed)=28 AS actual,true AS expected_value FROM observed
 UNION ALL SELECT 'changed_view_digest',count(*)=28 AND count(*) FILTER (WHERE CASE WHEN name='public.membership_authorizations' THEN repeat('0',32) ELSE expected END=observed)=28,false FROM observed
 UNION ALL SELECT 'missing_view',count(*)=28 AND count(*) FILTER (WHERE expected=CASE WHEN name='public.membership_sources' THEN NULL ELSE observed END)=28,false FROM observed
 UNION ALL SELECT 'changed_trigger_dependency',count(*)=28 AND count(*) FILTER (WHERE CASE WHEN name='hoopcheck_reel_submission_private.enforce_owner_pilot_intake()' THEN repeat('0',32) ELSE expected END=observed)=28,false FROM observed
 UNION ALL SELECT 'missing_relation',count(*)=28 AND count(*) FILTER (WHERE expected=observed)=28,false FROM observed WHERE name<>'public.apple_memberships'
) SELECT count(*) AS tests,count(*) FILTER(WHERE actual IS NOT DISTINCT FROM expected_value) AS passed,
 (SELECT count(*) FROM observed WHERE expected=observed) AS matched_dependencies,
 coalesce(jsonb_agg(test) FILTER (WHERE actual IS DISTINCT FROM expected_value),'[]'::jsonb) AS failed FROM cases;
