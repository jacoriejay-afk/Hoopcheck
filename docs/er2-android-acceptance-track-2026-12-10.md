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
  `index.ts`. The launch path was held by a hard-coded native gate,
  `signedSandboxAccepted = false` in `PlayBillingRuntimeModule.kt`
  (split per scope 2026-12-11 — see item 11 below).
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

## ER-2 completion pass (2026-12-11, code-side residue closed)

7. Production runtime endpoints now exist:
   `app/api/mobile/play/runtime/{identity,issue,consume,sync,replacement}/route.ts`,
   thin routes over `lib/server/play/production-registration.ts` →
   `production-runtime.ts` (handler + runtime, production mirrors of the
   disposable pair) → `production-intent-request.ts`,
   `production-session.ts` (production session authorizer + cross-provider
   conflict guard, built on the same `appleRequest` Auth/MFA/active-session
   checks), `production-catalog.ts`, and `production-db.ts`. The gates are
   layered and fail closed: `HOOPCHECK_PLAY_PRODUCTION_RUNTIME_ENABLED`,
   `validPlayProduction(env)`, env-only service-account/vault credentials,
   and the DB-side `play_billing_config` gate (below). Reconcile-on-launch
   and reconcile-on-purchase are the same `sync` entry and both flow
   through claim → fulfill → re-verify → acknowledge → reconcile exactly
   once. The production verification client also gained
   `readRegionalCatalog` + `parsePlayProductionRegionalCatalog` (US prices
   must equal the canonical `usdMinor` values or the read fails).
8. Claim-table migration `supabase/migrations/20261210150000_er2_play_production_claims.sql`:
   `play_billing_config` (singleton, `enabled=false` by default),
   `play_purchase_claims` (fingerprint PK — a token is claimed exactly
   once; replays return `already_claimed`, foreign owners
   `foreign_owner`, catalog mismatches `catalog_conflict`, never a second
   fulfillment), `play_purchase_intents`, `play_purchase_replacements`,
   `play_fulfillments` (immutable per-generation receipts), and
   `play_memberships` (the durable grant, written in the same transaction
   as the receipt). RLS is enabled + forced on every table; anon and
   authenticated have no grants at all; all writes go through
   service-role-only SECURITY INVOKER RPCs gated on the config row.
   `membership_sources` gains a `google_play` branch mirroring the Apple
   branch verbatim (36-hour verified freshness, config gate) — while the
   config row is disabled it yields only expired/free rows, so no live
   entitlement changes until the owner enables Play billing.
   REHEARSED on a disposable PostgreSQL 17.5 instance (database
   `rehearsal`, prerequisite tables reproduced from the schema export):
   migration applied cleanly, `supabase/tests/er2_play_production_claims_isolated.sql`
   passed in full (anon denial, config-off fail-closed, intent
   issue/consume-once, claim/replay/foreign/catalog outcomes, idempotent
   fulfill generations, confirm/reconcile), and a separate 8-connection
   concurrent-claim check produced exactly one `claimed`, three
   `already_claimed`, four `foreign_owner`, and one claim row. NOT
   rehearsed against the full restored export (the disposable full-restore
   environment from the Dec 10 schema phase was not present on this
   machine); the migration touches only new tables plus the
   `membership_sources` view reproduced from the export.
9. Billing security tests `scripts/test-play-production-runtime.mjs`
   (8 tests, wired into `npm run test:play-production`): happy-path
   reconcile-on-purchase + replay (one grant, one receipt), foreign-owner
   claim conflict, concurrent claims (one grant), verification failure
   modes (invalid state, expired, wrong product, malformed token),
   fail-closed gates (disabled runtime, throwing/absent production
   transport, test-environment client construction), production-only
   intent evidence (sandbox quotes rejected, intent consume-once), and
   handler origin/path/body strictness. Full `scripts/test-play-*.mjs`
   suite: 15 files, all passing. Root and mobile `tsc --noEmit` pass.
10. Pricing: the owner has since decided the canonical six-month prices
    are Pro $26.95 / Premium $53.95 — `lib/billing/play-products.ts` is
    correct as-is and unchanged. The Play Console products (CONSOLE
    below) must be created at $26.95 / $53.95 to match; the ASC $26.99 /
    $53.99 values remain App Store-only.

