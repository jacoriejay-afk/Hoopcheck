# Private media cleanup qualification

This package prepares one isolated, synthetic-only qualification for DM and
private-group Storage cleanup. It does not activate V10, modify production,
qualify private-group messaging again, or grant access by itself.

## Included

- A pinned, separate Supabase SDK and exact-version Storage adapter. The app's
  dependency tree is unchanged.
- A rollback-only SQL candidate with a single-use permit, synthetic-owner
  inventory including orphan objects, write guards and a durable journal.
- A protected manual workflow that defaults to hold, rejects reruns, closes its
  temporary RPC grant and disables itself after an authorized dispatch.
- Offline SDK request tests and disposable PostgreSQL tests. Run
  `npm ci --ignore-scripts --prefix ops/private-media-cleanup-qualification/provider`
  from the repository root, then run
  `node --test ops/private-media-cleanup-qualification/runner.test.mjs ops/private-media-cleanup-qualification/provider/operator.test.mjs ops/private-media-cleanup-qualification/provider/*.test.mjs`.

The operator procedure and remaining fixture-creation hold are documented in
[PROVISIONING-REVIEW.md](./PROVISIONING-REVIEW.md). The required inventory is
exactly one linked attachment and one orphan in each bucket, all owned by the
same synthetic account.

## Protected setup and release

No hosted installation or run is performed by merging this source. The SQL ends
in ROLLBACK and must remain rollback-only in the repository. Installation needs
a separately reviewed, project-bound Test operator procedure. The SQL refuses any cluster other than the pinned Test cluster. Verify the
exact Test project, current explicit Dot handoff, zero conflicting writers and open
transactions, preserved unrelated sessions, and the $0 scope before installation.

The protected operator must provision a fresh synthetic account with email
`hc-private-media-<run UUID>@example.test`, seed only that account's DM and
group media and orphan fixtures, and bind the permit to the exact main revision,
GitHub run ID, fence and expiry. The workflow reuses the existing `hoopcheck-privacy-isolated` environment and its
`ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY` secret. Required reviewers must be
verified before any credential is used. Supply the run UUID and non-secret
fence UUID as dispatch inputs. The
operator records exclusive ownership in the permit only after verifying the
handoff. Creating the prepared permit freezes catalog and attachment writes.
After that transaction commits, the protected operator must independently
confirm that pre-existing provider writers have drained and record the evidence
hash while moving the permit to ready. The SQL enforces this ordering. No
credentials or permit are included here.

The workflow checks the environment's required reviewers, the Test project
binding and the pinned permit. It never creates a permit or enables bucket
versioning. The catalog guards serialize against permit changes and allow only
the exact journaled version to be deleted. Storage must independently confirm
one current version and the absence of every version. Multiple versions,
missing metadata, foreign references or an unsupported API hold the run.
No path-only deletion is used. The journal retains exact paths privately.

The close step revokes the temporary RPC grant in the same transaction as
retirement. On uncertainty it retains the write fence and journal and reports a
hold. If closure cannot be reached, the protected operator must independently
verify the grant, revoke it if needed, reconcile exact journal entries against
Storage, and preserve the fence until reconciliation. Cancellation can prevent
cleanup steps from running. The operator must verify workflow disablement,
remove any temporary setup credentials without changing the existing protected
secret, and confirm fixture cleanup and the
exclusive handoff before releasing Test. Never rerun the workflow or touch
historical deletion requests to recover a partial run.

## Limits

The PostgreSQL tests use a local fixture schema and the SDK tests use simulated
HTTP. They do not prove hosted Storage behavior, physical object removal, or
that the deployed Storage service invokes the catalog triggers in the expected
order. The protected qualification must establish those properties in Test.
The candidate does not remove application message rows or real accounts.
Synthetic fixture retirement and any web-only V10 rollout remain subject to
their existing reviewed procedures and evidence.
