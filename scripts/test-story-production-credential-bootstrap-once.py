#!/usr/bin/env python3
"""Offline-only contract tests; no network, actual token, provider, or worker."""
import contextlib, ctypes, datetime as dt, importlib.util, pathlib, unittest
from unittest.mock import patch
p=pathlib.Path(__file__).with_name("story-production-credential-bootstrap-once.py")
spec=importlib.util.spec_from_file_location("story_credential_bootstrap",p)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
NOW=dt.datetime(2026,12,25,6,0,0,tzinfo=dt.timezone.utc)
def context():
    return {"GITHUB_ACTIONS":"true","GITHUB_REPOSITORY":m.REPO,"GITHUB_EVENT_NAME":"workflow_dispatch","GITHUB_REF":"refs/heads/main","GITHUB_ACTOR":m.OWNER,"GITHUB_TRIGGERING_ACTOR":m.OWNER,"GITHUB_RUN_ATTEMPT":"1","GITHUB_WORKFLOW_REF":m.WORKFLOW,"GITHUB_SHA":"a"*40,"GITHUB_WORKFLOW_SHA":"a"*40,"STORY_PROD_BOOTSTRAP_SHA":"a"*40,"GITHUB_RUN_ID":"12345","STORY_PROD_BOOTSTRAP_RUN_ID":"12345","STORY_PROD_BOOTSTRAP_PROTECTION_CONFIRMED_RUN_ID":"12345","STORY_PROD_BOOTSTRAP_ENV_ID":"54321","STORY_PROD_BOOTSTRAP_EXPIRES_UTC":"2026-12-25T06:10:00Z"}
class FakeGitHub:
    def __init__(self,put_status=201,readback=True):
        self.put_status=put_status;self.readback=readback;self.puts=0;self.calls=[]
    def github(self,path,method="GET",body=None,allowed=(200,)):
        self.calls.append((path,method))
        if method=="PUT":
            self.puts+=1
            assert path==m.TARGET_PATH+"/secrets/"+m.TARGET_SECRET
            assert body=={"encrypted_value":"sealed-synthetic","key_id":"fake-id"}
            return self.put_status,None
        if path==m.TARGET_PATH+"/secrets":
            names=["OPENAI_API_KEY","STORY_CLEAR_SCAN_SERVICE_ROLE_KEY"]
            if self.puts and self.readback:names.append(m.TARGET_SECRET)
            return 200,{"total_count":len(names),"secrets":[{"name":x} for x in names]}
        if path==m.TARGET_PATH+"/secrets/public-key":return 200,{"key_id":"fake-id","key":"synthetic"}
        if path==m.TARGET_PATH+"/secrets/"+m.TARGET_SECRET:
            return (200,{"name":m.TARGET_SECRET}) if self.puts and self.readback else (404,None)
        raise AssertionError("unexpected API call")

class EnvironmentProtectionTest(unittest.TestCase):
    # Shape adapted from the official version-pinned REST examples. IDs of
    # deployment rules are synthetic; owner numeric identity is the reviewed one.
    def fixture(self,name=m.SOURCE_ENV,eid=32117367780):
        return {"id":eid,"name":name,"can_admins_bypass":False,
                "protection_rules":[
                    {"id":3755,"node_id":"fixture-review","type":"required_reviewers",
                     "prevent_self_review":False,"reviewers":[{"type":"User",
                         "reviewer":{"login":m.OWNER,"id":m.OWNER_ID,"type":"User","node_id":"fixture-owner"}}]},
                    {"id":3756,"node_id":"fixture-branch","type":"branch_policy"}],
                "deployment_branch_policy":{"protected_branches":False,"custom_branch_policies":True}}
    def branches(self):
        return {"total_count":1,"branch_policies":[{"id":361472,"node_id":"fixture-main","name":"main"}]}
    def verify(self,v,bp=None,name=m.SOURCE_ENV,eid=32117367780,path=m.SOURCE_PATH):
        with patch.object(m.Api,"github",side_effect=[(200,v),(200,self.branches() if bp is None else bp)]) as api:
            m.env_check(m.Api("synthetic","synthetic"),path,name,eid)
            self.assertEqual(api.call_count,2)
    def reject(self,v,bp=None,code=".*"):
        with self.assertRaisesRegex(m.Held,code):
            self.verify(v,bp)
    def test_official_two_rule_source_and_target(self):
        self.verify(self.fixture())
        self.verify(self.fixture(m.TARGET_ENV,m.TARGET_ID),name=m.TARGET_ENV,eid=m.TARGET_ID,path=m.TARGET_PATH)
    def test_rule_order_independent(self):
        v=self.fixture();v["protection_rules"].reverse();self.verify(v)
    def test_explicit_branch_type(self):
        b=self.branches();b["branch_policies"][0]["type"]="branch";self.verify(self.fixture(),b)
    def test_no_rule_or_duplicate_or_unknown_or_wait_or_malformed(self):
        for replacement in [[],None,{},[None,{}], [{"type":"required_reviewers"}],
                            [self.fixture()["protection_rules"][0]]*2,
                            [self.fixture()["protection_rules"][1]]*2,
                            [self.fixture()["protection_rules"][0],{"type":"wait_timer","wait_timer":0}],
                            [self.fixture()["protection_rules"][0],{"type":"custom"}],
                            self.fixture()["protection_rules"]+[{"type":"wait_timer","wait_timer":0}]]:
            with self.subTest(rules=replacement):
                v=self.fixture();v["protection_rules"]=replacement;self.reject(v,code="PROTECTION_RULE_SET_MISMATCH")
    def test_rule_id_and_node_drift(self):
        for field,value in [("id",3756),("id",True),("id","3755"),("id",0),("node_id",""),("node_id",None)]:
            with self.subTest(field=field,value=value):
                v=self.fixture();v["protection_rules"][0][field]=value;self.reject(v,code="PROTECTION_RULE_METADATA_INVALID")
    def test_review_drift(self):
        for field,value in [("prevent_self_review",True),("prevent_self_review",None),("prevent_self_review",0),
                            ("reviewers",[]),("reviewers",None),("reviewers",[None]),
                            ("reviewers",[{"type":"Team","reviewer":{"login":m.OWNER,"id":m.OWNER_ID,"type":"User"}}]),
                            ("reviewers",[{"type":"User","reviewer":None}]),
                            ("reviewers",[{"type":"User","reviewer":{"login":m.OWNER,"id":m.OWNER_ID+1,"type":"User"}}]),
                            ("reviewers",[{"type":"User","reviewer":{"login":m.OWNER,"id":str(m.OWNER_ID),"type":"User"}}]),
                            ("reviewers",[{"type":"User","reviewer":{"login":"other","id":m.OWNER_ID,"type":"User"}}]),
                            ("reviewers",[{"type":"User","reviewer":{"login":m.OWNER,"id":m.OWNER_ID,"type":"Team"}}]),
                            ("reviewers",self.fixture()["protection_rules"][0]["reviewers"]*2)]:
            with self.subTest(field=field,value=value):
                v=self.fixture();v["protection_rules"][0][field]=value;self.reject(v,code="REVIEWER_MISMATCH")
        v=self.fixture();del v["protection_rules"][0]["prevent_self_review"];self.reject(v,code="REVIEWER_MISMATCH")
    def test_branch_policy_shape_drift(self):
        for policy in [None,{},{"protected_branches":True,"custom_branch_policies":True},{"protected_branches":False,"custom_branch_policies":False},{"protected_branches":False,"custom_branch_policies":1}]:
            with self.subTest(policy=policy):
                v=self.fixture();v["deployment_branch_policy"]=policy;self.reject(v,code="BRANCH_POLICY_MISMATCH")
    def test_branch_count_name_type_or_metadata_drift(self):
        for field,value in [("name","*"),("name","other"),("type","tag"),("type",None),("type","unknown"),("id",False),("node_id","")]:
            with self.subTest(field=field,value=value):
                b=self.branches();b["branch_policies"][0][field]=value;self.reject(self.fixture(),b,code="MAIN_ONLY_POLICY_MISMATCH")
        for b in [{},{"total_count":2,"branch_policies":self.branches()["branch_policies"]},
                  {"total_count":True,"branch_policies":self.branches()["branch_policies"]},
                  {"total_count":1,"branch_policies":[None]},
                  {"total_count":1,"branch_policies":self.branches()["branch_policies"]*2}]:
            with self.subTest(b=b):self.reject(self.fixture(),b,code="MAIN_ONLY_POLICY_MISMATCH")
    def test_wrong_environment_or_bypass(self):
        for field,value in [("name",m.TARGET_ENV),("id",m.TARGET_ID),("can_admins_bypass",True)]:
            with self.subTest(field=field,value=value):
                v=self.fixture();v[field]=value;self.reject(v)
    def test_authenticated_owner_numeric_identity(self):
        with patch.object(m.Api,"_call",return_value=(200,{"login":m.OWNER,"id":m.OWNER_ID,"type":"User"})):
            m.Api("synthetic","synthetic").owner()
        for body in [{"login":m.OWNER},{"login":m.OWNER,"id":str(m.OWNER_ID)},{"login":m.OWNER,"id":m.OWNER_ID+1},{"login":"other","id":m.OWNER_ID}]:
            with self.subTest(body=body),patch.object(m.Api,"_call",return_value=(200,body)),self.assertRaisesRegex(m.Held,"GITHUB_OWNER_MISMATCH"):
                m.Api("synthetic","synthetic").owner()

