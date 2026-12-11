# ER-2 — Android + Google Play Billing: acceptance track (2026-12-10)

Status legend: **CODE** = implemented in this repo with tests; **CONSOLE** =
owner step in Play Console (cannot be done from code); **DEVICE** = must be
proven on a physical Android device / license-test account; **SERVER** =
server wiring that needs a reviewed production change beyond this branch.

## What already existed (verified by file inspection, not assumed)

- Native BillingClient module (real Google Play Billing Library, not a
  stub): `apps/mobile/modules/hoopcheck-play-billing/android/src/main/java/
  expo/modules/hoopcheckplaybilling/` — `HoopcheckPlayBillingModule.kt`,
  `PlayBillingRuntimeModule.kt`, `PlayPurchaseOperations.kt`,
  `PlayPurchaseSession.kt`; JS surface in the module's `runtime.ts` /
  `index.ts`. The launch path is held by a hard-coded native gate,
  `signedSandboxAccepted = false` in `PlayBillingRuntimeModule.kt`.
- Purchase coordinator + recovery journal (test-scoped):
  `apps/mobile/src/native/playPurchaseCoordinator.ts`,
  `playRecoveryJournal.ts`, `playRecoveryStorage.ts`,
  `playSandboxBridge.ts`, `playSandboxTransport.ts`, `playNativeRuntime.ts`.
- Server test stack: `app/api/mobile/play/purchases/verify/route.ts`
  (test-only endpoint, second-switch gated), `lib/server/play/`
  (`verification.ts` — real Developer API client pinned to test +
  isolated Supabase; `acknowledgment.ts`, `test-fulfillment.ts`,
  `token-vault.ts` — the vault already supports scope "production"),
  `app/api/mobile/purchases/{config,intent,sync}/route.ts`.
- Catalog: `lib/billing/play-products.ts` (package `online.hoopcheck.app`,
  products `hoopcheck.pro` / `hoopcheck.premium`, base plans
  monthly / six-month / annual), `lib/billing/play-catalog.ts`,
  `lib/billing/play-subscription.ts` (classifier already supports
  environment "production").
- Tests: `scripts/test-play-*.mjs` (12 files) and Android workflows
  `.github/workflows/android-{billing-2,highlight-native,play-native,
  play-ownership}.yml`.

## What this branch adds (CODE — done, with tests)

1. Coordinator + journal generalized to an environment scope (default
   "test", existing behaviour and tests unchanged): production scope
   requires production-scoped server evidence
   (`production_launch_authorized`, `production_fulfillment_confirmed`).
