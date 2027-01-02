# Test group version binding

Source-only operator candidate for the missing group object-version column.
It uses the existing integrity SQL and leaves the global group-media switch off.
It does not create synthetic users, upload files, qualify a route, or activate V10.

## Independent review

Review the exact main revision, generated SQL hashes, project binding and
restoration procedure before any Test installation. Verify the Test connection
independently, fresh Dot ownership, no conflicting writers or open transactions,
preserved unrelated sessions and the $0 limit. The group media table and its
Storage bucket must be empty and the switch must be off. The installer pins the
five existing routine definitions and ACLs observed in Test. Any drift stops it.

The separately reviewed signed synthetic fixture procedure is still required.
The older private-group HTTP qualification is outside this scope. Do not run it,
enable the global switch, write Storage catalog rows, or use a service-role upload
to claim synthetic ownership.

## Materialize

From the reviewed clean checkout, use an independently verified Test libpq
service. Supply the approved hashes and exact run UUID and revision from review.
The generator only writes local SQL. Keep the files private.

~~~bash
set -euo pipefail
umask 077
: "${HC_MAIN_SHA:?}" "${HC_TEST_PGSERVICE:?}" "${HC_RUN_ID:?}"
test "$(git rev-parse HEAD)" = "$HC_MAIN_SHA"
git diff --quiet
git diff --cached --quiet
work=$(mktemp -d)
generator=ops/private-media-cleanup-qualification/fixture-version/prepare.mjs
node "$generator" install > "$work/install.sql"
node "$generator" restore > "$work/restore.sql"
printf '%s  %s\n' "${HC_APPROVED_INSTALL_SHA256:?}" "$work/install.sql" | sha256sum --check --status
printf '%s  %s\n' "${HC_APPROVED_RESTORE_SHA256:?}" "$work/restore.sql" | sha256sum --check --status
~~~

Only after independent approval and the exclusive handoff, install through the
verified operator connection.

~~~bash
PGSERVICE="$HC_TEST_PGSERVICE" psql -X --set=ON_ERROR_STOP=1 \
  --set="run_id=$HC_RUN_ID" --set="revision=$HC_MAIN_SHA" --file="$work/install.sql"
~~~

Verify the version column, exact installed routines and the disabled switch.
Continue only with the separately approved signed fixture and cleanup procedure.
The installation journal records the preimages in a private schema.

## Restore

After the reviewed fixture retirement, with group media and bucket empty, no
open cleanup permit and the cleanup RPC grant revoked, restore using the same
binding. The script refuses changed routines or a changed switch. On failure,
preserve the journal and hold for review. Do not drop the schema or force a
restore.

~~~bash
PGSERVICE="$HC_TEST_PGSERVICE" psql -X --set=ON_ERROR_STOP=1 \
  --set="run_id=$HC_RUN_ID" --set="revision=$HC_MAIN_SHA" --file="$work/restore.sql"
~~~

Verify the original routine definitions and permissions, absent version column,
disabled switch and removed journal. Remove local SQL after retaining approved
evidence. No production deployment or spending is authorized.

