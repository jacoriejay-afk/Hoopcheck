\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
 IF current_database()<>'hoopcheck_phase19_acceptance'
 OR inet_server_addr() IS NOT NULL
 OR current_setting('server_version_num')::integer/10000<>17
 THEN RAISE EXCEPTION 'Refusing non-local or wrong acceptance database'; END IF;
 IF EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM public.profiles)
 OR EXISTS(SELECT FROM public.reviews) OR EXISTS(SELECT FROM public.womens_team_reviews)
 OR EXISTS(SELECT FROM public.team_fan_group_posts)
 OR EXISTS(SELECT FROM storage.objects)
 THEN RAISE EXCEPTION 'Acceptance restore must not contain customer rows or objects'; END IF;
END $guard$;
WITH app_ns AS (SELECT oid,nspname FROM pg_namespace WHERE nspname IN ('public','private','auth','storage','hoopcheck_security','supabase_migrations') OR nspname LIKE 'hoopcheck\_%' ESCAPE '\'), rel AS (SELECT c.*,n.nspname FROM pg_class c JOIN app_ns n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p','v','m','S','f')), funcs AS (SELECT p.*,n.nspname FROM pg_proc p JOIN app_ns n ON n.oid=p.pronamespace WHERE p.prokind IN ('f','p','w')), items AS (
SELECT 'schemas' k,jsonb_build_array(nspname,pg_get_userbyid(nspowner),coalesce(nspacl::text,'')) v FROM pg_namespace WHERE oid IN (SELECT oid FROM app_ns)
UNION ALL SELECT 'relations',jsonb_build_array(nspname,relname,relkind,pg_get_userbyid(relowner),relrowsecurity,relforcerowsecurity,coalesce(relacl::text,''),coalesce(reloptions::text,''),CASE WHEN relkind IN ('v','m') THEN pg_get_viewdef(oid,false) END) FROM rel
UNION ALL SELECT 'columns',jsonb_build_array(r.nspname,r.relname,a.attnum,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,coalesce(a.attacl::text,''),pg_get_expr(d.adbin,d.adrelid,false)) FROM rel r JOIN pg_attribute a ON a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
UNION ALL SELECT 'constraints',jsonb_build_array(r.nspname,r.relname,c.conname,c.contype,c.convalidated,c.condeferrable,c.condeferred,pg_get_constraintdef(c.oid,false)) FROM rel r JOIN pg_constraint c ON c.conrelid=r.oid
UNION ALL SELECT 'indexes',jsonb_build_array(r.nspname,r.relname,ci.relname,i.indisvalid,i.indisready,pg_get_indexdef(i.indexrelid)) FROM rel r JOIN pg_index i ON i.indrelid=r.oid JOIN pg_class ci ON ci.oid=i.indexrelid
UNION ALL SELECT 'policies',jsonb_build_array(p.schemaname,p.tablename,p.policyname,p.permissive,p.roles,p.cmd,p.qual,p.with_check) FROM pg_policies p JOIN app_ns n ON n.nspname=p.schemaname
UNION ALL SELECT 'triggers',jsonb_build_array(r.nspname,r.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,false)) FROM rel r JOIN pg_trigger t ON t.tgrelid=r.oid WHERE NOT t.tgisinternal
UNION ALL SELECT 'functions',jsonb_build_array(nspname,proname,pg_get_function_identity_arguments(oid),pg_get_userbyid(proowner),prosecdef,provolatile,coalesce(proacl::text,''),coalesce(proconfig::text,''),md5(pg_get_functiondef(oid))) FROM funcs
UNION ALL SELECT 'types',jsonb_build_array(n.nspname,t.typname,t.typtype,pg_get_userbyid(t.typowner),coalesce(t.typacl::text,''),coalesce((SELECT jsonb_agg(e.enumlabel ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid=t.oid),'[]'::jsonb),CASE WHEN t.typtype='d' THEN format_type(t.typbasetype,t.typtypmod) END,t.typnotnull,t.typdefault) FROM pg_type t JOIN app_ns n ON n.oid=t.typnamespace WHERE t.typtype IN ('e','d')
UNION ALL SELECT 'default_acls',jsonb_build_array(coalesce(n.nspname,''),pg_get_userbyid(a.defaclrole),a.defaclobjtype,a.defaclacl::text) FROM pg_default_acl a LEFT JOIN pg_namespace n ON n.oid=a.defaclnamespace
UNION ALL SELECT 'migration_versions',jsonb_build_array(version) FROM supabase_migrations.schema_migrations
UNION ALL SELECT 'extensions',jsonb_build_array(e.extname,e.extversion,n.nspname) FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
), grouped AS (SELECT k,count(*) n,md5(string_agg(md5(v::text),'' ORDER BY md5(v::text))) digest FROM items GROUP BY k) SELECT jsonb_build_object('server_major',current_setting('server_version_num')::int/10000,'groups',jsonb_object_agg(k,jsonb_build_object('count',n,'md5',digest) ORDER BY k)) AS fingerprint FROM grouped;
ROLLBACK;
