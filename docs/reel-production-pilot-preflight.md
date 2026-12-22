# Production HoopReels owner acceptance — bounded pilot

Owner authorized a maximum of ten submissions on 2026-12-18, conditional on verifying the production worker and Mux moderation/provider path. The existing isolated worker is hard-pinned to the test database and development Mux environment. Do not repoint it.

## Read-only prerequisite workflow

Create a protected GitHub Actions environment named `hoopcheck-reels-production-pilot`, restricted to production main with owner review, and configure the following environment-scoped credentials using the GitHub secret fields (never paste their values into code or logs):

- `REEL_PRODUCTION_SERVICE_ROLE_KEY`: the production Supabase service-role credential.
- `REEL_PRODUCTION_MUX_TOKEN_ID` and `REEL_PRODUCTION_MUX_TOKEN_SECRET`: credentials for the approved production Mux environment, not the test environment.
- `HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID` and `HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME`: exact approved environment identity variables.
- `HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED=true`: explicit approval variable.

On main, dispatch **Reviewed Reel production pilot preflight**. The workflow runs regression tests, checks FFmpeg and FFprobe, verifies the credential's actual Mux identity and Video permissions, then verifies the private production video bucket and empty durable catalog. No clip is sent to Mux; no external moderation job is started.

## Production worker (source)

The production worker now exists as source: `scripts/run-production-reel-worker.mjs` dispatches one explicit operation (`upload`, `resume`, `moderation` or `cleanup`) for one post to `lib/hoopreels/production-reviewed-worker.mjs`. It is the mirror image of the isolated direct worker: hard-pinned to the production project (`lib/server/production-worker-project.mjs`), it refuses every other origin, including the isolated acceptance project, and it verifies the approved production Mux environment identity (`lib/hoopreels/production-mux-identity.mjs`) before any provider call. There is no scheduler, no web route and no automatic retry; an ambiguous provider outcome is held for reconciliation and never replayed.

Every gate defaults off, and the worker returns `held` before any database or provider call unless the processing gates are all exactly `true`: `HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED`, `HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED`, `HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED` and `HOOPREELS_DIRECT_MUX_BUDGET_APPROVED`, plus the production environment identity variables above and `MUX_TOKEN_ID`/`MUX_TOKEN_SECRET` for the production environment. Cleanup mode additionally requires `HOOPREELS_PROVIDER_CLEANUP_ENABLED=true`. The whole configuration is re-asserted before and after every step. Production processing is never automated: the isolated auto-publish switch is refused outright, moderation always ends in human review, and the worker never publishes — durable publication stays behind `HOOPREELS_DURABLE_PUBLICATION_ENABLED` on the separate catalog/publication path. Provider cleanup deletes the Mux upload/asset only; it does not erase Robots job data, so a confirmed cleanup is never a completed privacy erasure.

Caps on this path: Mux uploads use Basic quality, a 1080p maximum resolution tier and a single signed playback policy; media over the reviewed 60-second / 1080p inspection limits is rejected before any provider call; each asset gets exactly one Robots moderation job before human review; and the claim contract's lifetime budget (database default 0, ceiling 10) plus the intake fence below cap the pilot at ten accepted submissions — a claim beyond the fence returns no work and the worker reports `held`. Offline contract tests: `scripts/test-production-reviewed-reel-worker.mjs`.

Spend is controlled in the application, not by Mux dashboard alerts, which are not a hard cap. Before claiming new work the worker reads the durable production spend ledger (review-only candidate `supabase/candidates/hoopreels_production_spend_review_only.sql`: monthly totals plus one idempotent entry per post and chargeable kind) and records a conservative estimated charge for every completed submission and moderation job. The effective spend is the larger of the worker's estimated ledger and any provider-reported usage figure an operator reconciliation has written to the ledger. Processing holds — it does not fail open — when the running total plus the next operation's estimate would exceed the monthly cap, and any errored, malformed or stale-month readback holds processing rather than assuming headroom. The cap is configuration (`HOOPREELS_PRODUCTION_MONTHLY_CAP_USD`), defaults to the approved $100/month, and the code refuses any configured cap above that approved ceiling; raising the ceiling is an owner decision recorded in code. Estimates use Mux's published pay-as-you-go rates rounded up (Basic encoding included, storage $0.03 per stored minute per month, delivery $0.0012 per delivered minute with a 100-view allowance, one Robots moderation job fenced at $0.25) at the 60-second clip ceiling, so the ledger overstates rather than understates real spend; re-verify the rates at enablement. Cleanup mode is exempt from the spend gate: it only removes provider assets and cannot add spend.

The worker is source only. It is not wired into any workflow and must not be dispatched until the steps below pass: the read-only preflight receipt, installation of the intake fence candidate, and the production Mux identity, moderation and cleanup acceptance.

## Before a paid operation
- Confirm the preflight receipt, the production worker and cleanup path above, and a production account-scoped submission fence with a global maximum of ten accepted owner-pilot submissions. The existing lifetime budget constrains worker claims, not submissions; do not open intake globally.
- The owner must expressly submit an eligible, approved video with processing consent. Independently verify the exact source and digest against that submission.
- Leave catalog, public release and isolated auto-publication held. The existing automatic approval path is isolated-only; production AI moderation and publication acceptance are distinct.
- Reconcile each exact provider upload, moderation result and cleanup receipt. No retries after ambiguous operations or budget exhaustion.
- Enable signed production playback only after the actual authorized and moderated clip satisfies publication, privacy and provider acceptance checks.

Initial production readback: intake, worker, review, publication and cleanup disabled; budget 0, used 0; approved sources, requests, reviews and work items all 0. This PR does not change these settings.

The review-only `supabase/candidates/reel_production_intake_fence_review_only.sql` implements the separate global-ten accepted-submission ceiling. It is held by default, permits only the specifically configured pilot owner, and does not refund accepted submissions upon withdrawal/deletion. Its disposable fixture checks the disabled state, non-owner denial, transaction rollback, lifetime cap, client denial and owner deletion. Production worker, Mux identity, moderation and cleanup acceptance remain required; do not activate based on the admission fence alone.
