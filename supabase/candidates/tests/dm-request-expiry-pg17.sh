#!/usr/bin/env bash
# Synthetic service only. Never accept a database URL or hosted credentials.
set -euo pipefail
: "${FIXTURE_CONTAINER:?Missing disposable service container}"
db=hoopcheck_dm_expiry_fixture
run() {
  docker exec -i "$FIXTURE_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"
}
test "$(run -c 'SELECT current_database()')" = "$db"
version="$(run -c 'SHOW server_version_num')"
test "${version:0:2}" = 17
run <<'SQL'
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA hoop_dm_private;
CREATE TABLE public.profiles(id uuid PRIMARY KEY);
INSERT INTO public.profiles(id) SELECT ('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid FROM generate_series(1,208) AS i;
SQL
# Load the exact request table/index/RLS definition from the reviewed contract.
schema="$(sed -n '/^CREATE TABLE hoop_dm_private.requests(/,/^CREATE OR REPLACE FUNCTION hoop_dm_private.peer(/p' supabase/candidates/dm_requests_across_roles_review_only.sql | sed '$d')"
[[ "$schema" == *"CREATE TABLE hoop_dm_private.requests("* ]]
[[ "$schema" == *"ENABLE ROW LEVEL SECURITY"* ]]
[[ "$schema" == *"REVOKE ALL ON hoop_dm_private.requests"* ]]
printf '%s\n' "$schema" | run
run < supabase/candidates/dm_request_expiry_cleanup_review_only.sql
run <<'SQL'
INSERT INTO hoop_dm_private.requests(id,sender,recipient,created_at,state) VALUES
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002',now()-interval '32 days','accepted'),
('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004',now()-interval '31 days','pending'),
('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006',now()-interval '1 day','declined');
SQL
for role in anon authenticated service_role; do
  if run -c "SET ROLE $role; SELECT hoop_dm_private.purge_expired_requests()" >/dev/null 2>&1; then
    echo "FAIL: $role could purge request metadata" >&2; exit 1
  fi
done
log="$(mktemp)"
holder=""
cleanup() {
  if [[ -n "$holder" ]]; then kill "$holder" 2>/dev/null || true; fi
  rm -f "$log"
}
trap cleanup EXIT
docker exec -i -e PGAPPNAME=hoopcheck_dm_expiry_lock "$FIXTURE_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$db" >"$log" 2>&1 <<'SQL' &
BEGIN;
SELECT id FROM hoop_dm_private.requests WHERE id='00000000-0000-4000-8000-000000000001' FOR UPDATE;
SELECT pg_sleep(12);
ROLLBACK;
SQL
holder=$!
locked=f
for _ in $(seq 1 40); do
  locked="$(run -c "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name='hoopcheck_dm_expiry_lock' AND state='active' AND wait_event='PgSleep')")"
  [[ "$locked" = t ]] && break
  sleep 0.2
done
test "$locked" = t
test "$(run -c "SET statement_timeout='3s'; SELECT hoop_dm_private.purge_expired_requests()")" = 1
wait "$holder"
holder=""
test "$(run -c "SELECT string_agg(id::text,',' ORDER BY id) FROM hoop_dm_private.requests")" = '00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000003'
test "$(run -c 'BEGIN; SELECT hoop_dm_private.purge_expired_requests(); ROLLBACK')" = 1
test "$(run -c 'SELECT count(*) FROM hoop_dm_private.requests')" = 2
test "$(run -c 'SELECT hoop_dm_private.purge_expired_requests()')" = 1
test "$(run -c 'SELECT hoop_dm_private.purge_expired_requests()')" = 0
run <<'SQL'
INSERT INTO hoop_dm_private.requests(id,sender,recipient,created_at,state)
SELECT ('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid,
 ('00000000-0000-4000-8000-' || lpad((i*2-1)::text,12,'0'))::uuid,
 ('00000000-0000-4000-8000-' || lpad((i*2)::text,12,'0'))::uuid,
 now()-interval '31 days','pending' FROM generate_series(4,104) AS i;
SQL
test "$(run -c 'SELECT hoop_dm_private.purge_expired_requests()')" = 100
test "$(run -c 'SELECT count(*) FROM hoop_dm_private.requests')" = 2
test "$(run -c 'SELECT hoop_dm_private.purge_expired_requests()')" = 1
test "$(run -c 'SELECT hoop_dm_private.purge_expired_requests()')" = 0
test "$(run -c 'SELECT id FROM hoop_dm_private.requests')" = '00000000-0000-4000-8000-000000000003'
echo 'PASS: synthetic request expiry with separate backend lock, rollback, 100-row cap, role denial and fresh-decline preservation'
