# HoopReels pilot eligibility read projection (review only)

This corrects a signed read-status mismatch with the existing pilot insertion fence. The guarded deployed baseline and exact projection were rehearsed with synthetic signed PGlite fixtures. It does not grant access, enable or widen the pilot, change quota/receipt/withdrawal, call a provider, or upload any media. Do not run against production without explicit rollout readiness and signed owner/non-owner acceptance on the actual approved environment. The separate queue, provider budget, rights and moderation gates remain independent.

## Offline acceptance

The scoped GitHub workflow runs these database fixtures in a disposable local PGlite database and exercises the production check-mode dispatch seam with injected fakes only. It has no production environment, credentials, checkout persistence, provider requests, or deployment steps. `patch.sql` is intentionally not a migration.
