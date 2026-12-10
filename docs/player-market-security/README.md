# Current SB-1 acceptance path — December 10, 2026

**HOLD. Do not run either historical forward/rollback draft.** A fresh read-only live catalog check confirmed that the old package misses the independent `job_visible` authorization join, and its rollback policy omits live vacancy-verification and moderation predicates. Restricting authorization rows without changing that join would hide legitimate jobs from non-owner viewers.

Use `sb1-v33-live-catalog-roundtrip-rehearsal-only.sql` after the Phase 19 private schema preflight and independent restore review. It rehearses v3.3 first, then SB-1 within one rollback-only transaction. It uses live catalog hashes, preserves role/owner/ACL and other predicates, updates the independent job-visibility join and executor policy, and restores the exact original definitions. The eligibility reader is already a definer; the other two invoker readers (recruiter_for and recruiter_teams) are caller-owned. No role grant is added outside the existing restricted executor. The helper exposes a boolean only to that role and requires an eligible active actor; verify that the executor is not reachable outside the intended caller-bound API, including an authorization-oracle negative test.

This is a **candidate, unexecuted**. The existing standalone v3.3 roundtrip remains an independent preflight, not a prerequisite deployment. Run authenticated behavior, direct-read denial, owned authorization reads, eligible opted-in jobs, unpublished jobs, owner drafts, blocked/deleted users, inactive/expired authorization, wrong role, concurrency and full catalog rollback comparisons before designing any production package. Do not change expected hashes to pass. No production changes authorized.

---

# Player Market security corrections (SB-1) — prepare only

- **SB-1 (confirmed, narrower than first reported):**
  `pm_recruiter_authorizations_select` on
  `hoopcheck_player_market.recruiter_authorizations` reads
  `((recruiter_id = caller_uid()) OR (expires_at > now()))` for role
  `hoopcheck_market_executor` — any unexpired authorization row is
  readable through the executor/API path regardless of caller. It is the
  only non-owner-scoped policy among the 37 in the schema.
  Fix package: `sb1-recruiter-authorizations-fix-forward.sql` +
  `-rollback.sql` in this directory (SECURITY DEFINER helper +
  live-text policy transform + owner-only policy). Rehearsal on a
  disposable copy of the current production schema is required before
  any application; application is owner-SHA-gated and sequenced after
  the v3.3 decision.
- **SB-2 (WITHDRAWN 2026-12-10):** the Dec 8-9 reconciliation claimed a
  policy `account_deletion_requests_pm_eligibility_read` exposing all
  deletion requests. Direct dashboard reads show that policy **does not
  exist**; `public.account_deletion_requests` carries admin-read and
  own-read policies plus the deletion-freeze restrictive policy. No fix
  is needed or included. The Dec 8-9 draft fix package (forward
  edfa22d4..., rollback 27779437...) was built on the faulty extraction —
  **do not use it**.
