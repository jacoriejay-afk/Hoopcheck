#!/usr/bin/env python3
"""Review-only one-shot Production credential bootstrap; no workers, uploads, or activation.
All network and database operations require exact owner-approved workflow context.
No credential value is written to disk, logs, arguments, artifacts, or outputs.
"""
import argparse, base64, ctypes, datetime as dt, hashlib, json, os, pathlib, re, resource, secrets, subprocess, sys, time, urllib.error, urllib.parse, urllib.request
REPO="jacoriejay-afk/Hoopcheck"
OWNER="jacoriejay-afk"
OWNER_ID=336123767
SOURCE_ENV="hoopcheck-story-production-credential-bootstrap-once"
TARGET_ENV="hoopcheck-story-clear-production"
TARGET_ID=32034815946
TARGET_SECRET="STORY_CLEAR_SCAN_DB_URL"
SB_SECRET="STORY_PROD_BOOTSTRAP_SUPABASE_PAT"
GH_SECRET="STORY_PROD_BOOTSTRAP_GITHUB_PAT"
REF="ucbdceaieyenljcwlhnj"; ORG="smiswhszmhligvmqocwj"
HOST="aws-0-ap-northeast-2.pooler.supabase.com"
ROLE="hoopcheck_story_clear_scan_executor"; LOGIN="hoopcheck_story_clear_scan_login"; ADMIN="cli_login_postgres"
# An owner-reviewed pre-existing provider-managed temporary CLI operator, already expired.
# No alternate roles, identity, dates or cleanup scope can be accepted from run inputs.
EXPIRED_CLI_OID=23518
EXPIRED_CLI_MEMBERSHIP_OID=23519
EXPIRED_CLI_POSTGRES_OID=16388
EXPIRED_CLI_SUPABASE_ADMIN_OID=10
EXPIRED_CLI_UNTIL="2026-12-05 08:12:31.877093+00"
PSQL="/usr/lib/postgresql/17/bin/psql"
CA_SHA="700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7"
GBASE="https://api.github.com/repos/"+REPO
SBASE="https://api.supabase.com/v1/projects/"+REF
WORKFLOW=REPO+"/.github/workflows/story-production-credential-bootstrap-once.yml@refs/heads/main"
SOURCE_PATH="/environments/"+SOURCE_ENV
TARGET_PATH="/environments/"+TARGET_ENV
CHECK_SQL="SELECT session_user AS login_role,current_user AS effective_role,\n (r.rolcanlogin AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolbypassrls AND NOT r.rolreplication) AS limited_login,\n ((SELECT count(*) FROM pg_auth_members m WHERE m.member=r.oid)=1 AND EXISTS(\n   SELECT FROM pg_auth_members m JOIN pg_roles granted ON granted.oid=m.roleid\n   WHERE m.member=r.oid AND granted.rolname='hoopcheck_story_clear_scan_executor' AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option\n   AND NOT granted.rolcanlogin AND NOT granted.rolinherit AND NOT granted.rolsuper AND NOT granted.rolcreaterole AND NOT granted.rolcreatedb AND NOT granted.rolbypassrls AND NOT granted.rolreplication\n   AND NOT EXISTS(SELECT FROM pg_auth_members nested WHERE nested.member=granted.oid))) AS exact_membership\n  , (NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='hoopcheck_story_inspection' AND has_schema_privilege(r.oid,n.oid,'USAGE')) AND\n NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_story_inspection' AND p.proname IN ('claim_machine_story_scan','reserve_supplemental_caption','finish_machine_story_scan','begin_supplemental_attempt','begin_clear_scan_internal','finish_clear_scan_receipt') AND has_function_privilege(r.oid,p.oid,'EXECUTE'))) AS no_direct_privileges\n FROM pg_roles r WHERE r.rolname=session_user"
DARK_QUERY="""SELECT (
 (SELECT count(*) FROM hoopcheck_story_inspection.config WHERE singleton AND enabled)=1 AND (SELECT count(*) FROM hoopcheck_story_inspection.config)=1
 AND (SELECT count(*) FROM hoopcheck_story_inspection.transcode_config WHERE singleton AND enabled)=1 AND (SELECT count(*) FROM hoopcheck_story_inspection.transcode_config)=1
 AND (SELECT count(*) FROM hoopcheck_story_inspection.review_config WHERE singleton AND enabled)=1 AND (SELECT count(*) FROM hoopcheck_story_inspection.review_config)=1
 AND (SELECT count(*) FROM hoopcheck_story_inspection.machine_config WHERE singleton AND enabled)=1 AND (SELECT count(*) FROM hoopcheck_story_inspection.machine_config)=1
 AND (SELECT count(*) FROM hoopcheck_story_inspection.publication_config WHERE singleton AND enabled)=1 AND (SELECT count(*) FROM hoopcheck_story_inspection.publication_config)=1
 AND (SELECT count(*) FROM hoopcheck_story_inspection.supplemental_config WHERE singleton AND NOT enabled)=1 AND (SELECT count(*) FROM hoopcheck_story_inspection.supplemental_config)=1
 AND (SELECT count(*) FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND NOT enabled AND approved_month IS NULL AND verified_at IS NULL AND verified_until IS NULL AND allowance_evidence_sha256 IS NULL AND max_monthly_egress_bytes=0 AND max_lifetime_output_bytes=0 AND reserved_lifetime_output_bytes=0)=1 AND (SELECT count(*) FROM hoopcheck_story_inspection.technical_budget_config)=1
 AND NOT EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_months)
 AND NOT EXISTS(SELECT FROM hoopcheck_story_inspection.supplemental_permits)
 AND NOT EXISTS(SELECT FROM hoopcheck_story_inspection.supplemental_requests)
 AND EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolname='hoopcheck_story_clear_scan_executor' AND NOT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolbypassrls AND NOT rolreplication)
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolname='hoopcheck_story_clear_scan_login')
 AND (SELECT array_agg(p.proname::text ORDER BY p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_story_inspection' AND pg_catalog.has_function_privilege('hoopcheck_story_clear_scan_executor',p.oid,'EXECUTE'))=ARRAY['begin_clear_scan_budgeted','check_clear_scan','finish_clear_scan_receipt','read_clear_scan_admission','reserve_clear_scan_request','settle_clear_scan_request','stop_clear_scan_attempt']::text[]
) AS ready"""
FLAGS=["config","transcode_config","review_config","machine_config","publication_config","supplemental_config","technical_budget_config","supplemental_permits","supplemental_requests","technical_budget_months"]


# REVIEW PACKAGE ONLY: exact corrected #1827 source must be merged and actual guarded DDL independently verified.
# Exact production #1821 bodies derived from merged blob 611cdab81bac35839d6f573509fbd02f990314a2.
ALIASES=[('begin_clear_scan_budgeted', 'p_permit uuid, p_job uuid, p_scan uuid, p_sha text', 'boolean', '571b0719e64dd571d160f45899a4b43f'), ('check_clear_scan', 'p_job uuid, p_scan uuid, p_fence uuid, p_video_sha text, p_thumbnail_sha text, p_source_sha text, p_permit uuid', 'boolean', '4d99700e0d63295e01f922ce2ff6bda6'), ('finish_clear_scan_receipt', 'p_job uuid, p_scan uuid, p_fence uuid, p_video_sha text, p_thumbnail_sha text, p_evidence_sha text, p_visual text, p_audio text, p_permit uuid, p_source_sha text', 'boolean', '0f412177d26cc2ec0768670aa07a8554'), ('read_clear_scan_admission', 'p_job uuid, p_permit uuid', 'jsonb', 'd2dab1e0ab2d64b3be2f1315b154bf43'), ('reserve_clear_scan_request', 'p_permit uuid, p_job uuid, p_scan uuid, p_sha text, p_seq integer, p_input_sha text, p_input_type text', 'boolean', '537a8e8b6aa88db0fa2100f6d10c96e7'), ('settle_clear_scan_request', 'p_permit uuid, p_job uuid, p_scan uuid, p_sha text, p_seq integer, p_input_sha text, p_input_type text, p_result text, p_receipt_sha text', 'boolean', '6624c64a8469c263bd66ac1036b7456e'), ('stop_clear_scan_attempt', 'p_permit uuid, p_job uuid, p_scan uuid, p_sha text', 'boolean', 'a2cda5c37f0dc47d0f8b3ace61b02530')]
INTERNAL_ALIAS=('begin_clear_scan_internal', 'p_permit uuid, p_job uuid, p_scan uuid, p_sha text', 'boolean', '46b4787f6230f9a898250a403bf80406')
ALIAS_ACL="{postgres=X/postgres,hoopcheck_story_clear_scan_executor=X/postgres}"
CRON_NS="{supabase_admin=UC/supabase_admin,postgres=U*/supabase_admin,postgres=U/postgres}"
EXT_NS="{postgres=UC/postgres,anon=U/postgres,authenticated=U/postgres,service_role=U/postgres,dashboard_user=UC/postgres}"
# PUBLIC relation privileges are provider-owned, denied by inaccessible schemas.
# Exact catalog tuples, including owners, ACLs and no column ACLs. Never revoke global PUBLIC.
RAW_RELATIONS=[
["cron","job","r","supabase_admin","{supabase_admin=arwdDxtm/supabase_admin,=r/supabase_admin,postgres=r*/supabase_admin,postgres=r/postgres}",CRON_NS,0],
["cron","job_run_details","r","supabase_admin","{supabase_admin=arwdDxtm/supabase_admin,=rd/supabase_admin,postgres=a*r*w*d*D*x*m*/supabase_admin,postgres=arwdDxm/postgres}",CRON_NS,0],
["cron","jobid_seq","S","supabase_admin","{supabase_admin=rwU/supabase_admin,=r/supabase_admin}",CRON_NS,0],
["cron","runid_seq","S","supabase_admin","{supabase_admin=rwU/supabase_admin,=r/supabase_admin}",CRON_NS,0],
["extensions","pg_stat_statements","v","postgres","{postgres=a*r*w*d*D*x*t*m*/postgres,=r/postgres,dashboard_user=arwdDxtm/postgres}",EXT_NS,0],
["extensions","pg_stat_statements_info","v","postgres","{postgres=a*r*w*d*D*x*t*m*/postgres,=r/postgres,dashboard_user=arwdDxtm/postgres}",EXT_NS,0]]
RAW_INACCESSIBLE_FUNC_COUNT=134
RAW_INACCESSIBLE_FUNC_MD5="982e0c1ec97f316b54824979e3710054"
DEFAULT_ACL_MD5="ff15822edbd1bf55b147e0e3ef3b679f"
CORRECTED_ACL_SOURCE_SHA256="1a8d2c0468db92a462567589340d029a0038db988e012e45d78df36fcc1322a2" # exact reviewed #1827 candidate; workflow cannot execute before merged bytes match.
BOUNDARY_SOURCE_SHA256="9b00d46a6d42078d18d5b4dc9c08961abfc8ee51e00745690c9996e1b52d1f54"
RUNNER_SHA256="fd0fcb4ba5ac1ac7a2c54647c0f7c84e1d2e171bdc522bb1c8a89ac54609c21f"
SYSTEM_WRITE_BASELINE=[["pg_catalog","pg_settings","v","supabase_admin","{supabase_admin=arwdDxtm/supabase_admin,=rw/supabase_admin}","{supabase_admin=UC/supabase_admin,=U/supabase_admin}"]]

