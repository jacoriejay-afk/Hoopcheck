#!/usr/bin/env bash
# Disposable synthetic PG17 only. No production connection or credentials.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
fixture=""
cleanup() {
  if [[ -n "$fixture" ]]; then docker rm -f "$fixture" >/dev/null 2>&1 || true; fi
  rm -rf "$work"
}
trap cleanup EXIT
fixture="$(docker run -d --network none -e POSTGRES_PASSWORD=fixture-only -e POSTGRES_DB=hoopcheck_quota_concurrency_fixture docker.io/library/postgres@sha256:00bac32e99d4924150fa2a55aa5ae7ef0cea493b04f9484af55219ca20152a57)"
psql_fixture() {
  docker exec -i -e PGPASSWORD=fixture-only "$fixture" psql -X -w -qAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d hoopcheck_quota_concurrency_fixture "$@"
}
for attempt in {1..45}; do
  if psql_fixture -c 'SELECT 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
[[ "$(psql_fixture -c "SELECT current_database() || ':' || current_setting('server_version_num')::int / 10000")" == 'hoopcheck_quota_concurrency_fixture:17' ]]
psql_fixture <<'SQL'
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
SQL
psql_fixture < "$root/supabase/candidates/hoopdata_provider_budget_review_only.sql"
psql_fixture -c "INSERT INTO public.hoopdata_quota_pools(pool,enabled,max_per_minute,max_per_day) VALUES ('api-sports-basketball',true,1,96)"
wait_event() {
  local app="$1" event="$2"
  for attempt in {1..40}; do
    if [[ "$(psql_fixture -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='$app' AND $event")" == 1 ]]; then return 0; fi
    sleep 0.15
  done
  echo 'Expected concurrent session state was not observed' >&2
  return 1
}
docker exec -e PGPASSWORD=fixture-only -e PGAPPNAME=hc-quota-first "$fixture" psql -X -w -qAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d hoopcheck_quota_concurrency_fixture -c "BEGIN; SET LOCAL ROLE service_role; SELECT public.hoopdata_reserve_request('api-sports-basketball'); SELECT pg_sleep(12); COMMIT;" > "$work/first" &
first=$!
wait_event hc-quota-first "wait_event='PgSleep'"
docker exec -e PGPASSWORD=fixture-only -e PGAPPNAME=hc-quota-second "$fixture" psql -X -w -qAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d hoopcheck_quota_concurrency_fixture -c "SET ROLE service_role; SELECT public.hoopdata_reserve_request('api-sports-basketball');" > "$work/second" &
second=$!
wait_event hc-quota-second "wait_event_type='Lock'"
wait "$first"
wait "$second"
[[ "$(grep -xc t "$work/first")" == 1 && "$(grep -xc f "$work/second")" == 1 ]]
[[ "$(psql_fixture -c 'SELECT count(*) FROM public.hoopdata_request_reservations')" == 1 ]]
# Advance only synthetic fixture time. A rolled-back reservation must not consume a slot.
psql_fixture -c "UPDATE public.hoopdata_request_reservations SET reserved_at=clock_timestamp()-interval '2 minutes'"
[[ "$(psql_fixture -c "BEGIN; SET LOCAL ROLE service_role; SELECT public.hoopdata_reserve_request('api-sports-basketball'); ROLLBACK;")" == t ]]
[[ "$(psql_fixture -c 'SELECT count(*) FROM public.hoopdata_request_reservations')" == 1 ]]
[[ "$(psql_fixture -c "SET ROLE service_role; SELECT public.hoopdata_reserve_request('api-sports-basketball');")" == t ]]
[[ "$(psql_fixture -c 'SELECT count(*) FROM public.hoopdata_request_reservations')" == 2 ]]
echo 'PASS: PG17 concurrent row lock, single reservation, rollback and subsequent reservation'