## ER-2 final technical closure (2026-12-11)

11. Native production track completed in code:
    - The native acceptance gate is split per scope
      (`sandboxAccepted` / `productionAccepted`, both shipped false;
      every native entry point takes and checks its scope). The
      production factory can now be accepted independently of the
      sandbox scope by the reviewed native production acceptance —
      the flip itself remains an owner/device acceptance act, not
      made here.
    - Native storefront-country supply for H1 (see the H1 hold above):
      `getStorefrontCountry` on the runtime module (BillingClient
      `getBillingConfigAsync`, one-shot, read-only, fail-null),
      threaded through `playProductionRuntime` into the production
      bridge's issue request under strict alpha-2 validation.
    - Migration `20261211120000` (H1/H2) is now PG17
      restore-rehearsed on a fresh disposable restore of the canonical
      schema export: apply, object/grant verification, authorization
      checks (anon/authenticated denied on the new tables and RPCs;
      config-off fail-closed), the isolated functional suite
      (`supabase/tests/er2_play_policy_h1_h2_isolated.sql` — region
      roundtrip + intent binding, replacement happy path, replay
      idempotency, fork/foreign/unclaimed/self all refused with no
      writes), an 8-connection concurrent-supersession stage (exactly
      one fulfillment; one ledger row, one grant, one receipt), the
      EXACT rollback
      (`supabase/tests/er2_h1h2_migration_20261211120000_rollback.sql`)
      returning the schema fingerprint to the post-`20261210150000`
      baseline, and a clean re-apply reproducing the post-migration
      fingerprint. One physical nuance, recorded honestly: after
      rollback + re-apply, the re-added `region_code` column carries
      attnum 13 instead of 12 (the dropped column's attnum tombstone —
      inherent to PostgreSQL ADD/DROP COLUMN); the logical schema
      (name-keyed columns, functions, policies, ACLs) is identical.

## Acceptance residue — NOT code-complete until these are done

### OPERATIONAL HOLDS (fail-closed in code; owner decisions, prepared 2026-12-11)

- [x] **H1 — Region source. DECIDED + IMPLEMENTED 2026-12-11** (owner
      adopted the recommended policy, subject to verified Play policy
      compliance — confirmed against Google's published Developer API
      reference and Play guidance; see
      `~/workspace/hoopcheck-er2-h1h2-implementation-record-2026-12-11.md`).
      `registerPlayProductionRuntime` now
      wires `createPlayApprovedRegionResolver`
      (`lib/server/play/production-region.ts`): region of record from
      the most recent server-verified purchase (stored by the
      fulfillment path in `play_account_regions`, migration
      `20261211120000`), gated Play storefront fallback for quoting
      only, fail-closed on absence/conflict; fulfillment requires the
      verified token's `regionCode` to equal the region bound to the
      intent. Still gated off end-to-end by
      `HOOPCHECK_PLAY_PRODUCTION_RUNTIME_ENABLED` +
      `play_billing_config.enabled` (both owner-flipped in production).
      Client supply point for the fallback hint: RESOLVED 2026-12-11
      (final technical closure) — the native runtime module now exposes
      `getStorefrontCountry` (BillingClient billing config, one-shot,
      read-only, fail-null), `playProductionRuntime` supplies it to the
      production bridge, and the bridge attaches it to the issue
      request only when it is a well-formed alpha-2 code (never on
      consume, never persisted, never part of the quote). Bridge tests
      cover present/absent/malformed/failing supplier paths.
- [x] **H2 — Linked-token classification. DECIDED + IMPLEMENTED
      2026-12-11** (same adoption + compliance confirmation). The
      five-rule classifier (`lib/server/play/production-replacement.ts`)
      now runs in the sync path for linked tokens:
      `classifyPlayProductionLinkedSubscription` +
      `verifyLinked` surface the provider-attested predecessor, and
      fulfillment goes through the atomic supersession RPC
      `play_fulfill_production_replacement` (migration `20261211120000`)
      — exactly-once claim + grant + predecessor retirement +
      supersession record in one transaction. `held_review` performs
      no write and never touches the predecessor's entitlement;
      forked chains surface as rejected_replay. The `held_review`
      review surface (decision sub-item ii) remains the documented
      recommendation — a billing-specific review list — as a follow-on;
      v1 records held outcomes as sync outcome `held` only. Proration
      stays at Google defaults (sub-item iii), unchanged.

