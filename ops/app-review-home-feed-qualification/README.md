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

Before a qualifier may run, an independent review must identify the exact isolated
HTTPS API origin, verify its deployment serves only the Test project and no
production credentials/data, and record an approval receipt bound to that exact
origin, Test project and protected environment ID `32702899597`. Configure the
**environment-scoped** variables `HC_APP_REVIEW_API_ORIGIN` and
`HC_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256` from that approved evidence, and bind the
same origin and approval receipt digest in the immutable ledger (`api_origin`,
`origin_reviewed`, `origin_approval_sha256`). No placeholder, wildcard, inherited
repository/org variable, arbitrary origin or production endpoint is accepted.
The protected runner reads these variables from the exact GitHub environment API,
compares both values against the ledger before reserve and arm, and rechecks
before issuing the signed lease. A missing, changed or mismatched pin fails closed.
Recovery does not require the pin to remain configured. Qualification stays OFF
until the independent security review and exact origin evidence exist.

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