LEGACY_FUNCTION_GUARDS=['EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'hoopcheck_story_inspection.supplemental_current(uuid,uuid,uuid,text)\') AND pg_catalog.md5(p.prosrc)=\'8b5f62d5aedc2dd2c343733e018b4e72\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef=true AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'hoopcheck_story_inspection.output_current(public.hoop_story_video_jobs,hoopcheck_story_inspection.transcodes)\') AND pg_catalog.md5(p.prosrc)=\'4616fbb9311d36617461949a1522d4ad\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef=false AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'hoopcheck_story_inspection.source_current(public.hoop_story_video_jobs)\') AND pg_catalog.md5(p.prosrc)=\'7dd2632a77c6a530965d1c62eb060be9\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef=false AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'public.claim_story_video_inspection()\') AND pg_catalog.md5(p.prosrc)=\'02f9e40d200ff7bd8a8a083c68ec0e04\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef=true AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres,service_role=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'public.claim_story_video_transcode()\') AND pg_catalog.md5(p.prosrc)=\'76837afe97dfc7ebb52817d51cd17d6c\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef=true AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres,service_role=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'hoopcheck_story_inspection.begin_supplemental_attempt(uuid,uuid,uuid,text)\') AND pg_catalog.md5(p.prosrc)=\'6d6746d984ada1daf9ff7e6a0532fc79\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres,hoopcheck_story_supplemental_executor=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'hoopcheck_story_inspection.check_supplemental_scan(uuid,uuid,uuid,text,text,text)\') AND pg_catalog.md5(p.prosrc)=\'a07ba84557d42e89cb228cc482a82017\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres,hoopcheck_story_supplemental_executor=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'hoopcheck_story_inspection.reserve_supplemental_request(uuid,uuid,uuid,text,integer,text,text)\') AND pg_catalog.md5(p.prosrc)=\'ca2faddf95cc5efed00be5f3420ab63d\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres,hoopcheck_story_supplemental_executor=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'hoopcheck_story_inspection.settle_supplemental_request(uuid,uuid,uuid,text,integer,text,text,text,text)\') AND pg_catalog.md5(p.prosrc)=\'92c70354bf54c31b5d932b19e28ba17e\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres,hoopcheck_story_supplemental_executor=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'hoopcheck_story_inspection.stop_supplemental_attempt(uuid,uuid,uuid,text)\') AND pg_catalog.md5(p.prosrc)=\'a3b2167c84f8d824c744dfaa3a82046e\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres,hoopcheck_story_supplemental_stopper=X/postgres}\')', 'EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(\'hoopcheck_story_inspection.finish_machine_story_scan(uuid,uuid,uuid,text,text,text,text,text)\') AND pg_catalog.md5(p.prosrc)=\'4511106ba08fb96ff8d7896b99f5cbb5\' AND pg_catalog.pg_get_userbyid(p.proowner)=\'postgres\' AND p.prosecdef AND p.proconfig=ARRAY[\'search_path=""\'] AND p.proacl::text=\'{postgres=X/postgres,hoopcheck_story_machine_moderator=X/postgres}\')']
SIX_APP_FUNCTIONS=[('public.can_view_player_feed_post(uuid)', '0a5d4fd7910a02931f36ec52a4785467', 'boolean', 's', 'search_path=""'), ('public.check_profile_text_safety()', '20f14628383a68ee4c9ed622bfd04f35', 'trigger', 'v', 'search_path=public'), ('public.lock_player_identity_fields()', '17b3ffe1e51f17f40a15148f16d58fd3', 'trigger', 'v', 'search_path=public, pg_catalog'), ('public.prevent_user_moderation_fields()', '029db73b2d30e2340f7c05ceea6616e4', 'trigger', 'v', 'search_path=public'), ('public.prevent_user_privileged_profile_fields()', '137ed9730b02ccb14b2639e9373c87ca', 'trigger', 'v', 'search_path=pg_catalog, public'), ('public.touch_last_seen()', '5438f550e697f991d05413be4d63c2f9', 'void', 'v', 'search_path=public')]

EXACT_PROFILE_TRIGGERS=[('check_profile_text_safety', 'profile_text_safety', 23, '890efafa4773736bd806f80aab1dec29'), ('lock_player_identity_fields', 'profiles_lock_player_identity_fields', 19, '3e5d8c03bab1a607d95d47f029501f78'), ('prevent_user_moderation_fields', 'protect_profile_moderation_fields', 19, '3ba2566b4470081c7344f20b2065a5e7'), ('prevent_user_privileged_profile_fields', 'prevent_user_privileged_profile_fields', 19, 'cd9f8cecd68bad4c4ced52edaf9d4863')]

def lit(s):
    return "'"+s.replace("'","''")+"'"
def jlit(v):
    return lit(json.dumps(v,separators=(",",":")))+"::jsonb"
def role_row(role,login):
    require(role in (ROLE,LOGIN),"ROLE_ASSERTION_TARGET")
    return ("EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.rolname="+lit(role)+
            " AND r.rolcanlogin="+("true" if login else "false")+
            " AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolbypassrls AND NOT r.rolreplication AND r.rolconfig IS NULL AND r.rolvaliduntil IS NULL AND r.rolconnlimit=-1)")
def principal(r):
    return "(SELECT oid FROM pg_catalog.pg_roles WHERE rolname="+lit(r)+")"
def provider_creator(role):
    oid=principal(role)
    return ("EXISTS(SELECT FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles a ON a.oid=m.member JOIN pg_catalog.pg_roles g ON g.oid=m.grantor WHERE m.roleid="+oid+
            " AND a.rolname='postgres' AND g.rolname='supabase_admin' AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)")
def set_grant():
    return ("EXISTS(SELECT FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles g ON g.oid=m.grantor WHERE m.roleid="+principal(ROLE)+" AND m.member="+principal(LOGIN)+
            " AND g.rolname='postgres' AND NOT m.admin_option AND NOT m.inherit_option AND m.set_option)")
def membership_proof(after=False):
    ex=principal(ROLE);lo=principal(LOGIN)
    out=[
        provider_creator(ROLE),
        "(SELECT count(*) FROM pg_catalog.pg_auth_members WHERE roleid="+ex+")="+("2" if after else "1"),
        "NOT EXISTS(SELECT FROM pg_catalog.pg_auth_members WHERE member="+ex+")",
        "NOT EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.oid<>"+ex+" AND pg_catalog.pg_has_role("+ex+",r.oid,'SET'))"]
    if after:
        out += [
            provider_creator(LOGIN),set_grant(),
            "(SELECT count(*) FROM pg_catalog.pg_auth_members WHERE roleid="+lo+")=1",
            "(SELECT count(*) FROM pg_catalog.pg_auth_members WHERE member="+lo+")=1",
            "NOT EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.oid<>"+lo+" AND r.oid<>"+ex+" AND pg_catalog.pg_has_role("+lo+",r.oid,'SET'))"]
    return " AND ".join(out)
def relation_priv(role,write=False):
    r=lit(role)
    tab="INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN" if write else "SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN"
    col="INSERT,UPDATE,REFERENCES" if write else "SELECT,INSERT,UPDATE,REFERENCES"
    seq="USAGE,UPDATE" if write else "USAGE,SELECT,UPDATE"
    return ("CASE WHEN c.relkind IN ('r','p','v','m','f') THEN (pg_catalog.has_table_privilege("+r+",c.oid,'"+tab+"') OR pg_catalog.has_any_column_privilege("+r+",c.oid,'"+col+"')) WHEN c.relkind='S' THEN pg_catalog.has_sequence_privilege("+r+",c.oid,'"+seq+"') ELSE false END")
def schema_proof(role,executor):
    r=lit(role)
    use=["hoopcheck_story_inspection","public"] if executor else ["public"]
    expected="ARRAY["+",".join(lit(x) for x in use)+"]::text[]"
    nonsys="n.nspname NOT IN ('pg_catalog','information_schema') AND pg_catalog.left(n.nspname,3)<>'pg_'"
    return ("(SELECT pg_catalog.array_agg(n.nspname::text ORDER BY n.nspname) FROM pg_catalog.pg_namespace n WHERE "+nonsys+" AND pg_catalog.has_schema_privilege("+r+",n.oid,'USAGE')) IS NOT DISTINCT FROM "+expected+
        " AND NOT EXISTS(SELECT FROM pg_catalog.pg_namespace n WHERE pg_catalog.has_schema_privilege("+r+",n.oid,'CREATE'))"+
        " AND NOT pg_catalog.has_database_privilege("+r+",pg_catalog.current_database(),'CREATE')")
