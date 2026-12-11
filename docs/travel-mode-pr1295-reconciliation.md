# Travel Mode — PR #1295 reconciliation against the Phase 19 candidate (AT-6)

Date: Dec 10, 2026 (completion phase). Status: **reconciled in writing;
PR #1295 stays open on HOLD. It is not superseded by PR #1335 and is
not closed.**

## What #1295 carries

PR #1295 (`qa/build19-travel-schema-reconciliation` @ 7dc270c9, DRAFT,
HOLD) is a review-only, forward-only schema reconciliation for Travel
Mode: a read-only production catalog check confirmed the travel table
is **missing in production** while the native client already performs
manual upserts against it. The candidate preserves the manual client
upsert, owner RLS, session/MFA boundaries, opt-out, and the no-GPS
rule. Its own body names the remaining prerequisites: a PG 17 rollback
rehearsal of the actual-schema test body, prerequisite/permissions
review, and MFA/freeze + deletion/export integration.

## Reconciliation against PR #1335

- PR #1335 contains **no** travel schema work: its migration lineage
  ends at `20261205002356` and none of its Phase 19 packages create
  the travel table. The production gap #1295 addresses is therefore
  still open and is carried only by #1295.
- The native Travel Mode surface exists on the candidate
  (`apps/mobile/app/account/travel-mode.tsx`, session-fenced tests in
  `apps/mobile/scripts/native2-travel-attendance-session.test.mjs`),
  so the client half of AT-6 is present; the schema half is #1295.
- #1295's base (`integration/build17-development`) is stale and the PR
  reports merge conflicts ("dirty"). Retargeting it is an integration
  decision that belongs with the PR #1335 base strategy — do not
  retarget either PR in isolation.

## Disposition

1. Keep #1295 open, HOLD, unchanged. Do not merge, do not close.
2. Its rollback rehearsal joins the isolated database acceptance
   queue (disposable PG 17 lane) alongside the Phase 19 verifier —
   it needs the current production schema export to rehearse against
   the actual catalog, the same dependency as Gate 15.
3. When the owner decides the integration strategy for #1335, decide
   #1295 in the same pass: the expected landing order is #1335 first
   (it carries the session/MFA fence the travel schema relies on),
   then #1295 rebased onto the result.
4. AT-6 acceptance remains the device persistence pass once the
   schema exists somewhere testable; nothing about this reconciliation
   changes the production STOP order.
