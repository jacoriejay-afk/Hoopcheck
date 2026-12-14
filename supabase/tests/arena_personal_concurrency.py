#!/usr/bin/env python3
"""Synthetic, localhost-only PostgreSQL 17 race acceptance; not a full production clone."""
import os
from pathlib import Path
import subprocess
import time

HERE = Path(__file__).resolve().parent
DB = "hoopcheck_arena_personal_concurrency_test"
A = "11111111-1111-4111-8111-111111111111"
B = "22222222-2222-4222-8222-222222222222"
ENV = {"PATH": os.environ["PATH"], "HOME": os.environ.get("RUNNER_TEMP", "/tmp"),
       "PGPASSWORD": "arena-fixture-only", "PGCONNECT_TIMEOUT": "5"}
if os.environ.get("GITHUB_ACTIONS") != "true":
    raise SystemExit("Run only inside the dedicated disposable GitHub Actions service")

def cmd(db=DB):
    return ["psql", "-X", "-w", "-qAt", "-h", "127.0.0.1", "-p", "5432",
            "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1",
            "-v", "VERBOSITY=verbose", "-f", "-"]

def run(sql, db=DB):
    p = subprocess.run(cmd(db), input=sql, text=True, capture_output=True,
                       cwd=HERE, env=ENV, timeout=25)
    if p.returncode:
        raise AssertionError(p.stderr)
    return p.stdout.strip()

def start(name, sql):
    p = subprocess.Popen(cmd(), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, text=True, cwd=HERE,
                         env={**ENV, "PGAPPNAME": name})
    p.stdin.write(sql + "\n")
    p.stdin.flush()
    return p

def wait_for(predicate):
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        if run("SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE " + predicate + ");") == "t":
            return
        time.sleep(0.15)
    raise AssertionError("Expected concurrency barrier was not observed: " + predicate)

def auth(owner):
    return ("SET ROLE authenticated;\n"
            "SET arena.test.role='authenticated';\n"
            f"SET arena.test.owner='{owner}';\n"
            "SET arena.test.mfa='yes';\n")

def record(label):
    return ("SELECT public.request_native2_arena_personal_checkin("
            f"(clock_timestamp() AT TIME ZONE 'UTC')::date,'{label}',NULL,true);\n")

def race(holder_sql, waiter_sql, expected_state):
    holder = waiter = None
    try:
        holder = start("arena_holder", holder_sql + "\nSELECT 'arena_holder_ready';\n")
        wait_for("application_name='arena_holder' AND state='idle in transaction' "
                 "AND position('arena_holder_ready' in query)>0")
        waiter = start("arena_waiter", waiter_sql)
        waiter.stdin.close()
        waiter.stdin = None
        wait_for("application_name='arena_waiter' AND wait_event_type='Lock' AND wait_event='advisory'")
        _, err = holder.communicate("COMMIT;\n", timeout=20)
        assert holder.returncode == 0, err
        _, err = waiter.communicate(timeout=20)
        assert waiter.returncode != 0 and expected_state in err, (waiter.returncode, err)
    finally:
        for p in (holder, waiter):
            if p is not None and p.poll() is None:
                p.kill()
                p.wait(timeout=5)

# Only the named ephemeral service is reachable; no hosted URL or credentials.
run(f"CREATE DATABASE {DB};", db="postgres")
src = (HERE / "native2_arena_personal_journal_isolated.sql").read_text()
marker = r"\ir ../candidates/native2_arena_personal_journal_review_only.sql"
assert src.count(marker) == 1
setup = src.split(marker, 1)[0].replace("hoopcheck_arena_personal_test", DB)
run(setup + marker + "\n")
# Reproduce the relevant live column grants and own-profile restrictive policies.
# This is a narrow projection, not a copy of all live policies, auth or data.
run("""
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT(id,account_type,moderation_status) ON public.profiles TO authenticated;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_owner_read ON public.profiles FOR SELECT TO authenticated USING (id=auth.uid());
CREATE POLICY fixture_freeze ON public.profiles AS RESTRICTIVE FOR ALL TO authenticated
 USING (hoopcheck_deletion_private.active_caller_session());
CREATE POLICY fixture_mfa ON public.profiles AS RESTRICTIVE FOR ALL TO authenticated
 USING (hoopcheck_security.mfa_satisfied());
UPDATE hoopcheck_arena_personal.release_gate SET enabled=true WHERE singleton;
""")
run(auth(A) + "".join(record(f"Seed {i}") for i in range(11)))
race("BEGIN;\n" + auth(A) + record("Concurrent winner"),
     auth(A) + record("Concurrent loser"), "54000")
assert run(f"SELECT count(*) FROM hoopcheck_arena_personal.entries WHERE owner_id='{A}';") == "12"
assert run(f"SELECT cardinality(recent) FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id='{A}';") == "12"
print("PASS: concurrent unique writes cannot exceed twelve-entry quota")

# Simulate the real deletion worker's owner-lock and frozen record insertion.
race("BEGIN;\n"
     f"SELECT pg_advisory_xact_lock(hashtextextended('{B}',17001));\n"
     f"INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id) VALUES('{B}');\n",
     auth(B) + record("Frozen while waiting"), "42501")
assert run(f"SELECT count(*) FROM hoopcheck_arena_personal.entries WHERE owner_id='{B}';") == "0"
assert run(f"SELECT count(*) FROM hoopcheck_arena_personal.quota_receipts WHERE owner_id='{B}';") == "0"
print("PASS: check-in waiting behind committed account freeze is denied")