def global_relation_proof(role):
    r=lit(role); ro=principal(role)
    nonsys="n.nspname NOT IN ('pg_catalog','information_schema') AND pg_catalog.left(n.nspname,3)<>'pg_'"
    cols="(SELECT count(*) FROM pg_catalog.pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)"
    rows="pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(n.nspname,c.relname,c.relkind::text,pg_catalog.pg_get_userbyid(c.relowner),c.relacl::text,n.nspacl::text,"+cols+") ORDER BY n.nspname,c.relname)"
    fromcat=" FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE "
    raw="(SELECT "+rows+fromcat+nonsys+" AND ("+relation_priv(role)+")) IS NOT DISTINCT FROM "+jlit(RAW_RELATIONS)
    effective="NOT EXISTS(SELECT"+fromcat+nonsys+" AND pg_catalog.has_schema_privilege("+r+",n.oid,'USAGE') AND ("+relation_priv(role)+"))"
    # No object/direct column grants or ownership in any schema, including system catalogs.
    direct="NOT EXISTS(SELECT"+fromcat+"c.relowner="+ro+" OR EXISTS(SELECT FROM pg_catalog.aclexplode(c.relacl) a WHERE a.grantee="+ro+") OR EXISTS(SELECT FROM pg_catalog.pg_attribute a CROSS JOIN LATERAL pg_catalog.aclexplode(a.attacl) g WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND g.grantee="+ro+"))"
    syswrite="(SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(n.nspname,c.relname,c.relkind::text,pg_catalog.pg_get_userbyid(c.relowner),c.relacl::text,n.nspacl::text) ORDER BY n.nspname,c.relname)"+fromcat+"NOT ("+nonsys+") AND ("+relation_priv(role,True)+")) IS NOT DISTINCT FROM "+jlit(SYSTEM_WRITE_BASELINE)
    sensitive="NOT EXISTS(SELECT"+fromcat+"n.nspname='pg_catalog' AND c.relname IN ('pg_authid','pg_shadow','pg_user_mapping','pg_statistic') AND CASE WHEN c.relkind IN ('r','v') THEN (pg_catalog.has_table_privilege("+r+",c.oid,'SELECT') OR pg_catalog.has_any_column_privilege("+r+",c.oid,'SELECT')) ELSE false END)"
    return " AND ".join([raw,effective,direct,syswrite,sensitive])
def canonical_identity():
    # The restricted login has no USAGE on extensions. Name-to-regprocedure
    # resolution inside this SELECT would require that unrelated schema grant.
    # Match the exact same overload using catalog type OIDs and argument count,
    # never resolve an inaccessible qualified type or change its privileges.
    raw="pg_catalog.pg_get_function_identity_arguments(p.oid)"
    gtrgm="(SELECT t.oid FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace tn ON tn.oid=t.typnamespace WHERE tn.nspname='extensions' AND t.typname='gtrgm')"
    internal="(SELECT t.oid FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace tn ON tn.oid=t.typnamespace WHERE tn.nspname='pg_catalog' AND t.typname='internal')"
    return ("CASE WHEN n.nspname='extensions' AND p.proname='gtrgm_out' AND p.pronargs=1 AND p.proargtypes[0]="+gtrgm+
            " AND "+raw+"='gtrgm' THEN 'extensions.gtrgm' WHEN n.nspname='extensions' AND p.proname='gtrgm_same' AND p.pronargs=3 AND p.proargtypes[0]="+gtrgm+
            " AND p.proargtypes[1]="+gtrgm+" AND p.proargtypes[2]="+internal+
            " AND "+raw+"='gtrgm, gtrgm, internal' THEN 'extensions.gtrgm, extensions.gtrgm, internal' ELSE "+raw+" END")

def function_proof(role,executor):
    r=lit(role);ro=principal(role)
    nonsys="n.nspname NOT IN ('pg_catalog','information_schema') AND pg_catalog.left(n.nspname,3)<>'pg_'"
    fromcat=" FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE "
    accessible="pg_catalog.has_schema_privilege("+r+",n.oid,'USAGE') AND pg_catalog.has_function_privilege("+r+",p.oid,'EXECUTE')"
    aliasrows=[["hoopcheck_story_inspection",x[0],x[1],x[2],x[3],"postgres",True,['search_path=""'],ALIAS_ACL] for x in ALIASES]
    ag="pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(n.nspname,p.proname,pg_catalog.pg_get_function_identity_arguments(p.oid),pg_catalog.pg_get_function_result(p.oid),pg_catalog.md5(p.prosrc),pg_catalog.pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig,p.proacl::text) ORDER BY p.proname,pg_catalog.pg_get_function_identity_arguments(p.oid))"
    allow="(SELECT COALESCE("+ag+",'[]'::jsonb)"+fromcat+nonsys+" AND "+accessible+") IS NOT DISTINCT FROM "+jlit(aliasrows if executor else [])
    alias_scope="(SELECT count(*)"+fromcat+"n.nspname='hoopcheck_story_inspection' AND pg_catalog.has_function_privilege("+r+",p.oid,'EXECUTE'))="+("7" if executor else "0")
    # Exact PUBLIC-only background function ACL baseline; none has a usable schema.
    filt=nonsys+" AND n.nspname<>'hoopcheck_story_inspection' AND pg_catalog.has_function_privilege("+r+",p.oid,'EXECUTE')"
    raw="(SELECT count(*)"+fromcat+filt+")="+str(RAW_INACCESSIBLE_FUNC_COUNT)
    agraw="pg_catalog.md5(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(n.nspname,p.proname,"+canonical_identity()+",pg_catalog.pg_get_userbyid(p.proowner),COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))::text,n.nspacl::text) ORDER BY n.nspname,p.proname,"+canonical_identity()+")::text)"
    rawhash="(SELECT "+agraw+fromcat+filt+") IS NOT DISTINCT FROM "+lit(RAW_INACCESSIBLE_FUNC_MD5)
    rawdeny="NOT EXISTS(SELECT"+fromcat+filt+" AND (pg_catalog.has_schema_privilege("+r+",n.oid,'USAGE') OR NOT EXISTS(SELECT FROM pg_catalog.aclexplode(COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE' AND NOT a.is_grantable) OR EXISTS(SELECT FROM pg_catalog.aclexplode(COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))) a WHERE a.grantee="+ro+")))"
    # Role owns no database, schema or function; no extra direct schema/function ACL.
    owner="NOT EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.proowner="+ro+") AND NOT EXISTS(SELECT FROM pg_catalog.pg_namespace n WHERE n.nspowner="+ro+") AND NOT EXISTS(SELECT FROM pg_catalog.pg_database d WHERE d.datdba="+ro+")"
    schema_direct="NOT EXISTS(SELECT FROM pg_catalog.pg_namespace n CROSS JOIN LATERAL pg_catalog.aclexplode(n.nspacl) a WHERE a.grantee="+ro+(" AND n.nspname<>'hoopcheck_story_inspection'" if executor else "")+")"
    func_direct="NOT EXISTS(SELECT"+fromcat+"EXISTS(SELECT FROM pg_catalog.aclexplode(p.proacl) a WHERE a.grantee="+ro+")"+(" AND n.nspname<>'hoopcheck_story_inspection'" if executor else "")+")"
    direct_usage=(" AND (SELECT count(*) FROM pg_catalog.pg_namespace n CROSS JOIN LATERAL pg_catalog.aclexplode(n.nspacl) a WHERE n.nspname='hoopcheck_story_inspection' AND a.grantee="+ro+")=1 AND EXISTS(SELECT FROM pg_catalog.pg_namespace n CROSS JOIN LATERAL pg_catalog.aclexplode(n.nspacl) a JOIN pg_catalog.pg_roles g ON g.oid=a.grantor WHERE n.nspname='hoopcheck_story_inspection' AND a.grantee="+ro+" AND a.privilege_type='USAGE' AND NOT a.is_grantable AND g.rolname='postgres')" if executor else "")
    return " AND ".join([allow,alias_scope,raw,rawhash,rawdeny,owner,schema_direct,func_direct])+direct_usage