### CONSOLE (owner, Play Console — external, never automatable from here)
- [ ] Create subscription products matching the canonical catalog in
      `lib/billing/play-products.ts`:
      `hoopcheck.pro` — monthly $4.99, six-month $26.95, annual $50.90;
      `hoopcheck.premium` — monthly $9.99, six-month $53.95, annual $101.90;
      base plan ids exactly `monthly`, `six-month`, `annual`, auto-renewing.
      (Owner decision 2026-12-11: canonical prices are $26.95 / $53.95
      six-month and $50.90 / $101.90 annual, exactly as `usdMinor` in
      `play-products.ts`; the ASC $26.99 / $53.99 / $101.99 values are
      App Store price-grid differences only and do not apply to Play.
      The production regional catalog check compares Google-reported US
      prices against `usdMinor`, so console prices must match the code
      values exactly. — Corrected 2026-12-11: this checklist previously
      printed the ASC Premium annual $101.99 for Play in error.)
- [ ] Create the Google Cloud service account for the Play Developer API,
      grant it access to the app in Play Console (Users and permissions),
      and install its email + private key + the account HMAC key as server
      env (`HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL`,
      `HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY`,
      `HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY`). Credentials are an owner step;
      no credential is ever committed or pasted into chat.
- [ ] Add license tester accounts (Play Console → License testing) for
      device acceptance.
