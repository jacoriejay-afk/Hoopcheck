#!/usr/bin/env python3
"""Recovery-only protected entrypoint. No active workflow is supplied.

Future approved operation removes only exact previously disabled login; never
creates roles, resets passwords, transfers credentials, or invokes workers.
"""
import argparse, datetime as dt, hashlib, importlib.util, os, pathlib, re, resource, sys, time

_spec=importlib.util.spec_from_file_location("_review",pathlib.Path(__file__).with_name("story-production-disabled-login-recovery-review.py"))
review=importlib.util.module_from_spec(_spec); _spec.loader.exec_module(review)
base=review.base
Held,require=base.Held,base.require
SOURCE_ENV="hoopcheck-story-production-disabled-login-recovery-once"
SOURCE_PATH="/environments/"+SOURCE_ENV
SB_SECRET="STORY_RECOVERY_SUPABASE_PAT"
GH_SECRET="STORY_RECOVERY_GITHUB_PAT"
WORKFLOW=base.REPO+"/.github/workflows/story-production-disabled-login-recovery-once.yml@refs/heads/main"
OPERATION="remove_exact_disabled_story_login_only"
ATTESTATION="51959342940:3a39ef297f604fd0b42891aa254ad59500f680f3:31064"
HELPER_SHA="43fc9bd3257872a2eadcd80dce5f6597691a0b132ba635eae3ac38579cd2faf2"
REVIEW_SHA="2b647c55c4b708eeaa5ca6f4e60719dfd9945c2c921e1e872b0551af3289df32"