class ContextTest(unittest.TestCase):
    def test_exact_owner(self):
        self.assertEqual(m.context(context(),NOW)[0],"a"*40)
    def test_wrong_branch(self):
        e=context();e["GITHUB_REF"]="refs/heads/other"
        with self.assertRaisesRegex(m.Held,"WRONG_CONTEXT"):m.context(e,NOW)
    def test_replay(self):
        e=context();e["GITHUB_RUN_ATTEMPT"]="2"
        with self.assertRaisesRegex(m.Held,"WRONG_CONTEXT"):m.context(e,NOW)
    def test_wrong_run(self):
        e=context();e["GITHUB_RUN_ID"]="54321"
        with self.assertRaisesRegex(m.Held,"WRONG_RUN_PIN"):m.context(e,NOW)
    def test_ui_confirmation_mandatory(self):
        e=context();e.pop("STORY_PROD_BOOTSTRAP_PROTECTION_CONFIRMED_RUN_ID")
        with self.assertRaisesRegex(m.Held,"OWNER_UI_PROTECTION_CONFIRMATION_MISSING"):m.context(e,NOW)
    def test_wrong_workflow_sha(self):
        e=context();e["GITHUB_WORKFLOW_SHA"]="b"*40
        with self.assertRaisesRegex(m.Held,"WRONG_SHA"):m.context(e,NOW)
    def test_expired(self):
        e=context();e["STORY_PROD_BOOTSTRAP_EXPIRES_UTC"]="2026-12-25T05:59:59Z"
        with self.assertRaisesRegex(m.Held,"EXPIRED_OR_WIDE_WINDOW"):m.context(e,NOW)
    def test_missing_secret_fail_closed(self):
        e={}
        with self.assertRaisesRegex(m.Held,"PRODUCTION_PAT_MISSING"):m.credentials(e)
        self.assertEqual(e,{})
    def test_classic_pat_rejected(self):
        e={m.SB_SECRET:"sbp_unscoped",m.GH_SECRET:"github_pat_synthetic"}
        with self.assertRaisesRegex(m.Held,"NOT_FINE_GRAINED"):m.credentials(e)
        self.assertEqual(e,{})
    def test_missing_github_pat(self):
        e={m.SB_SECRET:"sbp_fc_synthetic"}
        with self.assertRaisesRegex(m.Held,"GITHUB_PAT_MISSING"):m.credentials(e)
        self.assertEqual(e,{})
    def test_production_api_path_rejected(self):
        api=m.Api("synthetic","synthetic")
        with self.assertRaisesRegex(m.Held,"SUPABASE_PATH_UNAPPROVED"):api.supabase("/v1/projects/other")
    def test_bad_login_proof_rejected(self):
        bad=(f"{m.LOGIN}|{m.LOGIN}|t|f|t\n{m.LOGIN}|{m.ROLE}|on|170012\n").encode()
        with self.assertRaisesRegex(m.Held,"RESTRICTED_LOGIN_PROOF_FAILED"):m.login_proof(bad)

