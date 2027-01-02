# Isolated App Review gateway

This source candidate prepares a separate, app-authenticated Home/Feed API.
It leaves the existing protected project, production, native runtime and Test
unchanged. The project pin is deliberately null and materialization fails
until a separate reviewed source change binds the new project ID.

## Scope

The generated artifact contains only the cohort and Home/Feed POST routes.
Every other path and method is denied. The proxy requires the exact generated
deployment origin, a signed Test bearer, the approved owner, and the pinned
publishable key. The existing route handlers independently verify live Auth,
MFA, active session, nonstaff status and the database lease. Home/Feed also
requires the short-lived cohort proof and the signed scalar. Cohort issuance
can bind a database lease and therefore needs a separately authorized Test
qualification. The gateway rejects service-role and payment/media provider
credentials. No Vercel credential belongs in the app.

The generator reuses the exact pinned API-only source materializer and modifies
only its external output. It refuses source drift and existing project IDs.
The new hostname and project identity are source-bound. Native support for
that origin requires its own reviewed source and build decision.

## Review and deployment

Run the disconnected checks from the repository root.

~~~bash
node --test ops/app-review-app-gateway/test.mjs
~~~

An independent reviewer must inspect the exact source, generated route set,
origin and project binding, app authentication, lease behavior and failure
paths. Verify current organization-wide $0 hosting coverage and enforce a
bounded deployment before creating or deploying the separate project. Review
the exact new project ID and generated deployment separately. Do not use the
existing protected or production project, aliases, service-role credentials,
provider credentials, paid calls or automatic deployment.

After a separately reviewed source change binds the new project ID, a clean
checkout at the reviewed commit can generate an external artifact.

~~~bash
node ops/app-review-app-gateway/materialize.mjs <checkout> <new-external-directory> <exact-commit-sha>
~~~

The generated manifest records source and file hashes and explicitly leaves
deployment unauthorized. Verify the exact deployed artifact, project, immutable
host, configuration and billing coverage before any qualification. Keep
reviewer enrollment and Test writes held until their separate approval.
