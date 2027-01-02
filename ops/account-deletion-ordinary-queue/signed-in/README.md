# Signed-in ordinary deletion queue qualification (source-only)
 
This is a dormant alternative to the three GitHub environment credentials from
#2056. It qualifies the same single synthetic queue admission, not intake,
worker execution, erasure, provider processing, delivery or real-user deletion.
Both transports reuse the existing guarded SQL and exact fixture cleanup core.
The previous GitHub runner remains protected and disabled.

## How the alternative works

1. Independent review pins the actual immutable protected web artifact origin
   and exact source SHA in the currently empty `pins.mjs`. The browser panel
   is materialized only into a protected, isolated Test web artifact, using
   HoopCheck's normal sign-in and authenticator UI. Do not add it to the
   production Next.js route tree or broaden the App Review route allowlist.
   The Test Supabase origin and exact function endpoint are hard-coded.
2. Materialize the Edge function from the template and private core, retaining
   relative imports and the exact pinned dependency. The hosted Test runtime
   supplies its own `SUPABASE_URL`, `SUPABASE_DB_URL`, and
   `SUPABASE_SERVICE_ROLE_KEY`. The runtime must verify their exact project
   binding and privileged execution prerequisites before any installation or
   signed operation. No credential value is copied into a browser, chat, GitHub
   or deployment manifest. Supabase documents these default secrets in its
   Edge Functions environment-variable guide.
3. After review and explicit exclusive Test handoff, separately authorize and
   install the rollback-only private permit candidate after verifying its exact
   Test catalog, permissions, and SQL. An authorized technical operator arms
   one row with new independent UUIDv4 fixture/owner/request IDs, the approved
   administrator ID, exact immutable browser origin and source SHA, unique
   positive numeric run ID, and at most five minutes' expiry. This is an
   operator-only database action; no endpoint exposes or arms permits. No row
   is seeded by this source package, and no raw secret is needed for the row.
4. The administrator signs in normally on the protected Test web artifact,
   completes existing MFA if required and presses **Approve synthetic
   qualification** once. The browser sends only the normal bearer in its
   Authorization header and the fixed action body; no tokens are exported,
   logged or persisted by the runner. The function verifies the bearer using
   the exact Test Auth service; then checks actual current administrator role,
   fresh authentication, live session and required MFA against the database.
   The one-use claim also requires both deletion gates off and no conflicting
   checked permits, active worker leases or open transactions.
5. The server runs the existing synthetic Auth/queue/approval/cleanup core.
   The actual approval is the installed signed RPC, not a simulated JWT or
   service-role approval. Cleanup verifies exact synthetic provenance,
   financial and retained-record guards, no progress/freeze/lease, historical
   request digest and independent Auth and database absence. Only then is the
   permit marked cleaned. On failure, the permit is held or stays running if
   interrupted; do not retry or release Test until exact recovery is verified.
6. Disarm the permit, remove the temporary isolated route/function after
   independent readback and explicitly release Test. Keep production intake,
   worker and other workstreams unchanged. No historic request is replayed.

## Source review boundary

This candidate is deliberately not placed in `app/` or `supabase/functions/`.
The `.template` files cannot be auto-deployed. Copy the UI template only into
the independently approved isolated web artifact's
`app/admin/signed-queue/page.tsx` and copy the public contract and reviewed
pins beside it. Keep the server-only handler, qualification core and runtime
credentials out of the web bundle. Materialize a separate function bundle
with the Edge template as the named entry point and preserving the relative
import from the signed-in handler to the existing qualification core.
Resolve and independently verify the exact Test DB URL format and deployment
path in the actual Edge environment without exposing values; the current
source fails closed for any unrecognized database endpoint.

Before hosting: independent exact source review; Deno/driver compatibility
and isolated PostgreSQL rehearsal of the permit state transitions and exact
SQL; confirm approved immutable artifact origin and Test runtime credentials,
secure Auth/MFA sign-in and recovery procedure; verify existing free allowance
and obtain exact deployment/installation authorization. The focused Node
tests are disconnected; they are not live Auth, Deno, SQL or cleanup proof.
No qualification, installation, hosted deployment, fee or production switch
change is authorized by this PR.

## Atomic synthetic Auth cleanup

The qualification creates only a strictly marked synthetic Auth account and
sends no user metadata. The target Test project has no signup profile-creation
trigger, and its `profiles_id_fkey` is NO ACTION. The disposable fixture
models those exact facts. The Auth DELETE trigger rejects any profile for the
synthetic identity and rejects financial or unexpected references in the
DELETE transaction. It permits only the exact email identity cascade. No FK or
signup trigger is changed.

Ordinary accounts are unaffected. The trigger and permit table require separate
reviewed installation and removal in Test only. Disposable PostgreSQL CI checks
financial references, unexpected references, the no-profile path, and the
NO ACTION constraint.


If local validation fails after the atomic claim, the handler attempts to
hold that exact claimed row using its operator, session, source and origin.
An interrupted database connection can still leave a running permit. Independent
recovery remains mandatory before any retry or handoff.

## Offline assembly

The pinned materializer reads the exact checked-out Git commit, verifies the
reviewed blob hashes, and writes a new directory outside the checkout. It
produces a web overlay, a separate Edge bundle, a rollback-only SQL review file,
and a SHA-256 manifest. It never deploys, installs, contacts Test, or arms a
permit. The web overlay requires the corresponding reviewed application base.

Run `node ops/account-deletion-ordinary-queue/signed-in/materialize.mjs NEW_DIRECTORY REVIEWED_ORIGIN`.
The origin must first be independently verified as the exact immutable,
protected Test deployment. Syntax validation alone cannot establish that fact.
The manifest explicitly withholds deployment and installation authorization.
The focused PR check uses a synthetic origin without contacting it and checks
the assembled Edge entry point with Deno. This does not prove hosted runtime,
Auth, SQL installation, or qualification.

## Temporary operator role and recovery

The existing signed RPC requires a real admin and the Test baseline had no
admin-role rows. A separate review-only, rollback-only operator script now
records the exact inserted role row's transaction ID in the private permit.
The Edge claim requires that same live row. No account identifier or email is
included in this source. This change requires fresh independent review of the
exact head, including the changed permit and Edge pins.

After an explicit exclusive Test handoff and separately authorized installation,
an authorized operator must resolve the owner's confirmed Test email to exactly
one verified Auth ID, privately. Bind that ID to a newly armed, reviewed permit
with the exact run, SHA and origin. The grant script requires the Test cluster,
an empty role baseline, both deletion gates off, no conflicting checked permits,
leases or open transactions. It refuses existing role rows. The script ends in
ROLLBACK. Only an independently reviewed and expressly authorized ephemeral
copy may replace its terminal ROLLBACK with COMMIT. Keep inputs out of source,
logs and chat. Record the grant readback in the protected run record.

Run the same script with mode revoke after the single qualification. It deletes
only the exact user, role and recorded row transaction ID and records revocation
in the same transaction. It permits recovery from armed, held or cleaned states.
A running permit requires exact fixture recovery first. If the grant response is
lost, inspect the private journal and role row before any action. Never regrant
or delete by user ID alone. A changed row or uncertain state requires independent
recovery. Permit expiry does not itself revoke an admin role. The operator must
verify the exact role is gone and all other roles are preserved before removing
the permit or releasing Test. Do not release Test with unresolved access.

The role script is review-only and is never executed by the materializer or
Edge. Disposable PostgreSQL checks exercise its grant and revocation lifecycle.
No Test access, installation or qualification is authorized by source merge.
