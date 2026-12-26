# Account deletion — F5 billing retention decision

Owner decision: 2026-12-25 (Asia/Baku). The owner approves the F5 retention package for implementation, in these words: "Retain the minimum necessary billing and tax records for seven years after the close of the financial period of the transaction, subject to legal counsel confirmation before production activation."

Decision identifier: `F5-20261225`. Retention policy identifier for implementation: `hoopcheck-billing-retention-v1-owner-approved-20261225`. This record settles the one line left open by the 2026-12-16 approval ([account deletion — owner policy approval](account-deletion-owner-approval-2026-12-16.md)), which carried billing/tax/commission/dispute records as "proposed seven years after financial period closes, subject to jurisdiction-specific legal review". No other line of the approved schedule changes.

The rule, as implemented:

- Preserve the required Stripe, Apple, Google Play and ambassador financial records in the restricted private retention store (`hoopcheck_deletion_private.billing_retention_records`), which survives account deletion: retained rows carry an opaque subject reference only — no foreign key to the account identity and no name, email or handle.
- Retain only the minimum necessary fields: stream, provider object reference, record kind, amount and currency where the source carries them, the financial period close, the retention start, and the retention expiration (financial period close + seven years). Legal holds supersede and may only extend the clock.
- Applicable provider reconciliation must complete before deletion step 5 (`preserve_lawful_billing_records`) may confirm; the step confirms only on a durable, digest-bound retention proof (`deletion_billing_retention_proof`), never on the count-only inventory (the #1737 rule, pinned by contract test).
- Preservation and reconciliation are idempotent and safe against partial failures; the proof re-verifies live state on every call.
- The retention store's own expiry/purge ships disabled (`purge_enabled=false`); purging, when a future owner action enables it, is bounded, skips locked rows, and never touches a record under legal hold.
- Privacy and account-deletion disclosures describe this retention (Privacy Policy §12 and the delete-account page, updated with this change).

Gates that remain after implementation:

- **Legal counsel confirmation of the seven-year period is required before production activation of the F5 path** (the owner's recorded condition). Implementation and rehearsal proceed without it; production arming does not.
- The isolated F4 acceptance run's billing fixture must reach a step-5 PASS against the implemented proof before the F3 arming sequence proceeds (see the consolidated activation sequence, Phase 1).
- F5 stays fail-closed until the proof implementation is merged and rehearsed. The Apple vault key remains held and untouched; its absence blocks only deletion step 6 for accounts carrying Apple authorization envelopes, not this work.

This record is not independent legal signoff and does not itself activate any worker, install any migration, or flip any switch.
