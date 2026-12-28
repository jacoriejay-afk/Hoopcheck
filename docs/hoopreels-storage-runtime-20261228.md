# Independent HoopReels runtime connector (review only)
 
The existing approved Reel submission/source workflow can now be connected to
the independent processor, the private video bucket, the existing visual AI
analyzer, and signed progressive playback. This package does not change Feed
submission UX, install SQL, schedule jobs, or enable live traffic.

- Operator script: `scripts/run-storage-reel-worker.mjs prepare POST_ID`, then
  `scan POST_ID FENCE`. A pinned project/service binding, explicit runtime flag,
  durable budget and current approved-source receipt are required before effects.
  Scan calls are single-use, receipt-bound, and never retry ambiguous requests.
- SQL candidate: `supabase/candidates/hoopreels_storage_delivery_review_only.sql`
  terminates in ROLLBACK and is **not a migration**. It is a review contract only.
  Mux and Storage worker flags are mutually exclusive. A storage claim cannot
  overlap a Mux claim. No allowance is assumed. Existing Mux paths remain intact.
- The catalog route can negotiate the signed private MP4 contract with updated
  web/native clients only when its dedicated runtime flag is enabled.
  Existing clients do not request that contract. The legacy Mux path is unchanged.
- Storage delivery is a pilot alternative, not a combined provider catalog.
  Signed URLs expire in four minutes; the client clears them before expiration.
  An issued URL may still be replayed during its short validity; a delivery
  permit bounds issuance, not actual bytes. Do not treat it as an egress guarantee.
- Visual moderation is sampled at the existing analyzer's cadence. Audio-bearing
  videos remain held, not falsely approved; this does not claim comprehensive
  perceptual safety. No human approval is introduced for clear silent clips.
- The SQL candidate requires independent schema and privilege qualification.
  Exact fenced output cleanup, including failed/held work and frozen account
  erasure, is implemented in the SQL candidate and the existing deletion composition.
  The protected workflow supports one rights-approved queue item, exact process,
  scan recovery or cleanup. The new runtime and cleanup flags are default-off;
  no scheduled or paid execution is introduced. Before enabling, independently
  qualify real provider identity/absence and the live source-rights intake;
  verify fresh free quota and provider credential availability. Do not set the cleanup qualified
  flag or substitute a guessed allowance. A deployed compatible client remains
  required for progressive playback on iOS; installed older builds are unchanged.
- No live invocation, payment, deployment, migration, app build or submission was
  performed. Focused local fake-client/URL/worker-off and web playback checks
  verify source boundaries, not real provider capability or database installation.

## Cleanup and protected runtime follow-up
- Cleanup is limited to two immutable fenced paths after a three-hour job
  quiescence window. Storage catalog and provider info/list must agree; an
  issued delete is never retried blindly. An approved Reel requires explicit
  withdrawal or missing source post, not a temporary membership failure.
- Account deletion uses the existing frozen lease and legal/provider retention
  approval, then scrubs Storage Reel work and cleanup receipts only after both
  output paths are confirmed absent. Legacy Mux cleanup is unchanged.
- The Test baseline lacks the production machine-rights column. The queue
  therefore fails closed if the explicit rights receipt is absent. It does
  not synthesize an approval. AI visual screening cannot certify rights or
  audio. Current clients still require compatible delivery.
- Candidate execution in Test is rollback-only. Runtime activation requires
  installing the exact reviewed SQL, verified provider cleanup and release of
  the protected environment. No live media calls or persistent installation
  are implied by a successful rollback check.
