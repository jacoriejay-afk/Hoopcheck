# Held cumulative owned-records export v9

This review candidate is separate from the #1537 inline media route and from
the existing v1–v8 account export lifecycles. It creates one private additive
worker, one default-off private policy and one owner metadata projection.
Nothing calls it in the application or existing scheduler. No credentials,
table grants, database policy changes, app switches or version conversion.

## Payload proof

`work_one_comment_v9()` uses the exact v6 owned-records projection and explicit
v3/v4/v5/v6 labels when calling existing private appenders. It adds the exact
future v8 cumulative DM/Story projection under its own label and only this
owner's exact committed inline comment media metadata. No media bytes, object
locations, signed URL, canonical digest, worker proofs or other actors in the
new section. Raw files require the separate default-off exact live source/job
receipt and digest-verified download bridge. Row count, chat attachment receipts,
cumulative byte bound, owner freeze lock, verified-account recheck, job lease
semantics, and rollback-on-failure are kept. The worker processes only v9
scoped jobs, never older ones; it does not claim that an export is complete.

The exact v6 fixture replay ran the existing v6 worker and captured all owned
records. The new private worker fulfilled a disposable v9 request via the
existing real job request and download functions. The legacy rows and JSON
payloads matched, with only intended owner-only DM, Story and comment attachment
records added. Foreign and missing-MFA download, direct service execution and
a disabled worker were denied. Newly proposed sources had controlled fixture
projections in this cumulative test. The actual BYTEA producer and separate
sidecar manifest/read/cancel proof passed independently; dormant DM/Story
packages were rehearsed independently. This is not a merged production schema,
canonical hosted acceptance, or approval to set production v9.

Run `node --test scripts/test-account-export-comment-v9-worker-isolated.mjs`
with the existing disposable PGlite 0.3.15 module installation.

## Required next review and release gates

- Confirm the actual authorized production export baseline; don't assume the
  v6 candidate is installed. Ensure the exact dormant v7 DM and v8 Story
  projections, erasure integration and retention defaults are reviewed together
  with this worker. Rehearse all exact combined sources on the same current
  production-equivalent schema and curated actor dataset; fixture macros are
  intentionally not rollout migrations.
- Keep all earlier scope meanings and active request/download behavior. Current
  global policy and client decoders don't admit v9. A reviewed cutover must
  extend the exact active constraint without weakening it, route only the exact
  v9 verified job/service worker, and reject cutover while older jobs are queued
  or ready. This candidate deliberately does none of that. Coordinate any
  existing feature gating that requires the active v5/v6/v7/v8 owner export
  scope; do not replace checks with a broad version-prefix grant.
- Bind current first-party request, cancel, status, download and erasure to
  audited v9; reconcile exclusive worker lease, export scheduler/cancel job
  sidecar, existing per-job caps and any actual older decoder still in use.
  Add cumulative typed native/web validator and exact v9 media metadata page.
  Enforce auth on the actual route and signed device, third-party approval
  and cost/load limits before exposing BYTEA or the export version.
- Never use the v9 test-only scope or grants in production. No rollout is
  inferred from static CI, a modeled v9 request or a review-only function.
