# Moderated HoopFeed comment attachments

**Release held.** This draft has no route, storage bucket, feature flag, or client entry point. The existing comment endpoint still declines attachments. Do not enable anything on the strength of these unit tests.

The server can accept one photo, GIF, or transparent custom sticker with comment text. Processing recognizes the bytes rather than the extension, caps the decoded dimensions, strips embedded file metadata by re-encoding, and sends only canonical frame pixels to the existing safety moderation provider. GIF review visits every distinct final frame. A rejected frame, provider failure, or invalid input yields no publishable bytes. No legacy canned GIF-only actions return.

Before activation:
- Verify the account, active session and MFA, write access to the exact approved post and reply target, and account blocks before moderation and again before publication. Continue the existing text moderation in addition to the attachment check.
- Store only reviewed canonical bytes in private storage with a per-comment server-issued object key, short-lived reads authorized against the exact comment and its parent post, and no caller-controlled storage paths. Do not expose held or failed uploads. Do not use transparent pixels to carry hidden source bytes.
- Publish reply text and the reviewed object reference together, with idempotency, cleanup on failure and a sweep for abandoned objects. Connect deletion, moderation takedown and account export/erasure.
- Add native and web pickers, accessible preview/remove, pending and rejected states, and retry without duplicate comments. Run tests against isolated authentication and storage before a production migration is considered.