def production_boundary_checks():
    nonsys="n.nspname NOT IN ('pg_catalog','information_schema') AND pg_catalog.left(n.nspname,3)<>'pg_'"
    pub="EXISTS(SELECT FROM pg_catalog.aclexplode(COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')"
    rawfrom=" FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE "+nonsys+" AND "+pub
    fp="pg_catalog.md5(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(n.nspname,p.proname,"+canonical_identity()+",pg_catalog.pg_get_userbyid(p.proowner),COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))::text,n.nspacl::text) ORDER BY n.nspname,p.proname,"+canonical_identity()+")::text)"
    checks=["(SELECT count(*)"+rawfrom+")="+str(RAW_INACCESSIBLE_FUNC_COUNT), "(SELECT "+fp+rawfrom+") IS NOT DISTINCT FROM "+lit(RAW_INACCESSIBLE_FUNC_MD5),
      "(SELECT pg_catalog.md5(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(pg_catalog.pg_get_userbyid(d.defaclrole),COALESCE(n.nspname,''),d.defaclobjtype::text,d.defaclacl::text) ORDER BY pg_catalog.pg_get_userbyid(d.defaclrole),COALESCE(n.nspname,''),d.defaclobjtype)::text) FROM pg_catalog.pg_default_acl d LEFT JOIN pg_catalog.pg_namespace n ON n.oid=d.defaclnamespace) IS NOT DISTINCT FROM "+lit(DEFAULT_ACL_MD5),
      "EXISTS(SELECT FROM pg_catalog.pg_constraint c WHERE c.conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass AND c.conname='story_production_credential_only_hold' AND c.contype='c' AND c.convalidated AND pg_catalog.regexp_replace(pg_catalog.pg_get_expr(c.conbin,c.conrelid),'[()[:space:]]','','g')='NOTenabled')",
      "(SELECT count(*) FROM pg_catalog.pg_class c WHERE c.oid IN ('hoopcheck_story_inspection.technical_budget_config'::regclass,'hoopcheck_story_inspection.technical_budget_months'::regclass) AND c.relrowsecurity AND pg_catalog.pg_get_userbyid(c.relowner)='postgres' AND NOT EXISTS(SELECT FROM pg_catalog.aclexplode(COALESCE(c.relacl,pg_catalog.acldefault('r',c.relowner))) a WHERE a.grantee<>c.relowner))=2",
      "EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolname='hoopcheck_story_scan_login' AND rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT rolbypassrls)",
      "(SELECT count(*) FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles b ON b.oid=m.member WHERE b.rolname='hoopcheck_story_scan_login')=3",
      "(SELECT count(*) FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles a ON a.oid=m.roleid JOIN pg_catalog.pg_roles b ON b.oid=m.member WHERE b.rolname='hoopcheck_story_scan_login' AND a.rolname IN ('hoopcheck_story_machine_moderator','hoopcheck_story_supplemental_executor','hoopcheck_story_supplemental_stopper') AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option)=3"]
    checks+=LEGACY_FUNCTION_GUARDS
    for sig,body,ret,vol,config in SIX_APP_FUNCTIONS:
        checks.append("EXISTS(SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure("+lit(sig)+") AND pg_catalog.md5(p.prosrc)="+lit(body)+" AND pg_catalog.pg_get_function_result(p.oid)="+lit(ret)+" AND p.provolatile="+lit(vol)+" AND p.proconfig=ARRAY["+lit(config)+"] AND NOT p.prosecdef AND pg_catalog.pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}')")
    checks.append("(SELECT count(*) FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_proc p ON p.oid=t.tgfoid JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('can_view_player_feed_post','check_profile_text_safety','lock_player_identity_fields','prevent_user_moderation_fields','prevent_user_privileged_profile_fields','touch_last_seen'))=4")
    for name,trig,typ,digest in EXACT_PROFILE_TRIGGERS:
        checks.append("EXISTS(SELECT FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_proc p ON p.oid=t.tgfoid JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid WHERE n.nspname='public' AND c.oid='public.profiles'::regclass AND pg_catalog.pg_get_userbyid(c.relowner)='postgres' AND p.proname="+lit(name)+" AND t.tgname="+lit(trig)+" AND t.tgtype="+str(typ)+" AND t.tgenabled='O' AND pg_catalog.md5(pg_catalog.pg_get_triggerdef(t.oid))="+lit(digest)+")")
    checks.append("(SELECT nspacl::text FROM pg_catalog.pg_namespace WHERE nspname='hoopcheck_story_inspection') IS NOT DISTINCT FROM '{postgres=UC/postgres,hoopcheck_story_machine_moderator=U/postgres,hoopcheck_story_supplemental_executor=U/postgres,hoopcheck_story_supplemental_stopper=U/postgres,hoopcheck_story_clear_scan_executor=U/postgres}'")
    internal=INTERNAL_ALIAS
    checks.append("EXISTS(SELECT FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_story_inspection' AND p.proname="+lit(internal[0])+" AND pg_catalog.pg_get_function_identity_arguments(p.oid)="+lit(internal[1])+" AND pg_catalog.pg_get_function_result(p.oid)="+lit(internal[2])+" AND pg_catalog.md5(p.prosrc)="+lit(internal[3])+" AND pg_catalog.pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef AND p.proconfig=ARRAY["+lit('search_path=""')+"] AND p.proacl::text='{postgres=X/postgres}')")
    return checks

def production_boundary():
    return " AND ".join(production_boundary_checks())

def executor_proof(after=False):
    return " AND ".join([role_row(ROLE,False),membership_proof(after),schema_proof(ROLE,True),global_relation_proof(ROLE),function_proof(ROLE,True)])
def login_full_proof(marker):
    return " AND ".join([executor_proof(True),role_row(LOGIN,True),schema_proof(LOGIN,False),global_relation_proof(LOGIN),function_proof(LOGIN,False),
            "pg_catalog.shobj_description("+principal(LOGIN)+",'pg_authid') IS NOT DISTINCT FROM "+lit(marker)])
def own_marker_proof(marker):
    # Role attribution independent of TLS success; only this exact new role may be disabled.
    # Do not require role still LOGIN: an already-disabled own role is safe to report.
    return ("EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.rolname="+lit(LOGIN)+" AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolbypassrls AND NOT r.rolreplication AND r.rolconfig IS NULL AND r.rolvaliduntil IS NULL) AND "+
            "pg_catalog.shobj_description("+principal(LOGIN)+",'pg_authid') IS NOT DISTINCT FROM "+lit(marker)+" AND "+membership_proof(True))
def marker_state_query(marker):
    return ("SELECT EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolname="+lit(LOGIN)+") AS exists, ("+own_marker_proof(marker)+") IS TRUE AS own, COALESCE((SELECT rolcanlogin FROM pg_catalog.pg_roles WHERE rolname="+lit(LOGIN)+"),false) AS can_login")
def temp_cli_identity_query():
    return ("SELECT rolname,oid::text AS oid,EXTRACT(epoch FROM rolvaliduntil)::text AS until_epoch FROM pg_catalog.pg_roles WHERE rolname LIKE 'cli\\_login\\_%' ESCAPE '\\' ORDER BY rolname")


def expired_cli_state_query():
    # One atomic read-only catalog observation. Provider DELETE is project-scoped
    # and plural; exact sole role, grant identity, expiry, flags, no sessions or
    # dependencies must all agree. No password/hash/auth data is selected.
    return """SELECT CASE
 WHEN (SELECT count(*) FROM pg_catalog.pg_roles WHERE rolname LIKE 'cli\\_login\\_%' ESCAPE '\\')=0 THEN 'absent'
 WHEN (SELECT count(*) FROM pg_catalog.pg_roles WHERE rolname LIKE 'cli\\_login\\_%' ESCAPE '\\')=1 AND EXISTS(
   SELECT FROM pg_catalog.pg_roles r
   WHERE r.rolname="""+lit(ADMIN)+"""
     AND r.oid="""+str(EXPIRED_CLI_OID)+"""::oid
     AND r.rolvaliduntil="""+lit(EXPIRED_CLI_UNTIL)+"""::timestamptz
     AND r.rolvaliduntil<pg_catalog.clock_timestamp()
     AND r.rolcanlogin AND NOT r.rolinherit AND NOT r.rolsuper
     AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication AND NOT r.rolbypassrls
     AND r.rolconnlimit=-1 AND r.rolconfig IS NULL
     AND pg_catalog.shobj_description(r.oid,'pg_authid') IS NULL
     AND NOT EXISTS(SELECT FROM pg_catalog.pg_db_role_setting s WHERE s.setrole=r.oid)
     AND NOT EXISTS(SELECT FROM pg_catalog.pg_stat_activity a WHERE a.usename=r.rolname)
     AND NOT EXISTS(SELECT FROM pg_catalog.pg_shdepend d WHERE d.refclassid='pg_catalog.pg_authid'::regclass AND d.refobjid=r.oid)
     AND (SELECT count(*) FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid OR m.grantor=r.oid)=1
     AND EXISTS(SELECT FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles a ON a.oid=m.roleid JOIN pg_catalog.pg_roles g ON g.oid=m.grantor
       WHERE m.oid="""+str(EXPIRED_CLI_MEMBERSHIP_OID)+"""::oid AND m.member=r.oid
         AND a.rolname='postgres' AND a.oid="""+str(EXPIRED_CLI_POSTGRES_OID)+"""::oid
         AND g.rolname='supabase_admin' AND g.oid="""+str(EXPIRED_CLI_SUPABASE_ADMIN_OID)+"""::oid
         AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option)
 ) THEN 'exact_expired' ELSE 'drift' END AS state"""

class Held(Exception): pass
def require(x,reason):
    if not x: raise Held(reason)