def context(env,now=None):
    now=now or dt.datetime.now(dt.timezone.utc)
    fixed={"GITHUB_ACTIONS":"true","GITHUB_REPOSITORY":base.REPO,"GITHUB_EVENT_NAME":"workflow_dispatch",
        "GITHUB_REF":"refs/heads/main","GITHUB_ACTOR":base.OWNER,"GITHUB_TRIGGERING_ACTOR":base.OWNER,
        "GITHUB_RUN_ATTEMPT":"1","GITHUB_WORKFLOW_REF":WORKFLOW,"STORY_RECOVERY_OPERATION":OPERATION,
        "STORY_RECOVERY_FAILED_LOGIN_ATTESTATION":ATTESTATION}
    require(all(env.get(k)==v for k,v in fixed.items()),"RECOVERY_WRONG_CONTEXT_OR_ATTESTATION")
    pin=env.get("STORY_RECOVERY_SHA",""); rid=env.get("STORY_RECOVERY_RUN_ID",""); eid=env.get("STORY_RECOVERY_ENV_ID","")
    require(re.fullmatch("[0-9a-f]{40}",pin) and env.get("GITHUB_SHA")==pin==env.get("GITHUB_WORKFLOW_SHA"),"RECOVERY_WRONG_SHA")
    require(re.fullmatch("[1-9][0-9]{0,18}",rid) and env.get("GITHUB_RUN_ID")==rid and re.fullmatch("[1-9][0-9]{0,18}",eid),"RECOVERY_WRONG_RUN_PIN")
    require(env.get("STORY_RECOVERY_PROTECTION_CONFIRMED_RUN_ID")==rid and env.get("STORY_RECOVERY_EXCLUSIVE_ROLE_WINDOW_RUN_ID")==rid,
            "RECOVERY_OWNER_PROTECTION_OR_EXCLUSIVE_WINDOW_MISSING")
    try: expiry=dt.datetime.strptime(env.get("STORY_RECOVERY_EXPIRES_UTC",""),"%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
    except ValueError: raise Held("RECOVERY_WRONG_EXPIRY") from None
    require(dt.timedelta(0)<expiry-now<=dt.timedelta(minutes=15),"RECOVERY_EXPIRED_OR_WIDE_WINDOW")
    return pin,int(eid),expiry


def credentials(env):
    sb=env.pop(SB_SECRET,"");gh=env.pop(GH_SECRET,"")
    require(len(sb)<=1024 and bool(re.fullmatch(r"sbp_fc[A-Za-z0-9_]+",sb)),"RECOVERY_SUPABASE_PAT_MISSING_OR_NOT_FINE_GRAINED")
    require(len(gh)<=1024 and bool(re.fullmatch(r"github_pat_[A-Za-z0-9_]+",gh)),"RECOVERY_GITHUB_PAT_MISSING_OR_NOT_FINE_GRAINED")
    return sb,gh


class RecoveryApi(base.Api):
    def github(self,path,method="GET",body=None,allowed=(200,)):
        # No secret PUT, target DELETE, public-key or unrelated path.
        valid={(SOURCE_PATH,"GET"),(base.TARGET_PATH,"GET"),
            (SOURCE_PATH+"/deployment-branch-policies","GET"),(base.TARGET_PATH+"/deployment-branch-policies","GET"),
            (SOURCE_PATH+"/secrets","GET"),(base.TARGET_PATH+"/secrets","GET"),
            (base.TARGET_PATH+"/secrets/"+base.TARGET_SECRET,"GET"),
            (SOURCE_PATH+"/secrets/"+SB_SECRET,"DELETE"),(SOURCE_PATH+"/secrets/"+GH_SECRET,"DELETE")}
        require((path,method) in valid and body is None,"RECOVERY_GITHUB_PATH_UNAPPROVED")
        return self._call(base.GBASE+path,self.gh,method,None,allowed,True)


def verify_project(api):
    _,v=api.supabase()
    require(isinstance(v,dict) and (v.get("id")==base.REF or v.get("ref")==base.REF) and
        all(v.get(k) in (None,base.REF) for k in ("id","ref")) and v.get("status")=="ACTIVE_HEALTHY" and
        v.get("organization_id")==base.ORG,"RECOVERY_PRODUCTION_PROJECT_MISMATCH")


def ready(api,guard):
    return base.read_db(api,"SELECT ("+guard+") IS TRUE AS ready")==[{"ready":True}]


def operator_guard(identity,active=True):
    require(isinstance(identity,dict) and identity.get("rolname")==base.ADMIN and
        isinstance(identity.get("oid"),str) and re.fullmatch("[1-9][0-9]{0,9}",identity["oid"]) and
        0<int(identity["oid"])<2**32 and isinstance(identity.get("until_epoch"),str) and
        re.fullmatch("[1-9][0-9]{0,11}(?:[.][0-9]{1,6})?",identity["until_epoch"]),"RECOVERY_OPERATOR_IDENTITY_INVALID")
    oid=identity["oid"]+"::oid"; epoch=identity["until_epoch"]+"::numeric"
    return ("(SELECT count(*) FROM pg_catalog.pg_roles WHERE rolname LIKE 'cli\\_login\\_%' ESCAPE '\\')=1 AND "
        "EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.oid="+oid+" AND r.rolname="+base.lit(base.ADMIN)+
        " AND EXTRACT(epoch FROM r.rolvaliduntil)="+epoch+
        (" AND r.rolvaliduntil>pg_catalog.clock_timestamp()" if active else "")+
        " AND r.rolcanlogin AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolcreaterole AND NOT r.rolcreatedb "
        "AND NOT r.rolreplication AND NOT r.rolbypassrls AND r.rolconnlimit=-1 AND r.rolconfig IS NULL "
        "AND pg_catalog.shobj_description(r.oid,'pg_authid') IS NULL) AND "
        "NOT EXISTS(SELECT FROM pg_catalog.pg_db_role_setting s WHERE s.setrole="+oid+") AND "
        "(SELECT count(*) FROM pg_catalog.pg_auth_members m WHERE m.member="+oid+" OR m.roleid="+oid+" OR m.grantor="+oid+")=1 AND "
        "EXISTS(SELECT FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles r ON r.oid=m.roleid "
        "JOIN pg_catalog.pg_roles g ON g.oid=m.grantor WHERE m.member="+oid+" AND r.oid="+str(review.POSTGRES_OID)+"::oid AND r.rolname='postgres' "
        "AND g.oid="+str(review.SUPABASE_ADMIN_OID)+"::oid AND g.rolname='supabase_admin' AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option) AND "
        "NOT EXISTS(SELECT FROM pg_catalog.pg_shdepend d WHERE d.refclassid='pg_catalog.pg_authid'::regclass AND d.refobjid="+oid+")")


def recovery_transaction(identity,expiry):
    # No template string substitution of terminal ROLLBACK; this is the separate
    # owner-gated commit operation, adding exact ephemeral operator and expiry
    # checks before and after the reviewed single role removal.
    until=base.lit(expiry.strftime("%Y-%m-%dT%H:%M:%SZ"))+"::timestamptz"
    session=("session_user='cli_login_postgres' AND current_user='postgres' AND current_database()='postgres' "
        "AND current_setting('server_version_num')::integer BETWEEN 170000 AND 179999 "
        "AND EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolname=current_user AND rolcreaterole) AND "
        "pg_catalog.clock_timestamp()<"+until+" AND "+operator_guard(identity))
    return ("BEGIN ISOLATION LEVEL SERIALIZABLE; SET LOCAL ROLE postgres; SET LOCAL lock_timeout='4s'; "
        "SET LOCAL statement_timeout='20s'; SET LOCAL search_path=public,pg_catalog; LOCK TABLE "+
        ", ".join("hoopcheck_story_inspection."+x for x in base.FLAGS)+" IN SHARE ROW EXCLUSIVE MODE; "
        "DO $recovery_guard$ BEGIN IF ("+session+" AND ("+review.recovery_full_guard()+")) IS DISTINCT FROM TRUE "
        "THEN RAISE EXCEPTION 'Exact recovery boundary or owner window changed'; END IF; END $recovery_guard$; "
        "DROP ROLE "+base.LOGIN+"; DO $recovery_after$ BEGIN IF ("+session+" AND ("+review.recovery_full_after_guard()+
        ")) IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Exact recovery postcondition changed'; END IF; END $recovery_after$; COMMIT;")


def cleanup_source(api):
    try:
        for name in (SB_SECRET,GH_SECRET):
            if name in base.names(api,SOURCE_PATH):
                api.github(SOURCE_PATH+"/secrets/"+name,"DELETE",allowed=(204,))
        return not base.names(api,SOURCE_PATH).intersection({SB_SECRET,GH_SECRET})
    except Exception:return False


def cleanup_operator(api,identity):
    try:
        items=base.cli_identity(api)
        if items==[]:return True
        if items!=[identity] or not ready(api,operator_guard(identity,False)):return False
        return base.cleanup_admin(api,identity)
    except Exception:return False


def readback_unknown(api):
    # Even if the exact role is now absent, an uncertain mutation is held.
    # No second DROP, no creation, no retry, no credential transfer.
    try:
        if ready(api,review.recovery_full_after_guard()):return "RECOVERY_MUTATION_UNKNOWN_POSTCONDITION_TRUE_NO_REPLAY"
        if ready(api,review.recovery_full_guard()):return "RECOVERY_MUTATION_UNKNOWN_ORIGINAL_PRESENT_NO_REPLAY"
        return "RECOVERY_MUTATION_UNKNOWN_CATALOG_DRIFT_NO_REPLAY"
    except Exception:return "RECOVERY_MUTATION_UNKNOWN_METADATA_UNAVAILABLE_NO_REPLAY"


def execute(api,ca,env):
    _,source_id,expiry=context(env)
    source_safe=False;mint_attempted=False;identity=None;attempted=False;confirmed=False;operator_clean=False;source_clean=False;final_absence=False;pw=None;deadline=0
    try:
        api.owner()
        base.env_check(api,SOURCE_PATH,SOURCE_ENV,source_id)
        require(base.names(api,SOURCE_PATH)=={SB_SECRET,GH_SECRET},"RECOVERY_SOURCE_SECRET_SET_UNEXPECTED")
        source_safe=True
        base.env_check(api,base.TARGET_PATH,base.TARGET_ENV,base.TARGET_ID)
        base.target_absent(api)
        verify_project(api)
        require(ready(api,review.recovery_full_guard()),"RECOVERY_EXACT_DISABLED_LOGIN_OR_BOUNDARY_DRIFT")
        require(base.cli_roles(api)==[],"RECOVERY_EXISTING_CLI_ROLE_NO_MINT_NO_DELETE")
        base.ensure_time(expiry,150)
        # Never remove a pre-existing CLI role. Only mint after exact role,
        # target and owner attestations are verified. One request, never retry.
        mint_attempted=True
        _,result=api.supabase("/cli/login-role","POST",{"read_only":False},(201,))
        require(isinstance(result,dict) and result.get("role")==base.ADMIN and isinstance(result.get("password"),str) and
            bool(result["password"]) and type(result.get("ttl_seconds")) is int and 150<=result["ttl_seconds"]<=1800,
            "RECOVERY_OPERATOR_RESPONSE_HELD")
        ttl=result["ttl_seconds"];deadline=time.monotonic()+ttl;pw=result.pop("password");del result
        identity=base.verify_new_cli_identity(api,ttl)
        require(ready(api,operator_guard(identity)),"RECOVERY_OPERATOR_CATALOG_DRIFT")
        aenv=base.pg_env(base.ADMIN,pw,ca)
        rc,out=base.run(base.PBASE+["-c","SET ROLE postgres; SELECT session_user,current_user,current_database(),current_setting('server_version_num');"],aenv,timeout=15)
        x=out.decode("utf-8","replace").strip().split("|")
        require(rc==0 and len(x)==4 and x[:3]==[base.ADMIN,"postgres","postgres"] and x[3].startswith("17"),"RECOVERY_OPERATOR_TLS_PROOF_FAILED")
        # Revalidate target names, source protections and exact role/ephemeral
        # identity immediately before mutation; no brief or concurrent role use.
        base.env_check(api,SOURCE_PATH,SOURCE_ENV,source_id)
        base.env_check(api,base.TARGET_PATH,base.TARGET_ENV,base.TARGET_ID)
        base.target_absent(api)
        require(base.names(api,SOURCE_PATH)=={SB_SECRET,GH_SECRET},"RECOVERY_SOURCE_SECRET_SET_CHANGED")
        require(base.cli_identity(api)==[identity] and ready(api,operator_guard(identity)) and ready(api,review.recovery_full_guard()),
            "RECOVERY_PRE_MUTATION_DRIFT")
        base.ensure_time(expiry,60)
        require(deadline-time.monotonic()>45,"RECOVERY_OPERATOR_EXPIRING")
        sql=recovery_transaction(identity,expiry)
        attempted=True
        rc,_=base.run(base.PBASE+["-c",sql],aenv,timeout=35)
        require(rc==0,"RECOVERY_DROP_ACK_UNKNOWN_NO_REPLAY")
        require(ready(api,review.recovery_full_after_guard()),"RECOVERY_INDEPENDENT_ABSENCE_UNCONFIRMED")
        require(base.cli_identity(api)==[identity] and ready(api,operator_guard(identity,False)),"RECOVERY_OPERATOR_POSTCHECK_DRIFT")
        base.env_check(api,base.TARGET_PATH,base.TARGET_ENV,base.TARGET_ID)
        base.target_absent(api)
        confirmed=True
    except Exception:
        if attempted and not confirmed:print(readback_unknown(api),flush=True)
        raise
    finally:
        try:
            if identity is not None:
                operator_clean=cleanup_operator(api,identity)
                print("OWN_RECOVERY_CLI_OPERATOR_REMOVED" if operator_clean else "RECOVERY_CLI_CLEANUP_UNCONFIRMED_OWNER_REVOKE",flush=True)
                if confirmed and operator_clean:
                    try:
                        base.target_absent(api)
                        final_absence=base.cli_roles(api)==[] and ready(api,review.recovery_full_after_guard())
                    except Exception:final_absence=False
            elif mint_attempted:print(base.reconcile_unknown_mint(api),flush=True)
        except Exception:print("RECOVERY_CLI_CLEANUP_UNCONFIRMED_OWNER_REVOKE",flush=True)
        if source_safe:
            try:
                source_clean=cleanup_source(api)
                print("RECOVERY_TEMP_SOURCE_SECRET_NAMES_REMOVED" if source_clean else "RECOVERY_SOURCE_CLEANUP_UNCONFIRMED_OWNER_REVOKE",flush=True)
            except Exception:print("RECOVERY_SOURCE_CLEANUP_UNCONFIRMED_OWNER_REVOKE",flush=True)
        pw=None
    require(confirmed and operator_clean and source_clean and final_absence,"RECOVERY_ROLE_ABSENCE_OR_CLEANUP_HELD_NO_REPLAY")
    print("EXACT_DISABLED_LOGIN_REMOVED_AND_INDEPENDENT_ABSENCE_VERIFIED",flush=True)


def tool_preflight(env):
    pin,_,_=context(env)
    rc,out=base.run(["/usr/bin/git","rev-parse","HEAD"],timeout=5)
    require(rc==0 and out.decode("ascii","replace").strip()==pin,"RECOVERY_CHECKOUT_SHA_MISMATCH")
    for name,digest in [
        ("scripts/story-production-credential-bootstrap-once.py",HELPER_SHA),
        ("scripts/story-production-disabled-login-recovery-review.py",REVIEW_SHA),
        ("supabase/candidates/story_clear_production_public_acl_review_only.sql",base.CORRECTED_ACL_SOURCE_SHA256),
        ("supabase/candidates/story_clear_production_credential_boundary_review_only.sql",base.BOUNDARY_SOURCE_SHA256),
        ("scripts/run-story-supplemental-clear-scan.mjs",base.RUNNER_SHA256)]:
        p=pathlib.Path(name);require(p.is_file() and not p.is_symlink() and hashlib.sha256(p.read_bytes()).hexdigest()==digest,"RECOVERY_REVIEWED_SOURCE_MISMATCH")
    ca=pathlib.Path(env.get("RUNNER_TEMP","/nonexistent"))/"hoopcheck-story-production-recovery-ca-2021.crt"
    require(ca.is_file() and not ca.is_symlink() and hashlib.sha256(ca.read_bytes()).hexdigest()==base.CA_SHA,"RECOVERY_CA_MISMATCH")
    rc,out=base.run([base.PSQL,"--version"],timeout=5)
    require(rc==0 and re.search(rb"\b17\.12\b",out) is not None,"RECOVERY_PG17_CLIENT_MISMATCH")
    require(base.run(["/usr/bin/openssl","x509","-in",str(ca),"-noout","-checkend","86400"],timeout=5)[0]==0,"RECOVERY_CA_EXPIRED")
    return ca


def main():
    parser=argparse.ArgumentParser();parser.add_argument("--execute",action="store_true");args=parser.parse_args()
    os.umask(0o077);resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    ca=tool_preflight(os.environ)
    if not args.execute:print("RECOVERY_EXACT_TOOLING_PREFLIGHT_READY");return
    sb,gh=credentials(os.environ);api=RecoveryApi(sb,gh)
    execute(api,ca,os.environ)


if __name__=="__main__":
    try:main()
    except Held as e:print("HELD_"+str(e),flush=True);sys.exit(1)
    except Exception:print("HELD_RECOVERY_UNEXPECTED_WITHOUT_RAW_DETAILS_NO_REPLAY",flush=True);sys.exit(1)
