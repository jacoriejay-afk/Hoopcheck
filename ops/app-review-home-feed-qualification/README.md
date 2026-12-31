# Protected App Review Home / Feed qualification — source review only

This is the missing signed-transport orchestration step after merged #1992 (SQL
blob `7759e322cd5664921f5023abc9e3af6aa402cba7`, Test cluster
`7720368535670470033`). The prior rollback rehearsal is preserved and must not
be repeated. The runner has no live entrypoint, scheduled trigger, credentials
or database writer. The tests are disconnected contract checks, not qualification.
Do not run it until the separately reviewed protected database adapter exists.

## Preconditions, one run, and recovery

1. Bind exact main SHA and independently verified GitHub environment ID, sole
   owner review receipt, run/actor, Test project, one-use expiry permit, and
   approved manifest hash (one designated Player, one approved synthetic public
   Player peer who also serves as negative caller, one synthetic club/review
   and exact approved text-only post). No third account or new purchase.
2. The adapter must authenticate real live nonstaff MFA/session facts, pin the
   canonical provider membership view and active verified Apple Sandbox
   membership to the **same designated Player**, and verify fixture provenance,
   exact #1992 Test catalog, registry dark and empty, and writer drain. There is
   a verified current Sandbox membership in Test, but it is NOT bound to the
   independently approved Player. No membership transfer or demo entitlement
   substitute is allowed. Reuse prior genuine receipt only if exact owner
   binding is established; otherwise wait for the owner's isolated Sandbox
   purchase/restore through an independently qualified reviewer route.
3. Reserve atomically, recheck all facts, burn the permit **before** any write,
   and store an immutable recovery record with exact SQL, permission/policy/role
   preimage and postimage digests, actor/generation and resource bindings.
   Install only the approved #1992 scope. The adapter binds a real signed
   reviewer lease using the existing broker, not a fabricated JWT, provider
   receipt, manual role or staff grant. No config or runtime selector changes
   in production. Abort on unexpected catalog, session or provider drift.
4. Run actual Test Auth user checks and bounded Home/Feed RPC. Assert exact
   club, post, author and approved text digest; deny the signed ordinary peer,
   unauthenticated caller and reviewer's raw Feed table read. Never print
   tokens, account IDs, user text or raw errors. No real user data, new
   media, provider call or ordinary account alteration.
5. In a finally path, call one exact ledger-bound restoration/reconciliation,
   including when reserve or install has an ambiguous outcome. Independently
   read back the restored catalog and no live leases/writers before accepting
   qualification. No automatic repeat, permit reset, broad cleanup, or
   history deletion. A process crash requires the persisted recovery path
   rather than relying on JavaScript finally for recovery.

## Restoration is an explicit prerequisite, not a DELETE

The installed registry's terminal triggers intentionally forbid deletion of
subjects, enrollments, resources, sessions and keys. #1992 is terminal
ROLLBACK only; an ordinary HTTP caller cannot see the uncommitted scope.
Changing the last ROLLBACK to COMMIT without a reviewed recovery adapter is
not permitted. An exact empty-registry restore after persistent enrollment
would require a new, independently approved disposition. Preserve the subject
tombstone and immutable evidence; do not disable the terminal triggers.

Owner decision at 2026-12-30 20:31 UTC: retain the exact dormant synthetic
reviewer after qualification. The committed recovery adapter source
`dormant-restore.mjs` implements this disposition as two protected database
transactions: first disable the registry and revoke only the temporary signed
review lease, even if an unexpected registry row blocks cleanup; then check the
exact cohort and ledger-bound armed catalog and remove the
#1992 role, named column grants, policies, helper/RPC and modified pre-request
hook. The original hook is pinned at MD5 `8da58c8031c69fbb733eb2d804921bb0`.
It retains the widened resources constraint and terminal cohort records,
checks the ordinary preimage and retained registry schema separately, and
seals the same exact permit only after restoration verifies. In the ambiguous
reserve/no-arm case it requires the original empty preimage and seals without
creating or changing a cohort. Independent readback verifies both scope and
no live review leases/other open transactions. No real Auth logout, provider
operation, raw key read, DELETE or trigger weakening. The next installation
must accept only the exact dormant cohort; no loosening of the empty-registry
#1992 preflight.

