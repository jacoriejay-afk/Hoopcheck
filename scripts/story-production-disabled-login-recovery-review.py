"""Review-only SQL generation, not a connected runner.

No network, provider, token, secret, login or subprocess access. There is no
execute entry point. The only transaction template ends in ROLLBACK. A future
protected runner requires a separate owner-authorized exact recovery operation.
"""
import importlib.util
import pathlib

_helper = pathlib.Path(__file__).with_name("story-production-credential-bootstrap-once.py")
_spec = importlib.util.spec_from_file_location("_story_existing_review", _helper)
base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(base)

FAILED_RUN_MARKER = "hoopcheck-story-production-credential-bootstrap:51959342940:3a39ef297f604fd0b42891aa254ad59500f680f3"
LOGIN_OID = 31064
EXECUTOR_OID = 30998
POSTGRES_OID = 16388
SUPABASE_ADMIN_OID = 10
LOGIN_CREATOR_MEMBERSHIP_OID = 31065
LOGIN_EXECUTOR_MEMBERSHIP_OID = 31066
EXECUTOR_CREATOR_MEMBERSHIP_OID = 30999


def _oid(n):
    # All inputs are fixed review constants, never workflow or caller inputs.
    if type(n) is not int or not 0 < n < 2**32:
        raise ValueError("invalid pinned catalog identity")
    return str(n) + "::oid"


def _role_pin(name, oid):
    return ("EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.rolname="+base.lit(name)+
            " AND r.oid="+_oid(oid)+")")


def _membership_pin(oid, role, member, grantor, admin, set_role):
    return ("EXISTS(SELECT FROM pg_catalog.pg_auth_members m WHERE m.oid="+_oid(oid)+
            " AND m.roleid="+_oid(role)+" AND m.member="+_oid(member)+" AND m.grantor="+_oid(grantor)+
            " AND m.admin_option="+str(admin).lower()+" AND m.set_option="+str(set_role).lower()+
            " AND NOT m.inherit_option)")


def _membership_absent(oid):
    return "NOT EXISTS(SELECT FROM pg_catalog.pg_auth_members m WHERE m.oid="+_oid(oid)+")"


def _executor_creator():
    return _membership_pin(EXECUTOR_CREATOR_MEMBERSHIP_OID,EXECUTOR_OID,POSTGRES_OID,SUPABASE_ADMIN_OID,True,False)


def _no_login_state():
    lo=_oid(LOGIN_OID)
    return [
        "NOT EXISTS(SELECT FROM pg_catalog.pg_stat_activity a WHERE a.usesysid="+lo+
        " OR a.usename="+base.lit(base.LOGIN)+")",
        "NOT EXISTS(SELECT FROM pg_catalog.pg_db_role_setting s WHERE s.setrole="+lo+")",
        "NOT EXISTS(SELECT FROM pg_catalog.pg_shdepend d WHERE d.refclassid='pg_catalog.pg_authid'::regclass AND d.refobjid="+lo+")",
    ]


def recovery_catalog_guard():
    """Exact disabled role attribution, zero dependencies and all 3 role grants."""
    lo,ex=_oid(LOGIN_OID),_oid(EXECUTOR_OID)
    return " AND ".join([
        _role_pin(base.LOGIN,LOGIN_OID),_role_pin(base.ROLE,EXECUTOR_OID),
        _role_pin("postgres",POSTGRES_OID),_role_pin("supabase_admin",SUPABASE_ADMIN_OID),
        base.role_row(base.LOGIN,False),base.role_row(base.ROLE,False),
        base.own_marker_proof(FAILED_RUN_MARKER),
        _membership_pin(LOGIN_CREATOR_MEMBERSHIP_OID,LOGIN_OID,POSTGRES_OID,SUPABASE_ADMIN_OID,True,False),
        _membership_pin(LOGIN_EXECUTOR_MEMBERSHIP_OID,EXECUTOR_OID,LOGIN_OID,POSTGRES_OID,False,True),
        _executor_creator(),
        "(SELECT count(*) FROM pg_catalog.pg_auth_members m WHERE m.roleid IN ("+lo+","+ex+
        ") OR m.member IN ("+lo+","+ex+") OR m.grantor IN ("+lo+","+ex+"))=3",
        *_no_login_state(),
    ])


def recovery_full_guard():
    """Every original held-boundary/privilege assertion, except LOGIN is off."""
    return " AND ".join([
        recovery_catalog_guard(),
        base.HELD_WITHOUT_LOGIN,base.production_boundary(),base.executor_proof(True),
        base.schema_proof(base.LOGIN,False),base.global_relation_proof(base.LOGIN),
        base.function_proof(base.LOGIN,False),
    ])


def recovery_catalog_after_guard():
    """Only two attributed memberships disappear; executor creator stays."""
    lo,ex=_oid(LOGIN_OID),_oid(EXECUTOR_OID)
    return " AND ".join([
        "NOT EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.oid="+lo+" OR r.rolname="+base.lit(base.LOGIN)+")",
        _role_pin(base.ROLE,EXECUTOR_OID),base.role_row(base.ROLE,False),
        _role_pin("postgres",POSTGRES_OID),_role_pin("supabase_admin",SUPABASE_ADMIN_OID),
        _membership_absent(LOGIN_CREATOR_MEMBERSHIP_OID),_membership_absent(LOGIN_EXECUTOR_MEMBERSHIP_OID),
        _executor_creator(),
        "NOT EXISTS(SELECT FROM pg_catalog.pg_auth_members m WHERE m.roleid="+lo+
        " OR m.member="+lo+" OR m.grantor="+lo+")",
        "(SELECT count(*) FROM pg_catalog.pg_auth_members m WHERE m.roleid="+ex+
        " OR m.member="+ex+" OR m.grantor="+ex+")=1",
        *_no_login_state(),
    ])


def recovery_full_after_guard():
    return recovery_catalog_after_guard()+" AND ("+base.DARK_QUERY.removeprefix("SELECT (").removesuffix(") AS ready")+")"


def review_only_rollback_sql():
    """Non-executable template, terminal rollback; no automatic retry or recreate.

    DROP ROLE implicitly removes both exact memberships, including the
    provider-created creator-admin edge. Do NOT revoke that edge first:
    PostgreSQL 17 requires CREATEROLE plus ADMIN OPTION for non-superuser drop.
    A future protected runner must additionally prove fresh ephemeral operator
    OID/expiry, source/target environment pins, exact absent destination, owner
    run approval, exclusive no-concurrent-role-management window and independent
    receipt. This module does not supply or authorize such a runner.
    """
    return (
        "BEGIN ISOLATION LEVEL SERIALIZABLE; SET LOCAL ROLE postgres; "
        "SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s'; "
        "SET LOCAL search_path=public,pg_catalog; "
        "LOCK TABLE "+", ".join("hoopcheck_story_inspection."+x for x in base.FLAGS)+" IN SHARE ROW EXCLUSIVE MODE; "
        "DO $recovery_guard$ BEGIN IF session_user<>'cli_login_postgres' OR current_user<>'postgres' OR "
        "current_database()<>'postgres' OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999 "
        "OR NOT EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolname=current_user AND rolcreaterole) OR ("+
        recovery_full_guard()+") IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Exact disabled recovery boundary changed'; END IF; END $recovery_guard$; "
        "DROP ROLE "+base.LOGIN+"; "
        "DO $recovery_after$ BEGIN IF ("+recovery_full_after_guard()+") IS DISTINCT FROM TRUE THEN "
        "RAISE EXCEPTION 'Exact role absence or protected boundary changed'; END IF; END $recovery_after$; ROLLBACK;"
    )
