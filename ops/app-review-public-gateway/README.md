# Isolated App Review gateway candidate

This source-only materializer derives a separate app-authenticated API from the
existing protected API-only source. It leaves the protected project and ordinary
application source unchanged. No project, credentials, deployment, enrollment,
purchase, build or submission is created by running it.

The derived API keeps the existing exact route and method allowlist, signed Test
Auth verification, owner and session checks, database lease, HMAC cohort proof,
Test key pins, Sandbox billing checks and provider-secret exclusions. It removes
the protected deployment's unauthenticated readiness challenge. Its runtime
accepts only a distinct pinned project ID, the generated gateway hostname and a
preview deployment. The existing protected and production project IDs are denied.
The project ID supplied to the materializer must be independently verified as
belonging to the new dedicated project. This script cannot verify that fact.

Run the disconnected checks with

```sh
node --experimental-strip-types --test ops/app-review-public-gateway/materialize.test.mjs
```

After establishing the new project identity, materialize into a new directory
outside the clean source checkout with

```sh
node ops/app-review-public-gateway/materialize.mjs SOURCE NEW_OUTPUT EXACT_COMMIT NEW_PROJECT_ID
```

The manifest includes SHA-256 hashes of the generated files and explicitly marks
deployment as unauthorized. A synthetic project ID may be used for local tests
only. The source and generated artifact both require independent security review
before deployment. Verify current hosting coverage and a hard $0 incremental
spend limit before provisioning or deploying. Keep all provider credentials in
the server's protected secret store. Never place service keys or bypass tokens
in the app. Keep the existing protected project and production unchanged.
The materializer must match the exact source revision. Symlinked output parents
and output directories that contain the source checkout are rejected.

This candidate does not supply the native bootstrap, a submission-compatible
archive, live Test enrollment or proof of membership. The existing native entry
still uses the ordinary context, and the current isolated native entry is an
internal sign-in screen. Those gaps require separately reviewed source and the
approved build. Verify the same QA Player's genuine Sandbox membership and fresh
signed Home, HoopFeed and membership access before restoring Test exactly.
Only then save the working demo credentials securely in App Store Connect and
complete the launch checks for submission.
