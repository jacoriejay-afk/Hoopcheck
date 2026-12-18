# Held inline comment-attachment export bridge

Comment media uses the held transactional PostgreSQL candidate because external uploads cannot prove that a timed-out write will never arrive after deletion. This review aid covers its separate, default-off account export bridge. It makes no production SQL changes and
does not alter v1–v8, assigned jobs, old export records, installed decoders or
existing worker functions. The proposed new v9 scope is a placeholder until a
full reviewed cumulative worker and clients support it. It remains default off.

## Why the current route cannot be extended by adding a bucket

Current owner export resolves approved mounted Storage objects through
`resolve_account_export_media` and a global Storage bucket policy. This is not
an authorization receipt for committed comment attachments. Native account export
also checks exact versioned jobs. Adding a generic bucket or presenting v9 as an
older working scope would expose wrong objects or produce an incomplete personal
data export. No overlay gets to infer or widen approval from storage ownership.

## Review-only bridge

- Proposed private sidecar adds a bounded, individually approved opaque item to
  the exact ready/unexpired verified owner's v9 job; the existing global export
  policy and new independent sidecar gate must agree. None defaults on.
- Approval is bound to current committed owner/attachment, exact comment/post
  identity and canonical digest/type/byte size. No browser/client/service key
  execute or table privileges. The legacy job deletion cascades sidecar rows.
- No public manifest enumeration in this slice. The separate opaque item receipt
  must come from a future authenticated, bounded, owner-scoped manifest with an
  independently reviewed metadata-only projection (no base64). Do not construct
  manifest pages by fetching N complete media bodies.
- The exact private item resolver rechecks current owner, job scope/status,
  frozen state, source binding and receipt. The default-off first-party Node transport validates
  one entire bounded canonical attachment (2 MiB), including exact PostgreSQL
  base64 folds and SHA-256, and then repeats receipt and authorization before
  returning bytes. No arbitrary path, `Range`, partial authentication or trusting
  caller-supplied digest. The dedicated owner-only comment media endpoint and clients use this helper only for an exact v9 job; legacy storage routes remain unchanged. This does not activate the production job worker.
- The sidecar retains no bytes, but contains opaque source IDs and must be
  removed by verified existing job erasure. The detached producer alone controls
  stored bytes, ownership/cascades, moderation removal and retention. Do not
  schedule live storage changes based on this export helper.

## Evidence and real blockers

Pinned PGlite 0.3.15 and Node's exact transport executed against a modeled
source helper: default hold; exact new scope only; existing worker fingerprint
and legacy scope unchanged; approved owner receipt identity and limit; no direct
public grants; canonical bytes and digest checks, revocation/race/deadline
failure; removal or job expiration denies receipt; job deletion cascades it.
No production-equivalent schema/runtime, memberships, abuse-load review or
transport/UI proof. Use the actual detached source helper and current PostgreSQL
schema in a later isolated combined rehearsal.

Still required: approval to choose BYTEA (quota/backups/load and independent
privacy and moderation). Canonical cumulative v9 worker and actual request,
download, job/erasure registry, compatibility manifest with verified owner and
metadata page, current native/web decoders, per-export legal handling of new
attachment records and file bytes, signed-device acceptance. Do not use this
package to justify any deployed rollout or advertise complete data export.