2. `apps/mobile/src/native/playProductionTransport.ts` — production
   transport; only `https://hoopcheck.online` (or subdomains) is reachable
   (the sandbox transport's host rule inverted).
3. `apps/mobile/src/native/playProductionBridge.ts` +
   `playProductionRuntime.ts` — production bridge/runtime wired to the
   coordinator, the production recovery journal (separate SecureStore key
   `hoopcheck.play.production.recovery.v1`), and the native module ports.
   Still double-held: app flag
   `EXPO_PUBLIC_HOOPCHECK_PLAY_PRODUCTION_ENABLED` AND the native
   acceptance gate.
4. `lib/server/play/production-verification.ts` — production Developer API
   verification client: RS256 service-account JWT → OAuth → 
   `purchases.subscriptionsv2.get`, classified in "production" mode
   (license-test purchases are invalid in production), plus an
   acknowledge method that re-verifies before POSTing
   `purchases.subscriptions:acknowledge`. Fail-closed gates:
   `HOOPCHECK_PLAY_PRODUCTION_VERIFICATION_ENABLED=true`,
   `HOOPCHECK_PLAY_ENVIRONMENT=production`, `VERCEL_ENV=production`,
   production Supabase host, and well-formed service-account credentials
   in env. Absent credentials = unavailable, never a fallback.
5. `lib/server/play/production-fulfillment.ts` — production fulfillment
   orchestration (authorize → verify → seal → claim → grant → re-verify →
   acknowledge → reconcile), the production mirror of
   `test-fulfillment.ts`, with all adapters injected.
6. Tests: `scripts/test-play-production-verification.mjs` (5 tests),
   `scripts/test-play-production-bridge.mjs` (5 tests); the full existing
   `scripts/test-play-*.mjs` suite still passes.

## Acceptance residue — NOT code-complete until these are done

### CONSOLE (owner, Play Console — external, never automatable from here)
- [ ] Create subscription products matching the App Store Connect catalog:
      `hoopcheck.pro` — monthly $4.99, six-month $26.99, annual $50.90;
      `hoopcheck.premium` — monthly $9.99, six-month $53.99, annual $101.99;
      base plan ids exactly `monthly`, `six-month`, `annual`, auto-renewing.
      ⚠ PRICE MISMATCH TO RECONCILE FIRST: `lib/billing/play-products.ts`
      currently records six-month USD minors as 2695 / 5395 ($26.95 /
      $53.95) while ASC charges $26.99 / $53.99. The production regional
      catalog check compares Google-reported prices against `usdMinor`, so
      console, ASC and code must be brought into agreement deliberately —
      do not create the six-month base plans until the owner picks the
      canonical price.
- [ ] Create the Google Cloud service account for the Play Developer API,
      grant it access to the app in Play Console (Users and permissions),
      and install its email + private key + the account HMAC key as server
      env (`HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL`,
      `HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY`,
      `HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY`). Credentials are an owner step;
      no credential is ever committed or pasted into chat.
- [ ] Add license tester accounts (Play Console → License testing) for
      device acceptance.
- [ ] Upload a signed AAB to an internal testing track so BillingClient
      can connect (billing does not work from a dev client / sideload).

### SERVER (reviewed production wiring, separate change)
- [ ] Production runtime endpoints `/api/mobile/play/runtime/{identity,
      issue,consume,sync,replacement}` do not exist yet (the sandbox
      transport points at the same paths on a non-production origin).
      Implement them on the production deployment, backed by
      `production-verification.ts` + `production-fulfillment.ts`.
- [ ] Claim/fulfillment DB adapter: the restored production schema
      contains NO `play_*` claim tables (verified against
      hoopcheck-schema-full.sql, SHA-256 b6c55d64…). A migration adding
      the claim/receipt tables (unique token fingerprint, generation,
      RLS, least-privilege grants) plus the `membership_entitlements`
      grant transaction is required before `reconcileProductionPurchase`
      can be wired to a route. Do NOT reuse the test schema.
- [ ] RTDN (real-time developer notifications) production subscription:
      `lib/server/play/rtdn.ts` + notification worker exist for the test
      stack; production Pub/Sub topic + push endpoint are owner/console
      steps.

### NATIVE / DEVICE
- [ ] Native production acceptance: `signedSandboxAccepted` is a sandbox
      gate. A production build needs its own reviewed native acceptance
      (rename/split the gate) before `playProductionRuntime` can ever see
      `isAccepted() === true`. This is deliberately NOT flipped by this
      branch.
- [ ] Device test plan (license tester, internal track build):
      fresh purchase (each product/base plan), upgrade pro→premium and
      downgrade premium→pro (replacement modes), cancel in Play Store →
      grace/expiry reflected after sync, restore on second device,
      purchase while offline → recovery journal completes on reconnect,
      account switch mid-purchase → held, deletion-frozen account → held.
- [ ] Run the Android workflows (`android-play-native.yml`,
      `android-play-ownership.yml`) on the production-flavoured build.

## ER-2 completion statement

Code-complete in this branch: production bridge + transport + runtime,
production server verification (verify + acknowledge), production
fulfillment orchestration, environment-scoped coordinator/journal, and
their tests. Acceptance (console products + service account, server
runtime routes + claim-table migration, native production gate, device
runs) remains open and is enumerated above — none of it is faked or
stubbed as done.
