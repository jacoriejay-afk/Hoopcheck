# Direct HoopReels from a private Studio draft

The existing reviewed Reel request refers to a permanent, approved HoopFeed post.
A private Studio draft must not be written to HoopFeed to meet that precondition.

This **review-only** candidate reserves an owner-private storage key, confirms the
exact stored version and returns an idempotent staging receipt. It deliberately
does not return “submitted,” claim a moderation job, or authorize a provider call.
A dedicated gate is off by default. The existing owner pilot, adult-player,
membership, active-session, MFA, and account freeze checks still apply. Exactly one
staged receipt consumes a slot on the same ceiling as the legacy pilot. An
unconfirmed upload does not consume a slot. Only the reserved owner can INSERT
the reserved object; the same bucket forbids member list/read, overwrite, and
deletion. Receipt confirmation uses stored metadata only as a preliminary check.

Local regression: `HOOPCHECK_DISPOSABLE_PGLITE_MODULE=<installed PGlite module> node --test scripts/test-private-reel-draft-intake-isolated.mjs`.
The fixture exercises calls as database roles. The isolated-only mobile transport
in `directReelDraftStaging.ts` revalidates the same owner and bearer before
upload and confirmation, sends a single no-overwrite request to an exact
first-party storage URL, and checks the exact receipt after ambiguous results.
Run `node --experimental-strip-types --test scripts/direct-reel-draft-staging.test.mjs`
from `apps/mobile` for its mocked client/transport regression. These tests do
**not** validate the hosted Supabase Storage REST path or any provider.

**Do not apply to production or turn on the Studio button.** First add expiry,
verified cleanup and account deletion/export for this private bucket and relation.
Prove exact binary ownership, no-overwrite and expiry via the real signed
client/storage requests in isolation. Bind the direct source to a reviewed
worker that verifies bounded decode, real bytes, version and digest. The current
worker and catalog join Feed-specific records; they cannot treat this receipt
as a Reel or disclose its media. The processing path needs exact consent,
moderation/rights outcomes, revocation and author/audience checks at sign time.
Finish signed playback and retry/withdrawal before a pilot. Source, live
activation and iPhone acceptance must be reported separately.

The existing Feed request and approved source have foreign keys to a Feed post.
The processing worker checks the Feed-specific current source again before
claim and every state change. Introduce a typed Reel subject without creating
a fake Feed row; preserve existing Feed IDs and reject ambiguous source IDs.
Promoting one exact staged receipt must not charge the shared intake cap again.
The worker-claim budget is a separate fence. Keep the storage source version,
server-computed inspection digest, explicit processing consent and withdrawal
linked to that typed record. Keep the existing production review controls.

The published reader must separately authorize direct Reel subjects with the
same active session, assurance, audience and both-direction blocking checks
and check them again before responding with a signed asset. Existing Feed
Checks/comments/bookmarks accept Feed IDs only. Keep them unavailable on direct
Reels until there are matching authorized operations; never use a draft ID as
a Feed post ID. For cleanup, prove deletion of the exact reserved object
version with the Storage API available in the environment. A path-only delete
after a metadata check does not prove version-safe removal.
