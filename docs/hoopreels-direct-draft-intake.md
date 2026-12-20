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

**Do not apply to production or turn on the Studio button.** First prove expiry and exact-version cleanup against hosted isolated Storage,
and connect account deletion/export for this private bucket and relation.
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
## Raw cleanup candidate

An authenticated, currently valid owner can withdraw a staging receipt even if
pilot intake has been turned off. Withdrawal never changes the local Studio
copy or refunds a consumed pilot slot. Expired reservations and staged bytes
(24-hour provisional staging lifetime) become non-reusable; plan claims wait
15 additional minutes and pin owner, canonical key, object ID, version and
updated-at. A Storage metadata INSERT takes a shared row lock. The worker is
repeatable and rejects changed objects, alien paths, versionless deletion and
incomplete absence results. No Mux, Catalog, Feed or local draft calls occur.

This source ships no runnable provider adapter, scheduler or credentials. The
project's signed isolated Storage must demonstrate exact-version removal,
complete version/delete-marker inspection (not a HEAD 404), and startup,
cancellation and in-flight upload race cleanup including raw orphan retention
when provider bytes arrive before metadata. Supabase's object versioning is
public alpha and default-off; regular path-only remove is not an acceptable
fallback. The authority checking provider removal must be restricted to this
single bucket. Rehearse account erasure/export and define a final raw retention
policy before enabling intake. No provider calls or hosted writes are exercised
by this candidate or its tests.


## Technical inspection, not moderation

`direct-draft-inspection.mjs` reuses the existing bounded private video decoder.
It requires the same owner, reservation, raw bucket, canonical key, object ID,
version, update timestamp, byte length and MIME before opening bytes. A server
adapter must read that specific storage version and return the independently
observed binding; no unversioned fallback. The database scope must be current
before read, after read and after decoding. The only result is a trusted,
technical decoded-source receipt. It neither enqueues nor approves a Reel.
The offline pilot workflow generates and decodes actual MP4s with and without
audio. It also rejects damaged video and changed storage/auth scope without
Mux, production credentials or member media.


## Typed inspected source receipt

The separate review-only registry candidate records explicit Reel-specific
processing consent and a service-only inspection receipt, after matching the
current staged object and rechecking account status. It leaves legacy Feed
identity intact and never charges a second intake slot. Its registry is an
internal reference, not a current viewing grant or publish decision. No active
worker claims this type of receipt yet. Erasure must reconcile the receipt
before deleting the owner-linked draft, and a future worker must recheck
withdrawal and media/version validity at every step.

## Hosted isolated baseline, December 20

The replacement acceptance project is healthy and has Auth/MFA, profile and
account-freeze safeguards, but is not a restore of the application's Feed or
billing schema. The private HoopFeed image and video buckets were installed in
the isolated environment from the exact existing
`20261111080000_create_private_hoopfeed_buckets.sql` statements after verifying
an empty Storage baseline and enabled RLS. Readback confirmed both private,
zero objects and zero object policies. No direct Reel intake, provider
credentials, worker permissions, test media, or production changes were made.
This is storage provisioning, not an upload test.

Before attempting hosted acceptance:

1. Reconcile a production-derived **schema-only** baseline in isolation. No
   account, subscription, media or password/token data may be copied. Verify
   real Feed posts/archives, the actual subscription and StoreKit entitlement
   view dependencies, ownership, restrictive RLS, role grants and MFA/session
   behavior. The old feature migrations span unrelated tables and profile
   triggers; running them wholesale over the replacement is not an accepted
   restore. Do not synthesize functions that return true or replace the
   membership authorization view with a fixture table on a hosted project.
2. Rehearse the legacy candidates in this dependency order: user submission,
   reviewed-media worker, durable publication, provider cleanup, and the owner
   pilot intake fence, then the direct-draft staging and subject candidates.
   Check default-disabled gates, zero pilot/worker counters, and exact role
   access. No provider calls or public catalog enablement in this step.
3. Use named disposable synthetic owner and non-owner Auth sessions. Verify
   session/MFA and real entitlement responses, then run real Storage upload,
   exact receipt, denied cross-account reads/overwrite, withdrawal and
   version-bound cleanup. Do not treat existing Auth accounts as test grants.
   Separate this proof from Mux acceptance; processing and signed playback
   also need the direct worker connection and independently verified provider
   prerequisites. Do not release a build on offline fixture success alone.