class TransportTest(unittest.TestCase):
    def future(self):return dt.datetime.now(dt.timezone.utc)+dt.timedelta(minutes=5)
    @patch.object(m,"seal",return_value="sealed-synthetic")
    def test_create_201_and_readback(self,_seal):
        api=FakeGitHub();state={"attempted":False}
        m.secret_transfer(api,None,b"synthetic",state,self.future())
        self.assertEqual(api.puts,1);self.assertTrue(state["attempted"])
    @patch.object(m,"seal",return_value="sealed-synthetic")
    def test_readback_failure_no_retry(self,_seal):
        api=FakeGitHub(readback=False);state={"attempted":False}
        with self.assertRaisesRegex(m.Held,"TRANSFER_READBACK_HELD"):m.secret_transfer(api,None,b"synthetic",state,self.future())
        self.assertEqual(api.puts,1);self.assertTrue(state["attempted"])
    @patch.object(m,"seal",return_value="sealed-synthetic")
    def test_204_update_held_no_retry(self,_seal):
        api=FakeGitHub(put_status=204);state={"attempted":False}
        with self.assertRaisesRegex(m.Held,"TRANSFER_UNEXPECTED_UPDATE_HELD"):m.secret_transfer(api,None,b"synthetic",state,self.future())
        self.assertEqual(api.puts,1);self.assertTrue(state["attempted"])
    @patch.object(m,"seal",return_value="sealed-synthetic")
    def test_expiry_after_key_before_put(self,_seal):
        api=FakeGitHub();state={"attempted":False}
        with self.assertRaisesRegex(m.Held,"OWNER_WINDOW_EXPIRED"):m.secret_transfer(api,None,b"synthetic",state,dt.datetime.now(dt.timezone.utc)-dt.timedelta(seconds=1))
        self.assertEqual(api.puts,0);self.assertFalse(state["attempted"])
    @patch.object(m,"seal",return_value="sealed-synthetic")
    def test_put_requires_full_http_expiry_margin(self,_seal):
        api=FakeGitHub();state={"attempted":False}
        with self.assertRaisesRegex(m.Held,"OWNER_WINDOW_EXPIRED"):m.secret_transfer(api,None,b"synthetic",state,dt.datetime.now(dt.timezone.utc)+dt.timedelta(seconds=21))
        self.assertEqual(api.puts,0);self.assertFalse(state["attempted"])
    def test_libsodium_sealed_box_roundtrip(self):
        lib=m.sodium()
        lib.crypto_box_keypair.argtypes=[ctypes.c_void_p,ctypes.c_void_p]
        lib.crypto_box_keypair.restype=ctypes.c_int
        pk=ctypes.create_string_buffer(32);sk=ctypes.create_string_buffer(32)
        self.assertEqual(lib.crypto_box_keypair(pk,sk),0)
        raw=b"synthetic credential fixture only"
        ct=m.base64.b64decode(m.seal(lib,m.base64.b64encode(pk.raw).decode("ascii"),raw))
        lib.crypto_box_seal_open.argtypes=[ctypes.c_void_p,ctypes.c_void_p,ctypes.c_ulonglong,ctypes.c_void_p,ctypes.c_void_p]
        lib.crypto_box_seal_open.restype=ctypes.c_int
        out=ctypes.create_string_buffer(len(raw));cbuf=ctypes.create_string_buffer(ct,len(ct))
        self.assertEqual(lib.crypto_box_seal_open(out,cbuf,len(ct),pk,sk),0);self.assertEqual(out.raw,raw)

def restricted_output():
    a=m.RESTRICTED_STAGES
    return ("\n".join([a[0],a[1],f"{m.LOGIN}|{m.LOGIN}|t|t|t",a[2],"t",a[3],a[4],
                        f"{m.LOGIN}|{m.ROLE}|on|170012",a[5],a[6]])+"\n").encode()

class RestrictedProofDiagnosticsTest(unittest.TestCase):
    MARKER="hoopcheck-story-production-credential-bootstrap:12345:"+"a"*40
    def test_one_script_preserves_exact_sql_and_success_shape(self):
        p=m.restricted_proof_script(self.MARKER).decode()
        lines=[line for line in p.splitlines() if not line.startswith("\\echo ") and line]
        self.assertEqual(" ".join(" ".join(lines).split())," ".join(m.proof_sql(self.MARKER).split()))
        self.assertEqual([x.removeprefix("\\echo ") for x in p.splitlines() if x.startswith("\\echo ")],list(m.RESTRICTED_STAGES))
        self.assertNotIn("PASSWORD",p)
        m.restricted_proof_output(0,restricted_output())
    def test_each_fixed_sql_stage_and_transport_category(self):
        a=m.RESTRICTED_STAGES
        for i,stage in enumerate(("READ_ONLY_SETUP","LOGIN_CATALOG","GLOBAL_GUARD","SET_ROLE","ROLE_STATE","ROLLBACK","AFTER_ROLLBACK")):
            with self.subTest(stage=stage),self.assertRaisesRegex(m.Held,"^RESTRICTED_PROOF_SQL_ERROR_"+stage+"$"):
                m.restricted_proof_output(3,("\n".join(a[:i+1])+"\nsensitive fixture row").encode())
        for rc,out,code in [(2,b"","CONNECTION_NOT_ESTABLISHED"),(2,a[0].encode(),"CONNECTION_LOST"),
                            (1,b"","CONNECTION_OR_CLIENT_FAILED"),(1,a[0].encode(),"PROOF_CLIENT_ERROR_AFTER_CONNECT"),
                            (-1,b"","PROOF_CLIENT_TIMEOUT_OR_LAUNCH_UNKNOWN")]:
            with self.subTest(rc=rc,code=code),self.assertRaisesRegex(m.Held,"^RESTRICTED_"+code+"$"):
                m.restricted_proof_output(rc,out)
    def test_malformed_success_and_denied_catalog_fail_closed(self):
        out=restricted_output()
        for bad in (out.replace(b"HC_PROOF_CONNECTED\n",b""),out+b"unexpected fixture row\n",
                    out.replace(b"HC_PROOF_GLOBAL_GUARD_COMPLETE",b"HC_PROOF_SET_ROLE_COMPLETE")):
            with self.assertRaisesRegex(m.Held,"RESTRICTED_PROOF_STAGE_SEQUENCE_INVALID"):
                m.restricted_proof_output(0,bad)
        with self.assertRaisesRegex(m.Held,"GLOBAL_ROLE_PRIVILEGE_PROOF_FAILED"):
            m.restricted_proof_output(0,out.replace(b"\nt\n",b"\nf\n"))