def context(env, now=None):
    now=now or dt.datetime.now(dt.timezone.utc)
    fixed={"GITHUB_ACTIONS":"true","GITHUB_REPOSITORY":REPO,"GITHUB_EVENT_NAME":"workflow_dispatch","GITHUB_REF":"refs/heads/main","GITHUB_ACTOR":OWNER,"GITHUB_TRIGGERING_ACTOR":OWNER,"GITHUB_RUN_ATTEMPT":"1","GITHUB_WORKFLOW_REF":WORKFLOW}
    require(all(env.get(k)==v for k,v in fixed.items()),"WRONG_CONTEXT")
    pin=env.get("STORY_PROD_BOOTSTRAP_SHA","")
    rid=env.get("STORY_PROD_BOOTSTRAP_RUN_ID","")
    eid=env.get("STORY_PROD_BOOTSTRAP_ENV_ID","")
    require(re.fullmatch("[0-9a-f]{40}",pin) and env.get("GITHUB_SHA")==pin and env.get("GITHUB_WORKFLOW_SHA")==pin,"WRONG_SHA")
    require(re.fullmatch("[1-9][0-9]{0,18}",rid) and env.get("GITHUB_RUN_ID")==rid and re.fullmatch("[1-9][0-9]{0,18}",eid),"WRONG_RUN_PIN")
    try: expiry=dt.datetime.strptime(env.get("STORY_PROD_BOOTSTRAP_EXPIRES_UTC",""),"%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
    except ValueError: raise Held("WRONG_EXPIRY") from None
    require(dt.timedelta(0)<expiry-now<=dt.timedelta(minutes=15),"EXPIRED_OR_WIDE_WINDOW")
    require(env.get("STORY_PROD_BOOTSTRAP_PROTECTION_CONFIRMED_RUN_ID")==rid,"OWNER_UI_PROTECTION_CONFIRMATION_MISSING")
    return pin,int(eid),expiry

def ensure_time(expiry,seconds=0):
    require((expiry-dt.datetime.now(dt.timezone.utc)).total_seconds()>seconds,"OWNER_WINDOW_EXPIRED")

def credentials(env):
    sb=env.pop(SB_SECRET,""); gh=env.pop(GH_SECRET,"")
    require(len(sb)<=1024 and bool(re.fullmatch(r"sbp_fc[A-Za-z0-9_]+",sb)),"PRODUCTION_PAT_MISSING_OR_NOT_FINE_GRAINED")
    require(len(gh)<=1024 and bool(re.fullmatch(r"github_pat_[A-Za-z0-9_]+",gh)),"GITHUB_PAT_MISSING_OR_NOT_FINE_GRAINED")
    return sb,gh

def safe_env():
    return {"PATH":"/usr/bin:/bin","LANG":"C.UTF-8","LC_ALL":"C.UTF-8","HOME":"/nonexistent","GH_PROMPT_DISABLED":"1"}

def run(argv,env=None,payload=b"",timeout=25):
    try:
        p=subprocess.run(argv,env=env or safe_env(),input=payload,capture_output=True,timeout=timeout,start_new_session=True)
        return p.returncode,p.stdout
    except (OSError,subprocess.TimeoutExpired): return -1,b""

class DenyRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*a,**kw): return None

class Api:
    def __init__(self,sb,gh):
        self.sb=sb;self.gh=gh;self.opener=urllib.request.build_opener(DenyRedirect)
    def _call(self,url,token,method,body,allowed,is_gh):
        headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json" if is_gh else "application/json","Content-Type":"application/json","User-Agent":"HoopCheck-approved-Story-credential-bootstrap"}
        if is_gh: headers["X-GitHub-Api-Version"]="2026-03-10"
        rq=urllib.request.Request(url,data=None if body is None else json.dumps(body,separators=(",",":")).encode(),headers=headers,method=method)
        try:
            with self.opener.open(rq,timeout=20) as r:
                status=r.status; raw=r.read(2097153)
        except urllib.error.HTTPError as e:
            status=e.code;raw=b"";e.close()
        except (urllib.error.URLError,TimeoutError): raise Held("API_OUTCOME_UNKNOWN") from None
        require(status in allowed,"API_STATUS_HELD")
        require(len(raw)<=2097152,"API_RESPONSE_TOO_LARGE")
        if not raw: return status,None
        try:return status,json.loads(raw)
        except (ValueError,UnicodeError):raise Held("API_RESPONSE_HELD") from None
    def supabase(self,path="",method="GET",body=None,allowed=(200,)):
        require((path,method) in {("","GET"),("/database/query/read-only","POST"),("/cli/login-role","POST"),("/cli/login-role","DELETE")},"SUPABASE_PATH_UNAPPROVED")
        return self._call(SBASE+path,self.sb,method,body,allowed,False)
    def github(self,path,method="GET",body=None,allowed=(200,)):
        valid={(SOURCE_PATH,"GET"),(TARGET_PATH,"GET"),(SOURCE_PATH+"/deployment-branch-policies","GET"),(TARGET_PATH+"/deployment-branch-policies","GET"),(SOURCE_PATH+"/secrets","GET"),(TARGET_PATH+"/secrets","GET"),(TARGET_PATH+"/secrets/public-key","GET"),(TARGET_PATH+"/secrets/"+TARGET_SECRET,"GET"),(TARGET_PATH+"/secrets/"+TARGET_SECRET,"PUT"),(SOURCE_PATH+"/secrets/"+SB_SECRET,"DELETE"),(SOURCE_PATH+"/secrets/"+GH_SECRET,"DELETE")}
        require((path,method) in valid,"GITHUB_PATH_UNAPPROVED")
        return self._call(GBASE+path,self.gh,method,body,allowed,True)
    def owner(self):
        _,data=self._call("https://api.github.com/user",self.gh,"GET",None,(200,),True)
        require(isinstance(data,dict) and data.get("login")==OWNER and type(data.get("id")) is int and data["id"]==OWNER_ID,"GITHUB_OWNER_MISMATCH")

def read_db(api,q):
    _,v=api.supabase("/database/query/read-only","POST",{"query":q},(201,))
    require(isinstance(v,list),"PRODUCTION_READBACK_INVALID")
    return v

def cli_roles(api):
    v=read_db(api,"SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE 'cli\\_login\\_%' ESCAPE '\\' ORDER BY rolname")
    require(all(isinstance(x,dict) and isinstance(x.get("rolname"),str) for x in v),"CLI_READBACK_INVALID")
    return [x["rolname"] for x in v]

def env_check(api,path,name,eid):
    _,v=api.github(path)
    require(isinstance(v,dict) and v.get("id")==eid and v.get("name")==name,"ENV_ID_MISMATCH")
    # GitHub may omit bypass state on a particular API version; owner must verify it in UI
    # before approval. If explicitly exposed, a permissive value is rejected here too.
    require(v.get("can_admins_bypass",False) is False,"ADMIN_BYPASS_VISIBLE")  # Missing API field requires the mandatory run-ID UI confirmation checked by context().
    # REST API 2026-03-10 documents branch_policy as its own protection rule.
    # Exactly the two reviewed rules; never accept missing, unknown, duplicate or wait rules.
    rules=v.get("protection_rules")
    require(isinstance(rules,list) and len(rules)==2 and all(isinstance(r,dict) for r in rules),"PROTECTION_RULE_SET_MISMATCH")
    rr=[r for r in rules if r.get("type")=="required_reviewers"]
    br=[r for r in rules if r.get("type")=="branch_policy"]
    require(len(rr)==1 and len(br)==1,"PROTECTION_RULE_SET_MISMATCH")
    require(all(type(r.get("id")) is int and r["id"]>0 and isinstance(r.get("node_id"),str) and bool(r["node_id"]) for r in rules) and rr[0]["id"]!=br[0]["id"],"PROTECTION_RULE_METADATA_INVALID")
    reviewers=rr[0].get("reviewers")
    require(rr[0].get("prevent_self_review") is False and isinstance(reviewers,list) and len(reviewers)==1 and isinstance(reviewers[0],dict),"REVIEWER_MISMATCH")
    reviewer=reviewers[0].get("reviewer")
    require(reviewers[0].get("type")=="User" and isinstance(reviewer,dict) and reviewer.get("login")==OWNER and type(reviewer.get("id")) is int and reviewer["id"]==OWNER_ID and reviewer.get("type")=="User","REVIEWER_MISMATCH")
    policy=v.get("deployment_branch_policy")
    require(isinstance(policy,dict) and policy.get("custom_branch_policies") is True and policy.get("protected_branches") is False,"BRANCH_POLICY_MISMATCH")
    _,bp=api.github(path+"/deployment-branch-policies")
    b=bp.get("branch_policies") if isinstance(bp,dict) else None
    # The exact API docs' list example omits type. Only that documented absence
    # is allowed with mandatory per-run owner/UI confirmation of one branch, zero
    # tags; if type is provided, it must explicitly be branch.
    require(isinstance(b,list) and type(bp.get("total_count")) is int and bp["total_count"]==1 and len(b)==1 and isinstance(b[0],dict) and b[0].get("name")=="main" and ("type" not in b[0] or b[0]["type"]=="branch") and type(b[0].get("id")) is int and b[0]["id"]>0 and isinstance(b[0].get("node_id"),str) and bool(b[0]["node_id"]),"MAIN_ONLY_POLICY_MISMATCH")

def names(api,path):
    _,v=api.github(path+"/secrets")
    require(isinstance(v,dict) and isinstance(v.get("secrets"),list),"SECRET_INVENTORY_INVALID")
    n=[x.get("name") for x in v["secrets"]]
    require(v.get("total_count")==len(n) and len(n)==len(set(n)) and all(isinstance(x,str) for x in n),"SECRET_INVENTORY_PARTIAL")
    return set(n)
def target_absent(api):
    n=names(api,TARGET_PATH)
    require(n=={"STORY_CLEAR_SCAN_SERVICE_ROLE_KEY","OPENAI_API_KEY"},"TARGET_SECRET_ALREADY_PRESENT_OR_REQUIRED_INPUT_MISSING")
    status,_=api.github(TARGET_PATH+"/secrets/"+TARGET_SECRET,allowed=(200,404))
    require(status==404,"TARGET_SECRET_ALREADY_PRESENT")
BASE_DARK_QUERY=DARK_QUERY
# Add exact signature/hash/ACL and cross-schema privilege fences to preflight and in-transaction guard.
DARK_QUERY=BASE_DARK_QUERY.removeprefix("SELECT (").removesuffix(") AS ready")
HELD_WITHOUT_LOGIN=DARK_QUERY.replace(" AND NOT EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolname='hoopcheck_story_clear_scan_login')","")
DARK_QUERY="SELECT ("+DARK_QUERY+" AND "+production_boundary()+" AND "+executor_proof(False)+") AS ready"
def installed_with_login(marker):
    return "("+HELD_WITHOUT_LOGIN+" AND "+production_boundary()+" AND "+login_full_proof(marker)+")"
def expired_cli_state(api):
    v=read_db(api,expired_cli_state_query())
    require(isinstance(v,list) and len(v)==1 and isinstance(v[0],dict) and set(v[0])=={"state"} and v[0]["state"] in ("absent","exact_expired","drift"),"EXPIRED_CLI_METADATA_INVALID")
    return v[0]["state"]

