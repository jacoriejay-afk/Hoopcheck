# Protected private-media provisioning

This is a source-only procedure for review. It does not install anything,
approve a GitHub deployment or certify hosted Storage behavior. Obtain
independent security review of this revision before use. The SQL candidate
remains rollback-only in Git. The operator builds a separate installation
in memory, with the RPC grant withheld until the ready transaction.

## Admission

Use the existing protected Test operator connection through libpq
`PGSERVICE`. Do not put a connection string or credential in a file or command.
The operator must have the reviewed main checkout and authenticated `gh`.
Verify the environment `hoopcheck-privacy-isolated` has required reviewers,
admin bypass off and main-only deployment. Verify fresh explicit Dot ownership,
no conflicting permits, writers or open transactions, and preserve unrelated
sessions. The database guard pins the Test cluster and requires `postgres`.

All four objects must belong to the same fresh
`hc-private-media-<run UUID>@example.test` account. The DM requires a second
synthetic peer `hc-private-media-peer-<run UUID>@example.test`. No real
accounts or groups may be used. Create a real linked attachment and one
unreferenced upload in each bucket through approved Auth and Storage paths.
The group link must be approved and match the exact object ID and digest.
The operator checks the relationships and current object identities.

**Fixture creation remains held until an approved signed upload path is
available.** Test's private-group media switch was observed off. Do not
enable it globally, write Storage catalog rows directly, or invent an owner
for a service-key upload. A protected fixture-creation and retirement method
that preserves the existing gate needs independent review. Do not dispatch
while this prerequisite is unresolved.

## One protected run

After fixture creation and review, generate fresh run and fence UUIDs, and
record the actual synthetic owner ID and reviewed main SHA. Dispatch once
with scope `synthetic-test-only`, the run UUID and fence. Leave the protected
job awaiting reviewer approval. Identify its exact GitHub run ID and verify
the pending environment. Do not approve it yet.

Create a private binding JSON file with these fields using the actual values
`project` (the Test ref), `runId`, `fence`, `ownerId`, `revision` (40 hex
characters) and `githubRun` (a string). The file contains no credentials.
Use the same binding for every command below. The command checks the checkout
SHA and the database cluster. Install, prepare and ready also verify the
pending GitHub run and current main SHA.

~~~sh
node ops/private-media-cleanup-qualification/operator.mjs install "$BINDING" --execute --confirm-test-owned
node ops/private-media-cleanup-qualification/operator.mjs prepare "$BINDING" --execute --confirm-test-owned
~~~

The prepared transaction freezes the synthetic context. After it commits,
independently establish that pre-existing provider writers have drained.
Record a private evidence JSON file with the same binding fields, `verifiedAt`
in UTC, `providerWritersDrained: true` and a nonempty `reference` to the
actual protected evidence. The file must be fresh and post-freeze. The script
hashes the file and records the hash. Its assertion does not itself prove a
provider drain.

~~~sh
node ops/private-media-cleanup-qualification/operator.mjs ready "$BINDING" --execute --confirm-test-owned --confirm-provider-drain --evidence "$DRAIN_EVIDENCE"
node ops/private-media-cleanup-qualification/operator.mjs inspect "$BINDING"
~~~

Only the designated independent reviewer may approve the one pending run
after the exact binding, drain and four fixtures are confirmed. The workflow
uses the existing protected credential, removes exact versions, independently
checks absence, revokes the grant and disables itself. No retry, provider
spend or repeat V10 export qualification is authorized.

## Containment and recovery

If a run fails, is cancelled or is uncertain, keep Test held. Revoke the RPC
grant and retain the fence and journal with the exact binding.

~~~sh
node ops/private-media-cleanup-qualification/operator.mjs hold "$BINDING" --execute --confirm-test-owned
node ops/private-media-cleanup-qualification/operator.mjs inspect "$BINDING"
~~~

The hold command does not delete Storage objects. Reconcile each journal
entry against independent provider version listings. Any remaining object
requires the separately approved exact-version recovery procedure. Never
use path-only deletion or rerun qualification. Once all four exact versions
and all other synthetic versions are independently confirmed absent, record
fresh private evidence with the binding fields, `verifiedAt`,
`providerWritersDrained: true` and an `objects` array containing the four
exact `bucket`, `path`, `id`, `version` and `independent_absent: true`
receipts. Never construct evidence from SQL absence alone.

~~~sh
node ops/private-media-cleanup-qualification/operator.mjs recover "$BINDING" --execute --confirm-test-owned --confirm-provider-absence --evidence "$ABSENCE_EVIDENCE"
node ops/private-media-cleanup-qualification/operator.mjs uninstall "$BINDING" --execute --confirm-test-owned
~~~

For a successful normal run, inspect and uninstall after retirement and grant
closure. If installation committed but no permit was ever created, use
`uninstall-empty` with the same flags. Uninstall removes the exact temporary
triggers and public RPC and preserves the private journal. It refuses an open
permit or active grant. If evidence is missing, keep the fence and seek
protected operator reconciliation.

Verify workflow disablement and retire only the reviewed synthetic fixtures
and accounts through the approved procedure. Preserve the journal and existing
environment secret. Verify no conflicting writers or open transactions and
explicitly release Test to Dot. V10 web activation remains conditional on
successful qualification and the existing authorized web-only release path.
Keep V5/V9 live until then. Backend V10, OTA, new builds and submission remain
held.