class RestrictedReconnectTest(unittest.TestCase):
    MARKER="hoopcheck-story-production-credential-bootstrap:12345:"+"a"*40
    IDENT={"rolname":m.ADMIN,"oid":"4321","until_epoch":"synthetic"}
    OWN={"exists":True,"own":True,"can_login":True}
    PASSWORD="synthetic-not-a-live-credential"
    class Api:
        def owner(self):pass
    def future(self):return dt.datetime.now(dt.timezone.utc)+dt.timedelta(minutes=10)
    def auth_line(self,user=None,host=None,address="192.0.2.42",port=5432,prefix="psql: error: "):
        return f'{prefix}connection to server at "{host or m.HOST}" ({address}), port {port} failed: FATAL:  password authentication failed for user "{user or m.LOGIN}"\n'.encode()
    def test_exact_no_connection_auth_failure_and_provider_hint_classify(self):
        for err in [self.auth_line(),self.auth_line(user=m.LOGIN+"."+m.REF),
                    self.auth_line()+self.auth_line(address="192.0.2.43",prefix=""),
                    self.auth_line()+b"HINT:  The password for this user was recently changed. Retry the connection.\n"]:
            with self.subTest(err=err): self.assertTrue(m.restricted_auth_reconnect_eligible(2,b"",err))
    def test_other_error_or_any_output_never_classifies(self):
        good=self.auth_line()
        for rc,out,err in [(3,b"",good),(-1,b"",good),(0,b"",good),(1,b"",good),
                            (2,m.RESTRICTED_STAGES[0].encode(),good),(2,b"\n",good),(2,b"other data",good),
                            (2,b"",b""),(2,b"",good+b"unrecognized detail\n"),(2,b"",good+b"HINT:  Another hint\n"),
                            (2,b"",self.auth_line(user="postgres")),(2,b"",self.auth_line(user=m.LOGIN+".other")),
                            (2,b"",self.auth_line(host="another.example")), (2,b"",self.auth_line(port=6543)),
                            (2,b"",self.auth_line(address="999.0.2.1")), (2,b"",good.replace(b"password authentication failed",b"TLS failure")),
                            (2,b"",good.replace(b"password authentication failed",b"connection refused")),
                            (2,b"",good.replace(b"password authentication failed",b"Circuit breaker open")),
                            (2,b"",good+b"\xff"),(2,b"",good*20)]:
            with self.subTest(rc=rc,out=out,err=err):self.assertFalse(m.restricted_auth_reconnect_eligible(rc,out,err))
    def test_subprocess_preserves_fixed_read_only_proof_and_discards_raw_stderr(self):
        env=m.pg_env(m.LOGIN,self.PASSWORD,"/dev/null",True)
        with patch.object(m.subprocess,"run",return_value=m.subprocess.CompletedProcess([],2,b"",self.auth_line())) as run:
            self.assertEqual(m.restricted_connection_attempt(self.MARKER,env),(2,b"",True))
            run.assert_called_once_with(m.PBASE+["-f","-"],env=env,input=m.restricted_proof_script(self.MARKER),capture_output=True,
                                        timeout=20,start_new_session=True)
        with patch.object(m.subprocess,"run",side_effect=m.subprocess.TimeoutExpired("synthetic",20,stderr=self.auth_line())):
            self.assertEqual(m.restricted_connection_attempt(self.MARKER,env),(-1,b"",False))
    @contextlib.contextmanager
    def harness(self,attempts,**drift):
        with contextlib.ExitStack() as stack:
            mocks={}
            for name,value in {"names":{m.SB_SECRET,m.GH_SECRET},"cli_identity":[self.IDENT],
                "state_of_login":self.OWN,"read_db":[{"ready":True}],
                "target_absent":None,"env_check":None}.items():
                if name in drift and isinstance(drift[name],Exception):
                    mocks[name]=stack.enter_context(patch.object(m,name,side_effect=drift[name]))
                else:
                    mocks[name]=stack.enter_context(patch.object(m,name,return_value=drift.get(name,value)))
            mocks["attempt"]=stack.enter_context(patch.object(m,"restricted_connection_attempt",side_effect=attempts))
            mocks["sleep"]=stack.enter_context(patch.object(m.time,"sleep"))
            mocks["print"]=stack.enter_context(patch("builtins.print"))
            yield mocks
    def prove(self,expiry=None,deadline=None):
        m.prove_restricted_connection(self.Api(),self.MARKER,self.PASSWORD,"/dev/null",54321,self.IDENT,
            expiry or self.future(),deadline if deadline is not None else m.time.monotonic()+300)
    def test_one_fresh_connection_same_env_and_same_password_after_full_recheck(self):
        with self.harness([(2,b"",True),(0,restricted_output(),False)]) as h:
            self.prove()
            self.assertEqual(h["attempt"].call_count,2);h["sleep"].assert_called_once_with(16)
            first,second=h["attempt"].call_args_list
            self.assertEqual(first,second)
            self.assertEqual(first.args[0],self.MARKER)
            self.assertEqual(first.args[1]["PGPASSWORD"],self.PASSWORD)
            self.assertEqual(first.args[1]["PGSSLMODE"],"verify-full")
            self.assertIn("default_transaction_read_only=on",first.args[1]["PGOPTIONS"])
            h["env_check"].assert_any_call(unittest.mock.ANY,m.SOURCE_PATH,m.SOURCE_ENV,54321)
            h["env_check"].assert_any_call(unittest.mock.ANY,m.TARGET_PATH,m.TARGET_ENV,m.TARGET_ID)
            h["state_of_login"].assert_called_once_with(unittest.mock.ANY,self.MARKER)
            h["read_db"].assert_called_once_with(unittest.mock.ANY,"SELECT "+m.installed_with_login(self.MARKER)+" IS TRUE AS ready")
            self.assertEqual(h["target_absent"].call_count,2)
            h["print"].assert_called_once_with("RESTRICTED_AUTH_FAILURE_ONE_BOUNDED_RECONNECT_WAIT",flush=True)
    def test_no_reconnect_if_success_sql_connected_timeout_unknown_or_misclassified(self):
        stages=m.RESTRICTED_STAGES
        scenarios=[((0,restricted_output(),False),None),
                   ((3,stages[0].encode(),False),"RESTRICTED_PROOF_SQL_ERROR_READ_ONLY_SETUP"),
                   ((2,stages[0].encode(),False),"RESTRICTED_CONNECTION_LOST"),
                   ((2,b"",False),"RESTRICTED_CONNECTION_NOT_ESTABLISHED"),
                   ((-1,b"",False),"RESTRICTED_PROOF_CLIENT_TIMEOUT_OR_LAUNCH_UNKNOWN"),
                   ((2,stages[0].encode(),True),"RESTRICTED_RECONNECT_CLASSIFICATION_HELD"),
                   ((0,b"unexpected",False),"RESTRICTED_PROOF_STAGE_SEQUENCE_INVALID")]
        for first,expected in scenarios:
            with self.subTest(first=first),self.harness([first]) as h:
                if expected:
                    with self.assertRaisesRegex(m.Held,expected):self.prove()
                else:self.prove()
                self.assertEqual(h["attempt"].call_count,1);h["sleep"].assert_not_called()
                h["read_db"].assert_not_called()
    def test_expiry_or_operator_deadline_before_wait_blocks(self):
        for args,reason in [({"expiry":dt.datetime.now(dt.timezone.utc)+dt.timedelta(seconds=30)},"OWNER_WINDOW_EXPIRED"),
                            ({"deadline":m.time.monotonic()+30},"RESTRICTED_RECONNECT_OPERATOR_EXPIRING")]:
            with self.subTest(args=args),self.harness([(2,b"",True)]) as h:
                with self.assertRaisesRegex(m.Held,reason):self.prove(**args)
                self.assertEqual(h["attempt"].call_count,1);h["sleep"].assert_not_called()
    def test_expiry_or_operator_deadline_after_wait_or_final_readback_blocks(self):
        for check,side,reason in [("ensure_time",[None,m.Held("OWNER_WINDOW_EXPIRED")],"OWNER_WINDOW_EXPIRED"),
                                  ("ensure_time",[None,None,m.Held("OWNER_WINDOW_EXPIRED")],"OWNER_WINDOW_EXPIRED"),
                                  ("monotonic",[100,235],"RESTRICTED_RECONNECT_OPERATOR_EXPIRING"),
                                  ("monotonic",[100,101,235],"RESTRICTED_RECONNECT_OPERATOR_EXPIRING")]:
            with self.subTest(check=check,side=side),self.harness([(2,b"",True)]) as h:
                obj=m if check=="ensure_time" else m.time
                with patch.object(obj,check,side_effect=side),self.assertRaisesRegex(m.Held,reason):
                    self.prove(deadline=300 if check=="monotonic" else m.time.monotonic()+300)
                self.assertEqual(h["attempt"].call_count,1)
    def test_all_independent_drift_denies_second_connection(self):
        for drift,reason in [({"names":{"other"}},"RESTRICTED_RECONNECT_SOURCE_DRIFT"),
                             ({"cli_identity":[]},"RESTRICTED_RECONNECT_OPERATOR_DRIFT"),
                             ({"state_of_login":{"exists":True,"own":False,"can_login":True}},"RESTRICTED_RECONNECT_ROLE_DRIFT"),
                             ({"read_db":[{"ready":False}]},"RESTRICTED_RECONNECT_HELD_BOUNDARY_DRIFT"),
                             ({"target_absent":m.Held("TARGET_SECRET_ALREADY_PRESENT")},"TARGET_SECRET_ALREADY_PRESENT"),
                             ({"env_check":m.Held("REVIEWER_MISMATCH")},"REVIEWER_MISMATCH")]:
            with self.subTest(drift=drift),self.harness([(2,b"",True)],**drift) as h:
                with self.assertRaisesRegex(m.Held,reason):self.prove()
                self.assertEqual(h["attempt"].call_count,1)
    def test_second_auth_or_sql_failure_is_terminal_no_third(self):
        for second,reason in [((2,b"",True),"RESTRICTED_AUTH_FAILED_AFTER_ONE_RECONNECT"),
                            ((3,m.RESTRICTED_STAGES[0].encode(),False),"RESTRICTED_PROOF_SQL_ERROR_READ_ONLY_SETUP"),
                            ((-1,b"",False),"RESTRICTED_PROOF_CLIENT_TIMEOUT_OR_LAUNCH_UNKNOWN")]:
            with self.subTest(second=second),self.harness([(2,b"",True),second]) as h:
                with self.assertRaisesRegex(m.Held,reason):self.prove()
                self.assertEqual(h["attempt"].call_count,2);h["sleep"].assert_called_once_with(16)

