# Player Market v3.3 — live-catalog reconciliation (2026-12-10)

**HOLD — review-only, no execution against production.** Stage-2 read-only inspection now confirms 34 functions and 37 policies. Live `job_visible(uuid,uuid)` omits publish opt-in, and the executor-only `pm_opportunities_select` policy also omits it. Both already require verified vacancy, moderation approval and eligibility. The earlier stage-1 description omitted the two policy predicates; it is corrected below. Do not apply the historical package.

A new `player_market_v33_live_catalog_roundtrip_rehearsal_only.sql` uses exact catalog hashes from stage 2 to add only the publishable predicate to the two live definitions, preserves the executor-only ACL and policy owner branch, tests forward definition identity, restores the exact original definitions and ends with ROLLBACK. The hashes and candidate are unexecuted against a restored schema. It rejects any database other than the named local Phase 19 acceptance database over a Unix socket. It is not an activation or behavioral-test package.

Required next acceptance: independently reviewed current schema-only restore, exact catalog round-trip, full authenticated executor behavior (unpublished, opted-in, owner draft, expired authorization, verified/moderated vacancy, blocked viewer, deleted account, wrong role, pagination and concurrency), full rollback comparison, then separate review of SB-1 against the same baseline. No production migrations, grants, flags or rollout are authorized.

---

## Historical stage-1 record (superseded by stage 2 above)


Status: **development frozen — do not apply.** The forward/rollback SQL in
this directory is the 2026-12-07 review-only package, preserved verbatim
(apart from the warning banner) for re-derivation.

## Why it cannot be applied as packaged

Reconciled 2026-12-10 against the owner's read-only production catalog
export (Supabase dashboard, stage 1; `~/workspace/hoopcheck/schema-export/`):

1. **Policy mismatch.** The package recreates `pm_opportunities_select` as
   `FOR SELECT TO authenticated` using `auth.uid()`, with
   `vacancy_verified_at` / `moderation_approved_at` predicates and an
   `(recruiter_eligible AND recruiter_publishable)` term. The live policy
   (2026-12-10 capture) is `FOR SELECT TO hoopcheck_market_executor` using
   `hoopcheck_player_market.caller_uid()`, and its qual is:
   `((recruiter_id = caller_uid()) OR ((status = 'active') AND (deadline > now()) AND (NOT upfront_fee_required) AND (EXISTS unexpired authorization for recruiter+team) AND (EXISTS active team) AND recruiter_eligible(recruiter_id) AND unblocked(caller_uid(), recruiter_id)))`
   — no publishable term, no vacancy/moderation predicates. Applying the
   package would silently replace the live executor policy.
2. **Function-count assertion fails.** The package's self-verification
   requires exactly 30 `hoopcheck_player_market` functions; the 2026-12-10
   census counts **34** (overloads suspected; stage-2 `pg_proc` recount
   pending). Its own DO block would raise against the live schema.
3. **job_visible() characterization conflict.** The package fixes an
   `eligible OR publishable` check taken from the v3.2 forward file. The
   corrected 2026-12-10 record states the live `job_visible()` contains
   **no publishable term at all** — the defect is by absence, not by OR.
   The Dec 7 extraction that claimed live bodies matched the v3.2 file is
   superseded and must not be relied on.

## Re-derivation required before any application

1. Complete the stage-2 production export (function definitions via
   `pg_proc` / `pg_get_functiondef`, policy quals via `pg_get_expr`) for
   `job_visible`, `jobs`, `recruiter_publishable`, `recruiter_eligible`,
   and `pm_opportunities_select`.
2. Rewrite the correction against the true live definitions: the jobs RPC
   path must require publishable (opt-in) in addition to eligible, in both
   `job_visible()` (or its live equivalent) and the executor
   `pm_opportunities_select` policy — preserving the live role
   (`hoopcheck_market_executor`), `caller_uid()` semantics, and every other
   predicate byte-for-byte.
3. Fix the verification block's expected counts from the stage-2 census.
4. Rehearse forward + rollback on a disposable copy of the **current**
   production schema (driver + visibility suites), with exact rollback
   diff zero, before any application decision. Application remains gated
   on the owner naming the forward and rollback SHAs (production HOLD).

Nothing in this directory authorizes a production change.