def provider_preflight(api):
    # Read-only. No DELETE before target/source protections, identities,
    # absent destination, and full production hold proof pass.
    _,v=api.supabase()
    require(isinstance(v,dict) and (v.get("id")==REF or v.get("ref")==REF) and all(v.get(k) in (None,REF) for k in ("id","ref")) and v.get("status")=="ACTIVE_HEALTHY" and v.get("organization_id")==ORG,"PRODUCTION_PROJECT_MISMATCH")
    require(read_db(api,DARK_QUERY)==[{"ready":True}],"PRODUCTION_NOT_EXACT_HELD_BOUNDARY")
    state=expired_cli_state(api)
    require(state in ("absent","exact_expired"),"EXPIRED_CLI_ROLE_CATALOG_DRIFT_NO_DELETE")
    return state

def remove_pinned_expired_cli(api,observed,expiry):
    # Owner explicitly authorizes this reviewed correction and exclusive no-CLI
    # access window when pinning the exact corrected run and approving its
    # protected environment. No separate token, old account password or role
    # is used. DELETE cannot carry a role filter by provider design.
    require(observed in ("absent","exact_expired"),"EXPIRED_CLI_ROLE_CATALOG_DRIFT_NO_DELETE")
    ensure_time(expiry,150)
    require(expired_cli_state(api)==observed,"EXPIRED_CLI_STATE_CHANGED_NO_DELETE")
    if observed=="exact_expired":
        ensure_time(expiry,120)
        try:
            status,reply=api.supabase("/cli/login-role","DELETE",allowed=(200,))
            require(status==200 and reply=={"message":"ok"},"EXPIRED_CLI_DELETE_ACK_INVALID")
        except Exception:
            # Ambiguous/rejected response: inspect metadata once if possible,
            # but never retry DELETE or mint, even if role is now absent.
            try:
                state=expired_cli_state(api)
                print("EXPIRED_CLI_DELETE_UNCONFIRMED_"+state.upper()+"_NO_MINT",flush=True)
            except Exception: print("EXPIRED_CLI_DELETE_UNCONFIRMED_METADATA_UNAVAILABLE_NO_MINT",flush=True)
            raise Held("EXPIRED_CLI_DELETE_ACK_UNKNOWN_NO_REPLAY") from None
        require(expired_cli_state(api)=="absent","EXPIRED_CLI_DELETE_ABSENCE_UNCONFIRMED_NO_MINT")
        # A positive provider reply alone cannot authorize minting. Recheck
        # unchanged entire guarded production shape after the sole deletion.
        require(read_db(api,DARK_QUERY)==[{"ready":True}],"EXPIRED_CLI_POST_CLEANUP_BOUNDARY_DRIFT_NO_MINT")
        print("EXACT_EXPIRED_CLI_OPERATOR_REMOVED_AND_ABSENT",flush=True)
    else:
        print("EXPIRED_CLI_OPERATOR_ALREADY_ABSENT_NO_DELETE",flush=True)
    # Independent all-CLI inventory immediately before the caller mints.
    require(cli_roles(api)==[],"CLI_ROLE_PRESENT_BEFORE_MINT_NO_REPLAY")

def sodium():
    try:
        lib=ctypes.CDLL("libsodium.so.23")
        lib.sodium_init.restype=ctypes.c_int
        lib.crypto_box_publickeybytes.restype=ctypes.c_size_t
        lib.crypto_box_sealbytes.restype=ctypes.c_size_t
        lib.crypto_box_seal.argtypes=[ctypes.c_void_p,ctypes.c_void_p,ctypes.c_ulonglong,ctypes.c_void_p]
        lib.crypto_box_seal.restype=ctypes.c_int
        require(lib.sodium_init()>=0 and lib.crypto_box_publickeybytes()==32 and lib.crypto_box_sealbytes()==48,"LIBSODIUM_ABI_MISMATCH")
        return lib
    except OSError: raise Held("TRUSTED_LIBSODIUM_UNAVAILABLE") from None

def seal(lib,pk_b64,value):
    try: pk=base64.b64decode(pk_b64,validate=True)
    except (ValueError,TypeError): raise Held("ENV_PUBLIC_KEY_INVALID") from None
    require(len(pk)==32,"ENV_PUBLIC_KEY_INVALID")
    msg=ctypes.create_string_buffer(value,len(value)); out=ctypes.create_string_buffer(len(value)+48); pub=ctypes.create_string_buffer(pk,len(pk))
    try:
        require(lib.crypto_box_seal(out,msg,len(value),pub)==0,"ENV_SEAL_FAILED")
        return base64.b64encode(out.raw).decode("ascii")
    finally:
        ctypes.memset(msg,0,len(value)); ctypes.memset(out,0,len(value)+48)

def pg_env(user,pw,ca,readonly=False):
    return dict(safe_env(),PGHOST=HOST,PGPORT="5432",PGDATABASE="postgres",PGUSER=user+"."+REF,PGPASSWORD=pw,PGSSLMODE="verify-full",PGSSLROOTCERT=str(ca),PGCONNECT_TIMEOUT="8",PGPASSFILE="/dev/null",PGAPPNAME="hoopcheck-story-production-credential-once",PGOPTIONS="-c statement_timeout=20000 -c lock_timeout=4000"+(" -c default_transaction_read_only=on" if readonly else ""))
PBASE=[PSQL,"-X","-qAt","--no-password","--set","ON_ERROR_STOP=1"]
def marker_for(env):
    pin,_,_=context(env)
    return "hoopcheck-story-production-credential-bootstrap:"+env["GITHUB_RUN_ID"]+":"+pin
def creation_sql(marker,expiry):
    expire=lit(expiry.strftime("%Y-%m-%dT%H:%M:%SZ"))+"::timestamptz"
    guard="DO $story_guard$ BEGIN IF ("+DARK_QUERY.removeprefix("SELECT (").removesuffix(") AS ready")+") IS DISTINCT FROM TRUE OR clock_timestamp()>="+expire+" THEN RAISE EXCEPTION 'Production held gate or owner expiry changed'; END IF; IF session_user<>'cli_login_postgres' OR current_user<>'postgres' THEN RAISE EXCEPTION 'operator mismatch'; END IF; END $story_guard$;"
    start="SET ROLE postgres; BEGIN; SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s'; SET LOCAL password_encryption='scram-sha-256'; SET LOCAL search_path=public,pg_catalog; LOCK TABLE "+", ".join("hoopcheck_story_inspection."+x for x in FLAGS)+" IN SHARE ROW EXCLUSIVE MODE; "+guard+" CREATE ROLE "+LOGIN+" NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD NULL; GRANT "+ROLE+" TO "+LOGIN+" WITH INHERIT FALSE, SET TRUE, ADMIN FALSE; COMMENT ON ROLE "+LOGIN+" IS "+lit(marker)+";"
    finish="DO $story_expiry$ BEGIN IF clock_timestamp()>="+expire+" OR ("+own_marker_proof(marker)+") IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Owner expiry or exact new role attribution failed'; END IF; END $story_expiry$; ALTER ROLE "+LOGIN+" LOGIN; DO $post_guard$ BEGIN IF ("+installed_with_login(marker)+") IS DISTINCT FROM TRUE OR clock_timestamp()>="+expire+" THEN RAISE EXCEPTION 'Production held boundary or owner expiry changed';END IF;END $post_guard$; COMMIT;"
    return start,finish
def proof_statements(marker):
    # All original SQL and assertions, in the original order, within one
    # session and the same read-only transaction.
    return ("BEGIN READ ONLY; SET LOCAL statement_timeout='10s'; SET LOCAL search_path=public,pg_catalog;",
            CHECK_SQL+";",
            "SELECT ("+login_full_proof(marker)+") IS TRUE AS full_guard;",
            "SET LOCAL ROLE "+ROLE+";",
            "SELECT session_user,current_user,current_setting('transaction_read_only'),current_setting('server_version_num');",
            "ROLLBACK;")

def proof_sql(marker):
    return " ".join(proof_statements(marker))

RESTRICTED_STAGES=("HC_PROOF_CONNECTED","HC_PROOF_READ_ONLY_READY","HC_PROOF_LOGIN_CATALOG_COMPLETE",
                   "HC_PROOF_GLOBAL_GUARD_COMPLETE","HC_PROOF_SET_ROLE_COMPLETE",
                   "HC_PROOF_ROLE_STATE_COMPLETE","HC_PROOF_ROLLED_BACK")

def restricted_proof_script(marker):
    # psql -f - processes stdin only after connection, so fixed client
    # markers distinguish connection establishment from later SQL errors.
    # Never output raw SQL errors, credentials, host strings or result rows.
    statements=proof_statements(marker)
    return ("\n".join(line for pair in zip(RESTRICTED_STAGES,statements+("",)) for line in ("\\echo "+pair[0],pair[1]))+"\n").encode()

def restricted_proof_output(rc,out):
    # The subprocess's stderr remains discarded. Only fixed classification
    # codes leave this function; no raw stdout/SQL text is ever logged.
    rows=out.decode("utf-8","replace").strip().splitlines()
    stages=[x for x in rows if x in RESTRICTED_STAGES]
    require(stages==list(RESTRICTED_STAGES[:len(stages)]),"RESTRICTED_PROOF_STAGE_SEQUENCE_INVALID")
    if rc!=0:
        index=len(stages)-1
        if rc==-1:raise Held("RESTRICTED_PROOF_CLIENT_TIMEOUT_OR_LAUNCH_UNKNOWN")
        if rc==2:raise Held("RESTRICTED_CONNECTION_LOST" if index>=0 else "RESTRICTED_CONNECTION_NOT_ESTABLISHED")
        if rc==3 and index>=0:
            codes=("READ_ONLY_SETUP","LOGIN_CATALOG","GLOBAL_GUARD","SET_ROLE","ROLE_STATE","ROLLBACK","AFTER_ROLLBACK")
            raise Held("RESTRICTED_PROOF_SQL_ERROR_"+codes[index])
        raise Held("RESTRICTED_PROOF_CLIENT_ERROR_AFTER_CONNECT" if index>=0 else "RESTRICTED_CONNECTION_OR_CLIENT_FAILED")
    # Exact marker and row placement is mandatory on a successful exit.
    require(len(rows)==10 and tuple(rows[i] for i in (0,1,3,5,6,8,9))==RESTRICTED_STAGES,
            "RESTRICTED_PROOF_STAGE_SEQUENCE_INVALID")
    login_proof(("\n".join(rows[i] for i in (2,4,7))+"\n").encode())

