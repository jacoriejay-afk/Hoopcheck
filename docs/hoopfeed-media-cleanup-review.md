# HoopFeed ordinary media withdrawal correction — review handoff

Original review baseline: `fac6104bada6fc4adeb869d300261f36d940e66e`. This directory remains review-only and is not a deployment. No GitHub or database mutation was performed by the SQL reviewer.

## Evidence and defect

Signed production photo/video posts published and rendered as expected. Owner-scoped deletion removed both rows, but retained the exact private Storage objects. Those two synthetic objects were removed explicitly by the authorized operator and independently confirmed absent. `deleteOwnedFeedPost` in `apps/mobile/src/native/feedClient.ts` deletes only the row. Production has no ordinary Feed media withdrawal journal. `/api/hoopfeed/video-cleanup` is for failed staging uploads and is not a published-photo/video lifecycle worker.

## Artifacts

- `hoopfeed_media_withdrawal_journal_review_only.sql`: combined review-only journal, publication guard and seven service-only durable broker RPCs. Capture and worker both default off. No SQL Storage mutation, and no live worker claim or deployment is authorized. It is NOT validated in PostgreSQL.
- `fixture.sql`: a disconnected, clean disposable PostgreSQL fixture. It creates synthetic stand-ins, verifies capture off, exact private object identity, missing metadata hold, exclusion of story/reshare/foreign/legacy paths, preserved cross-Feed refs, new reference guard and no exposed permissions. Expanded coverage includes capture-only mode, claim grace, exact identity mismatch, one-use issue, lost-response lease recovery, draft claim/idempotence, active account-erasure exclusion and final Auth/catalog absence checks. It intentionally refuses a database with Storage/Auth schema or public relations. To run only in a disposable PostgreSQL service, create `/tmp/hoopfeed-withdrawal/stripped.sql` from the candidate by stripping only the outer `BEGIN;` / `COMMIT;` lines, then execute `psql -X -v ON_ERROR_STOP=1 -f fixture.sql`. The fixture wraps all synthetic tables and catalog changes in a rollback transaction. Its single connection does not prove concurrent lock sequencing. No live Supabase target.
- `cleanup-worker.mjs`: injected review-only nonversioned private Feed cleanup core; the isolated provider adapter integrates broker and Storage API contracts, with real provider acceptance pending. The broker must authoritatively verify each fence and be able to prove absence, not infer it from a missing response.
- `cleanup-worker.test.mjs`: 12/12 passing local tests (`node --test feed-cleanup-review/cleanup-worker.test.mjs`). Does NOT establish live provider or SQL correctness.

Local tools do not include PostgreSQL, psql, Docker, Supabase CLI or embedded Postgres. The previous isolated MCP rollback attempt timed out; it was not repeated. Existing `.github/workflows/ci.yml` runs disposable PostgreSQL 16 fixtures and could test this as part of the next single coherent source change, but no additional hosted job was triggered.

## Required before installation/activation

1. Verify SQL candidate in clean isolated Postgres, including two concurrent connections, exact current production schema, and old-client DELETE behavior. Any journal failure must not weaken RLS or grant a broad client Storage policy.
2. Validate the candidate service-role-only durable claim/issue/receipt broker on the disposable PostgreSQL fixture. Exact original path UUID, object ID, Storage version metadata, private bucket with versioning disabled, current reference inventory, lease/fence and no signed uploader window are required. Capture immediately, schedule no earlier than 3h (existing signed upload capability is 2h; prove the actual provider drain, do not assume timeout closes transfer). No `storage.objects` DML.
3. Fence existing `/api/hoopfeed/video-cleanup` draft deletion against the same journal and any in-flight permit before provider removal. A publication guard must prevent attaching an issued draft cleanup path. Deploy coordinated code and verify old requests drain before arming worker. No weakening normal user video upload authorization.
4. Preserve shared references across `feed_posts`, `fan_feed_posts`, `team_fanfeed_posts`; no blind path deletion and no Reel, reviewed Story, legacy/public, team-scoped, foreign or unrelated media.
5. Bind actual Storage `info`, exact inventory/list and independent catalog readback to one private nonversioned object. Existing exact version-enabled Reel API is not interchangeable. Reject changed identity or ambiguous inventory. Persist `issued` before exactly one provider request; on lost response re-read proved absence without another delete. If object remains, hold for reconciliation.
6. Account-deletion scheduler (`.github/workflows/account-deletion-private-worker.yml`, `account-deletion-private-{isolated|production}` concurrency) must coordinate with any new Feed worker; reuse per-environment mutual exclusion and add a durable account-erasure catalog hold on unresolved issued cleanup. Otherwise concurrent deletes or a deletion receipt before all provider cleanup could be possible. Do not enable either worker on an unverified shared mutation boundary.
7. Test actual isolated provider path, unauthorized denial, multi-reference, exact photo/video cleanup and one-use dispatch; only then deploy/enable with scoped credentials and record production signed evidence. Continue to distinguish manual synthetic cleanup from a functioning automatic worker.

## Integration candidate (main 791757f2)
The candidate includes the guarded worker provider adapter, main-only protected scheduler, draft cleanup route opt-in and account deletion receipt composition guard. Both worker enable variables remain unset/off. The runtime verifies the legacy service-role JWT project claim before using the key. Never arm capture until the route and deletion guard have deployed with their capture-required variable enabled and all earlier requests have drained. Keep account deletion fulfillment off during this rollout. The candidate SQL stays in supabase/candidates, not automatic migrations. CI verifies only the disconnected schema fixture and adapter mocks. Actual Storage SDK response fields, versioning state, exact provider absence, signed-upload drain, concurrent transaction behavior, and signed production acceptance remain required.

## Isolated provider verification (December 21, 2026)

The private nonversioned photo and video fixtures were each removed once through
the isolated Storage API. Both were independently absent in the Test catalog and
have durable receipts. The photo receipt was reconciled separately without
retrying deletion. The video worker recognized the pinned SDK's observed
HTTP 400 / body 404 / “Object not found” response and also required an empty
exact-name list plus current catalog absence. The temporary Test runtime and
permissions were retired. This does not validate production credentials or
authorize deployment. The candidate stays default-off; the signed upload drain
and two-connection lock verification are still required.

### Signed upload completion gate

A signed upload request already accepted by Storage can finish after its link
expires. The three-hour eligibility hold is therefore not a completion proof.
This candidate adds a final-write guard scoped to ordinary Feed image/video
paths. It coordinates with the withdrawal journal at the final catalog write,
leaves unrelated paths and provider deletion alone, and disarms the worker if
the guard is missing or disabled. Disconnected PostgreSQL tests cover both
lock orders and ordinary independent uploads.

The candidate is not an automatic migration. Before activation, verify on the
approved isolated provider that an ordinary signed write succeeds, withdrawal
blocks a late completion, and the provider cleans up staged bytes for a refused
write. Deploy the queue-only draft cleanup route and verify old requests drain
before arming any production worker. Keep account-erasure completion gated
independently. Do not repeat the completed exact Test file removals.
