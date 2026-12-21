# Direct Reel Mux withdrawal and cleanup (review only)

A signed owner withdraws the private draft through the existing withdrawal RPC.
Retain the local Studio draft. Do not conflate raw Storage cleanup, Mux media
absence and Robot metadata retention; they are three independent receipts.

## Durable operator adapter contract

Do not install or call this module in a deployed worker yet. Add the separate
service-only cleanup authorization and prove it in disposable PostgreSQL before
wiring an operator command. A cleanup transaction locks config → direct_work →
direct draft, confirms explicit owner withdrawal, exact subject receipt/owner/
draft, processing/review gates stopped, no direct catalog projection or signed
publication, exact work fence and immutable cleanup fence. Do not reuse the
legacy cleanup table or lookup by creator name, playback URL, or draft path.
The durable lease and new work exclusion must survive deadline, retries, and
account erasure. Bind the original Mux environment and test-vs-live asset class
in work at allocation. The isolated direct operator now only uses test assets,
but that promise is not a durable cleanup receipt. Do not infer the recorded
asset class from the object read.
Verify the same snapshot and unchanged project/capability/runtime before and
after every provider operation. The DB refuses a new operation once withdrawn,
but already-issued writes can still acknowledge their IDs; ambiguous creating,
transferring, transferred and moderation_creating states are not auto-cleaned.
Resolve them through an independently verified operator reconciliation first.

Mux [direct-upload cancel](https://www.mux.com/docs/api-reference/video/direct-uploads/cancel-direct-upload)
is PUT and waiting-only; read the same upload after cancellation and reject a
race into asset creation. [Robot job cancel](https://www.mux.com/docs/api-reference/robots/jobs)
is POST and starts only from exact pending/processing; re-read and verify the
same moderate job, asset, terminal status, and complete job list for that asset.
Validate authenticated origin, expected response kind, redirects, status,
bounded body, and exact IDs. The smallest safe Robot inventory adapter requests
asset_id with page=1,limit=100, rejects full/ambiguous pages, and revalidates every
row by ID; unknown extra jobs are held. Read [moderate result](https://www.mux.com/docs/api-reference/robots/moderate)
to join job.parameters.asset_id. Unknown or auto-expired jobs are held unless
a later separately reviewed durable terminal-proof mechanism covers them.

A non-preparing asset linked to the exact upload and direct-only passthrough
can be [deleted](https://www.mux.com/docs/api-reference/video/assets/delete-asset)
by its immutable asset ID. Require the matching signed playback ID or zero
IDs (flagged moderation can remove it). Independently GET the exact asset again
from the same authorized Mux environment and only accept structured exact
not-found; never count an arbitrary 404, 401, network error or 2xx DELETE as
absence. If an earlier run deleted the exact asset, an independently verified
absence can be recorded with the same existing work fence and terminal job.
Mux docs describe terminal jobs retained then automatically deleted after 30
days; no individual terminal Robot DELETE is documented. Return
terminal_retained_by_mux, not erased. The code does not read, cancel, or delete
other Reel, Feed or Catalog IDs, or call any create/publish/playback endpoint.

No OAuth scope, app control, telemetry registration, SQL migration, provider
adapter, or automated execution is authorized by this review. Use mocked
fail-closed tests now; separately rehearse the official APIs and verify signed
auth, exact callbacks, and audited permission before any isolated external call.