# Provider guidance: an idle Supavisor cache can retain the previous SCRAM
# verifier for this username. A correct new password may require a fresh
# connection; a failed SCRAM exchange itself cannot be replayed.
# https://supabase.com/kb/troubleshooting/supavisor-error-password-authentication-failed-after-password-rotation
# https://github.com/supabase/supavisor/pull/1213
RESTRICTED_RECONNECT_WAIT=16
RESTRICTED_RECONNECT_MARGIN=65

def restricted_auth_reconnect_eligible(rc,out,err):
    # libpq startup failure only. Allow exactly the official FATAL message
    # for the pinned role and host/port (possibly repeated for IPv4 addresses).
    # No stage output, timeout, successful connection, SQL error, TLS/DNS
    # error, other role, unknown hint or extra line qualifies. Never log stderr.
    if rc!=2 or out!=b"" or not isinstance(err,bytes) or not 0<len(err)<=4096:
        return False
    try: lines=err.decode("ascii").splitlines()
    except UnicodeError:return False
    if not lines or len(lines)>12:return False
    address=r"((?:[0-9]{1,3}\.){3}[0-9]{1,3})"
    expected=(r'(?:psql: error: )?connection to server at "'+re.escape(HOST)+r'" \('+address+
        r'\), port 5432 failed: FATAL:  password authentication failed for user "(?:'+re.escape(LOGIN)+
        r'|'+re.escape(LOGIN+"."+REF)+r')"')
    hint="HINT:  The password for this user was recently changed. Retry the connection."
    seen=0;after_failure=False
    for line in lines:
        matched=re.fullmatch(expected,line)
        if matched and all(0<=int(part)<=255 for part in matched.group(1).split(".")):
            seen+=1;after_failure=True
        elif after_failure and line==hint:
            after_failure=False
        else:return False
    return seen>0

def restricted_connection_attempt(marker,env):
    try:
        p=subprocess.run(PBASE+["-f","-"],env=env,input=restricted_proof_script(marker),
            capture_output=True,timeout=20,start_new_session=True)
    except (OSError,subprocess.TimeoutExpired):return -1,b"",False
    # Stderr is never returned, printed or persisted; only the fixed bool.
    return p.returncode,p.stdout,restricted_auth_reconnect_eligible(p.returncode,p.stdout,p.stderr)

def prove_restricted_connection(api,marker,pw,ca,source_id,admin_identity,expiry,deadline):
    env=pg_env(LOGIN,pw,ca,True)
    rc,out,can_reconnect=restricted_connection_attempt(marker,env)
    if can_reconnect:
        # At most ONE additional psql invocation, same in-memory password.
        # No second creation/mint, password change, auth fallback or role replay.
        require(rc==2 and out==b"","RESTRICTED_RECONNECT_CLASSIFICATION_HELD")
        ensure_time(expiry,RESTRICTED_RECONNECT_WAIT+RESTRICTED_RECONNECT_MARGIN)
        require(deadline-time.monotonic()>RESTRICTED_RECONNECT_WAIT+RESTRICTED_RECONNECT_MARGIN,
            "RESTRICTED_RECONNECT_OPERATOR_EXPIRING")
        print("RESTRICTED_AUTH_FAILURE_ONE_BOUNDED_RECONNECT_WAIT",flush=True)
        time.sleep(RESTRICTED_RECONNECT_WAIT)
        ensure_time(expiry,RESTRICTED_RECONNECT_MARGIN)
        require(deadline-time.monotonic()>RESTRICTED_RECONNECT_MARGIN,"RESTRICTED_RECONNECT_OPERATOR_EXPIRING")
        # All read-only checks after the wait and immediately before any
        # reconnect. Preserve the exact owner/run's source/target protections,
        # single acknowledged temporary operator, attributable new login, full
        # original held boundary and absent destination. No mutation here.
        api.owner()
        env_check(api,SOURCE_PATH,SOURCE_ENV,source_id)
        require(names(api,SOURCE_PATH)=={SB_SECRET,GH_SECRET},"RESTRICTED_RECONNECT_SOURCE_DRIFT")
        env_check(api,TARGET_PATH,TARGET_ENV,TARGET_ID)
        target_absent(api)
        require(cli_identity(api)==[admin_identity],"RESTRICTED_RECONNECT_OPERATOR_DRIFT")
        require(state_of_login(api,marker)=={"exists":True,"own":True,"can_login":True},
            "RESTRICTED_RECONNECT_ROLE_DRIFT")
        require(read_db(api,"SELECT "+installed_with_login(marker)+" IS TRUE AS ready")==[{"ready":True}],
            "RESTRICTED_RECONNECT_HELD_BOUNDARY_DRIFT")
        target_absent(api)
        ensure_time(expiry,RESTRICTED_RECONNECT_MARGIN)
        require(deadline-time.monotonic()>RESTRICTED_RECONNECT_MARGIN,"RESTRICTED_RECONNECT_OPERATOR_EXPIRING")
        rc,out,again=restricted_connection_attempt(marker,env)
        require(not again,"RESTRICTED_AUTH_FAILED_AFTER_ONE_RECONNECT")
    restricted_proof_output(rc,out)

def login_proof(output):
    lines=output.decode("utf-8","replace").strip().splitlines()
    require(len(lines)==3 and lines[0].split("|")==[LOGIN,LOGIN,"t","t","t"],"RESTRICTED_LOGIN_PROOF_FAILED")
    require(lines[1]=="t","GLOBAL_ROLE_PRIVILEGE_PROOF_FAILED")
    x=lines[2].split("|")
    require(len(x)==4 and x[:3]==[LOGIN,ROLE,"on"] and x[3].startswith("17"),"SET_ROLE_PROOF_FAILED")

def secret_transfer(api,lib,dsn,outcome,expiry):
    target_absent(api)
    _,key=api.github(TARGET_PATH+"/secrets/public-key")
    require(isinstance(key,dict) and isinstance(key.get("key_id"),str) and bool(key["key_id"]),"ENV_KEY_ID_INVALID")
    encrypted=seal(lib,key.get("key"),dsn)
    # PUT is upsert. Only absent precheck AND 201 count as confirmed create.
    # 204, ambiguous response or failed readback must never trigger repeat or rollback.
    ensure_time(expiry,25)
    outcome["attempted"]=True
    status,_=api.github(TARGET_PATH+"/secrets/"+TARGET_SECRET,"PUT",{"encrypted_value":encrypted,"key_id":key["key_id"]},(201,204))
    require(status==201,"TRANSFER_UNEXPECTED_UPDATE_HELD")
    status,v=api.github(TARGET_PATH+"/secrets/"+TARGET_SECRET,allowed=(200,404))
    require(status==200 and isinstance(v,dict) and v.get("name")==TARGET_SECRET and names(api,TARGET_PATH)=={TARGET_SECRET,"STORY_CLEAR_SCAN_SERVICE_ROLE_KEY","OPENAI_API_KEY"},"TRANSFER_READBACK_HELD")

def cleanup_source(api):
    # Exact source names only. Any uncertainty requires owner deletion/revocation, no replay.
    try:
        for name in (SB_SECRET,GH_SECRET):
            if name in names(api,SOURCE_PATH):
                api.github(SOURCE_PATH+"/secrets/"+name,"DELETE",allowed=(204,))
        return not names(api,SOURCE_PATH).intersection({SB_SECRET,GH_SECRET})
    except Exception:return False

def cli_identity(api):
    v=read_db(api,temp_cli_identity_query())
    require(isinstance(v,list) and all(isinstance(x,dict) and isinstance(x.get("rolname"),str) and isinstance(x.get("oid"),str) for x in v),"CLI_METADATA_INVALID")
    return v
def verify_new_cli_identity(api,ttl):
    items=cli_identity(api)
    require(len(items)==1 and items[0].get("rolname")==ADMIN,"CLI_IDENTITY_NOT_SOLE")
    v=items[0]
    try: until=float(v.get("until_epoch"))
    except (ValueError,TypeError):raise Held("CLI_EXPIRY_METADATA_INVALID") from None
    require(re.fullmatch("[1-9][0-9]*",v["oid"]) and 30<until-time.time()<=ttl+30,"CLI_EXPIRY_MISMATCH")
    return v
def reconcile_unknown_mint(api):
    # Read metadata only; no retry or delete on unknown response, even sole role.
    try:
        v=cli_identity(api)
        if not v:return "CLI_MINT_UNKNOWN_ROLE_ABSENT_NO_RETRY"
        if len(v)==1 and v[0].get("rolname")==ADMIN:return "CLI_MINT_UNKNOWN_ROLE_PRESENT_OWNER_REVOKE_EXPIRY_NO_DELETE"
        return "CLI_MINT_UNKNOWN_OTHER_ROLES_NO_DELETE"
    except Exception:return "CLI_MINT_UNKNOWN_METADATA_UNAVAILABLE_OWNER_REVOKE"
def cleanup_admin(api,identity):
    # Provider DELETE is plural. It may run only for exact, sole, acknowledged own
    # operator role + OID + expiry, unchanged and no concurrent CLI auth.
    if identity is None:return False
    try:
        v=cli_identity(api)
        if v==[]:return True
        if v==[identity]:
            api.supabase("/cli/login-role","DELETE",allowed=(200,))
            return cli_identity(api)==[]
    except Exception:pass
    return False

