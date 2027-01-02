# Protected four-object Test fixture

This is a source-only candidate. A merge does not install SQL, create users,
dispatch a workflow, qualify media, or change production. V5/V9 remain live.
Keep global DM and private-group media off. No spending or new credentials.

## Scope and review

The installation signs one immutable binding, its expiry, and exactly four
derived paths. Each private bucket has one linked attachment and one orphan.
The existing #2071 cleanup workflow independently verifies storage identity,
version, deletion intent and absence. The fixture transport also independently
lists and reads each uploaded version and verifies the pinned image digest.

The coordinator uses the existing protected Test service-role credential in
the isolated GitHub environment. Its user client receives a genuine AAL2
session for the synthetic owner. The SQL checks the signed user and exact
paths. The credential remains server-side. No password, MFA secret, access
token, signing key or provider credential is logged or persisted by the
coordinator. The private database journal retains synthetic identifiers and
profile snapshots for guarded recovery.

Review the exact merged revision and generated SQL hashes before any use.
The #2073 version binding and dormant #2071 installation must be separately
reviewed and installed first. Verify the protected environment has required
reviewers without bypass, the Test cluster identity, exclusive ownership,
zero conflicting writers and open transactions, and preservation of unrelated
sessions. Obtain a fresh explicit Dot release to Data Export and separate
approval for installation, provisioning, and the single #2071 run. If any
condition is missing, hold. Do not change production or global media switches.

## Offline materialization

The following commands are for a separately approved protected operator
session after review. They have not been executed against Test. Use a clean
checkout of the exact reviewed main revision. The private request contains
exactly `run`, `fence`, `revision`, and `githubRun`. Run and fence are
distinct fresh UUIDs. The revision is the reviewed main SHA. The GitHub run
is the first-attempt #2071 workflow run ID, obtained while it awaits protected
approval. Keep request files outside the checkout.

~~~bash
set -euo pipefail
umask 077
: "${HC_MAIN_SHA:?}" "${HC_REQUEST_FILE:?}" "${HC_TEST_PGSERVICE:?}"
test "$(git rev-parse HEAD)" = "$HC_MAIN_SHA"
test -z "$(git status --porcelain)"
test "$(jq -r .revision "$HC_REQUEST_FILE")" = "$HC_MAIN_SHA"
fixture=ops/private-media-cleanup-qualification/signed-fixture
work=$(mktemp -d)
node "$fixture/materialize.mjs" install > "$work/install.sql"
node "$fixture/materialize.mjs" reserve "$HC_REQUEST_FILE" > "$work/reserve.sql"
node "$fixture/materialize.mjs" uninstall "$HC_REQUEST_FILE" > "$work/uninstall.sql"
sha256sum "$work"/{install,reserve,uninstall}.sql
printf '%s  %s\n' "${HC_APPROVED_INSTALL_SHA256:?}" "$work/install.sql" | sha256sum --check --status
printf '%s  %s\n' "${HC_APPROVED_RESERVE_SHA256:?}" "$work/reserve.sql" | sha256sum --check --status
printf '%s  %s\n' "${HC_APPROVED_UNINSTALL_SHA256:?}" "$work/uninstall.sql" | sha256sum --check --status
~~~

Independently verify the libpq service points to the isolated Test cluster.
The generated installation and operator SQL also check the cluster identifier
and PostgreSQL operator role. An authorized Supabase SQL operator may apply
the same reviewed SQL through the existing protected connection.

## Protected installation and qualification

1. Under separate authorization, dispatch the existing private-media
   qualification workflow on the reviewed main revision with scope
   `synthetic-test-only`, the exact run ID and fence. Leave its environment
   approval pending. Record its first-attempt GitHub run ID in the request.
2. Dispatch the fixture coordinator on that same revision with scope
   `synthetic-four`, mode `provision`, the exact run and fence, and that
   qualification run ID. Leave its environment approval pending. Record
   the coordinator's first-attempt run ID. Do not approve a rerun.

After obtaining both pending run IDs, complete the private request and repeat
offline materialization with its final values. Only after the prerequisites
and explicit approval, install the reviewed fixture SQL and reserve the exact request.

~~~bash
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 --file="$work/install.sql"
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 --file="$work/reserve.sql"
~~~

3. After installation and reservation, independently check both run IDs, revision and the pending
   protected approvals, bind the coordinator using the reviewed SQL below.
   Verify its hash before applying it. Approve only the bound coordinator
   through the existing protected reviewer gate.

