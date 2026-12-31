# Isolated native reviewer sign-in

This is a source-only overlay for a separately approved internal build. The
ordinary HoopCheck entry, production app identity and production EAS profile
remain unchanged in the repository. No build, update, deployment, qualification
or Test write is triggered by this code.

The overlay pins the independently cleared v2 attestation B, immutable Preview
origin and matching Test publishable key. It verifies the B digest, key digest
and exact source preimages before generating an entry that selects the Review
context before importing Expo Router. The isolated app has a different bundle
identifier and URL scheme, no production associated domains or push
entitlement, and Expo Updates disabled. It never embeds a Vercel bypass,
service key, user password or session token.

For source verification, run

    node --experimental-strip-types --test ops/app-review-native-isolated/materialize.test.mjs

For a separately approved build, use a clean, distinct checkout of the exact
reviewed commit. Run the materializer from another checkout containing the
same reviewed source:

    node ops/app-review-native-isolated/materialize.mjs --write-isolated-checkout /absolute/path/to/disposable-checkout FULL_REVIEWED_COMMIT_SHA

The command only modifies that disposable checkout and reports output hashes.
It does not build or dispatch anything. Review the generated hashes, isolated
signing/provisioning and build configuration before any separately authorized
build. The new app identity needs its own provisioning. A Test account must
already exist and be authorized for the intended use.

Password sign-in goes directly to the pinned Test Auth project. Protected
Preview API access still requires an independently approved native access
mechanism; the app must never embed the runner's deployment-protection bypass.
The existing Home/Feed qualification remains held until that access, genuine
same-owner Sandbox membership, signed actor sessions and the owner-issued
one-use permit are verified. Do not enable qualification from this overlay.
