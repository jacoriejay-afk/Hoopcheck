# Native review gateway integration candidate

This is a source-only overlay for the existing iPhone app. It keeps the app's
ordinary configuration, bundle ID, signing configuration and router intact.
The ordinary launch uses its existing environment. A cold launch from
`hoopcheck://app-review` selects the pinned Test context before importing
Auth or the router. A separate SecureStore marker resumes that context on
subsequent cold launches. The link grants no account access. The gateway still
requires the designated signed account, live lease and genuine Sandbox
membership.

The review-only sign-in screen offers an exit after the current session has
ended. The app must then be closed and reopened to select the ordinary
context. Review sign-out is restricted to the local session, preserving other
sessions. Existing review transport restrictions still apply to unsupported
features.

## Current state

`approved-pin.mjs` is deliberately null. The planner cannot produce an
approved overlay until the real immutable gateway deployment, source manifest,
independent security review and verified $0 hosting evidence are pinned in
source. Synthetic pins in tests have no authorization value. The command
`node ops/app-review-native-gateway/overlay.mjs` reports the hold and exits
nonzero while the pin is absent.

Run the disconnected checks with

```sh
node --experimental-strip-types --test ops/app-review-native-gateway/overlay.test.mjs
```

The overlay planner returns source text only. It does not alter a checkout,
build or sign an app, deploy an API, enroll an account, write Test data, or
submit to Apple. A separately reviewed build process must apply the exact
approved overlay to a clean isolated checkout and verify the intended App Store
bundle, signing, entitlements and build configuration. Do not run an ordinary
production build profile from a generated checkout without that review.

Before submission, verify the actual signed QA Player on the intended build,
including Home, HoopFeed and membership, negative access, and exact Test
restoration. Save working demo credentials and launch instructions in App Store
Connect only after those checks pass. The local type check uses a synthetic pin
and does not establish a working device build.
