# HoopFeed comment media privacy handoff (review only)

This is a companion to #1537's exact private receipt journal and the separate
atomic publication/read lane. It installs no buckets, schedulers, user routes,
public roles, download envelopes, automatic cleanup, export scope switches or
production behavior. Keep both admission and lifecycle gates false.

- Own metadata export requires a committed journal row and exact original
  author, comment, post and parent. Unbound sealed receipts never export.
  Metadata includes IDs and media type only, with no URL, path, provider hash,
  version, session/worker IDs or other people's attachments. A distinct private
  worker-only locator returns the exact immutable approved bucket/path/version
  and canonical digest; this is not a bearer URL. The future media manifest must
  verify it and only retrieve accepted canonical media (raw staging input is not
  retained by this source).
- A live deletion freeze and owner-scoped lock are required for sealed/committed
  object teardown. A narrow lease binds the verified provider fence to exact
  object/version/digest; the final acknowledgment must use that lease and carry
  a distinct verified complete provider-removal proof. Neither a freeze,
  lease, HTTP timeout/404, nor an expired clock alone proves removal. Existing
  authenticated/client/service roles have no execute or direct access to the
  private routines.
- Frozen-owner preflight counts unresolved and purgeable journal records without
  returning media identity. The future finalizer must run it and delete receipts
  in the same verified-owner erasure transaction and before losing the freeze
  record; any claimed, still-stored, still-published, or unsettled object blocks
  the purge. Receipts are not automatically cascaded or pruned because the
  object may still exist. Only the linked teardown ledger cascades when the
  finalizer deletes a resolved journal entry. Account erasure doesn't imply a
  new general retention schedule or permission to delete an active comment.
- An independent verified comment/post deletion and moderation-removal event path
  must use the same provider fence/lease contract before public rollout. This
  review fragment doesn't assume unbound receipts imply a deleted comment.
  Existing generic journal cleanup remains only for abandoned uncommitted work.
  Source/read controls must deny frozen authors, removed bytes, exact source loss,
  moderation and block changes, tested through the real authorized read route.

Remaining prerequisites, not solved by source or test fixtures: choose an
additive manifest/owned-records scope only after integrating preserve-old-version
contracts (no amendment of v1–v7, no hijack of dormant Story v8); update the
actual owned-records and original-media workers, compatibility decoders and
storage registries; plug the controlled erasure/deletion scheduler into verified
provider no-late-write and exact conditional removal semantics and test in
isolation with the real storage adapter. Reconcile reviewed images/GIFs end to end
before any account, web or native launch gate changes.

The exact original journal plus this companion passed on PGlite 0.3.15 against
a disposable modeled database. Fixtures cover default hold and direct privilege
denial, sealed/no-comment denial, exact parent/post and owner scopes, omitting
storage details from export, private locator, freeze required, mismatched identity
or proof, idempotent replay, no purge before provider receipt, and isolated owned
journal purge preserving another owner's rows and the comment. No live catalog,
canonical export worker, object store or concurrent PostgreSQL evidence.
