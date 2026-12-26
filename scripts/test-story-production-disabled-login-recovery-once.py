#!/usr/bin/env python3
"""Offline-only tests for recovery entrypoint; never connect to a provider."""
import contextlib, datetime as dt, importlib.util, io, pathlib, unittest
from unittest.mock import patch
p=pathlib.Path(__file__).with_name("story-production-disabled-login-recovery-once.py")
spec=importlib.util.spec_from_file_location("m",p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
NOW=dt.datetime.now(dt.timezone.utc)
IDENTITY={"rolname":m.base.ADMIN,"oid":"4321","until_epoch":"1800000000.123456"}

def context():
    return {"GITHUB_ACTIONS":"true","GITHUB_REPOSITORY":m.base.REPO,"GITHUB_EVENT_NAME":"workflow_dispatch",
        "GITHUB_REF":"refs/heads/main","GITHUB_ACTOR":m.base.OWNER,"GITHUB_TRIGGERING_ACTOR":m.base.OWNER,"GITHUB_RUN_ATTEMPT":"1",
        "GITHUB_WORKFLOW_REF":m.WORKFLOW,"STORY_RECOVERY_OPERATION":m.OPERATION,"STORY_RECOVERY_FAILED_LOGIN_ATTESTATION":m.ATTESTATION,
        "GITHUB_SHA":"a"*40,"GITHUB_WORKFLOW_SHA":"a"*40,"STORY_RECOVERY_SHA":"a"*40,"GITHUB_RUN_ID":"12345",
        "STORY_RECOVERY_RUN_ID":"12345","STORY_RECOVERY_ENV_ID":"4321","STORY_RECOVERY_PROTECTION_CONFIRMED_RUN_ID":"12345",
        "STORY_RECOVERY_EXCLUSIVE_ROLE_WINDOW_RUN_ID":"12345","STORY_RECOVERY_EXPIRES_UTC":(NOW+dt.timedelta(minutes=10)).strftime("%Y-%m-%dT%H:%M:%SZ")}

class ContextTests(unittest.TestCase):
    def test_context(self):self.assertEqual(m.context(context(),NOW)[0:2],("a"*40,4321))
    def test_missing_or_changed_each_pin(self):
        for key in context():
            if key=="STORY_RECOVERY_EXPIRES_UTC":continue
            for mode in ("missing","changed"):
                with self.subTest(key=key,mode=mode):
                    e=context()
                    if mode=="missing":e.pop(key)
                    else:e[key]="wrong"
                    with self.assertRaises(m.Held):m.context(e,NOW)
    def test_expiry(self):
        for expiry in (NOW-dt.timedelta(seconds=1),NOW+dt.timedelta(minutes=16)):
            e=context();e["STORY_RECOVERY_EXPIRES_UTC"]=expiry.strftime("%Y-%m-%dT%H:%M:%SZ")
            with self.assertRaisesRegex(m.Held,"RECOVERY_EXPIRED_OR_WIDE_WINDOW"):m.context(e,NOW)
    def test_scoped_credentials_and_pop(self):
        e={m.SB_SECRET:"sbp_fc_synthetic",m.GH_SECRET:"github_pat_synthetic"}
        self.assertEqual(m.credentials(e),("sbp_fc_synthetic","github_pat_synthetic"));self.assertEqual(e,{})
        e={m.SB_SECRET:"sbp_old",m.GH_SECRET:"github_pat_synthetic"}
        with self.assertRaises(m.Held):m.credentials(e)
        self.assertEqual(e,{})
    def test_target_and_unrelated_writes_are_impossible(self):
        api=m.RecoveryApi("synthetic","synthetic")
        for path,method in [(m.base.TARGET_PATH+"/secrets/"+m.base.TARGET_SECRET,"PUT"),
                            (m.base.TARGET_PATH+"/secrets/"+m.base.TARGET_SECRET,"DELETE"),
                            (m.base.TARGET_PATH+"/secrets/public-key","GET"),(m.SOURCE_PATH+"/secrets/unrelated","DELETE"),
                            (m.base.SOURCE_PATH+"/secrets/"+m.base.SB_SECRET,"DELETE"),
                            (m.SOURCE_PATH+"/secrets/"+m.SB_SECRET,"PUT")]:
            with self.subTest(path=path,method=method),patch.object(api,"_call") as call,self.assertRaises(m.Held):
                api.github(path,method);call.assert_not_called()
        with patch.object(api,"_call",return_value=(204,None)) as call:
            api.github(m.SOURCE_PATH+"/secrets/"+m.SB_SECRET,"DELETE",allowed=(204,))
            call.assert_called_once()
    def test_template_inert_and_exact(self):
        t=(p.parent.parent/"docs/story-production-disabled-login-recovery-once.yml.review-only").read_text()
        self.assertIn("INERT REVIEW TEMPLATE ONLY",t)
        self.assertNotIn("schedule:",t);self.assertNotIn("pull_request:",t);self.assertIn("workflow_dispatch:",t)
        for key in ("STORY_RECOVERY_EXCLUSIVE_ROLE_WINDOW_RUN_ID","STORY_RECOVERY_PROTECTION_CONFIRMED_RUN_ID",
                    "STORY_RECOVERY_OPERATION","STORY_RECOVERY_FAILED_LOGIN_ATTESTATION"):
            self.assertIn(key,t)
        self.assertIn(m.ATTESTATION,t)
        self.assertIn(m.WORKFLOW,t)
        self.assertLess(t.index("Preflight exact owner run pin"),t.index("Checkout reviewed exact revision"))
        self.assertIn(m.base.CA_SHA,t);self.assertIn("17.12",t);self.assertIn("persist-credentials: false",t)

class TransactionTests(unittest.TestCase):
    def test_exact_transaction_and_no_other_mutation(self):
        sql=m.recovery_transaction(IDENTITY,NOW)
        self.assertEqual(sql.count("DROP ROLE "),1)
        self.assertIn("DROP ROLE "+m.base.LOGIN+";",sql)
        self.assertTrue(sql.endswith("COMMIT;"))
        self.assertIn(m.review.recovery_full_guard(),sql);self.assertIn(m.review.recovery_full_after_guard(),sql)
        self.assertEqual(sql.count(m.operator_guard(IDENTITY)),2)
        self.assertEqual(sql.count(NOW.strftime("%Y-%m-%dT%H:%M:%SZ")),2)
        for bad in ("DROP OWNED","REASSIGN OWNED","DROP ROLE IF EXISTS","CREATE ROLE ","ALTER ROLE ","PASSWORD ","CASCADE"):
            self.assertNotIn(bad,sql)
        self.assertIn("BEGIN ISOLATION LEVEL SERIALIZABLE",sql)
        self.assertIn("SET LOCAL ROLE postgres",sql)
        self.assertIn("clock_timestamp()",sql)
    def test_exact_operator_shape_and_reject_invalid_identity(self):
        v=m.operator_guard(IDENTITY)
        for expected in ("4321::oid","1800000000.123456::numeric","pg_catalog.pg_shdepend","pg_catalog.pg_auth_members",
                         "m.set_option AND NOT m.inherit_option AND NOT m.admin_option","r.rolname='postgres'","g.rolname='supabase_admin'"):
            self.assertIn(expected,v)
        self.assertIn("r.rolvaliduntil>pg_catalog.clock_timestamp()",v)
        self.assertNotIn("r.rolvaliduntil>pg_catalog.clock_timestamp()",m.operator_guard(IDENTITY,False))
        for invalid in (dict(IDENTITY,oid="42 OR true"),dict(IDENTITY,oid="4294967296"),dict(IDENTITY,until_epoch="x"),
                        dict(IDENTITY,until_epoch="1;DROP ROLE"),dict(IDENTITY,rolname="other")):
            with self.assertRaises(m.Held):m.operator_guard(invalid)

class FakeApi:
    def __init__(self,mint_error=False):self.mints=0;self.owner_calls=0;self.mint_error=mint_error
    def owner(self):self.owner_calls+=1
    def supabase(self,path,method,body,allowed):
        assert path=="/cli/login-role" and method=="POST" and body=={"read_only":False} and allowed==(201,)
        self.mints+=1
        if self.mint_error:raise m.Held("API_OUTCOME_UNKNOWN")
        return 201,{"role":m.base.ADMIN,"password":"synthetic-only","ttl_seconds":300}

class ExecutionTests(unittest.TestCase):
    def exercise(self,*,env=None,pre=True,cli_empty=True,rc=0,post=True,mint_error=False,source_clean=True,operator_clean=True,initial_target=True,post_target=True,final_target=True,operator_guard=True,pre_mutation=True):
        api=FakeApi(mint_error);calls=[];drop=[False];target_checks=[0];state={"pre_reads":0}
        def ready(_api,guard):
            if guard==m.review.recovery_full_guard():
                state["pre_reads"]+=1
                return pre if state["pre_reads"]==1 else pre_mutation
            if guard==m.review.recovery_full_after_guard():return post and drop[0]
            if guard in (m.operator_guard(IDENTITY),m.operator_guard(IDENTITY,False)):return operator_guard
            raise AssertionError("unexpected guard")
        def target(_api):
            target_checks[0]+=1
            ok={1:initial_target,3:post_target,4:final_target}.get(target_checks[0],True)
            if not ok:raise m.Held("TARGET_SECRET_ALREADY_PRESENT")
        def run(argv,env=None,payload=b"",timeout=25):
            if argv[-1].startswith("BEGIN ISOLATION"):
                calls.append("DROP");drop[0]=rc==0
                self.assertEqual(argv[-1].count("DROP ROLE "),1);self.assertEqual(env["PGSSLMODE"],"verify-full")
                return rc,b""
            calls.append("TLS")
            return 0,f"{m.base.ADMIN}|postgres|postgres|170012\n".encode()
        with contextlib.ExitStack() as stack:
            for obj,name,kw in [
                (m.base,"env_check",{}),(m.base,"names",{"return_value":{m.SB_SECRET,m.GH_SECRET}}),
                (m.base,"target_absent",{"side_effect":target}),(m,"verify_project",{}),(m,"ready",{"side_effect":ready}),
                (m.base,"cli_roles",{"return_value":[] if cli_empty else [m.base.ADMIN]}),
                (m.base,"verify_new_cli_identity",{"return_value":IDENTITY}),(m.base,"cli_identity",{"return_value":[IDENTITY]}),
                (m.base,"run",{"side_effect":run}),(m,"cleanup_operator",{"return_value":operator_clean}),
                (m,"cleanup_source",{"return_value":source_clean}),(m.base,"reconcile_unknown_mint",{"return_value":"MINT_UNKNOWN_NO_REPLAY"})]:
                stack.enter_context(patch.object(obj,name,**kw))
            stdout=io.StringIO();err=None
            with contextlib.redirect_stdout(stdout):
                try:m.execute(api,"/synthetic-ca",env or context())
                except m.Held as e:err=str(e)
            return api,calls,err,stdout.getvalue()
    def test_success_one_mutation_and_cleanup(self):
        api,calls,err,out=self.exercise()
        self.assertIsNone(err);self.assertEqual(api.mints,1);self.assertEqual(calls,["TLS","DROP"])
        self.assertIn("EXACT_DISABLED_LOGIN_REMOVED_AND_INDEPENDENT_ABSENCE_VERIFIED",out)
    def test_no_mutation_wrong_owner_context(self):
        e=context();e.pop("STORY_RECOVERY_EXCLUSIVE_ROLE_WINDOW_RUN_ID")
        api,calls,err,out=self.exercise(env=e)
        self.assertEqual(api.owner_calls,0);self.assertEqual(api.mints,0);self.assertEqual(calls,[]);self.assertIn("EXCLUSIVE_WINDOW",err)
    def test_preflight_drift_existing_cli_or_target_present_never_mint(self):
        for kwargs in ({"pre":False},{"cli_empty":False},{"initial_target":False}):
            with self.subTest(kwargs=kwargs):
                api,calls,err,out=self.exercise(**kwargs)
                self.assertIsNotNone(err);self.assertEqual(api.mints,0);self.assertEqual(calls,[])
    def test_operator_or_last_preflight_drift_no_drop(self):
        for kwargs in ({"operator_guard":False},{"pre_mutation":False}):
            with self.subTest(kwargs=kwargs):
                api,calls,err,out=self.exercise(**kwargs)
                self.assertIsNotNone(err);self.assertEqual(api.mints,1);self.assertNotIn("DROP",calls)
    def test_unknown_mint_never_replay_or_drop(self):
        api,calls,err,out=self.exercise(mint_error=True)
        self.assertEqual(api.mints,1);self.assertEqual(calls,[]);self.assertIn("MINT_UNKNOWN_NO_REPLAY",out);self.assertIsNotNone(err)
    def test_unknown_drop_ack_no_replay(self):
        api,calls,err,out=self.exercise(rc=-1)
        self.assertEqual(calls.count("DROP"),1);self.assertEqual(api.mints,1);self.assertIn("UNKNOWN",err);self.assertIn("NO_REPLAY",out)
        self.assertNotIn("EXACT_DISABLED_LOGIN_REMOVED",out)
    def test_post_absence_target_or_cleanup_unverified_holds(self):
        for kwargs in ({"post":False},{"post_target":False},{"final_target":False},{"source_clean":False},{"operator_clean":False}):
            with self.subTest(kwargs=kwargs):
                api,calls,err,out=self.exercise(**kwargs)
                self.assertEqual(calls.count("DROP"),1);self.assertIsNotNone(err);self.assertNotIn("EXACT_DISABLED_LOGIN_REMOVED",out)

if __name__=="__main__":unittest.main()
