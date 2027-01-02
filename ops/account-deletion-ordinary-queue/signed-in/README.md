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
   operator ID, exact immutable browser origin and source SHA, unique
   positive numeric run ID, and at most five minutes' expiry. This is an
   operator-only database action; no endpoint exposes or arms permits. No row
   is seeded by this source package, and no raw secret is needed for the row.
4. The operator signs in normally on the protected Test web artifact,
   completes existing MFA if required and presses **Approve synthetic
   qualification** once. The browser sends only the normal bearer in its
   Authorization header and the fixed action body; no tokens are exported,
   logged or persisted by the runner. The function verifies the bearer using
   the exact Test Auth service; then checks the exact permit-bound operator,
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

## Transaction-scoped signed approval

The signed Test operator has no standing admin role. The private permit binds
one synthetic request to the verified operator, live session, exact source and
protected origin. The isolated signed RPC rechecks that binding, freshness,
MFA, expiry, disabled gates and conflicting lanes. It calls the existing
approval under the original signed JWT. An admin row exists only inside that
SQL statement and is removed before it returns. A failure rolls back the
statement. No separate role grant or revocation is installed or run.

The RPC refuses existing role rows, custom role triggers, rewrite rules and
incoming foreign keys. Confirm the actual Test catalog and role constraints
during independent review. The permit records the one attempt and success;
replay is denied. The Edge marks a run cleaned only after success and exact
fixture absence. A running or held permit requires exact recovery before
handoff. Remove the temporary public wrapper and private function before
dropping the permit table during reviewed uninstall.

All changes are source-only. Independent review must cover the exact head and
the SQL, Edge and materializer pins. Do not install, deploy, qualify or change
production until separately authorized and Dot explicitly releases Test.

## Connection setup diagnostics

The previous isolated request stopped before permit claim at connection setup.
The hosted environment values were not captured, so the specific failing
condition remains unknown. The runner now reports a fixed setup stage for
environment access, API origin, service key, database URL presence, parsing,
target, options, or driver initialization. It never logs the values or
underlying exceptions. The same Test project, database target, TLS and
authorization restrictions remain in force.

This is source-only. Review the exact new pins and obtain a separately
authorized protected preview and fresh exclusive Test release before any
further single qualification. Do not retry an earlier permit.
