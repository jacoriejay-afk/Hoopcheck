# F5 provider-reconciliation evidence wiring — design record (2026-12-25)

Companion to `docs/account-deletion-billing-retention-f5-decision-2026-12-25.md`
(decision **F5-20261225**, policy `hoopcheck-billing-retention-v1-owner-approved-20261225`).
That decision's implementation (PR #1820) made deletion step 5 confirm only on a
verified retention proof, but the preserve call carried `p_reconciliation: null`:
no provider stream with records could ever reconcile, so billing-bearing
accounts parked at step 5 by design. This wiring closes that gap for the
streams where a genuine provider check exists. It changes no gate: F5 stays
fail-closed, counsel confirmation is still required before production
installation, and activation still requires the owner's separate authorization.

## Where evidence is gathered

`lib/server/account-deletion-billing-evidence.ts`, invoked from
`preserveBilling` in `lib/server/account-deletion-production-scope.ts` after the
inventory is validated and before the preserve RPC. Gathering is server-side,
in the deletion worker process (GitHub Actions, environments
`hoopcheck-privacy-isolated` / `hoopcheck-privacy-production`), scoped to the
exact lease owner, and read-only end to end. Per invocation it returns the
`p_reconciliation` payload — `{<stream>: {status: "reconciled",
evidence_ref: "<stream>-recon:<sha256>"}}` for evidenced streams only — or
`null` when nothing could be evidenced (byte-identical to the pre-wiring
behavior). The `evidence_ref` is an opaque digest of the canonical evidence
summary; it is the only evidence value that persists (in
`billing_retention_reconciliations.evidence_ref`, by the candidate SQL's
design). No provider payload, customer id, or transaction id is logged or
stored. A stream that cannot be evidenced is simply absent from the payload,
the SQL records it `unreconciled`, step 5 parks, and the worker's existing
retry/backoff re-gathers fresh evidence on a later tick — no new scheduler,
no partial proof, and one stream's outage never blocks another stream's
gathering (each is independently fail-closed).

## Per-stream semantics

- **Stripe** — reconciled only when the Stripe API, read in this invocation
  for the account's customer, shows every object terminal: all subscriptions
  `canceled`/`incomplete_expired`, all invoices `paid`/`void`/`uncollectible`,
  and every dispute (found via the customer's charges) in a closed state
  (`won`/`lost`/`closed`/`warning_closed`/`charge_refunded`). The customer is
  resolved from `public.subscriptions.stripe_customer_id`, falling back to
  the subscription's customer, then to the trial checkout session's customer
  (trial-only accounts). Unresolvable customer, incomplete pagination
  (>10 pages), any non-terminal object, or any provider error → unreconciled.
- **Apple** — reconciled only when every original transaction id on the
  account's `public.apple_memberships` rows (recorded environment must match
  the configured environment) verifies through the App Store Server API with
  both signed payloads checked against the pinned Apple trust roots — the
  same verification standard as `lib/server/apple/proofs.ts` `currentStatus`,
  re-implemented here because that module is Next server-only and the worker
  runs in plain Node — and every subscription status is terminal: `2`
  (expired) or `5` (revoked). Status `1`/`3`/`4`, an unknown transaction, an
  identity mismatch (bundle, environment, or `appAccountToken` ≠ the account),
  or any error → unreconciled.
- **Ambassador** — unchanged. The gatherer never touches it; the preserve
  function reconciles it internally against the internal ledger sums.
- **Google Play** — reconciled only through the genuine Play Developer API
  client (added 2026-12-25, WS70), and **not exercisable today**: there is
  no Play developer account (organization creation is held for a D-U-N-S
  number) and no Play credential exists in any worker environment, so the
  client is never built and the stream behaves exactly as it did before
  the client existed. When configured, the client opens each of the
  account's sealed purchase-token envelopes from
  `public.play_purchase_claims` (the token vault's AES-256-GCM envelope,
  opened server-side by a mirror of `lib/server/play/token-vault.ts` —
  that module is Next server-only and the worker runs in plain Node; the
  raw token never leaves the client), then reads
  `purchases.subscriptionsv2` for the token and the `orders` resource for
  its latest order, mirroring `lib/server/play/production-verification.ts`
  (same RS256 JWT bearer exchange against
  `https://oauth2.googleapis.com/token`, scope
  `https://www.googleapis.com/auth/androidpublisher`, same strict
  response handling). The payload's obfuscated external account id must
  equal the claim's recorded `account_id`, and the license-test marker
  must match the worker's bound environment (present for the isolated
  project's test purchases, absent for production). A purchase is
  terminal only when its state is `SUBSCRIPTION_STATE_EXPIRED` or
  `SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED`, or
  `SUBSCRIPTION_STATE_CANCELED` with every line-item expiry lapsed
  (cancellation stops renewal but the entitlement runs to expiry), AND
  its latest order is settled (`PROCESSED` / `CANCELED` / `REFUNDED` /
  `PARTIALLY_REFUNDED`). Active, grace-period, on-hold, paused or pending
  subscriptions, a `PENDING` order, an unknown state, an unsealable
  envelope, an environment mismatch, or any provider error → unreconciled.
  While unconfigured — and for accounts whose Play rows are non-purchase
  bookkeeping only (intents, regions: no claimed purchase exists for
  Google to verify) — the gatherer performs the one verification that IS
  possible, the local ledger recount of the seven Play inventory tables
  against the inventory total, and still returns the stream unreconciled
  (outcome `provider_unavailable` when the ledger is consistent,
  `ledger_diverged` when it is not). No attestation is synthesized under
  any configuration. That is the honest posture, not a defect to be
  dressed up: in practice the Play stream is empty for every account
  today because Play billing was never activated, and the client cannot
  be exercised until a Play developer account and a read-only service
  account exist (the D-U-N-S gate).

