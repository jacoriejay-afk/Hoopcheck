# Notification privacy worker hooks — review only

The previous notification source integration (#1888) supplied the producers,
retirement helper and minimal owner export projection, but did not wire the
helper into the existing privacy workers. This continuation does so, without
changing the worker entrypoints, permissions, existing retention policy, or
provider/group switches.

- Step 8: invoke fenced retirement before writing the existing private receipt;
  null fails closed. Record only six count categories in that receipt (not a
  separate retention table). Historical receipts retain NULL, not synthetic
  evidence. The original owner-notification count is captured before source
  retirement, since source-trigger removal can overlap the direct-delete count.
  Category counts overlap; do not sum them as a unique row count.
- The restricted-rows absence and Step 10 verification require notification
  activity absence. The exact isolated Step 10 variant includes additional
  comment erasure receipt and both authored-comment absence checks; those are
  retained, not overwritten with production's narrower definition.
- The existing V5 and V9 snapshot queries add the already-reviewed minimal
  owner projection. Older scope versions retain their original sections.
  Existing export record ordering and limits remain in the original worker.
- All new receipt fields are private aggregate counts, with the existing
  receipt lifecycle. No raw bodies, tokens, peer IDs, claims or session IDs.

Fresh live catalog evidence: production matches the prior five D5/V5/V9
fingerprints. Isolated restricted-row functions match; Step 10 is the
comment-aware variant (a9be3c0bccad82768aa76e00b3f03cc4), while work_one is
the older 85bfd192b00f649ab02b9d24479fa869 and work_one_comment_v9 is absent.
The latter two intentionally remain hard blockers. Reconcile the existing
account export V2–V5 and V9 review candidates and their exact dependencies
with the privacy owner before using this bundle. Do not copy production
definitions over incomplete Test dependencies, relax the guard or turn on V9.

Review locally (no network, database or provider calls):
```sh
node --test scripts/notification-worker-hooks-review.test.mjs
node scripts/compose-notification-worker-hooks-review.mjs --check
```

The composer pins all reviewed source bytes, changes only the DM2 source retirement and bridge Step 10
preflights to admit the two exact verified implementations, and emits a single
ROLLBACK transaction. The existing isolated deletion run is completed but
exclusive Test handoff is separate. Source tests are structural, not live
PostgreSQL execution. Before installation: actual disposable PG17 review
of the combined hooks including receipt atomicity, existing receipt retry,
scope/ACL drift and export owner isolation; reconcile Test export dependencies;
perform isolated installation and signed delivery under the existing approved
scope. No activation, OTA, build, provider calls or production deployment
are authorized by this source artifact.

## Follow dormant origin reconciliation (review only)

The already-reviewed default-dark Follow content pack is installed in production;
its two Feed author predicates retain the legacy checks and conjunctively add
`private.hoopcheck_content_owner_allowed`. The original notification composer
pinned only the earlier legacy pair and would correctly refuse the installed
wrapped definitions. The reviewed composer now admits only the coherent legacy
pair in an absent Follow registry, or the exact wrapped pair with matching
owner/ACL/security/search_path, matching owner and latch helper fingerprints,
and a locked, empty, never-enabled registry. A mixed or changed origin refuses.
No existing helper is changed, no feature is enabled, and the raw pinned
notification candidates remain unchanged. This guard is tested against exact
source bodies in disposable SQL only; neither current Test nor production
installation nor actual delivery is proven or authorized by it.
