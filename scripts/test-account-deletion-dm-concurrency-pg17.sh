#!/usr/bin/env bash
set -euo pipefail

# Run only against the disposable PostgreSQL service in the CI fixture job.
: "${FIXTURE_CONTAINER:?disposable CI PostgreSQL container required}"
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo 'CI fixture only' >&2; exit 1; }
db=hoopcheck_dm_concurrency_fixture
tmp=$(mktemp -d)
psql_fixture() { docker exec -i "$FIXTURE_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"; }
docker exec "$FIXTURE_CONTAINER" createdb -U postgres "$db"
cleanup() {
  psql_fixture -qAtc "select pg_terminate_backend(pid) from pg_stat_activity where datname=current_database() and application_name='hoopcheck_dm_fixture_writer' and pid<>pg_backend_pid()" >/dev/null 2>&1 || true
  docker exec "$FIXTURE_CONTAINER" dropdb -U postgres --if-exists "$db" || true
  rm -rf "$tmp"
}
trap cleanup EXIT

# Reuse the exact disconnected fixture schema and installed function bodies.
node --input-type=module > "$tmp/setup.sql" <<'NODE'
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const fixture=read('scripts/test-account-deletion-confirmed-dm-path-retirement.mjs');
const match=fixture.match(/await exec\(`(CREATE ROLE anon;[\s\S]*?)`\);/);
if(!match || match[1].includes('${')) throw Error('Disconnected fixture preimage changed');
const roles='CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;';
if(match[1].split(roles).length!==2) throw Error('Disconnected fixture role preimage changed');
match[1]=match[1].replace(roles,`DO $roles$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $roles$;`);
const slice=(path,anchor)=>{
 const s=read(path), i=s.indexOf(anchor);
 if(i<0 || !/COMMIT;\s*$/.test(s)) throw Error('Migration preimage changed');
 return s.slice(i).replace(/COMMIT;\s*$/,'');
};
console.log(match[1]);
console.log(slice('supabase/migrations/20261222110200_deletion_completion_receipt_writer.sql','CREATE FUNCTION hoopcheck_deletion_private.write_minimized_completion_receipt'));
console.log(slice('supabase/migrations/20261223130000_deletion_dm_media_cleanup_bridge.sql','CREATE TABLE hoopcheck_deletion_private.dm_media_cleanup_paths'));
console.log(`CREATE FUNCTION public.complete_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT hoopcheck_deletion_private.complete_account_deletion_worker(p_request,p_owner,p_fence) $$;
REVOKE ALL ON FUNCTION public.complete_account_deletion_worker(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.complete_account_deletion_worker(uuid,uuid,uuid) TO service_role;`);
// Verify that the guarded migration preserves the reviewed finalizer.
const migration=read('supabase/migrations/20270101100000_account_deletion_confirmed_dm_retirement.sql');
if(!/COMMIT;\s*$/.test(migration)) throw Error('Guarded migration boundary changed');
NODE
# Only the disposable CI database receives these catalog scaffolds.
node scripts/fixtures/account-deletion-operator-guard.mjs > "$tmp/operator-guard.sql"
psql_fixture -q < "$tmp/setup.sql"
psql_fixture -q < "$tmp/operator-guard.sql"
migration=supabase/migrations/20270101100000_account_deletion_confirmed_dm_retirement.sql
expect_guard_hold() {
  local reason=$1
  if psql_fixture -q < "$migration" > "$tmp/guard-output" 2>&1; then
    echo 'Migration unexpectedly passed a held guard' >&2; exit 1
  fi
  grep -Fq "$reason" "$tmp/guard-output" || { cat "$tmp/guard-output" >&2; exit 1; }
}
psql_fixture -qAtc "UPDATE hoopcheck_deletion_private.config SET request_enabled=true"
expect_guard_hold 'Deletion intake or worker is not held'
psql_fixture -qAtc "UPDATE hoopcheck_deletion_private.config SET request_enabled=false; UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true"
expect_guard_hold 'Deletion intake or worker is not held'
psql_fixture -qAtc "UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=false; REVOKE EXECUTE ON FUNCTION hoopcheck_deletion_private.claim_account_deletion_worker() FROM service_role"
expect_guard_hold 'Exact deletion operator safeguard held'
psql_fixture -qAtc "GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.claim_account_deletion_worker() TO service_role"
psql_fixture -qAtc "INSERT INTO public.account_deletion_requests VALUES ('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','processing',null,now()); INSERT INTO hoopcheck_deletion_private.worker_state VALUES ('11111111-1111-4111-8111-111111111111','hoopcheck-deletion-v1-owner-approved','55555555-5555-4555-8555-555555555555',now()+interval '1 hour',13)"
expect_guard_hold 'Deletion intake or worker is not held'
psql_fixture -qAtc "DELETE FROM hoopcheck_deletion_private.worker_state; DELETE FROM public.account_deletion_requests"
# Exercise the Test packet only in this disposable CI cluster. The identity
# substitution is confined to this fixture and the generated SQL rolls back.
node --test ops/account-deletion-dm-test-install/compose.test.mjs
psql_fixture -qAtc "INSERT INTO public.account_deletion_requests VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','pending',null,now()); INSERT INTO hoopcheck_deletion_private.worker_state VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','hoopcheck-deletion-v1-owner-approved',null,null,1)"
fixture_system_id=$(psql_fixture -qAtc 'SELECT system_identifier FROM pg_control_system()')
[[ "$fixture_system_id" =~ ^[0-9]+$ ]] || exit 1
node --input-type=module - "$fixture_system_id" > "$tmp/rollback-packet.sql" <<'NODE'
import {compose} from './ops/account-deletion-dm-test-install/compose.mjs';
const sql=compose(), marker="'7720368535670470033'";
if(sql.split(marker).length!==2) throw Error('Test identity boundary changed');
process.stdout.write(sql.replace(marker,"'"+process.argv[2]+"'"));
NODE
psql_fixture -q < "$tmp/rollback-packet.sql"
[[ "$(psql_fixture -qAtc "SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)'::regprocedure")" == 4725af30d08d827727eaa92aecaddd82 ]] || exit 1
[[ "$(psql_fixture -qAtc "SELECT count(*) FROM public.account_deletion_requests WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'")" == 1 ]] || exit 1
psql_fixture -qAtc "DELETE FROM hoopcheck_deletion_private.worker_state WHERE request_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; DELETE FROM public.account_deletion_requests WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'"

psql_fixture -q < "$migration"
psql_fixture -q <<'SQL'
INSERT INTO public.account_deletion_requests VALUES
 ('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','processing',null,now()),
 ('22222222-2222-4222-8222-222222222222','44444444-4444-4444-8444-444444444444','pending',null,now());
INSERT INTO hoopcheck_deletion_private.worker_state VALUES
 ('11111111-1111-4111-8111-111111111111','hoopcheck-deletion-v1-owner-approved','55555555-5555-4555-8555-555555555555',now()+interval '1 hour',13),
 ('22222222-2222-4222-8222-222222222222','hoopcheck-deletion-v1-owner-approved',null,null,1);
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111');
INSERT INTO hoopcheck_deletion_private.worker_receipts
 SELECT '11111111-1111-4111-8111-111111111111',n,CASE WHEN n=7 THEN 'approved_storage_and_provider_media_absent' ELSE 'fixture_'||n END FROM generate_series(1,12) n;
INSERT INTO hoopcheck_deletion_private.completion_delivery VALUES
 ('11111111-1111-4111-8111-111111111111',null,null,null,now(),now());
INSERT INTO hoopcheck_deletion_private.dm_media_cleanup_paths(request_id,owner_id,storage_path,purged_at,confirmed_at) VALUES
 ('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','synthetic/confirmed',now()-interval '1 minute',now()),
 ('22222222-2222-4222-8222-222222222222','44444444-4444-4444-8444-444444444444','synthetic/unrelated',now()-interval '1 minute',now());
SQL

for relation in storage.objects hoop_dm_private.message_attachments; do
  docker exec -d -e PGAPPNAME=hoopcheck_dm_fixture_writer "$FIXTURE_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$db" -q \
    -c "BEGIN; LOCK TABLE $relation IN ROW EXCLUSIVE MODE; SELECT pg_sleep(60); ROLLBACK;"
  ready=false
  for _ in $(seq 1 50); do
    if [[ "$(psql_fixture -qAtc "select count(*) from pg_stat_activity where datname=current_database() and application_name='hoopcheck_dm_fixture_writer' and wait_event='PgSleep'")" == 1 ]]; then ready=true; break; fi
    sleep 0.2
  done
  [[ "$ready" == true ]] || { echo 'Concurrent writer did not acquire its lock' >&2; exit 1; }
  psql_fixture -q <<'SQL'
SET ROLE service_role;
DO $$ BEGIN
  BEGIN
    PERFORM public.complete_account_deletion_worker('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','55555555-5555-4555-8555-555555555555');
    RAISE EXCEPTION 'Completion did not refuse the concurrent writer';
  EXCEPTION WHEN lock_not_available THEN NULL;
  END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_deletion_private.dm_media_cleanup_paths)<>2
 OR (SELECT count(*) FROM hoopcheck_deletion_private.minimized_completion_receipts)<>0
 OR NOT EXISTS(SELECT FROM public.account_deletion_requests WHERE id='11111111-1111-4111-8111-111111111111' AND status='processing')
 THEN RAISE EXCEPTION 'Contention changed completion state'; END IF;
END $$;
SQL
  psql_fixture -qAtc "select pg_terminate_backend(pid) from pg_stat_activity where datname=current_database() and application_name='hoopcheck_dm_fixture_writer'" >/dev/null
  for _ in $(seq 1 50); do
    [[ "$(psql_fixture -qAtc "select count(*) from pg_stat_activity where datname=current_database() and application_name='hoopcheck_dm_fixture_writer'")" == 0 ]] && break
    sleep 0.2
  done
  [[ "$(psql_fixture -qAtc "select count(*) from pg_stat_activity where datname=current_database() and application_name='hoopcheck_dm_fixture_writer'")" == 0 ]] || exit 1
done
psql_fixture -q <<'SQL'
SET ROLE service_role;
DO $$ BEGIN
 IF NOT public.complete_account_deletion_worker('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','55555555-5555-4555-8555-555555555555')
 THEN RAISE EXCEPTION 'Completion failed after writer release'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_deletion_private.minimized_completion_receipts)<>1
 OR (SELECT count(*) FROM hoopcheck_deletion_private.dm_media_cleanup_paths)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.dm_media_cleanup_paths WHERE storage_path='synthetic/unrelated')
 OR NOT EXISTS(SELECT FROM public.account_deletion_requests WHERE id='11111111-1111-4111-8111-111111111111' AND status='completed')
 THEN RAISE EXCEPTION 'Unexpected completion or unrelated ledger change'; END IF;
END $$;
SQL

