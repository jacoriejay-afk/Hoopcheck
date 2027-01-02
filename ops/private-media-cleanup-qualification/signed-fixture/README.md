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
profile snapshots for guarded recovery. The requested coordinator mode is
checked against its operator-bound mode on every call. Retirement snapshots
session, factor and refresh-token IDs, fences token writers, removes only
exact orphan tokens for the synthetic accounts, and independently reads back
refresh-token and MFA descendants before completing.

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
If #2071 is held, it cannot qualify again. The reviewed abort path is a
separate recovery operation. It cannot create a PASS or change qualification
receipts to verified. First stop the original protected workflows, revoke the
#2071 grant through the exact recovery SQL, and independently verify writer
drain. Bind a fresh recovery coordinator as described below, leaving its
protected approval pending. Then authorize the abort for that exact
coordinator with the independently reviewed drain evidence hash.

~~~bash
node "$provider/prepare-operator-sql.mjs" recover > "$work/qual-recover.sql"
node "$provider/prepare-operator-sql.mjs" abort > "$work/qual-abort.sql"
sha256sum "$work"/qual-{recover,abort}.sql
# Compare both hashes against independent approvals before executing.
printf '%s %s\n' "${HC_APPROVED_QUAL_RECOVER_SHA256:?}" "$work/qual-recover.sql" | sha256sum --check --status
printf '%s %s\n' "${HC_APPROVED_QUAL_ABORT_SHA256:?}" "$work/qual-abort.sql" | sha256sum --check --status
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 "${bindings[@]}" --file="$work/qual-recover.sql"
~~~

After binding the fresh recovery run, verify its protected approval is still
pending, the previous run has stopped, and all conflicting writers and open
transactions have drained. Use the approved evidence for this exact run.
The abort window is ten minutes. Approve only the bound recovery workflow
after the abort transaction succeeds.

~~~bash
: "${HC_RECOVERY_RUN:?}" "${HC_ABORT_DRAIN_SHA256:?}"
PGSERVICE="$HC_TEST_PGSERVICE" psql -X -v ON_ERROR_STOP=1 "${bindings[@]}" \
  -v "coordinator_run=$HC_RECOVERY_RUN" -v "abort_drain_sha256=$HC_ABORT_DRAIN_SHA256" \
  --file="$work/qual-abort.sql"
~~~

The coordinator removes only journaled exact versions, checks independent
Storage absence and records the fixture receipts. The abort closes only after
those receipts and catalog absence agree. It then retires the fixture and
synthetic accounts. The terminal state is aborted and cannot qualify. If the
window expires, stop and obtain a fresh reviewed recovery binding and drain
proof. Never force deletion or bypass a reviewer.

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

## Retired journal preservation and reinstallation

The fresh installer deliberately refuses occupied schema names. The separate
`archive-retired-review-only.sql` is a one-use, Test-cluster-bound procedure
for the observed retired installation. It requires the **historical** run,
fence, revision and GitHub run binding, an exact catalog fingerprint, retired
accounts and permits, empty synthetic storage and Auth descendants, restored
policies, and disabled media. It takes the existing writer lock and bounded
DDL locks. It moves both private schemas without deleting journal rows,
moves the retired public cleanup function into the private archive, removes
only the eight fingerprinted external cleanup hooks, and makes the archived
tables read-only. Row-set hashes are checked before commit. Any mismatch
rolls back the transaction. The archive is not qualification evidence.

After independent review and fresh exclusive Test authorization, materialize
the archive with the historical four-field request using
`node signed-fixture/materialize.mjs archive "$HC_HISTORICAL_REQUEST_FILE"`.
Review and independently approve the generated hash before execution. Never
substitute the new run binding. Separately install the reviewed #2073
prerequisite, then the fresh fixture and #2071 through their existing protected
procedures. Verify archive row hashes, revoked grants, disabled gates, and
absence of active permits before any provisioning. If a step fails, preserve
the archive and hold for reviewed recovery. Never rename it over a live
installation or use CASCADE. No workflow is dispatched by materialization.

## Storage writer context

The [v1.112.1 Storage uploader](https://github.com/supabase/storage/blob/v1.112.1/src/storage/uploader.ts)
rechecks caller policy before its elevated write. The fixture does not assume
that the elevated role is PostgreSQL, Storage admin, or service_role.
A separate authenticated-only RPC issues a per-slot MAC after verifying the
bound AAL2 caller and live TOTP session. Its purpose, run, fence, owner,
session, revision, expiry, bucket and exact path are signed. The client passes
it as Storage user metadata. Both the immediate fence and final capture
require the exact MAC and a still-live synthetic session. The locked slot
allows one durable use. A rolled-back probe does not consume it.

The MAC is an ephemeral, exact-path capability, never a provider credential.
It is not logged by the runner. Storage retains the consumed MAC in the
synthetic object's metadata until cleanup. Never include it in review evidence.
The offline tests model the elevated service role without caller claims.
Before protected use, independently verify the deployed Storage version and
its metadata propagation and caller-policy recheck. Hold if those conditions
cannot be established. Do not loosen the guard or infer qualification from
upstream source or CI alone.