~~~bash
: "${HC_COORDINATOR_RUN:?}" "${HC_APPROVED_BIND_SHA256:?}"
node "$fixture/materialize.mjs" bind-provision "$HC_REQUEST_FILE" "$HC_COORDINATOR_RUN" > "$work/bind.sql"
printf '%s  %s\n' "$HC_APPROVED_BIND_SHA256" "$work/bind.sql" | sha256sum --check --status
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 --file="$work/bind.sql"
~~~

The coordinator creates only the two exact marked synthetic accounts,
explicitly creates their profiles, enrolls and verifies genuine TOTP for the
owner, and seals the four exact objects. It does not dispatch #2071. The
protected operator reads the exact owner ID from the private journal after
sealing. The coordinator waits up to eight minutes for the separately
approved cleanup. Do not print credentials or the signature.

Use the existing #2071 materializer to prepare its dormant permit and verify
the independently observed post-freeze writer drain. The operator must verify
the exact run, fence, revision, first-attempt GitHub ID and owner ID. The
commands below require separately approved hashes and drain evidence.

~~~bash
provider=ops/private-media-cleanup-qualification/provider
for phase in install prepare ready recover; do
  node "$provider/prepare-operator-sql.mjs" "$phase" > "$work/qual-$phase.sql"
done
sha256sum "$work"/qual-{install,prepare,ready,recover}.sql
: "${HC_RUN_ID:?}" "${HC_FENCE:?}" "${HC_OWNER_ID:?}" "${HC_QUAL_GITHUB_RUN:?}"
bindings=(-v "run_id=$HC_RUN_ID" -v "fence=$HC_FENCE" -v "revision=$HC_MAIN_SHA" -v "github_run=$HC_QUAL_GITHUB_RUN")
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 "${bindings[@]}" -v "owner_id=$HC_OWNER_ID" --file="$work/qual-prepare.sql"
: "${HC_DRAIN_SHA256:?}"
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 "${bindings[@]}" -v "drain_sha256=$HC_DRAIN_SHA256" --file="$work/qual-ready.sql"
~~~

Install #2071 only if its reviewed dormant package is not already installed.
Compare each generated #2071 file against its approved hash before execution.
The ready step performs a rolled-back fixture preflight and grants execution
only for the exact protected run. Approve that one pending #2071 run only
after the post-freeze drain and fixture preflight pass. The existing workflow
closes its grant and disables itself. The coordinator verifies the four
independent cleanup receipts, rolls back the synthetic graph and retires the
exact Auth accounts. It revokes its own temporary execution grant and erases
the signing key on successful retirement.

## Recovery and release

The coordinator attempts rollback on ordinary failure. An interrupted job,
ambiguous Auth response, unexpected reference, or open #2071 permit may leave a
held journal. Never retry qualification. Preserve the journal. Independently
verify the old workflow has stopped and writers and transactions have drained.
If #2071 is held, use its reviewed recovery SQL for the exact binding and
independently reconcile storage before retiring its permit. Do not force
deletion or bypass a reviewer.

Under a fresh protected recovery approval, dispatch the coordinator with
mode `recovery` and the same request. Bind its new first-attempt run ID only
after the previous run is stopped. Recovery cannot upload or run qualification.

~~~bash
: "${HC_RECOVERY_RUN:?}" "${HC_APPROVED_RECOVERY_BIND_SHA256:?}"
node "$fixture/materialize.mjs" bind-recovery "$HC_REQUEST_FILE" "$HC_RECOVERY_RUN" > "$work/recovery-bind.sql"
printf '%s  %s\n' "$HC_APPROVED_RECOVERY_BIND_SHA256" "$work/recovery-bind.sql" | sha256sum --check --status
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 --file="$work/recovery-bind.sql"
~~~

After independent verification of retirement, exact storage absence, restored
grants, disabled workflows, and zero conflicting writers and transactions,
apply the approved uninstall file.

~~~bash
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 --file="$work/uninstall.sql"
~~~

Uninstall refuses drift, restores the original storage policies, removes
temporary public functions and triggers, and retains the private audit
journal. Verify the original policies and disabled media gates, remove any
temporary operator permissions, and explicitly release Test to Dot. Hold on
any mismatch. No production activation, web deployment, native build, OTA,
App Store submission or spending is authorized by this procedure.
