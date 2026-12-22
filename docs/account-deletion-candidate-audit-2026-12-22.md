# Account-deletion candidate audit + promotion — 2026-12-22

Base: main `e28b5e7530d8017d51084c1f6e4e58e4168ecc00` (259 migrations). Universe: the 33 files in
`~/workspace/hoopcheck/deletion-activation-package-2026-12-22.md` (30 candidates in `supabase/candidates/`
+ 3 already-applied deletion migrations). Every candidate SHA-256 re-verified on current main — all 30
match the package list exactly. Ground truth: Dec 14, 2026 production schema export
(`schema-export/hoopcheck-schema-current-2026-12-14.sql`, outside this repo) + migrations on main.

**Headline finding (contradicts the activation package's Phase-C assumption):** the Dec 14 production
export already contains full definitions (tables + functions) for 22 of the 30 candidates — they were
applied to production out-of-band before Dec 14, 2026. Later migrations corroborate the baseline
(DM-1 `20261219090100` and `20261217090000` reference `hoopcheck_deletion_private.frozen_accounts` /
`active_caller_session()`). Promoting those candidates as new migrations would collide with the
installed definitions (most use plain `CREATE TABLE` without `IF NOT EXISTS`), so they are HOLD.
Only two candidates are genuine deltas, and both are promoted in this PR.

## Promoted (2)

| Candidate | Migration | Why |
|---|---|---|
| `appstore_deletion_finalization_fence_review_only.sql` | `20261222100000_deletion_finalization_fence.sql` | Export carries the OLD worker-state version of `complete_account_deletion_worker` (step=13 + 12 receipts only); the fenced version (Auth-catalogue absence + scrubbed completion-delivery proof) is not installed. `CREATE OR REPLACE`, service-role only. |
| `account_deletion_completion_receipt_retention_review_only.sql` | `20261222100100_deletion_completion_receipt_retention.sql` | No object exists in the export or any migration. Implements owner-approved completion-log retention: minimized receipts (opaque receipt ID only), 90-day purge (2160 h), purge gate ships disabled, purge function invoker-only/ungranted. Policy `hoopcheck-deletion-v1-owner-approved`. |

## Hold — already installed in production per the Dec 14 export (22 candidates)

`appstore_deletion_worker_state.sql` (worker_config/state/receipts + claim/assert/checkpoint/complete/fail RPCs),
`appstore_deletion_account_freeze.sql` (frozen_accounts, freeze policies, session proofs — also proven by migration
`20261215190001`'s guard), `appstore_deletion_request_only.sql` (intake RPC), `appstore_deletion_apple_vault_freeze.sql`,
`appstore_deletion_apple_revocations.sql`, `appstore_deletion_auth_session_revocation_review_only.sql`
(auth_revocation_config + catalog revocation), `appstore_deletion_storage_catalog_review_only.sql`,
`hoopreels_account_erasure_review_only.sql`, `appstore_deletion_reel_cleanup_bridge_review_only.sql`,
`appstore_deletion_export_cleanup_review_only.sql`, `appstore_deletion_private_preferences_cleanup.sql`,
`appstore_deletion_private_rows_and_apple_receipts_review_only.sql`, `appstore_deletion_owner_residuals_review_only.sql`,
`appstore_deletion_shared_groups_review_only.sql`, `appstore_deletion_known_absence_review_only.sql`,
`appstore_deletion_provider_absence_review_only.sql`, `appstore_deletion_arena_venue_review_only.sql`,
`appstore_deletion_arena_unverified_review_only.sql`, `appstore_deletion_arena_absence_review_only.sql`,
`appstore_deletion_completion_delivery.sql`, `appstore_deletion_review_retention_review_only.sql`
(12-month minimized retained-review trust facts — installed), `appstore_deletion_review_cleanup.sql`
(installed; retention route supersedes it for retained reviews).

## Hold — other reasons (3 candidates + 3 rollback files + 3 applied migrations)

| File | Reason |
|---|---|
| `appstore_deletion_auth_existing_catalog_upgrade_review_only.sql` | Optional catalog-revocation upgrade; package directs keep OFF; pins the exact baseline `prosrc`, unverifiable statically — separate review. |
| `appstore_deletion_auth_existing_catalog_rollback_review_only.sql` | Rollback for the held upgrade only. |
| `appstore_deletion_billing_inventory_review_only.sql` | Not installed, but assessment-only: explicitly NOT a lawful-retention receipt; billing/tax 7-year retention is flagged subject to legal confirmation — owner/legal decision pending, not needed for activation. |
| `account_deletion_retirement_inventory_review_only.sql` | Not installed; gate for a future atomic finalizer that does not exist in code; no worker wiring — not needed for activation. |
| `appstore_deletion_storage_catalog_rollback_review_only.sql` / `appstore_deletion_provider_absence_rollback_review_only.sql` | Rollback files for already-installed candidates; not forward migrations. |
| Migrations `20261008220000`, `20261106190000`, `20261215190001` | Already applied migrations — no action. |

## Retention policy check (owner approval 2026-12-16, policy `hoopcheck-deletion-v1-owner-approved`)

Reviews/trust facts 12 months after minimization — installed (review retention). Moderation evidence
90 days post-closure and security logs 90 days — no candidate in this universe implements a purge for
them; not invented here. Exports 7 days — export cleanup installed. Completion log 90-day minimized —
**promoted in this PR**. Billing/tax 7 years — FLAGGED subject to legal confirmation; no retention
conclusion implemented. Retained records remain in the private schema, revoked from
PUBLIC/anon/authenticated, reachable only through service-role worker RPCs — inaccessible through
deleted accounts.

## Static + local rehearsal

- Object-collision check of the promoted set against the export: C21 objects absent; C20 is a single
  intended `CREATE OR REPLACE` superseding the exported older body. Dependency objects
  (worker_state, worker_receipts, completion_delivery, account_deletion_requests,
  assert_account_deletion_worker) all present in the export.
- Local PostgreSQL 17.5 rehearsal (disposable local DB, export-shaped dependency stubs extracted
  verbatim from the Dec 14 export): both migrations applied cleanly in order; the fenced function body
  is installed; retention gate row ships `purge_enabled=false`; calling the purge raises
  `Completion receipt purge held` as designed.
- Still to prove on the isolated project (inaccessible from the authoring environment): full-export
  restore apply, the D5-equivalent synthetic deletion smoke, and end-to-end worker completion with
  the fence + minimized-receipt writer wiring (the receipt writer itself is a separate finalizer step;
  this PR installs the retention tables/gate/purge only).

Nothing in this PR enables the worker, intake, or any scheduler; no production writes.

## Addendum — completion round (2026-12-22)

A third migration joins this PR: `20261222100200_deletion_frozen_account_proof.sql`
(SHA-256 `de7cea71e0d182c4135933707c355be124a70e853e1429f9f813387ac07bbd9b`). The reviewed
production scope's `assertFrozen` guard calls
`public.verify_approved_deletion_account_frozen(p_request, p_owner, p_fence, p_policy)` and
requires an exact boolean true; the function existed nowhere — no candidate in this universe
and no definition in the Dec 14 export — so the guard could only fail closed. The migration
authors it following the installed family patterns exactly (private SECURITY DEFINER
implementation `hoopcheck_deletion_private.verify_account_frozen` + thin public SQL wrapper;
service-role caller check; policy bound to `worker_state.policy_version`; freeze step reached,
`next_step >= 3`; exact `(owner, request)` row in `frozen_accounts`; live fenced lease via
`public.assert_account_deletion_worker`; grants to `postgres` + `service_role` only). The
step-3 receipt is deliberately not required: `freezeAllWrites` asserts the freeze immediately
after the freeze RPC inserts the row, before the orchestrator checkpoints step 3.
Rehearsed on disposable PostgreSQL 17.5 against export-extracted stubs, applied after the two
promotions above: frozen returns true at step 3 and at step 5; unfrozen, policy mismatch,
wrong fence, cross-request freeze row, pre-freeze step, absent request, and non-service-role
caller all return false; anon/authenticated hold no EXECUTE. The scope's offline fixture suite
exercises the same RPC name in both states (freeze proof accepted; unfrozen refused).

Retention gaps — disposition without inventing policy: moderation evidence (90 days after
case closure) and security/access logs (90 days from event) have approved retention *periods*
in the 2026-12-16 approval record, but the record names no tables/relations, no minimization
or purge mechanism, and expressly holds automatic expiry disabled until prerequisites are
satisfied. No purge is implemented for either category in this PR. Owner decisions required:
(1) the exact table inventory constituting "moderation evidence" and "security/access logs";
(2) the purge mechanism (hard delete vs minimization) and its gate pattern; (3) lifting the
approval record's automatic-expiry hold for these two categories. Billing/tax 7-year retention
remains flagged subject to legal confirmation — untouched.