## Credential homes

All read lazily from the worker's private runtime env per invocation;
importing the module reads nothing.

| Stream | Env names | Binding |
| --- | --- | --- |
| Stripe | `STRIPE_SECRET_KEY` | Key mode must match the worker's bound project: production project → live key, isolated project → test key (via `lib/stripe-key-mode.ts`). A restricted `rk_` key with read access to subscriptions, invoices, charges, disputes suffices. |
| Apple | `APPLE_IAP_ENABLED`, `APPLE_IAP_ENVIRONMENT`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_PRIVATE_KEY` | The existing App Store Server API configuration (same contract as `lib/server/apple/proofs.ts`). The private key must be stored as a plain PEM. |
| Play | `HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL`, `HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY`, `HOOPCHECK_PLAY_TOKEN_ENCRYPTION_KEY`, `HOOPCHECK_PLAY_TOKEN_INDEX_KEY` | The existing Play verification and token-vault contracts (`lib/server/play/production-verification.ts`, `lib/server/play/token-vault.ts`). Service-account email must be a `*.iam.gserviceaccount.com` address with read-only androidpublisher access; the private key a ≥2048-bit RSA PEM; the vault keys the distinct 64-hex encryption/index pair the claims were sealed under. Project binding decides the purchase environment exactly like Stripe: production project → production purchases, isolated project → license-test purchases. The package is the pinned `PLAY_PACKAGE` constant (`online.hoopcheck.app`), never env-supplied. **None of these exist in any environment today** — no Play developer account exists to issue them (D-U-N-S gate). |

**Owner actions required before this wiring can evidence anything in a live
environment** (none performed by the implementing change; secrets move only
through the owner's hands, workflow files only through the owner's web
session):

1. Add `STRIPE_SECRET_KEY` to both `hoopcheck-privacy-*` GitHub environments
   (test key in isolated, live restricted key in production) and map it —
   plus the five `APPLE_IAP_*` names — into the worker step env of
   `.github/workflows/account-deletion-private-worker.yml`. Until then the
   worker context holds neither credential and every non-empty Stripe/Apple
   stream stays unreconciled, exactly as before this wiring.
2. Optionally, when uploading `.github/workflows/account-deletion-billing-retention-fixture.yml`
   (the F5 fixture workflow from PR #1820), extend its scope step to also run
   `scripts/test-account-deletion-billing-evidence.mjs` so the evidence
   contract suite runs in CI alongside the scope suite.
3. Play (future — only once a Play developer account exists, which is held
   for the D-U-N-S number): create a service account in that Play account
   with read-only access to the androidpublisher API, add
   `HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL` /
   `HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY` and the token-vault pair
   `HOOPCHECK_PLAY_TOKEN_ENCRYPTION_KEY` /
   `HOOPCHECK_PLAY_TOKEN_INDEX_KEY` to both `hoopcheck-privacy-*` GitHub
   environments, and map the four names into the worker step env of
   `.github/workflows/account-deletion-private-worker.yml`. Until then the
   Play client is never built and a non-empty Play stream stays
   unreconciled, exactly as before the client existed. No service account
   or key is created by any code change — provisioning is an owner action
   in the Play Console and Google Cloud, in the owner's hands only.

## Tests

- `scripts/test-account-deletion-billing-evidence.mjs` — 14 cases against the
  gatherer factory with provider doubles substituted only at the
  client-interface boundary (the production module has no test path):
  stripe reconciled / unreachable / non-terminal / open dispute / customer
  resolution chain; apple reconciled / unknown transaction / non-terminal /
  environment mismatch; play unconfigured (consistent-vs-diverged ledger,
  never reconciled), play reconciled on fully terminal provider state with
  a digest ref, play unreconciled on live / not-yet-lapsed / unknown /
  unverifiable provider state and on a pending order, play with a
  configured client but no claimed purchases keeping the fail-closed
  recount outcome; ambassador untouched; unconfigured providers
  short-circuit before any read; mixed streams reconcile independently;
  the Supabase ledger reader's shapes (including the Play claims mapping)
  and fail-closed errors.
- Rehearsal Case 7 (`supabase/candidates/tests/account-deletion-billing-retention-proof.test.mjs`)
  — the SQL contract end to end: full evidence incl. Play verifies all four
  streams; the same account without Play evidence parks at the proof.
- All pre-existing suites unchanged and green: six-case rehearsal (now with
  Case 7), scope 15/15, neighboring deletion suites, privacy-entry 5/5.

## What this does not do

No live installation (isolated install remains Phase A of
`f5-install-activation-sequence-2026-12-25.md`, via the owner's browser
session), no production change, no arming, no credential creation or
rotation, and the held Apple vault key is untouched (it belongs to step 6
token revocation, a different surface from this step-5 evidence).
