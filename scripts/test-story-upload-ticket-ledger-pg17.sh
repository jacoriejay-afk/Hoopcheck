#!/usr/bin/env bash
set -euo pipefail
: "${FIXTURE_CONTAINER:?existing disposable PG17 service required}"
db=hoopcheck_story_ticket_fixture
base=/tmp/story_ticket_fixture
docker exec "$FIXTURE_CONTAINER" createdb -U postgres "$db"
[[ "$(docker exec "$FIXTURE_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$db" -c 'SELECT current_database()')" == "$db" ]]
version="$(docker exec "$FIXTURE_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$db" -c 'SHOW server_version_num')"
[[ "${version:0:2}" == 17 ]]
docker exec "$FIXTURE_CONTAINER" mkdir -p "$base"
docker cp supabase/candidates/tests/story_upload_ticket_ledger_model.sql "$FIXTURE_CONTAINER:$base/model.sql"
docker cp supabase/candidates/appstore_deletion_worker_state.sql "$FIXTURE_CONTAINER:$base/worker.sql"
docker cp supabase/migrations/20261222120000_hoop_story_video_jobs.sql "$FIXTURE_CONTAINER:$base/jobs.sql"
# Extract the exact existing freeze functions only, not unrelated policy/hook installation.
freeze=$(mktemp)
candidate=$(mktemp)
one=$(mktemp)
two=$(mktemp)
trap 'rm -f "$freeze" "$candidate" "$one" "$two"' EXIT
sed -n '/^CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.freeze_approved_account(/,/^-- Narrow proof for the next worker step/p' supabase/candidates/appstore_deletion_account_freeze.sql > "$freeze"
sed '$s/^ROLLBACK;$/COMMIT;/' supabase/candidates/hoop_story_upload_ticket_ledger_review_only.sql > "$candidate"
docker cp "$freeze" "$FIXTURE_CONTAINER:$base/freeze.sql"
docker cp "$candidate" "$FIXTURE_CONTAINER:$base/candidate.sql"
docker exec "$FIXTURE_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "SET hoopcheck_fixture.story_ticket='disposable_pg17'" -f "$base/model.sql"
for file in worker freeze jobs candidate; do
 docker exec "$FIXTURE_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$db" -f "$base/$file.sql"
done
psqlq() { docker exec "$FIXTURE_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "$1"; }
owner=11111111-1111-4111-8111-111111111111
session=22222222-2222-4222-8222-222222222222
j1=33333333-3333-4333-8333-333333333333
j2=44444444-4444-4444-8444-444444444444
req=55555555-5555-4555-8555-555555555555
fence=66666666-6666-4666-8666-666666666666
role="SET ROLE service_role; SET request.jwt.claim.role='service_role'; SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl'; SET request.jwt.claim.iss='supabase';"
psqlq "INSERT INTO auth.users VALUES('$owner','authenticated',now(),false,NULL);INSERT INTO auth.sessions VALUES('$session','$owner',NULL);UPDATE hoopcheck_story_inspection.upload_ticket_epoch SET enabled=true,epoch='77777777-7777-4777-8777-777777777777',project_ref='oibsppyngtbfaitlxlvl',activated_at=clock_timestamp();INSERT INTO public.account_deletion_requests VALUES('$req','$owner','processing',now()-interval '1 day',now(),NULL);INSERT INTO hoopcheck_deletion_private.worker_state(request_id,policy_version,fence,lease_until,next_step,retry_after) VALUES('$req','hoopcheck-deletion-v1-owner-approved','$fence',now()+interval '5 minutes',3,now()-interval '1 hour');UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true,policy_version='hoopcheck-deletion-v1-owner-approved';INSERT INTO hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt) VALUES('$req',1,'approved_full_deletion_scope'),('$req',2,'completion_contact_captured');"
[[ "$(psqlq "$role SELECT public.prepare_story_upload_ticket_job('$owner','$session','$j1','video/mp4',100,1000);")" == tracked ]]
[[ "$(psqlq "$role SELECT public.prepare_story_upload_ticket_job('$owner','$session','$j2','video/mp4',100,1000);")" == tracked ]]
# Synchronize via actual PostgreSQL wait state, not a guessed start delay.
wait_sleep() { local app="$1"; for _ in {1..30}; do
  [[ "$(psqlq "SELECT count(*) FROM pg_stat_activity WHERE application_name='$app' AND wait_event='PgSleep';")" == 1 ]] && return 0
  sleep 0.1
 done; return 1; }
run_held() { local app="$1" command="$2" out="$3"; docker exec -e PGAPPNAME="$app" "$FIXTURE_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "$role BEGIN; $command; SELECT pg_sleep(10); COMMIT;" >"$out"; }
run_held story_ticket_reservation "SELECT public.reserve_story_upload_ticket_attempt('$owner','$session','$j1')" "$one" &
p=$!
wait_sleep story_ticket_reservation || { wait "$p" || true; exit 1; }
[[ "$(psqlq "$role SELECT coalesce(public.reserve_story_upload_ticket_attempt('$owner','$session','$j1')::text,'held');")" == held ]]
wait "$p"
[[ "$(psqlq "SELECT count(*) FROM hoopcheck_story_inspection.upload_ticket_attempts WHERE job_id='$j1' AND state='reserved';")" == 1 ]]
[[ "$(psqlq "$role SELECT coalesce(public.reserve_story_upload_ticket_attempt('$owner','$session','$j1')::text,'held');")" == held ]]
# Freeze and mint reservation share the exact 17001 owner lock. A concurrent
# attempt must fail before the uncommitted freeze row is visible; after commit it also fails.
run_held story_ticket_freeze "SELECT public.freeze_approved_deletion_account('$req','$owner','$fence')" "$two" &
p=$!
wait_sleep story_ticket_freeze || { wait "$p" || true; exit 1; }
[[ "$(psqlq "$role SELECT coalesce(public.reserve_story_upload_ticket_attempt('$owner','$session','$j2')::text,'held');")" == held ]]
wait "$p"
grep -qx t "$two"
[[ "$(psqlq "$role SELECT coalesce(public.reserve_story_upload_ticket_attempt('$owner','$session','$j2')::text,'held');")" == held ]]
[[ "$(psqlq "SELECT count(*) FROM hoopcheck_story_inspection.upload_ticket_attempts WHERE job_id='$j2';")" == 0 ]]
echo "Story ticket reservation and D5 freeze concurrency: PASS (disposable PG17)"
