# Review report decisions and audit: held until database approval
This changes Review Report Resolve/Dismiss only. It does not change review publication, moderation of the underlying review, support tickets, historical events or permissions.

Source basis: draft #1397 at `7dad461c44c476fd212757803c786e6c2fcd3704`.
SQL candidate: `supabase/candidates/review_report_atomic_decision_review_only.sql`
SHA-256: `8d24636e73f850de8b12d341ababa51e75c3d63567c78bd3de8b23ab4cf36878`

## Evidence
* The loose standalone method is replaced by one PostgreSQL transaction. The report is only updated while open and exactly one audit entry is inserted. Any audit error or suppressed insert aborts the transaction. The RPC is security-invoker, executable only by the existing service role. The application still validates staff role, caller ownership, active account and required MFA before invoking it; a caller cannot choose the audit actor.
* Isolated route and disposable PostgreSQL verification: first decision wins, no second audit, anon/authenticated cannot execute, forced constraint failure and suppressed insert both leave the original open status intact. No production test or schema change was performed.

## Required order
1. Verify production review-report and moderation-event table columns/constraints, service-role table grants, and absence of any conflicting function definition via approved read-only inspection. Existing stage [HoopCheck-PR17-Test](https://supabase.com/dashboard/project/vcprqpjkyubzzcjatdpx) lacks the review-report table; use an owner-approved schema-only rehearsal after baseline dependencies are reviewed. Do not write fake rows into production or replay over existing stage users.
2. Owner explicitly approves applying the above exact additive SQL checksum to the [production SQL project](https://supabase.com/dashboard/project/ucbdceaieyenljcwlhnj/sql/new), with the matching migration ledger procedure. The owner or approved operator applies the reviewed forward migration **before** the app/server change. Applying it alone does not disable the currently deployed report path. No flags, keys, environment modifications or new paid resources.
3. Confirm function ownership, strict execute grants and PostgREST schema visibility from the approved environment. Refresh PostgREST schema cache only if needed and approved; never probe irreversible decisions against live reports.
4. Only then approve merge/deploy of the held API patch. Until the project contains the function, do not deploy the API: it intentionally returns 503 without a fallback. Validate two moderator sessions in an approved synthetic environment. Record independent user acceptance separately.
5. If reverting, restore the compatible API deployment before an approved removal of the additive function. No report rows/audits are reverted or deleted.

## Final legacy permission step
After the atomic server endpoint is deployed and compatibility is verified, see [retiring direct moderator report updates](REVIEW_REPORT_LEGACY_UPDATE_FINALIZE.md). Until this separately approved finalization, the legacy authenticated UPDATE permission remains outside the atomic boundary.