class ExecuteFailureTest(unittest.TestCase):
    ID={"rolname":m.ADMIN,"oid":"4321","until_epoch":"synthetic"}
    MARKER="hoopcheck-story-production-credential-bootstrap:12345:"+"a"*40
    OWN={"exists":True,"own":True,"can_login":True}
    class Api:
        def owner(self):pass
        def supabase(self,path,method,body,allowed):
            assert path=="/cli/login-role" and method=="POST" and body=={"read_only":False}
            return 201,{"role":m.ADMIN,"password":"synthetic","ttl_seconds":300}
    def future(self):return dt.datetime.now(dt.timezone.utc)+dt.timedelta(minutes=10)
    def pg_ok(self,argv,env=None,payload=b"",timeout=25):
        if "SET ROLE postgres; SELECT session_user,current_user,current_database(),current_setting('server_version_num');" in argv:return 0,f"{m.ADMIN}|postgres|postgres|170012\n".encode()
        if argv[-2:]==["-f","-"]:
            assert payload==m.restricted_proof_script(self.MARKER)
            assert env["PGSSLMODE"]=="verify-full" and env["PGUSER"]==m.LOGIN+"."+m.REF
            assert "default_transaction_read_only=on" in env["PGOPTIONS"]
            return 0,restricted_output()
        return 0,b""
    def proof_ok(self,marker,env):
        rc,out=self.pg_ok(m.PBASE+["-f","-"],env,m.restricted_proof_script(marker),20)
        return rc,out,False
    def test_unknown_transfer_keeps_role_and_cleans_ephemeral_scope(self):
        calls=[]
        def pg(argv,env=None,payload=b"",timeout=25):
            calls.append(argv);return self.pg_ok(argv,env,payload,timeout)
        def uncertain(api,lib,dsn,state,expiry):
            state["attempted"]=True;raise m.Held("TRANSFER_READBACK_HELD")
        with patch.object(m,"env_check"),patch.object(m,"names",return_value={m.SB_SECRET,m.GH_SECRET}),patch.object(m,"target_absent"),patch.object(m,"provider_preflight",return_value="absent"),patch.object(m,"remove_pinned_expired_cli"),patch.object(m,"verify_new_cli_identity",return_value=self.ID),patch.object(m,"cli_identity",return_value=[self.ID]),patch.object(m,"state_of_login",return_value=self.OWN),patch.object(m,"read_db",return_value=[{"ready":True}]),patch.object(m,"run",side_effect=pg),patch.object(m,"restricted_connection_attempt",side_effect=self.proof_ok),patch.object(m,"secret_transfer",side_effect=uncertain),patch.object(m,"cleanup_admin",return_value=True) as admin,patch.object(m,"cleanup_source",return_value=True) as source,patch.object(m,"reconcile_untransferred_login") as disable:
            with self.assertRaisesRegex(m.Held,"TRANSFER_READBACK_HELD"):m.execute(self.Api(),"/dev/null",None,54321,self.future(),self.MARKER)
            disable.assert_not_called();admin.assert_called_once();source.assert_called_once()
    def test_restricted_stage_failure_compensates_exact_own_role_without_transfer(self):
        attempts=[]
        def failed_proof(marker,env):
            attempts.append(marker)
            return 3,("\n".join(m.RESTRICTED_STAGES[:3])+"\nsynthetic sensitive SQL failure").encode(),False
        with patch.object(m,"env_check"),patch.object(m,"names",return_value={m.SB_SECRET,m.GH_SECRET}),patch.object(m,"target_absent"),patch.object(m,"provider_preflight",return_value="absent"),patch.object(m,"remove_pinned_expired_cli"),patch.object(m,"verify_new_cli_identity",return_value=self.ID),patch.object(m,"cli_identity",return_value=[self.ID]),patch.object(m,"state_of_login",return_value=self.OWN),patch.object(m,"read_db",return_value=[{"ready":True}]),patch.object(m,"run",side_effect=self.pg_ok),patch.object(m,"restricted_connection_attempt",side_effect=failed_proof),patch.object(m,"secret_transfer") as transfer,patch.object(m,"cleanup_admin",return_value=True) as admin,patch.object(m,"cleanup_source",return_value=True) as source,patch.object(m,"reconcile_untransferred_login",return_value="OWN_NEW_LOGIN_DISABLED_BEFORE_TRANSFER") as disable:
            with self.assertRaisesRegex(m.Held,"^RESTRICTED_PROOF_SQL_ERROR_GLOBAL_GUARD$"):
                m.execute(self.Api(),"/dev/null",None,54321,self.future(),self.MARKER)
            self.assertEqual(len(attempts),1);transfer.assert_not_called();disable.assert_called_once();admin.assert_called_once();source.assert_called_once()
    def test_bounded_reconnect_full_execute_never_remints_recreates_or_retransfers(self):
        for second,success in [((0,restricted_output(),False),True),((2,b"",True),False)]:
            api=self.Api();pg_calls=[]
            def pg(argv,env=None,payload=b"",timeout=25):
                pg_calls.append(argv);return self.pg_ok(argv,env,payload,timeout)
            with self.subTest(success=success),patch.object(api,"supabase",wraps=api.supabase) as mint,patch.object(m,"env_check"),patch.object(m,"names",return_value={m.SB_SECRET,m.GH_SECRET}),patch.object(m,"target_absent"),patch.object(m,"provider_preflight",return_value="absent"),patch.object(m,"remove_pinned_expired_cli"),patch.object(m,"verify_new_cli_identity",return_value=self.ID),patch.object(m,"cli_identity",return_value=[self.ID]),patch.object(m,"state_of_login",return_value=self.OWN),patch.object(m,"read_db",return_value=[{"ready":True}]),patch.object(m,"run",side_effect=pg),patch.object(m,"restricted_connection_attempt",side_effect=[(2,b"",True),second]) as proof,patch.object(m.time,"sleep"),patch.object(m,"secret_transfer") as transfer,patch.object(m,"cleanup_admin",return_value=True) as admin,patch.object(m,"cleanup_source",return_value=True) as source,patch.object(m,"reconcile_untransferred_login",return_value="OWN_NEW_LOGIN_DISABLED_BEFORE_TRANSFER") as disable:
                if success:
                    m.execute(api,"/dev/null",None,54321,self.future(),self.MARKER)
                    transfer.assert_called_once();disable.assert_not_called()
                else:
                    with self.assertRaisesRegex(m.Held,"RESTRICTED_AUTH_FAILED_AFTER_ONE_RECONNECT"):
                        m.execute(api,"/dev/null",None,54321,self.future(),self.MARKER)
                    transfer.assert_not_called();disable.assert_called_once()
                mint.assert_called_once();admin.assert_called_once();source.assert_called_once()
                self.assertEqual(sum(any("CREATE ROLE" in arg for arg in argv) for argv in pg_calls),1)
                self.assertEqual(proof.call_count,2);self.assertEqual(*proof.call_args_list)
    def test_unknown_mint_reconcile_no_delete_or_retry(self):
        api=self.Api()
        with patch.object(api,"supabase",side_effect=m.Held("API_OUTCOME_UNKNOWN")) as mint,patch.object(m,"env_check"),patch.object(m,"names",return_value={m.SB_SECRET,m.GH_SECRET}),patch.object(m,"target_absent"),patch.object(m,"provider_preflight",return_value="absent"),patch.object(m,"remove_pinned_expired_cli"),patch.object(m,"reconcile_unknown_mint",return_value="UNKNOWN_MINT_HELD") as rec,patch.object(m,"cleanup_admin") as delete,patch.object(m,"cleanup_source",return_value=True) as src:
            with self.assertRaisesRegex(m.Held,"API_OUTCOME_UNKNOWN"):m.execute(api,"/dev/null",None,54321,self.future(),self.MARKER)
            mint.assert_called_once();rec.assert_called_once();delete.assert_not_called();src.assert_called_once()
    def test_ambiguous_create_requires_marker_reconciliation(self):
        def pg(argv,env=None,payload=b"",timeout=25):
            if any("\\password" in a for a in argv):return -1,b""
            return self.pg_ok(argv,env,payload,timeout)
        with patch.object(m,"env_check"),patch.object(m,"names",return_value={m.SB_SECRET,m.GH_SECRET}),patch.object(m,"target_absent"),patch.object(m,"provider_preflight",return_value="absent"),patch.object(m,"remove_pinned_expired_cli"),patch.object(m,"verify_new_cli_identity",return_value=self.ID),patch.object(m,"cli_identity",return_value=[self.ID]),patch.object(m,"run",side_effect=pg),patch.object(m,"secret_transfer") as transfer,patch.object(m,"reconcile_untransferred_login",return_value="ATTRIBUTION_HELD") as rec,patch.object(m,"cleanup_admin",side_effect=RuntimeError("synthetic")) as admin,patch.object(m,"cleanup_source",return_value=True) as source:
            with self.assertRaisesRegex(m.Held,"ROLE_CREATION_ACK_UNKNOWN_NO_REPLAY"):m.execute(self.Api(),"/dev/null",None,54321,self.future(),self.MARKER)
            transfer.assert_not_called();rec.assert_called_once();admin.assert_called_once();source.assert_called_once()
    def test_unattributable_role_not_disabled(self):
        with patch.object(m,"state_of_login",return_value={"exists":True,"own":False,"can_login":True}),patch.object(m,"run") as run:
            self.assertEqual(m.reconcile_untransferred_login(self.Api(),self.MARKER,"synthetic","/dev/null",10**9),"LOGIN_ATTRIBUTION_UNCONFIRMED_NO_CHANGE");run.assert_not_called()
    def test_plural_delete_rejects_drifted_role(self):
        api=self.Api()
        with patch.object(m,"cli_identity",return_value=[dict(self.ID,oid="9999")]),patch.object(api,"supabase") as delete:
            self.assertFalse(m.cleanup_admin(api,self.ID));delete.assert_not_called()
    def test_global_role_proof_false_is_held(self):
        output=f"{m.LOGIN}|{m.LOGIN}|t|t|t\nf\n{m.LOGIN}|{m.ROLE}|on|170012\n".encode()
        with self.assertRaisesRegex(m.Held,"GLOBAL_ROLE_PRIVILEGE_PROOF_FAILED"):m.login_proof(output)