def state_of_login(api,marker):
    v=read_db(api,marker_state_query(marker))
    require(len(v)==1 and all(type(v[0].get(k)) is bool for k in ("exists","own","can_login")),"LOGIN_METADATA_UNCONFIRMED")
    return v[0]
def reconcile_untransferred_login(api,marker,admin_password,ca,deadline):
    # No replay. Disable only a role with exact attributable run/SHA marker and
    # exact limited memberships proven independently against actual catalog.
    try:
        state=state_of_login(api,marker)
        if not state["exists"]:return "OWN_LOGIN_ABSENT_NO_RETRY"
        if not state["own"]:return "LOGIN_ATTRIBUTION_UNCONFIRMED_NO_CHANGE"
        if not state["can_login"]:return "OWN_LOGIN_ALREADY_DISABLED"
        if not admin_password or deadline-time.monotonic()<=15:return "OWN_LOGIN_ACTIVE_OPERATOR_EXPIRY_OWNER_REVIEW"
        sql="SET ROLE postgres; BEGIN; DO $disable_guard$ BEGIN IF ("+own_marker_proof(marker)+") IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'role attribution changed'; END IF; END $disable_guard$; ALTER ROLE "+LOGIN+" NOLOGIN; COMMIT;"
        rc,_=run(PBASE+["-c",sql],pg_env(ADMIN,admin_password,ca),timeout=12)
        # An acknowledgement alone is insufficient, and an ambiguous command is never retried.
        state=state_of_login(api,marker)
        return "OWN_NEW_LOGIN_DISABLED_BEFORE_TRANSFER" if state["exists"] and state["own"] and not state["can_login"] else "OWN_LOGIN_DISABLE_UNCONFIRMED_OWNER_REVIEW"
    except Exception:return "LOGIN_METADATA_UNAVAILABLE_OWNER_REVIEW"

def execute(api,ca,lib,source_id,expiry,marker):
    api.owner()
    env_check(api,SOURCE_PATH,SOURCE_ENV,source_id)
    require(names(api,SOURCE_PATH)=={SB_SECRET,GH_SECRET},"SOURCE_SECRET_SET_UNEXPECTED")
    require(re.fullmatch(r"hoopcheck-story-production-credential-bootstrap:[1-9][0-9]{0,18}:[0-9a-f]{40}",marker) is not None,"ROLE_MARKER_INVALID")
    mint_attempted=False;minted=False;admin_identity=None;create_attempted=False;created=False;outcome={"attempted":False};admin_password=None;pw=None;deadline=0
    try:
        env_check(api,TARGET_PATH,TARGET_ENV,TARGET_ID)
        target_absent(api)
        expired_operator=provider_preflight(api)
        remove_pinned_expired_cli(api,expired_operator,expiry)
        ensure_time(expiry,90)
        mint_attempted=True
        _,result=api.supabase("/cli/login-role","POST",{"read_only":False},(201,))
        require(isinstance(result,dict) and result.get("role")==ADMIN and isinstance(result.get("password"),str) and bool(result["password"]) and type(result.get("ttl_seconds")) is int and 90<=result["ttl_seconds"]<=1800,"CLI_OPERATOR_RESPONSE_HELD")
        ttl=result["ttl_seconds"];deadline=time.monotonic()+ttl;admin_password=result.pop("password");del result
        # A successful response alone does not establish safe plural-delete ownership.
        admin_identity=verify_new_cli_identity(api,ttl);minted=True
        aenv=pg_env(ADMIN,admin_password,ca)
        rc,out=run(PBASE+["-c","SET ROLE postgres; SELECT session_user,current_user,current_database(),current_setting('server_version_num');"],aenv,timeout=15)
        x=out.decode("utf-8","replace").strip().split("|")
        require(rc==0 and len(x)==4 and x[:3]==[ADMIN,"postgres","postgres"] and x[3].startswith("17"),"CLI_OPERATOR_TLS_PROOF_FAILED")
        target_absent(api)
        require(cli_identity(api)==[admin_identity],"CLI_OPERATOR_IDENTITY_CHANGED")
        start,finish=creation_sql(marker,expiry)
        pw=secrets.token_urlsafe(48)
        require(bool(re.fullmatch("[A-Za-z0-9_-]{64}",pw)),"RANDOM_PASSWORD_FORMAT")
        require(deadline-time.monotonic()>60,"OPERATOR_EXPIRING")
        ensure_time(expiry,60)
        create_attempted=True
        rc,_=run(PBASE+["-c",start,"-c","\\password "+LOGIN,"-c",finish],aenv,(pw+"\n"+pw+"\n").encode(),35)
        # Nonzero/timeout is ambiguous; reconcile the marker and catalog status.
        require(rc==0,"ROLE_CREATION_ACK_UNKNOWN_NO_REPLAY")
        state=state_of_login(api,marker)
        require(state=={"exists":True,"own":True,"can_login":True},"ROLE_CREATION_READBACK_HELD")
        created=True
        prove_restricted_connection(api,marker,pw,ca,source_id,admin_identity,expiry,deadline)
        require(read_db(api,"SELECT "+installed_with_login(marker)+" IS TRUE AS ready")==[{"ready":True}],"PRODUCTION_POST_CREATE_BOUNDARY_DRIFT")
        dsn=("postgresql://"+LOGIN+"."+REF+":"+urllib.parse.quote(pw,safe="")+"@"+HOST+":5432/postgres").encode()
        secret_transfer(api,lib,dsn,outcome,expiry)
        del dsn
        print("STORY_PRODUCTION_DSN_CREATED_201_AND_NAME_VERIFIED",flush=True)
    except Exception:
        if create_attempted and not outcome["attempted"]:
            print(reconcile_untransferred_login(api,marker,admin_password,ca,deadline),flush=True)
        raise
    finally:
        # Independent exception-safe cleanup branches: one failure cannot suppress the other.
        try:
            if minted:
                print("OWN_PRODUCTION_CLI_OPERATOR_REMOVED" if cleanup_admin(api,admin_identity) else "CLI_OPERATOR_CLEANUP_UNCONFIRMED_EXPIRY_ONLY",flush=True)
            elif mint_attempted:
                print(reconcile_unknown_mint(api),flush=True)
        except Exception:print("CLI_OPERATOR_CLEANUP_UNCONFIRMED_OWNER_REVOKE",flush=True)
        try: print("TEMP_ENV_SECRET_NAMES_REMOVED" if cleanup_source(api) else "TEMP_ENV_SECRET_CLEANUP_UNCONFIRMED_OWNER_REVOKE",flush=True)
        except Exception: print("TEMP_ENV_SECRET_CLEANUP_UNCONFIRMED_OWNER_REVOKE",flush=True)
        admin_password=None;pw=None

def tool_preflight(env):
    pin,source_id,expiry=context(env)
    rc,out=run(["/usr/bin/git","rev-parse","HEAD"],timeout=5)
    require(rc==0 and out.decode("ascii","replace").strip()==pin,"CHECKOUT_SHA_MISMATCH")
    acl_source=pathlib.Path("supabase/candidates/story_clear_production_public_acl_review_only.sql")
    require(isinstance(CORRECTED_ACL_SOURCE_SHA256,str) and bool(re.fullmatch("[0-9a-f]{64}",CORRECTED_ACL_SOURCE_SHA256)),"CORRECTED_ACL_SOURCE_PIN_NOT_READY")
    require(acl_source.is_file() and not acl_source.is_symlink() and hashlib.sha256(acl_source.read_bytes()).hexdigest()==CORRECTED_ACL_SOURCE_SHA256,"CORRECTED_ACL_SOURCE_MISMATCH")
    boundary_source=pathlib.Path("supabase/candidates/story_clear_production_credential_boundary_review_only.sql")
    require(boundary_source.is_file() and not boundary_source.is_symlink() and hashlib.sha256(boundary_source.read_bytes()).hexdigest()==BOUNDARY_SOURCE_SHA256,"PRODUCTION_BOUNDARY_SOURCE_MISMATCH")
    runner=pathlib.Path("scripts/run-story-supplemental-clear-scan.mjs")
    require(runner.is_file() and not runner.is_symlink() and hashlib.sha256(runner.read_bytes()).hexdigest()==RUNNER_SHA256,"PRODUCTION_RUNNER_HOLD_SOURCE_MISMATCH")
    ca=pathlib.Path(env.get("RUNNER_TEMP","/nonexistent"))/"hoopcheck-story-production-bootstrap-ca-2021.crt"
    require(ca.is_file() and not ca.is_symlink() and hashlib.sha256(ca.read_bytes()).hexdigest()==CA_SHA,"OFFICIAL_CA_MISMATCH")
    rc,out=run([PSQL,"--version"],timeout=5)
    require(rc==0 and re.search(rb"\b17\.12\b",out) is not None,"PG17_CLIENT_MISMATCH")
    require(run(["/usr/bin/openssl","x509","-in",str(ca),"-noout","-checkend","86400"],timeout=5)[0]==0,"CA_EXPIRED")
    return ca,sodium(),source_id,expiry

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--execute",action="store_true")
    args=parser.parse_args()
    os.umask(0o077);resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    ca,lib,source_id,expiry=tool_preflight(os.environ)
    if not args.execute:
        print("PINNED_SOURCE_TOOLING_PREFLIGHT_READY");return
    sb,gh=credentials(os.environ)
    api=Api(sb,gh)
    execute(api,ca,lib,source_id,expiry,marker_for(os.environ))

if __name__=="__main__":
    try:main()
    except Held as e: print("HELD_"+str(e),flush=True);sys.exit(1)
    except Exception: print("HELD_UNEXPECTED_WITHOUT_RAW_DETAILS_NO_REPLAY",flush=True);sys.exit(1)

