# Moderated HoopFeed comment attachments

**Release held.** This draft has no public upload route, storage bucket, client picker, or feature flag. The existing comment endpoint still declines attachments. No production database was changed.

## Prepared and verified in source

The private server pipeline accepts up to 2 MiB for one photo, GIF, or transparent custom sticker alongside a nonempty comment. It snapshots the bounded original bytes, binds the text, attachment kind, post, exact reply parent, and original SHA-256, and carries a caller-generated request UUID for the future receipt store. It requires a durable rate-limit admission callback before any provider request and repeats the same-owner, exact-target check after moderation. Legacy bundled GIF-only replies remain rejected.

Processing validates the decoded image, re-encodes without embedded file metadata, and sends the canonical frame pixels to the existing safety provider. Every distinct final GIF frame must clear. Text moderation also must explicitly clear. A changed owner, revoked target, invalid media, provider error, timeout, or disconnect yields no artifact. The result stays private in memory; its canonical byte SHA-256 is for server-side verification, not a publicly redeemable receipt.

The read-only candidate SQL and rollback under `supabase/candidates` reuse the existing exact-comment runtime. The authenticated JWT sets the actor, the target must be a caller-visible approved non-expiring discussion, the user's archive and block restrictions still apply, and a reply must resolve to its exact parent in that same post. The proposed server adapter verifies the bearer, email, and assurance, always uses the publishable key under the caller JWT and denies on a missing RPC or authorization failure. Candidate SQL is not a production migration and must pass isolated Postgres/RLS verification before use.

## Private worker contract (no route or persistence adapter)

The worker accepts only artifacts produced by this server process after explicit moderation. The in-memory proof is not a client token. It checks the canonical digest on a fresh copy, claims the exact owner/request/target/digests once, derives an immutable path from server UUIDs, writes only to a private backend with overwrites disabled, and compares the verified stored object's path, version, and digest. It supplies only reviewed textual metadata and that verified object identity to the finalization callback. Lost upload or commit acknowledgements stay pending for reconciliation. Nothing is deleted inline.

The cleanup contract refuses to touch an object without an exclusive lease for an abandoned, non-visible row whose upload fence is definitively closed. A mismatched version or digest leaves the journal unfinalized. A stock unconditional storage remove call or an HTTP timeout alone cannot satisfy that contract: the production adapter must prove a unique never-reused path, an authoritative no-late-upload fence, and exact acknowledged removal before clearing the journal. These conditions are verified against a synthetic worker in local tests, not against a storage provider.

## Disabled durable journal candidate

Review-only SQL adds an empty, default-disabled private metadata journal. Admission binds the authenticated owner and exact session to one request UUID, post, parent and submitted digest, with an eight-per-hour budget under the account-erasure lock. A retry cannot change target, digest, session, or original expiry. The service-only claim is bound to a unique moderation proof and canonical SHA-256, followed by exact storage-version acknowledgement. The caller seals the private receipt only from that same current session with live post/parent authorization; this does **not** insert a comment or expose bytes.

Cleanup requires an abandoned private receipt, exact object/version/digest, a trusted provider settlement fence and a matching cleanup proof. Account freeze or expiry can make an unsealed receipt eligible; this generic path cannot touch sealed receipts. The rollback immediately denies new work while preserving journal metadata and exact cleanup reconciliation. The production adapter and privacy erasure path must handle sealed receipts separately; they are not installed here.

## Still required before accepting media bytes over HTTP

- Wire verified caller/service and object-fence adapters to the durable journal contract. Support atomic comment publication and replay of the exact existing comment only after all privacy prerequisites are met.
- Staging and publication must use a server-issued private object name, storage write restricted to the worker, canonical bytes only, no caller signing/bucket/path, and an atomic comment + approved object binding that rechecks the exact live target and owner. Keep the object unreadable until that binding exists. Failed and ambiguous writes need a durable cleanup journal and drain worker that never delete a committed object.
- Resolve short-lived reads from the exact comment ID and exact post ID through current caller access, including moderation takedown, account blocks and source removal. No direct public bucket or arbitrary object signing.
- Integrate both owned-records and original-media export: existing media-locator and storage catalogs do not recognize a comment media bucket or authorized relation. Add deletion-worker coverage for failed and live objects, lock writes alongside the account deletion freeze, and verify comment deletion, post cascades, reporting and moderation removals.
- Only after these checks should web and native expose an accessible picker, preview/remove, pending and rejected states, and idempotent retry.

Local commands: `node --test scripts/test-comment-media-review.mjs scripts/test-comment-media-intake.mjs` with the repository's Node dependencies installed. Provider responses are mocked; input media is decoded and normalized by real Sharp. No production media or accounts are used.
