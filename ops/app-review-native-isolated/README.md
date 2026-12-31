# Isolated native sign-in source

This source-only materializer creates a new disposable checkout from one exact,
clean Git commit. It refuses an existing destination, destinations inside Git
checkouts and a dirty or mismatched source revision. It never modifies the
source checkout or dispatches a build.

The generated entry registers a sign-in-only screen after selecting the pinned
Test context. It authenticates directly with Test Supabase Auth, verifies the
returned user, and keeps the session in memory only. An explicit action ends
only that Test session. It does not load the normal
router or access protected Preview APIs. The existing CAPTCHA challenge is
preserved when enabled; an unavailable or rejected challenge holds sign-in.
No Vercel bypass, service key, password or session is embedded.

The generated app has a separate bundle ID and scheme, no production EAS
project, production build/submit profiles, associated domains, push entitlement,
Sentry integration or OTA updates. EAS builds are deliberately blocked until a
separately provisioned and reviewed isolated EAS project ID is pinned in the
source. The production project ID is explicitly rejected. A separate signing
identity/provisioning and build authorization are required.

Run disconnected source checks with

    node --experimental-strip-types --test ops/app-review-native-isolated/materialize.test.mjs

After independent review, from a clean source checkout at the exact reviewed
commit, create a new directory outside all Git checkouts:

    node ops/app-review-native-isolated/materialize.mjs --create-isolated-checkout /absolute/path/to/new-directory FULL_REVIEWED_COMMIT_SHA

The command prints the source revision and generated file hashes. Its output
has no Git remote or repository metadata. A separately approved build process
must initialize and review that isolated checkout and its signing configuration.

This is an authentication-only entry. Full account/Home/Feed access still needs
a separately approved native access mechanism for the protected Preview, a
genuine same-owner Sandbox membership, signed actor sessions and an owner-issued
one-use permit. No qualification or Test writes are authorized by this source.
