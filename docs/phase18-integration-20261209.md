# Phase 18 consolidated integration candidate

Main baseline: a69df3e9a23c525ee3209281e834b1bc1d35b01a
Design parent: 3c7a2c6c6a79ab2ee9721e132c2b269d594de054 (PR #1320, four workflows passed).

Integrated on this isolated branch: exact-source guarded push consent rechecks and regression coverage; web Travel Mode canonical stored-row validation and tests; HoopGroups read cancellation with current authorization checks preserved; web reduced-transparency stylesheet. No feature flag enabled, migration, provider action, or production release. Existing PRs #1320 and #1319 remain intact. Vercel preview disabled for this branch.

Explicit outstanding work: PR #1319 overlaps Verification Center. The previously rehearsed stricter session-bound MFA candidate requires integration of its security tests and real JWT compatibility review; do not substitute same-owner-only token acceptance or mark the physical iPhone issue resolved. Native search parity still needs UI and fixture reconciliation. Player Market remains on HOLD under Decision 17; no SQL or flag activation. Team HQ specification, private video cancellation generator, Trust Score receipt checks, Arena/Passport, Mux and provider acceptance remain separate pending integration/review. Design captures include fixture-limited and redirected states, and native Liquid Glass remains device-unverified. Phase 18 is incomplete until outstanding integration and full combined CI/QA acceptance. Build 24 HOLD.

## Session integration follow-up

Reconciled Verification Center presentation with a stricter session-continuity correction. Verified same-session JWT rotation is accepted, replacement sessions and missing-ID rotation are rejected, and fresh assurance is required before and after the status call. Unchanged verified legacy tokens retain existing exact-token behavior; remote session revocation remains exact-token fenced. Added six behavioral tests and updated obsolete group-read and verification source assertions. No account reset, sign-out, production change or PR #1319 modification. New integrated CI and physical-device acceptance remain required.

## Search and Trust Score follow-up

Integrated ordinary public-player search RPC parity, exact handle handling, six-group lookahead paging, role-safe cache keys and abort-aware search. Updated SDK/browser fixtures. Both trust snapshot writers validate target UUID, canonical calendar day and insert receipt; historical score models and alert threshold unchanged. These are candidate corrections, not production/schema/provider acceptance. Remaining: full filter and role parity, media cancellation, Team HQ scope, held market authorization, actual provider/database and device acceptance. No feature flags changed.

## Private video cancellation

Reconciled the existing private video cancellation helper with the Phase 16 screen design. The verification submission's session reads, pending-request read, file read, and signed upload now settle on cancellation even if transport does not cooperate. The reservation is still one attempt; a canceled upload may have reached storage and must be reconciled, never automatically retried. Feature flags and highlight render/share behavior unchanged. Real device and provider tests remain outstanding. New CI required.
