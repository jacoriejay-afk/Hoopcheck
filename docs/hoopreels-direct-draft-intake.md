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
internal reference, not a current viewing grant or publish decision. A separate review-only worker can claim this type of receipt; no active
production or hosted worker claims it. Erasure must reconcile the receipt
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


## Isolated entitlement checkpoint, December 20

The acceptance project now has the production-derived membership projection
for manual/Stripe, Apple and Google Play records, and the exact Feed
eligibility function. Both store billing flags remain off. Role access is
limited to the necessary read columns and the isolated self-profile
projection; no broader profile visibility is granted.
A rollback-only SQL role fixture proved the Pro positive path and denied
free membership, cross-account profile reads, a mismatched session and invalid
assurance. This did not create any persisted user, subscription or admin row,
and does not prove signed HTTP, Storage upload or playback.
After that readback, the required empty directory and Feed relations were
restored with matching structural foreign keys and all app access revoked.
This is a locked foundation; production Feed author/reshare/Story visibility
and comment-media cleanup triggers are still absent. No real directory or
Feed data was copied.

The ordered legacy Reel, owner-pilot fence, and direct intake/subject
candidates were rehearsed in a rollback transaction, then installed on the
replacement isolated project only, with all switches disabled and zero
counters. A second rollback-only synthetic SQL matrix proved denial while
held, exact owner reservation and replay, missing-object rejection,
cross-account denial and withdrawal. There was no real Storage upload,
worker processing, moderation, Mux call, catalog grant, provider cleanup or
signed playback. No data, grants or flags changed in production.

## Reviewed worker adapter, still held

The direct worker candidate now has its own service-only state transitions,
checks the exact inspected source and current rights/owner eligibility before
new provider operations, and uses the same processing budget as Feed. The
isolated adapter uses the existing private signed Mux worker behavior, with a
distinct direct-provider identity. Resume/recovery does not replay an
ambiguous provider write. Both SQL and adapter default disabled.

The combined fixture decodes actual synthetic MP4 bytes and drives an injected
provider to its review state; it creates no external upload, scan or playback.
The existing protected workflow now has separate direct modes whose
execution requires the exact approved Reel ID, accepted Storage version
operation and an owner-approved Mux test budget. Nothing is scheduled or
dispatched; there is no direct catalog publisher or full provider deletion
yet. The version-pinned Storage adapter is now
implemented and uses complete exact-key listing and version-only removal;
it is validated against injected Storage responses, not the hosted API. Keep the direct
worker off until those gates, secure isolated provider binding and signed
acceptance are independently verified. No fallback to the current/latest
object or to a public Feed post.


### Bounded Mux acceptance (not production)

The direct operator adapter is test-asset-only. Before a provider allocation
it requires one exact approved Reel ID, verified decoded duration of at most
10 seconds, and the independent budget approval. It sends and checks Mux's
`test: true` (including the created asset). Mux's Video test asset price is
zero and Mux automatically expires it after 24 hours. The separately billed
Robots call has `max_samples: 3`; transcript checking does not add cost. The direct rehearsal worker rejects anything with an audio track before it can allocate an upload. At the public unit price
of $0.001 per sample the incremental list-price maximum is $0.003, before
any free units, for one job. The estimate does not assume free credits or a
billing alert as a cap. Durable compare-and-set prevents retrying ambiguous
provider allocations. The legacy operator adapter is unchanged.