- [ ] Approve a Play internal-track AAB for a release-like distribution
      check. Registered license testers may use a matching-package debug
      sideload for the isolated sandbox when the native sandbox scope is
      separately accepted; that is not a production purchase test. See
      [Google’s test environment setup](https://developer.android.com/google/play/billing/test/setup).

### SERVER (reviewed production wiring, separate change)
- [x] Production runtime endpoints `/api/mobile/play/runtime/{identity,
      issue,consume,sync,replacement}` — implemented 2026-12-11 (see
      "ER-2 completion pass" above), backed by
      `production-verification.ts` + `production-fulfillment.ts`.
      Code-complete; NOT deployed, and every gate ships off.
- [x] Claim/fulfillment DB adapter + migration — implemented 2026-12-11
      (migration `20261210150000`, rehearsed on disposable PG 17.5; see
      above). The production schema was NOT touched; applying the
      migration and flipping `play_billing_config.enabled` remain
      separate owner-authorized production steps. The test schema was
      not reused.
- [ ] RTDN (real-time developer notifications) production subscription:
      `lib/server/play/rtdn.ts` + notification worker exist for the
      isolated test stack only. A production durable ingress/worker and
      refund/renewal integration are separate release-blocking code
      requirements; creating a Pub/Sub topic alone will not close them.

### NATIVE / DEVICE
- [ ] Native production acceptance: the gate is now SPLIT per scope
      (2026-12-11, final technical closure) — `PlayBillingRuntimeModule`
      carries `sandboxAccepted` and `productionAccepted` as separate
      constants, both shipped false, with every native entry point
      scope-checked (`isAccepted(scope)`, `launchReviewed(scope, …)`,
      `restoreReviewed(scope, …)`); the sandbox factory consults only
      the sandbox gate and the production factory only the production
      gate. What remains is the acceptance ACT itself: a reviewed
      production change flipping `productionAccepted` to true (with
      signed license-test evidence and provider/DB acceptance) before
      `playProductionRuntime` can ever see `isAccepted("production")
      === true`. The flip is deliberately NOT made by this branch.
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
production server verification (verify + acknowledge + regional
catalog), production fulfillment orchestration, environment-scoped
coordinator/journal, the production runtime routes
(`/api/mobile/play/runtime/*`) wired through the claim path, the
claim-table migration (rehearsed on disposable PG 17.5), and their
tests. Acceptance that remains open is owner/external only: Play
Console products + service account + license testers, applying the
migration and enabling `play_billing_config` in production, deploying
the routes with production env, the native production gate, and device
runs — none of it is faked or stubbed as done.


## Build 25 production corrections and owner acceptance order

The release Android Membership screen now selects the production client only
for the canonical HoopCheck HTTPS API on a non-debug Android build, when the
existing app environment flag and immutable native **production** acceptance
both independently pass. Debug Android remains signed-sandbox only; private
Build 25 profiles explicitly forbid production Play. Restored purchases refresh
the owner-verified membership API, which recognizes `google_play`; no UI state
or native purchase callback can grant access. Canonical catalog prices, Apple
and Stripe products, role access, and no-offer Play purchase policy are unchanged.

A valid linked Play upgrade/downgrade now acknowledges via a linked-only
verifier bound to the exact durable receipt, region, expiry and predecessor.
The server rechecks the same provider evidence after acknowledgement and
reconciles the exact receipt before returning a confirmation. Same-owner
already-fulfilled linked purchases can be a verified predecessor for later
changes. Foreign, stale, changed, test-mode and unmatched receipts remain held.

1. **Play Console:** Under **Monetize with Play → Products → Subscriptions**,
   verify `online.hoopcheck.app`, `hoopcheck.pro`, `hoopcheck.premium`, and
   auto-renewing base plans `monthly`, `six-month`, `annual`. Verify the
   existing US price grid ($4.99/$26.95/$50.90 and $9.99/$53.95/$101.90)
   and approved regional pricing. The Play quote/verification path here uses
   a regular auto-renewing base plan, not an unapproved offer, trial or
   installment. Confirm the business has not changed any current products.
2. **Google Cloud and Play Console → Users and permissions:** Enable the
   Android Publisher API on the approved project. Use a dedicated service
   account, restrict it to this app where possible, and verify the necessary
   **View financial data, orders, and cancellation survey responses** and
   **Manage orders and subscriptions** permissions. Use the protected server
   credential store for `HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL`,
   `HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY`,
   `HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY`, `HOOPCHECK_PLAY_TOKEN_ENCRYPTION_KEY`
   and `HOOPCHECK_PLAY_TOKEN_INDEX_KEY`. Do not paste them in chat, change
   established keys without reviewed rotation, or ship them in the app.
   See [Google Play Developer API setup](https://developers.google.com/android-publisher/getting_started).
3. **Isolated device evidence:** Approve license testers in Play Console →
   **Settings → License testing** and the isolated scheme separately. Test
   priced confirmation, cancellation, pending recovery, restore on a second
   device, and both approved cross-tier changes against sandbox credentials
   and test cards. Production verification intentionally rejects license-test
   purchases; never turn on production and assume a license test demonstrates
   production settlement. Separately authorize the signed distribution pass.
4. **Production server hold:** Complete and rehearse the production provider
   notification ingress, durable de-duplication/queue, fresh provider reads,
   generation-fenced renewal/refund/revocation reconciliation, and erasure
   compatibility before enabling production. For the approved deployment then
   configure a dedicated Pub/Sub topic under Play Console → **Monetization
   setup → Real-time developer notifications**, Google Play publisher permission
   and authenticated delivery; record a test receipt plus renewal, grace,
   expiry, refund/revoke and rejected/unbound-token evidence. Do not point
   production Pub/Sub at the isolated test handler. Existing 36-hour freshness
   gating is not a substitute for a renewal/refund worker.
   See [Google Play RTDN setup](https://developer.android.com/google/play/billing/getting-ready#rtdn).
5. **Separate release approvals:** Verify exact-head Android compile, optional
   sandbox migration rehearsal, and the discovered production schema before
   any production release authorization. The server env
   `HOOPCHECK_PLAY_PRODUCTION_RUNTIME_ENABLED`,
   `HOOPCHECK_PLAY_PRODUCTION_VERIFICATION_ENABLED`,
   `HOOPCHECK_PLAY_ENVIRONMENT=production`, production project origin and
   `play_billing_config` remain independent gates. The mobile production
   flag `EXPO_PUBLIC_HOOPCHECK_PLAY_PRODUCTION_ENABLED` and immutable native
   acceptance remain off until the separately approved signed decision.
   No build, provider operation, migration execution or production activation
   is authorized here.