## Exact independently approved isolated API origin

Before the final configured Preview is deployed, an independent reviewer
preapproves the exact dedicated HTTPS alias, Vercel team/project, Test
project, GitHub environment ID, source revision, source-manifest SHA-256 and
SHA-1, and the independently verified Test publishable/service-key SHA-256
digests. The preapproval JSON is canonical (sorted keys, compact JSON,
version 1, exact fields in `origin-pin.mjs`); its SHA-256 is the runtime's
`HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256`. This is not final clearance.
Vercel assigns deployment IDs at creation and snapshots settings, so embedding
a receipt containing a future deployment ID would be circular.

After that single configured Preview is READY, independently verify its exact
immutable deployment ID/host, manifest and same Test credential digests,
Preview-only configuration, runtime preapproval fingerprint, all-URL protection,
exclusive/controlled alias writer and absence of production credentials. Record
the final configuration evidence SHA-256 and a canonical final attestation
(version 1, exact fields in `origin-pin.mjs`). It links to the preapproval by
SHA-256, identifies the final deployment, and must not identify the earlier
dark artifact. No live qualification is authorized by that configuration alone.

Configure the exact protected GitHub environment's variables
`HC_APP_REVIEW_API_ORIGIN`, `HC_APP_REVIEW_ORIGIN_PREAPPROVAL` (canonical JSON),
`HC_APP_REVIEW_FINAL_DEPLOYMENT_ATTESTATION` (canonical JSON), and
`HC_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256` (SHA-256 of final attestation, not the
runtime preapproval). The existing immutable permit's `api_origin`,
`origin_reviewed`, `origin_approval_sha256` bind the final receipt, preserving
its owner-approved independent evidence. No schema widening is needed.
The source-only workflow candidate also requires a separately approved
least-privilege, short-lived, dedicated Vercel Management API read credential
in the exact environment secret `HC_APP_REVIEW_VERCEL_READ_TOKEN`; no broad
team credential may be substituted, and absent/insufficient scope holds.
In addition, the exact protected workflow requires the separately authorized
project-only deployment-protection automation bypass
`HC_APP_REVIEW_VERCEL_PROTECTION_BYPASS`. It is sent only to the independently
attested immutable generated host, not the alias, Vercel management API or
Supabase. Do not create or install either credential from this source change;
no wider team credential or bypass is accepted as a substitute.

Before preflight, reserve, arm and again immediately before lease issuance,
the protected runner fetches the exact scoped GitHub variables, checks the
two digests and all packet bindings, obtains the real Vercel deployment and
manifest bytes, checks the immutable deployment is READY Preview and the
dedicated project remains unlinked and protected for all URLs, a protected
bodyless HEAD readiness challenge to the existing Home/Feed path on the
immutable generated URL, and re-reads the live alias mapping last.
The isolated proxy terminates only that exact HEAD request without invoking
any ordinary handler, Auth, database, provider, or session creation. It compares
the **actual runtime** preapproval environment value with the independent
preapproval digest, checks Vercel's actual project/deployment ID and generated
host, Test URL, Sandbox environment, exact alias values and independently pinned
hashes of the actual modern Test credentials. It returns only the fresh random
challenge after all checks succeed. The runner requires exact response URL,
204, bodyless, no redirect, no-store and matching nonce. A stale, missing,
wrong or merely nonzero runtime digest cannot authorize a lease. The challenge
never sets or signs a lease, leaks key values, or bypasses application Auth on
any other method/path; data gates may remain dark. The existing eight route
files and their signed data-reading rules remain unchanged; the updated
isolated proxy source must be pinned in the next independently reviewed
materialized artifact. No new hosted deployment is required to review source. The final pin must match the immutable ledger.
A wrong deployment, changed alias, redirect, absent manifest, configuration
attestation mismatch or unavailable provider holds; post-arm drift enters the
existing durable restoration path without issuing a lease. Recovery never
requires a live Vercel token or origin pin. Provider checks are strictly GET,
never deploy or alias mutations. The separate genuine signed actor/owner
approval, Test registry/writer isolation and restoration prerequisites remain.