Sources: [test asset costs](https://www.mux.com/docs/prompts/audit-video-costs)
and [moderation sample prices and cap](https://www.mux.com/docs/guides/robots-moderate).
Do not enable the operator until the isolated exact Storage operations,
protected runner/credential binding, and exact cleanup pathway are verified.
Do not equate development environment identity with test-asset pricing and
do not run a paid fallback. This is not a production moderation rule change.

### Hosted Storage rehearsal (no Mux calls)

`scripts/rehearse-direct-reel-storage.mjs` is the standalone acceptance
operator for one named synthetic fixture. Run it only on the isolated project
from a trusted, reviewed operator environment. Supply the verified isolated
service binding and public key plus the approved synthetic owner, outsider,
and draft IDs. Use short-lived, separately issued Auth sessions for the
two disposable accounts; don't pass credentials on the command line or in
chat. The operator checks Auth identity, live Storage ownership restrictions,
exact bytes and explicit processing consent. It does not turn on any gates,
dispatch processing, or change
the project or bucket configuration.

1. `preflight` requires exact complete version listing of that empty key and an explicitly version-enabled bucket.
   Reconcile the disposable pilot settings and approve this exact fixture
   before staging. Lock down the service credential and prove the version API
   is supported before any live upload.
2. `stage` generates a one-second synthetic MP4, verifies it locally, then
   attempts a bounded, signed upload. Unauthorized writes and private reads
   must be refused; exact owner confirmation, server readback and consent
   must succeed. On ambiguous failure the operator withdraws instead of
   replaying the upload. `attest` independently recreates the synthetic MP4 and
   checks that its bytes, decoded facts and recorded Storage version match before
   requesting the service-only attestation. It never accepts a member clip.
3. `withdraw`, wait for the existing 15-minute in-flight upload window, then
   `cleanup`. Require a version-only removal and complete absence; no
   current-version or path-only fallback. An unsupported or ambiguous
   response stays held rather than reporting cleanup.
4. Separately verify that fixture access gates are restored and disposable
   Auth identities are removed by the authorized isolated fixture owner.

No live test is evidenced by this operator script or its local tests.

### Isolated withdrawal fence (not enabled)

The additional withdrawal schema is installed in the replacement isolated
project with processing/publication still off, after a rollback rehearsal
confirmed operator-only permissions and no jobs or receipts. A direct Mux
allocation must first bind its immutable worker fence to the exact
case-sensitive HoopCheck Test environment ID returned by authenticated
`whoami`. Processing and moderation recheck that binding, eligibility and
withdrawal. The separately authorized `direct-cleanup` operator uses the
same protected workflow mutex; cleanup itself remains disabled unless
explicitly approved. It does not create assets or jobs and does not need to
keep processing enabled. Its SQL lease requires both worker switches and
publication off, and a withdrawn draft with exact known provider IDs.

For a real rehearsal, first verify isolated GitHub environment access,
Storage exact-version operations, the one-subject test authorization and
credential environment/permissions. The pre-merge candidate is not eligible
for the existing main-only protected workflow without an independently
authorized trusted runner. Do not use a PR job with secrets or a fallback
production credential. Terminal Mux Robots receipts may remain under the
provider's retention policy; success requires zero active jobs and exact
asset absence. A lost provider acknowledgement is a reconciliation state,
not permission to allocate again or to assert deletion. This verifies no
live playback or provider cleanup and does not activate any production mode.

### Ambiguous provider acknowledgements

Do not dispatch the paid Test path solely on a clean happy-path fixture. A lost
provider acknowledgement in `creating`, `transferring`, `transferred` or
`moderation_creating` is not authorization to repeat a POST, submit a second
moderation job or treat an empty inventory as proof.

The read-only reconciliation candidate uses a service-only exact SQL snapshot
after withdrawal, stopped processing/publication and a 15-minute in-flight
quarantine. The private binding, durable work fence, source version and digest
must agree. The planner requires a fresh matching snapshot before and after
each exact provider read, a complete bounded inventory and positive ownership
proof. Its outputs are evidence only, not mutating cleanup leases. It cannot
authorize provider deletion or release activation. The exact partial-state
cleanup action/terminal proof must be reviewed and verified before any approved
live pilot.

### Partial provider write recovery (review and fault injection only)

Use a stopped, withdrawn, quarantined, exactly bound Test draft; never replay a
create, byte transfer, or moderation submission after a lost reply. Two
consistent, complete readbacks identify a lost upload request by its exact
Test passthrough. An asset can be deleted only with exact upload-to-asset and
reverse linkage, signed-only policy and a fully checked job inventory. A lost
moderation response requires a positive matching job and validated settings.
The disposable database rehearses a one-shot permit per exact cancel/delete
action, frozen to the original owner, draft, bytes version, digest and Test
environment. A positive known terminal upload or a validated delete receipt
plus structured absence can close the case. A lost DELETE reply is never
replayed. After the dispatch window expires, the durable pre-delete witness
permits read-only reconciliation with two exact provider absence reads and a
complete terminal job inventory; incomplete or conflicting evidence stays held.
The checked transport emits no upload URL, credential or signed playback token.
No live provider operation or installation is authorized by this candidate.
