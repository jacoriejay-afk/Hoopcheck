# Build 25 owner-residual erasure proof (review only)

Do not install on production, seed approvals, or register an active worker from this document. This package is not full erasure, retention authorization, provider absence, or an owner approval to delete real data.

## What the package closes

- Step 8 uses a fenced, exact-policy, service-only transaction for Travel Mode preferences, Live Games presence and Live Games controls **owned by** the verified account. All three relations and their side-effect boundary are checked before the first delete. It refuses schema drift including incoming foreign keys, custom triggers, inheritance and unexpected relation kind or owner column. It records aggregate counts, not deleted content or addresses.
- Step 9 independently reads the same owner-only rows and known shared/provider relationships **before** hard Auth deletion, so Auth/profile cascades cannot be treated as approval. Step 10 repeats the readback. Other users’ safety controls, DM memberships, posts, group roles/invites/messages/media, support records, and known provider records cause a hold if they still link this owner. The package does not modify these shared records.
- Approval lives on the exact request and policy, stays current through step 10, and explicitly requires dependency review, legal-hold clearance, and independent evidence that writers and related writers are frozen. The worker must still run its original additional residual, retention, Storage, billing, Auth, Apple, Mux and independent provider checks.

Apply the candidate only to a separately approved disposable schema after the reviewed freeze and worker functions. Run `supabase/tests/appstore_deletion_owner_residuals_isolated.sql` on a fresh fixture. After review of *actual* deployed constraints, policies, triggers and all writer routes, register the reviewed adapter with Step 8 `erase_approved_deletion_owner_residuals`, Step 9 `verify_approved_deletion_owner_residuals_before_auth`, and Step 10 `verify_approved_deletion_owner_residuals_absent`; each requires the exact request, owner, fence and policy and returns only a boolean.

## Genuine blockers

1. Confirm the exact owner-approved retention/legal-hold policy. Determine how to transfer or anonymize groups, other participants’ conversations and safety records, and how to preserve legitimately retained support, review, billing and audit records without unauthorized association. The SQL deliberately cannot make these decisions.
2. Accept the current database inventory and operational freeze, including all deployed privileged APIs, provider workers/webhooks, related-user writes and signed-media lifetimes. The narrow row-level freeze alone does not prove the broader guard, and the pre-Auth read does not close a race when another writer remains active.
3. Accept independently approved third-party identity/token/storage/Mux/Apple/notification cleanup, plus safe fulfillment and operational reconciliation for older or held records, with synthetic accounts first. Do not claim completion on a missing adapter, unclassified residual, provider uncertainty, or any partial proof.