class ProductionBoundaryTest(unittest.TestCase):
    def test_exact_production_scope(self):
        self.assertEqual(m.REF,"ucbdceaieyenljcwlhnj")
        self.assertEqual(m.HOST,"aws-0-ap-northeast-2.pooler.supabase.com")
        self.assertEqual(m.TARGET_ENV,"hoopcheck-story-clear-production")
        self.assertEqual(m.TARGET_ID,32034815946)
        self.assertEqual(m.SOURCE_ENV,"hoopcheck-story-production-credential-bootstrap-once")
        self.assertEqual(len(m.ALIASES),7)
        self.assertEqual(len(m.LEGACY_FUNCTION_GUARDS),11)
        self.assertEqual(len(m.SIX_APP_FUNCTIONS),6)
        self.assertEqual(m.RAW_INACCESSIBLE_FUNC_COUNT,134)
        self.assertEqual(m.RAW_INACCESSIBLE_FUNC_MD5,"982e0c1ec97f316b54824979e3710054")
        self.assertEqual(m.CORRECTED_ACL_SOURCE_SHA256,"1a8d2c0468db92a462567589340d029a0038db988e012e45d78df36fcc1322a2")
        self.assertEqual(m.BOUNDARY_SOURCE_SHA256,"9b00d46a6d42078d18d5b4dc9c08961abfc8ee51e00745690c9996e1b52d1f54")
    def test_preflight_refuses_unmerged_corrected_source(self):
        from unittest.mock import MagicMock
        bad=MagicMock()
        bad.is_file.return_value=False
        e=context()
        with patch.object(m,"context",return_value=("a"*40,54321,NOW)),patch.object(m,"run",return_value=(0,("a"*40+"\n").encode())),patch.object(m.pathlib,"Path",return_value=bad),patch.object(m,"credentials") as auth:
            with self.assertRaisesRegex(m.Held,"CORRECTED_ACL_SOURCE_MISMATCH"):
                m.tool_preflight(e)
            auth.assert_not_called()
    def test_hold_sources_and_flags(self):
        q=m.DARK_QUERY
        for t in ("config","transcode_config","review_config","machine_config","publication_config"):
            self.assertIn("hoopcheck_story_inspection."+t+" WHERE singleton AND enabled",q)
        self.assertIn("supplemental_config WHERE singleton AND NOT enabled",q)
        self.assertIn("story_production_credential_only_hold",q)
        self.assertIn("allowance_evidence_sha256 IS NULL",q)
        self.assertIn("max_monthly_egress_bytes=0",q)
        self.assertIn("NOT EXISTS(SELECT FROM hoopcheck_story_inspection.supplemental_permits)",q)
        self.assertIn("NOT EXISTS(SELECT FROM hoopcheck_story_inspection.supplemental_requests)",q)
        canonical=m.canonical_identity()
        for expected in ("n.nspname='extensions' AND p.proname='gtrgm_out' AND p.pronargs=1",
                         "n.nspname='extensions' AND p.proname='gtrgm_same' AND p.pronargs=3",
                         "p.proargtypes[0]","p.proargtypes[1]","p.proargtypes[2]",
                         "tn.nspname='extensions' AND t.typname='gtrgm'",
                         "tn.nspname='pg_catalog' AND t.typname='internal'",
                         "THEN 'extensions.gtrgm'","THEN 'extensions.gtrgm, extensions.gtrgm, internal'"):
            self.assertIn(expected,canonical)
        self.assertIn(canonical,q)
        self.assertNotIn("to_regprocedure",canonical)
        self.assertNotIn("to_regtype",canonical)
        restricted=m.proof_sql("hoopcheck-story-production-credential-bootstrap:12345:"+"a"*40)
        self.assertNotIn("to_regprocedure",restricted)
        self.assertNotIn("::regprocedure",restricted)
        self.assertNotIn("::regtype",restricted)
        self.assertIn(m.RAW_INACCESSIBLE_FUNC_MD5,restricted)
        self.assertIn(m.DEFAULT_ACL_MD5,q)
    def test_no_login_or_credential_before_boundary(self):
        api=ExecuteFailureTest.Api()
        with patch.object(api,"supabase") as mint,patch.object(m,"env_check"),patch.object(m,"names",return_value={m.SB_SECRET,m.GH_SECRET}),patch.object(m,"target_absent"),patch.object(m,"provider_preflight",side_effect=m.Held("PRODUCTION_NOT_EXACT_HELD_BOUNDARY")),patch.object(m,"cleanup_source",return_value=True),patch.object(m,"run") as run:
            with self.assertRaisesRegex(m.Held,"PRODUCTION_NOT_EXACT_HELD_BOUNDARY"):
                m.execute(api,"/dev/null",None,54321,dt.datetime.now(dt.timezone.utc)+dt.timedelta(minutes=5),ExecuteFailureTest.MARKER)
            mint.assert_not_called();run.assert_not_called()
    def test_postcreate_drift_refuses_transfer(self):
        api=ExecuteFailureTest.Api(); fixture=ExecuteFailureTest()
        with patch.object(m,"env_check"),patch.object(m,"names",return_value={m.SB_SECRET,m.GH_SECRET}),patch.object(m,"target_absent"),patch.object(m,"provider_preflight",return_value="absent"),patch.object(m,"remove_pinned_expired_cli"),patch.object(m,"verify_new_cli_identity",return_value=fixture.ID),patch.object(m,"cli_identity",return_value=[fixture.ID]),patch.object(m,"state_of_login",return_value=fixture.OWN),patch.object(m,"read_db",return_value=[{"ready":False}]),patch.object(m,"run",side_effect=fixture.pg_ok),patch.object(m,"restricted_connection_attempt",side_effect=fixture.proof_ok),patch.object(m,"secret_transfer") as transfer,patch.object(m,"reconcile_untransferred_login",return_value="ATTRIBUTION_HELD") as disable,patch.object(m,"cleanup_admin",return_value=True),patch.object(m,"cleanup_source",return_value=True):
            with self.assertRaisesRegex(m.Held,"PRODUCTION_POST_CREATE_BOUNDARY_DRIFT"):
                m.execute(api,"/dev/null",None,54321,fixture.future(),fixture.MARKER)
            transfer.assert_not_called();disable.assert_called_once()

