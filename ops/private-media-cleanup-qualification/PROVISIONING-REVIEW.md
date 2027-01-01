# Private-media Test provisioning — independent review required

This is a source-only candidate. No installation, dispatch, qualification or
deployment follows from merging it. The repository SQL remains rollback-only.
The generated operator SQL is a separate artifact requiring independent approval.

## Admission

Use only the isolated project `oibsppyngtbfaitlxlvl`. The SQL also pins the
Test database system identifier. Verify the project and connection independently.
Obtain a fresh explicit Dot release to Data Export and verify exclusive ownership,
zero conflicting writers and open transactions, preserved unrelated sessions and
the $0 limit. Verify the protected environment
`hoopcheck-privacy-isolated` has required reviewers and no admin bypass.
Pin the reviewed main SHA, SQL and generator, exact generated SQL hashes,
synthetic owner, run UUID, fence and first-attempt GitHub run ID. Reuse the
existing protected credential without printing it. No production access is in scope.

## Required fixtures

Before preparing the permit, use separately reviewed synthetic-only account and
signed application/Storage provisioning. Create one fresh owner named
`hc-private-media-<run UUID>@example.test`. All four objects must belong to
that owner. In each of `hoop-dm-media` and `hoopchat-group-private`, create
one actual linked message attachment and one unreferenced upload. The DM
attachment must match its message sender, conversation, attachment ID and primary
path. The group attachment must be approved and match its message sender,
media ID, path, object ID, object version and recorded SHA-256. Verify the exact object ID and
version through the approved Storage interface. Do not write Storage catalog
rows directly. The DM peer must be a separately reviewed synthetic account named
`hc-private-media-peer-<run UUID>@example.test` with no owned media. The group
must be owned by the synthetic owner and contain only that owner and, if
needed, the matching synthetic peer. Never use a real account.

The Test schema previously lacked `hoopcheck_private_group.media.object_version`.
The installation now checks for this text column and refuses to proceed if it
is missing. A separately reviewed version-binding prerequisite is required
before installation; do not substitute an object ID or enable the group media
gate globally. The exact Storage version and checksum must be independently
verified during fixture provisioning.

The fixture creation and retirement procedure must be independently reviewed
before use. This candidate does not create accounts or upload files. If no
reviewed synthetic-only provisioning procedure exists, stop before dispatch.

## Materialize and verify the exact SQL

Run from the reviewed clean main checkout in the protected operator environment.
Use an existing independently verified Test libpq service. Do not put passwords
or service-role keys in commands, logs or these variables. The approved hash
variables below come from the independent review of the generated files.

```bash
set -euo pipefail
umask 077
: "${HC_MAIN_SHA:?}" "${HC_TEST_PGSERVICE:?}"
test "$(git rev-parse HEAD)" = "$HC_MAIN_SHA"
git diff --quiet
git diff --cached --quiet
work=$(mktemp -d)
generator=ops/private-media-cleanup-qualification/provider/prepare-operator-sql.mjs
for phase in install prepare ready recover; do
  node "$generator" "$phase" > "$work/$phase.sql"
done
sha256sum "$work"/{install,prepare,ready,recover}.sql
verify_sql() {
  printf '%s  %s\n' "$2" "$work/$1.sql" | sha256sum --check --status
}
verify_sql install "${HC_APPROVED_INSTALL_SHA256:?}"
verify_sql prepare "${HC_APPROVED_PREPARE_SHA256:?}"
verify_sql ready "${HC_APPROVED_READY_SHA256:?}"
verify_sql recover "${HC_APPROVED_RECOVER_SHA256:?}"
```

Review the exact generated SQL, fixture procedure, bindings and recovery plan
before any following command. Installation requires a fresh schema and leaves
the control RPC ungranted. A failed command stops the procedure.

```bash
PGSERVICE="$HC_TEST_PGSERVICE" psql -X --set=ON_ERROR_STOP=1 --file="$work/install.sql"
```

Verify installed function ownership, RLS, trigger definitions and denied RPC
execution. Provision the reviewed fixtures. Through the existing protected
workflow, obtain one pending-review first-attempt run ID on the pinned main SHA.
Do not approve the run yet. Never rerun or dispatch a second attempt. Bind the
non-secret values below to that run and synthetic account.

```bash
: "${HC_RUN_ID:?}" "${HC_FENCE:?}" "${HC_OWNER_ID:?}" "${HC_GITHUB_RUN:?}"
bindings=(--set="run_id=$HC_RUN_ID" --set="fence=$HC_FENCE"
          --set="revision=$HC_MAIN_SHA" --set="github_run=$HC_GITHUB_RUN")
PGSERVICE="$HC_TEST_PGSERVICE" psql -X --set=ON_ERROR_STOP=1 "${bindings[@]}" \
  --set="owner_id=$HC_OWNER_ID" --file="$work/prepare.sql"
```

The committed prepared permit freezes the synthetic owner, linked messages, DM conversation and group membership and ownership. Independently drain
pre-existing provider writers after that commit and verify the drain. Record
the real evidence SHA-256 in `HC_DRAIN_SHA256`. The next transaction checks the
exact bound permit and preflights all four fixtures using a savepoint. It rolls
back the preflight journal and grants execution only if the proof succeeds.

```bash
: "${HC_DRAIN_SHA256:?}"
PGSERVICE="$HC_TEST_PGSERVICE" psql -X --set=ON_ERROR_STOP=1 "${bindings[@]}" \
  --set="drain_sha256=$HC_DRAIN_SHA256" --file="$work/ready.sql"
```

The independent reviewer may now approve the single protected run. The runner
checks exact object identity/version and independent Storage and catalog absence.
No spending or unrelated qualification is authorized.

## Recovery and release

On failure, cancellation or uncertain closure, stop. Do not rerun, delete
objects manually or remove the fence. With the same independently verified Test
connection and exact run bindings, hold the permit and revoke the temporary
RPC grant using the reviewed recovery artifact.

```bash
PGSERVICE="$HC_TEST_PGSERVICE" psql -X --set=ON_ERROR_STOP=1 "${bindings[@]}" \
  --file="$work/recover.sql"
```

Recovery requires the exact installed control and permit and preserves the
journal and fence. If installation succeeded but no permit was created, do not
force recovery. Independently verify that execution is still revoked and no
permit exists. If any binding or proof differs, retain the hold for review.
Reconcile each journaled identity and version through approved Storage
interfaces. Retire synthetic fixtures only through the separately reviewed
procedure after absence and safety are established.

On success, verify the closed and retired permit, all four independent absence
receipts and revoked RPC execution. On either outcome verify workflow
disablement, restore temporary permissions, preserve the existing protected
credential and journal, and confirm no conflicting writers or open transactions.
Explicitly release Test to Dot when safe. Remove the local generated artifacts
with `rm -f -- "$work"/{install,prepare,ready,recover}.sql; rmdir -- "$work"`
after evidence has been retained.

V5/V9 stay live. Only a successful qualification and the existing authorized
$0 web-only release path permit V10 web rollout. Backend V10 activation, native
builds, OTA and app submission remain held.