The source packet now includes exact protected setup (`arm-review.mjs`),
transaction-bound one-use ledger (`ledger.mjs`, rollback-only ledger install),
dormant restoration, and candidate workflow/entrypoint. Setup reuses the exact
#1992 SQL blob, independently verifies actual same-owner provider membership,
real signed Test actor sessions and the independently approved provenance
digest, commits only the exact cohort and records the armed catalog in the
same transaction. The real signed REST lease binder uses a dedicated protected
generation key bound to the permit. This key must be independently confirmed
exclusive to the protected runner (no active external issuer) for the bounded
qualification window; actual live issuer remains disabled. The key is preserved
securely for the future approved dormant cohort, never in logs or artifacts.
The candidate workflow is stored below ops, NOT in .github/workflows.

GitHub environment 32702899597 (hoopcheck-app-review-isolated) was created
with Jacorie as its sole required reviewer, administrator bypass disabled,
main-only branch protection, zero secrets, and qualification explicitly OFF.
The exact environment ID is now pinned in the runner and ledger. The protected
terminal-run recovery path remains available even if new qualification is
disabled, but still requires exact owner review and original-run verification.
Before activation: independent source review; exact private ledger installation
and secure exact environment inputs;
separate secure permit issuance with exact actor/session, provenance and
generation key binding, independently reviewed restoration digest, qualified
isolated API origin and enrollment expiry; genuine Sandbox receipt on the
approved Player; and actual signed Player/peer sessions. A missing fact holds
before any reservation. An interrupted run's durable record is used for the candidate workflow's
separately owner-reviewed recover operation, which independently checks the
original exact run is terminal and restores without a new qualification,
actor session, provider call or permit replay. The active
review lease expires within the original permit window. No live Test DDL or
qualification occurred as part of this source preparation.


### Immutable-origin v2 candidate (source review ONLY)

The already successful alias-based Stage 2 run 52939565013 remains historical
evidence for dpl_GpQv7GPwv4mDfTcGrzGFqikq6Fvt only, not a final approval.
Version 2 deliberately rejects that deployment and the earlier dark deployment.

Preapprove canonical v2 source/materializer/manifest, Test fingerprints, exact
project and `originMode: vercel-generated-deployment-v1` before the eventual
separately authorized deployment. The runtime **must not** contain either old
alias env variable; derive its only API origin from Vercel's server-provided
`VERCEL_URL`, project/deployment ID, and preview environment. Its existing
runtime preapproval digest must match the challenge. Every signed lease stores
the precise generated origin; signed Auth remains pinned to Test. Mobile
review bootstrap stays dormant. Its private source-owned pin is currently null,
so even a pair of identical, shape-matching origin strings is rejected before
selection. After final v2 B, a separately reviewed native source/build change
must bind the exact generated origin, deployment ID, B digest, Test database
and public Test key; there is no environment or runtime setter. Test-only
synthetic source pins exist only in offline fixture compilation.

`immutable-stage2-readonly-candidate.mjs` is deliberately not installed in a
workflow. A separately reviewed protected run may receive canonical v2
preapproval and v2 target packet (origin, deployment ID, host, preapproval
digest) only after approval, plus verified free Viewer credential in the
existing protected environment. It performs only the exact deployment,
project, uploaded-manifest GETs and the bodyless immutable HEAD; no alias GET
or bearer to a mutable host. Actual provider-enforced Viewer access to all
three management endpoints must be verified before relying on it. No tokens
are added here. The final independent v2 approval must bind the configuration
evidence digest, generated URL/ID, actual credential SHA-256 and both
`immutableHostReviewed` and `readOnlyCredentialReviewed` (plus
`configurationReviewed`). The qualification runner matches the exact token
fingerprint again before the live proof and compares the final digest with
the exact owner-issued ledger permit. No v1 final receipt is accepted.

Qualification, deployment and live Test writes remain held. Recovery does
not require a Vercel credential; existing restoration and ledger history
remain intact. No native bootstrap activation, OTA, new build or submission.