class ExpiredCliCleanupTest(unittest.TestCase):
    def future(self,seconds=600):return dt.datetime.now(dt.timezone.utc)+dt.timedelta(seconds=seconds)
    def test_pinned_catalog_identity_sql(self):
        query=m.expired_cli_state_query()
        for term in ("23518::oid","23519::oid","16388::oid","g.oid=10::oid","2026-12-05 08:12:31.877093+00","rolvaliduntil<pg_catalog.clock_timestamp()","rolconfig IS NULL","shobj_description","pg_db_role_setting","pg_stat_activity","pg_shdepend","m.grantor=r.oid","m.set_option AND NOT m.inherit_option AND NOT m.admin_option"):
            self.assertIn(term,query)
        self.assertIn("WHEN (SELECT count(*) FROM pg_catalog.pg_roles",query)
        self.assertNotIn("rolpassword",query)
    def test_read_only_preflight_checks_project_dark_and_role_before_write(self):
        api=ExecuteFailureTest.Api()
        good={"id":m.REF,"status":"ACTIVE_HEALTHY","organization_id":m.ORG}
        from unittest.mock import MagicMock
        api.supabase=MagicMock(return_value=(200,good))
        with patch.object(m,"read_db",return_value=[{"ready":True}]) as read,patch.object(m,"expired_cli_state",return_value="exact_expired") as exact:
            self.assertEqual(m.provider_preflight(api),"exact_expired")
            api.supabase.assert_called_once_with()
            read.assert_called_once_with(api,m.DARK_QUERY);exact.assert_called_once_with(api)
    def test_read_only_preflight_refuses_unrelated_role(self):
        api=ExecuteFailureTest.Api()
        from unittest.mock import MagicMock
        api.supabase=MagicMock(return_value=(200,{"id":m.REF,"status":"ACTIVE_HEALTHY","organization_id":m.ORG}))
        with patch.object(m,"read_db",return_value=[{"ready":True}]),patch.object(m,"expired_cli_state",return_value="drift"):
            with self.assertRaisesRegex(m.Held,"CATALOG_DRIFT_NO_DELETE"):m.provider_preflight(api)
        api.supabase.assert_called_once_with()
    def test_state_shape_must_be_exact(self):
        api=ExecuteFailureTest.Api()
        for result in ([],[{"state":"exact_expired","extra":True}],[{"state":"wrong"}],[{"state":"absent"},{"state":"absent"}]):
            with self.subTest(result=result),patch.object(m,"read_db",return_value=result):
                with self.assertRaisesRegex(m.Held,"METADATA_INVALID"):m.expired_cli_state(api)
    def test_absent_is_true_noop_no_delete(self):
        api=ExecuteFailureTest.Api()
        with patch.object(m,"expired_cli_state",return_value="absent") as state,patch.object(m,"cli_roles",return_value=[]) as allroles,patch.object(api,"supabase") as delete:
            m.remove_pinned_expired_cli(api,"absent",self.future())
            state.assert_called_once();allroles.assert_called_once();delete.assert_not_called()
    def test_exact_delete_once_ack_and_full_absence_then_boundary(self):
        api=ExecuteFailureTest.Api()
        with patch.object(m,"expired_cli_state",side_effect=["exact_expired","absent"]) as state,patch.object(m,"cli_roles",return_value=[]) as allroles,patch.object(m,"read_db",return_value=[{"ready":True}]) as dark,patch.object(api,"supabase",return_value=(200,{"message":"ok"})) as delete:
            m.remove_pinned_expired_cli(api,"exact_expired",self.future())
            delete.assert_called_once_with("/cli/login-role","DELETE",allowed=(200,))
            self.assertEqual(state.call_count,2);dark.assert_called_once_with(api,m.DARK_QUERY);allroles.assert_called_once()
    def test_drift_or_changed_state_no_delete(self):
        api=ExecuteFailureTest.Api()
        for initial,current in (("drift","exact_expired"),("exact_expired","drift"),("exact_expired","absent"),("absent","exact_expired")):
            with self.subTest(initial=initial,current=current),patch.object(m,"expired_cli_state",return_value=current),patch.object(api,"supabase") as delete:
                with self.assertRaisesRegex(m.Held,"NO_DELETE"):m.remove_pinned_expired_cli(api,initial,self.future())
                delete.assert_not_called()
    def test_window_must_have_margin_before_delete(self):
        api=ExecuteFailureTest.Api()
        with patch.object(m,"expired_cli_state",return_value="exact_expired"),patch.object(api,"supabase") as delete:
            with self.assertRaisesRegex(m.Held,"OWNER_WINDOW_EXPIRED"):m.remove_pinned_expired_cli(api,"exact_expired",self.future(120))
            delete.assert_not_called()
    def test_ambiguous_delete_absent_still_no_mint_no_retry(self):
        api=ExecuteFailureTest.Api()
        with patch.object(m,"expired_cli_state",side_effect=["exact_expired","absent"]) as state,patch.object(m,"cli_roles") as allroles,patch.object(m,"read_db") as dark,patch.object(api,"supabase",side_effect=m.Held("API_OUTCOME_UNKNOWN")) as delete:
            with self.assertRaisesRegex(m.Held,"DELETE_ACK_UNKNOWN_NO_REPLAY"):m.remove_pinned_expired_cli(api,"exact_expired",self.future())
            delete.assert_called_once();self.assertEqual(state.call_count,2);allroles.assert_not_called();dark.assert_not_called()
    def test_200_wrong_body_held_even_absent(self):
        api=ExecuteFailureTest.Api()
        for response in (None,{"message":"wrong"},{"message":"ok","unknown":True}):
            with self.subTest(response=response),patch.object(m,"expired_cli_state",side_effect=["exact_expired","absent"]),patch.object(api,"supabase",return_value=(200,response)) as delete,patch.object(m,"cli_roles") as allroles:
                with self.assertRaisesRegex(m.Held,"DELETE_ACK_UNKNOWN_NO_REPLAY"):m.remove_pinned_expired_cli(api,"exact_expired",self.future())
                delete.assert_called_once();allroles.assert_not_called()
    def test_positive_delete_but_role_remains_or_new_role_no_mint(self):
        api=ExecuteFailureTest.Api()
        for remaining in ("exact_expired","drift"):
            with self.subTest(remaining=remaining),patch.object(m,"expired_cli_state",side_effect=["exact_expired",remaining]),patch.object(api,"supabase",return_value=(200,{"message":"ok"})) as delete,patch.object(m,"read_db") as dark:
                with self.assertRaisesRegex(m.Held,"ABSENCE_UNCONFIRMED_NO_MINT"):m.remove_pinned_expired_cli(api,"exact_expired",self.future())
                delete.assert_called_once();dark.assert_not_called()
    def test_after_delete_boundary_and_all_roles_rechecked(self):
        api=ExecuteFailureTest.Api()
        with patch.object(m,"expired_cli_state",side_effect=["exact_expired","absent"]),patch.object(api,"supabase",return_value=(200,{"message":"ok"})) as delete,patch.object(m,"read_db",return_value=[{"ready":False}]):
            with self.assertRaisesRegex(m.Held,"BOUNDARY_DRIFT_NO_MINT"):m.remove_pinned_expired_cli(api,"exact_expired",self.future())
            delete.assert_called_once()
        with patch.object(m,"expired_cli_state",side_effect=["exact_expired","absent"]),patch.object(api,"supabase",return_value=(200,{"message":"ok"})) as delete,patch.object(m,"read_db",return_value=[{"ready":True}]),patch.object(m,"cli_roles",return_value=["cli_login_other"]):
            with self.assertRaisesRegex(m.Held,"CLI_ROLE_PRESENT_BEFORE_MINT_NO_REPLAY"):m.remove_pinned_expired_cli(api,"exact_expired",self.future())
            delete.assert_called_once()
    def test_execute_cleanup_failure_prevents_mint_and_transfer(self):
        api=ExecuteFailureTest.Api()
        with patch.object(m,"env_check"),patch.object(m,"names",return_value={m.SB_SECRET,m.GH_SECRET}),patch.object(m,"target_absent"),patch.object(m,"provider_preflight",return_value="exact_expired"),patch.object(m,"remove_pinned_expired_cli",side_effect=m.Held("EXPIRED_CLI_DELETE_ACK_UNKNOWN_NO_REPLAY")) as remove,patch.object(api,"supabase") as mint,patch.object(m,"cleanup_admin") as admin,patch.object(m,"reconcile_unknown_mint") as unknown,patch.object(m,"run") as pg,patch.object(m,"secret_transfer") as transfer,patch.object(m,"cleanup_source",return_value=True) as source:
            with self.assertRaisesRegex(m.Held,"DELETE_ACK_UNKNOWN_NO_REPLAY"):m.execute(api,"/dev/null",None,54321,self.future(),ExecuteFailureTest.MARKER)
            remove.assert_called_once();mint.assert_not_called();admin.assert_not_called();unknown.assert_not_called();pg.assert_not_called();transfer.assert_not_called();source.assert_called_once()

if __name__=="__main__":unittest.main()

