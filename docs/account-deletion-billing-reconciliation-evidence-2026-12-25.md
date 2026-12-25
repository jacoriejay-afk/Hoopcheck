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
- **Google Play** — **never reconciled by this wiring, deliberately.** There
  is no Play developer account (organization creation is held for a D-U-N-S
  number) and no Play credential exists anywhere, so no genuine provider
  check is possible today. The gatherer performs the one verification that
  IS possible — a local ledger recount of the seven Play inventory tables
  against the inventory total — and still returns the stream unreconciled
  (outcome `provider_unavailable` when the ledger is consistent,
  `ledger_diverged` when it is not). No attestation is synthesized. The
  candidate SQL already accepts Play evidence through the same
  `p_reconciliation` contract (proven by rehearsal Case 7), so a future
  genuine Play source needs no schema change — but until one exists, a
  non-empty Play stream parks at step 5. That is the honest posture, not a
  defect to be dressed up: in practice the Play stream is empty for every
  account today because Play billing was never activated.

## Credential homes

All read lazily from the worker's private runtime env per invocation;
importing the module reads nothing.

| Stream | Env names | Binding |
| --- | --- | --- |
| Stripe | `STRIPE_SECRET_KEY` | Key mode must match the worker's bound project: production project → live key, isolated project → test key (via `lib/stripe-key-mode.ts`). A restricted `rk_` key with read access to subscriptions, invoices, charges, disputes suffices. |
| Apple | `APPLE_IAP_ENABLED`, `APPLE_IAP_ENVIRONMENT`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_PRIVATE_KEY` | The existing App Store Server API configuration (same contract as `lib/server/apple/proofs.ts`). The private key must be stored as a plain PEM. |
| Play | — | None exist. See above. |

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

## Tests

- `scripts/test-account-deletion-billing-evidence.mjs` — 11 cases against the
  gatherer factory with provider doubles substituted only at the
  client-interface boundary (the production module has no test path):
  stripe reconciled / unreachable / non-terminal / open dispute / customer
  resolution chain; apple reconciled / unknown transaction / non-terminal /
  environment mismatch; play consistent-vs-diverged ledger, never reconciled;
  ambassador untouched; unconfigured providers short-circuit before any read;
  mixed streams reconcile independently; the Supabase ledger reader's shapes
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
