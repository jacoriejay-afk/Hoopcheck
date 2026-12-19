# Held inline comment-attachment export bridge

Comment attachments use bounded transactional PostgreSQL, not an external
upload whose outcome could remain unknown after a timeout. This is the
separate default-off export path for approved owner originals.

The active v5 job worker and legacy media delivery remain supported. The new
compatible client can resume its exact older job. Only an independently ready
v9 lane admits a new v9 job or allows new inline comment media.

- A ready v9 job receives its own bounded set of exact owner/comment/attachment
  receipts. The record pages contain no media bytes, bucket, object path,
  canonical digest or other actor's data. Old export scope labels keep their
  original meaning.
- The separate owner-only manifest serves at most 50 opaque items per page and
  never transfers their bytes. The exact-file download checks the current
  owner and job before and after decoding one approved receipt, including
  expiration, exact size and SHA-256. It uses the caller's bearer, never a
  generic storage locator or service credential.
- Owner erasure removes inline attempts, receipts and bytes. Comment, parent,
  post and applicable moderation removal revoke the stored variant. Deleting
  or cancelling the export job also removes its private sidecar receipts.
- Web and native only expose the separate v9 file controls for a ready
  authorized job with the build's optional compatibility switch. No data is
  sent on load. User-requested native transfers use a private temporary
  folder and attempt cleanup after the platform save/share prompt.

## Verified in isolation

The signed PostgreSQL/PostgREST fixture exercises concurrent admission and
publication, same-request recovery, exact role/MFA/session and post boundaries,
and deletion without creating a comment Storage bucket. The browser fixture
checks manual status after reload with no second upload. Separate exact
V5/canonical worker, legacy originals, owner-only API and web/native
transport tests run with disposable sources and exact scope flags.

These proofs don't establish the production database cutover, existing
deployed client compatibility, the production moderation integration, or
signed iPhone acceptance. The draft does not enable any production gate,
change cron, or authorize a release. See HOOPFEED_COMMENT_MEDIA_CUMULATIVE_V9_REVIEW.md
for the coordinated V5 bridge instructions.
