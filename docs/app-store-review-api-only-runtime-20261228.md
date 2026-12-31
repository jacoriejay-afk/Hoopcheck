# Dedicated App Review API-only runtime — source-only prerequisite

This is a dormant source artifact tool, not an activation or a reviewer experience.
The ordinary root proxy, Next config, Vercel config, native app entry, billing and
Stripe implementation are unchanged. Do not merge the separately operated #1920
Test installation paths into this candidate.

The shared full-web proxy matches only selected pages and /api; its existing
review admission cannot be a blanket public-route boundary. This materializer
creates a separate route-only Next source directory, never an ordinary web
deployment. It copies the exact seven reviewed mobile API handlers and exact native
CAPTCHA handler, the existing reviewed MFA proxy unchanged as an implementation
dependency, and a separate all-path, default-deny entry. It excludes pages,
layout, public assets, original redirects/rewrites, webhooks, account/provider
routes, Vercel configuration, .env and Git state. Only tracked lib/types source
and existing package lock are copied; no dependency install, build or network
operation is performed. The manifest binds the source commit, exact generated
route set and file hashes; it explicitly does not authorize deployment.

The dedicated proxy never falls back to ordinary handling on absent/partial,
expired, wrong-origin, invalid cohort or wrong Test key configuration. The seven
admitted methods retain the actual original MFA proxy and route-level signed Auth,
active-session, cohort, lease, resource and transaction writer guards. The only
pre-login exception is credential-free GET to the exact pinned HTTPS
/auth/native-captcha with full ready Test cohort/key pins and a distinct enabled
widget; the actual handler revalidates separately. No token, user session,
membership, or credential grant is created by the gateway. Stripe/Mux/original
Apple authorization vault credentials are not needed and their presence denies
the dedicated lane. The ordinary Stripe integration and provider prices are
unchanged.

For a disconnected source preparation, use a clean reviewed checkout at a
known exact commit and an unused output directory outside that checkout:

```sh
node ops/apple-review-api-only/materialize.mjs <source> <new-output> <exact-commit-sha>
node --test scripts/app-review-api-only.test.mjs
```

The exact route/helper/proxy/Next pins incorporate the independently merged #1948
scalar bootstrap and admission correction. Both Vercel deployment maps are not
copied into the artifact. Materialization binds their exact Git blob and SHA-256
to the approved clean source revision, requires the exact existing ignoreCommand
and canonical all-false map schema, and refuses missing required false holds,
wildcards or any true value. Adding another explicit false deployment hold does
not require re-pinning otherwise identical runtime source. The manifest records
both raw map digests. The executing materializer and dedicated proxy source also bind to the exact selected checkout; reviewed scalar membership and Apple service implementations are pinned. A deliberate later functional route/helper/Next change
requires fresh review and re-pinning.
Generation is source-only; no Vercel alias, project, deploy, environment variable,
provider, Test account, secret, key, DB or production change is implied.

Focused tests use the actual Next 16.4.5 matcher, actual gateway and original
proxy source (disconnected Auth/MFA and synthetic shape-only token fixtures).
They verify the seven exact methods, denial across arbitrary dynamic/static
paths, wrong issuer/origin/partial/production/provider config, exact credential-free
CAPTCHA, original MFA refusal, machine header denial, and source materialization
inventory. The generated route-only artifact passes strict TypeScript using the
existing installed dependencies. This is not a hosted or signed purchase proof.

Still held: explicit owner-approved isolated deployment and host/project/credential
provenance, Turnstile Test widget, live no-actor readiness, actual protected
reviewer enrollment and own-resource proofs, complete Home/profile/feed/chat and
other publicly described feature APIs, REST/RLS/Storage/Realtime isolation and
all paid-feature scope, then genuine reviewer access in an actual submitted
archive. Current Build32 production archive lacks a Review runtime selector,
and QA31.2 is a separate fixed-owner Sandbox acceptance build. A seven-endpoint
gateway alone does not make either archive safe for App Review submission.
Keep current Test registry disabled; App Review owns the exclusive Test lane. No new test,
build/OTA, purchase, provider, deployment, or ASC mutation authorized here.

## Protected Home/Feed scalar endpoint — source only

The exact seventh API route is POST `/api/mobile/review/home-feed` with no
body, query, cookie, arbitrary resource identifiers or machine credential.
It reuses the signed `app_review_home_text_feed_read()` scalar, never a raw
relation, provider call, service-role client or generic proxy. The existing
native Home/Feed direct scalar transport is unchanged; this API route also
permits the protected endpoint to be independently checked as part of the
same approved qualification, not a separate new test or feature.

The new dedicated Home/Feed gate is OFF unless
`HOOPCHECK_APP_REVIEW_HOME_FEED_ENABLED=true` on an exact Preview deployment.
Its configured and approved canonical API origins must match byte-for-byte,
and `HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256` must hold the same
independently reviewed origin receipt as #1995's protected environment and
immutable permit. The existing Test project origin, exact independently
pinned publishable/service key digests, nonstaff signed Auth/MFA, active
session, HMAC proof, database lease and scalar resource policies are all
required. The route rechecks origin, approval, reviewer, generation and
lease across the read. Missing, different or expired evidence denies. No
origin value is inferred from a request Host header, alias pattern, example
hostname or production environment. Before a live run, the operator must
independently verify the exact protected deployment source/host, actual
Test-only credentials, and receipt equality between endpoint and permit.
A fixed alias is not itself proof of immutable deployment identity. Keep the
endpoint and registry dark pending that review. No actual deployment,
enrollment or qualification is authorized by this source packet.

## Dormant owner-profile source slice

The isolated owner-profile scalar candidate is a separate Test-only rollback
artifact, not an installation. It pins the installed #1957 hook and scalar
billing read plus the exact existing own-only profile helper. Only a genuine
review subject with its current exact own-profile registry resource and bound
lease may call the new no-argument signed scalar. It reprojects ordinary profile
text/language fields for the approved synthetic Player and excludes avatar URLs,
moderation notes/staff identities, opaque notification settings, and unrelated records. Interests and favorites are existing own-profile text fields consumed by the editor; only scalar field values are returned. No table grants or
profile mutations are added. The native transport allows only this exact scalar
POST, and existing owner-profile/language reads choose it only inside the isolated
runtime. The existing ordinary paths and their fallback remain unchanged. The
reviewer's own player card never calls the ordinary public-player query. Other
player profiles, club/review records, feed, messages, notifications, account
mutation and privacy actions remain held until their exact synthetic resource
bindings and feature-specific scalar adapters are reviewed. No registry switch,
selector, enrollment, host, media, push, provider or credential creation is
approved by this source candidate. An actual complete reviewer journey and
matching native archive are still required before App Store submission.
