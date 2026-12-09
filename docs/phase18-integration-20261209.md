# Phase 18 consolidated integration candidate

Main baseline: a69df3e9a23c525ee3209281e834b1bc1d35b01a
Design parent: 3c7a2c6c6a79ab2ee9721e132c2b269d594de054 (PR #1320, four workflows passed).

Integrated on this isolated branch: exact-source guarded push consent rechecks and regression coverage; web Travel Mode canonical stored-row validation and tests; HoopGroups read cancellation with current authorization checks preserved; web reduced-transparency stylesheet. No feature flag enabled, migration, provider action, or production release. Existing PRs #1320 and #1319 remain intact. Vercel preview disabled for this branch.

Explicit outstanding work: PR #1319 overlaps Verification Center. The previously rehearsed stricter session-bound MFA candidate requires integration of its security tests and real JWT compatibility review; do not substitute same-owner-only token acceptance or mark the physical iPhone issue resolved. Native search parity still needs UI and fixture reconciliation. Player Market remains on HOLD under Decision 17; no SQL or flag activation. Team HQ specification, private video cancellation generator, Trust Score receipt checks, Arena/Passport, Mux and provider acceptance remain separate pending integration/review. Design captures include fixture-limited and redirected states, and native Liquid Glass remains device-unverified. Phase 18 is incomplete until outstanding integration and full combined CI/QA acceptance. Build 24 HOLD.
