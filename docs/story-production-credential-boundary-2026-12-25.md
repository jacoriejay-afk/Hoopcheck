# Review-only Story Production credential boundary (2026-12-25)

This is a **source-only, credential-prerequisite candidate**, not an install or activation. It is deliberately separate from the isolated runtime reconciliation (#1801) and the completed Test credential bootstrap (#1819). No migration, workflow, runner, provider, credentials, or live database is changed by this draft.

## Exact production baseline

Read-only catalog on the exact production project confirmed five legacy switches enabled (inspection, transcode, machine, review, publication), supplemental disabled, zero supplemental permits and requests, and the legacy `hoopcheck_story_scan_login` with only the three existing SET-only memberships. Dedicated clear executor/login, budget tables and seven clear aliases are absent. The legacy functions and helper body hashes/ACLs in the candidate match the actual production catalog. Production does NOT match the all-dark Test baseline, so replaying Test role installation or Test bootstrap is unsafe.

## Additive credential boundary

The candidate checks the existing exact functions, helpers, role metadata, memberships, flag state, and zero permits/requests before creation. It preserves every legacy role/ACL/body and leaves all live flags untouched. It creates only a new NOLOGIN executor, a private disabled/zero budget, its eight reviewed function bodies (seven explicit grants and one private internal helper), and a separate credential-only budget constraint forbidding enablement. Every new function refuses work while that constraint-backed row is disabled. No LOGIN, password, issuer or membership is created by this SQL. No service-role inspection/transcode switch or wrapper is rerouted to the new zero budget.

The disconnected PostgreSQL 17/PGlite fixture uses the exact main migration bodies and proves unchanged old function bodies/ACLs/legacy memberships/live switches, rejected drift and replay, disabled-budget constraint, seven role-only grants plus private helper, no legacy role assumption or direct table reads, and refusal of all seven aliases. The fixture requires the repository's usual approved local PGlite install or DM_PGLITE module path:

```sh
node supabase/candidates/tests/story_clear_production_credential_boundary_isolated.mjs
```

SQL SHA256: 9b00d46a6d42078d18d5b4dc9c08961abfc8ee51e00745690c9996e1b52d1f54. Portable test SHA256: c3ff72d720933a34bae91bc95736b1e853c73aef44a5f64f7b4408e7cdedf02b. The local fixture cannot prove actual production global ACL, TLS role login or provider scope.

## Held next steps

Main's current supplemental runner still expects broader legacy role channels and a direct database host. Do not provide the new production DB URL to that runner or dispatch it. Reconcile #1801 to current main with production hard-refused, preserving Test-only restrictions. Before installing this SQL: explicit exact-project authorization, full independent live production global/effective role ACL proof including provider PUBLIC baselines, reviewed rollback-only rehearsal, and live catalog recheck. Then a separately reviewed, owner-approved, isolated one-shot production credential bootstrap must prove the exact production TLS session pooler and new role; no existing credential rotation and no worker activation. The destination encrypted name would be `STORY_CLEAR_SCAN_DB_URL` in `hoopcheck-story-clear-production` only.

Actual production activation stays held until the signed isolated provider/permit acceptance and authoritative organization-wide free allowance are complete. A later reviewed source migration must establish dedicated begin/provenance for the new role while legacy and new channels coexist, budget and policy/consent checks, and safe retention/reconciliation. Never remove the hold constraint alone. No upload, provider, paid operation, deployment or worker run is authorized by this draft.
