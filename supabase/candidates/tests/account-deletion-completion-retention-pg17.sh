#!/usr/bin/env bash
# Synthetic service only, never connect to a hosted database or use external credentials.
set -euo pipefail
: "${FIXTURE_CONTAINER:?Missing disposable service container}"
db=hoopcheck_completion_retention_fixture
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
CREATE SCHEMA hoopcheck_deletion_private;
SQL
run < supabase/candidates/account_deletion_completion_receipt_retention_review_only.sql
test "$(run -c 'SELECT purge_enabled FROM hoopcheck_deletion_private.completion_receipt_retention_gate')" = f
if run -c 'SELECT hoopcheck_deletion_private.purge_due_completion_receipts(100)' >/dev/null 2>&1; then
  echo 'FAIL: disabled purge proceeded' >&2; exit 1
fi
run <<'SQL'
UPDATE hoopcheck_deletion_private.completion_receipt_retention_gate SET purge_enabled=true;
INSERT INTO hoopcheck_deletion_private.minimized_completion_receipts(receipt_id,completed_at,policy_version) VALUES
('00000000-0000-4000-8000-000000000001',transaction_timestamp()-interval '2162 hours','fixture_v1'),
('00000000-0000-4000-8000-000000000002',transaction_timestamp()-interval '2161 hours','fixture_v1'),
('00000000-0000-4000-8000-000000000003',transaction_timestamp()-interval '1 hour','fixture_v1');
SQL
log="$(mktemp)"
holder=""
cleanup() {
  if [[ -n "$holder" ]]; then kill "$holder" 2>/dev/null || true; fi
  rm -f "$log"
}
trap cleanup EXIT
# A separate backend locks the oldest due row. The second purger must skip it,
# remove the other due row, and finish before the lock holder rolls back.
docker exec -i -e PGAPPNAME=hoopcheck_completion_retention_lock "$FIXTURE_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$db" >"$log" 2>&1 <<'SQL' &
BEGIN;
SELECT receipt_id FROM hoopcheck_deletion_private.minimized_completion_receipts
 WHERE receipt_id='00000000-0000-4000-8000-000000000001' FOR UPDATE;
SELECT pg_sleep(12);
ROLLBACK;
SQL
holder=$!
locked=f
for _ in $(seq 1 40); do
  locked="$(run -c "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name='hoopcheck_completion_retention_lock' AND state='active' AND wait_event='PgSleep')")"
  [[ "$locked" = t ]] && break
  sleep 0.2
done
test "$locked" = t
test "$(run -c "SET statement_timeout='3s'; SELECT hoopcheck_deletion_private.purge_due_completion_receipts(100)")" = 1
wait "$holder"
holder=""
test "$(run -c "SELECT string_agg(receipt_id::text,',' ORDER BY receipt_id) FROM hoopcheck_deletion_private.minimized_completion_receipts")" = '00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000003'
test "$(run -c 'BEGIN; SELECT hoopcheck_deletion_private.purge_due_completion_receipts(100); ROLLBACK')" = 1
test "$(run -c 'SELECT count(*) FROM hoopcheck_deletion_private.minimized_completion_receipts')" = 2
test "$(run -c 'SELECT hoopcheck_deletion_private.purge_due_completion_receipts(100)')" = 1
test "$(run -c 'SELECT hoopcheck_deletion_private.purge_due_completion_receipts(100)')" = 0
test "$(run -c 'SELECT receipt_id FROM hoopcheck_deletion_private.minimized_completion_receipts')" = '00000000-0000-4000-8000-000000000003'
echo 'PASS: synthetic PG17 concurrent skip-locked, rollback, bounded retry and fresh receipt preservation'
