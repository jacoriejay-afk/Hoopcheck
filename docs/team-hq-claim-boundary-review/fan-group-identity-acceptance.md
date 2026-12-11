# Directory-scoped Fan Group identity — candidate only

The legacy group, member, moderator, request, post, comment, report, notification and image paths use a backing `teams.id`. A women's mirror can collide with a men's UUID. The legacy backing row identifies its canonical directory, but does not establish whether each historical join/post was intended for that directory. Never automatically assign ambiguous legacy records to either club.

This rollback-only foundation uses an independent group UUID plus mutually exclusive foreign keys to the men's and women's tables. It maps only unambiguous legacy groups, preserves membership timestamps, records all unassigned legacy groups for review, and holds both sides of collisions. No legacy row is deleted or modified; no application role can access the new objects. It includes internal serialized self-join, self-leave and member-removal candidate operations with actor, directory, eligibility, session, MFA and deletion checks. Member removal is limited to a platform admin or current exact claim owner; delegated staff and fan co-moderator powers remain held.

The synthetic CI rehearsal exercises same-ID held groups and independent memberships after a hypothetical reviewed resolution, not real production classification. It checks rollback and leaves the legacy memberships untouched. The actual restore must independently establish schema equivalence before this is rehearsed.

Before release: complete the migration of posts/comments/reports/requests, moderator roles and audit, image paths and notification target IDs; account for ambiguous legacy histories through an explicit, privacy-preserving owner-approved reconciliation; prove current member/role eligibility and data retention; replace every ID-only reader/writer/route/storage policy with a directory/group-ID-aware contract; implement fan co-moderator operations, membership read UI, group creation/deletion/name lifecycle, atomic cutover with legacy writers fenced, concurrency and deletion lifecycle, and committed-shape rollback with exact data/ACL comparisons. Do not enable any scoped group surface or grant access before these requirements pass. This is not completion of Fan Group migration, nor authorization for production changes.


## Content and moderator reconciliation extension

The new content mapping rehearsal preserves original post, comment, report and request IDs, links child records to the exact mapped post/group, and maps legacy moderator IDs for **review only**. It stores references, not duplicate user content, images, or active privileges. All source records remain in the legacy tables. Ambiguous group records and mismatched report scopes are held in a private coverage view, not silently omitted or reassigned. New application grants remain absent. The synthetic fixture tests mapping, coverage, ACL and rollback. Full typed content cutover, active moderator grants, new group creation, retention, concurrent writes, media, notifications, and web/native reader/writer conversion remain mandatory.

## Fresh scoped moderator appointments

Current exact claim owners and platform admins can appoint or remove eligible fan members as co-moderators. The candidate grants no authority from legacy moderator rows. Co-moderators can remove ordinary members only, cannot remove peers or appoint/revoke roles, and must revalidate the issuing claim/admin for each use. Leaving or being removed cascades the appointment; claim withdrawal or material claim identity changes revoke it without resurrection on reapproval. Legacy appointment review, platform moderator delegation, scoped content moderation, lifecycle/concurrency acceptance and client cutover are still required. No application grants are added.

## Directory-bound media and historical notifications

The media/notification plan is a closed, rollback-only mapping rehearsal. It proposes `directory/group UUID/author UUID/post UUID.extension` for a future private scoped bucket and accepts only canonical legacy references matching the source post's exact team and author. It does not assert object existence or perform a copy. Held/malformed references remain in legacy storage, with no automatic reassignment. Historical group-specific alerts map only through unambiguous group identity; alert text, recipient, read state and old IDs remain in the source table. No sends or grants occur. Before cutover, verify actual storage metadata, authorization per post and group, private bucket policy and signed URL expiry, account erasure, deduplication, and directory-scoped notification recipient/route handling; legacy paths must remain fenced and never used as fallback for a scoped group. Actual provider and real-schema tests remain mandatory.

## Website/native self-membership preview

The profile entry panels use a shared strict, caller-bound receipt contract and versioned self-summary/mutation RPCs. They carry directory, club UUID, independent group UUID and verified caller ID, reject mismatches and do not fall back to ID-only APIs. Both platform flags are default-off and all RPC grants remain revoked. The preview supports fan self-join/leave only; it intentionally does not link to the legacy conversation route. Full group directory, posts, moderator UI, notification/media, transactional legacy-writer fence, complete route conversion and real-schema/device acceptance are mandatory before enabling either flag. No activation is authorized.

## Scoped text history reader (review-only)

Current fan members can rehearse bounded text post/comment pages through the exact group identity, checking current actor session, block/deletion status, author eligibility and published parent visibility. Keyset cursor ordering is deterministic; no legacy image references or signing permissions are returned. All RPC grants remain revoked. This reader is not a completed conversation surface: moderator reads, pinned ordering, image-only content, new post/comment writers, moderation receipts, report actions, full content migration/cutover, UI transport and real-schema/concurrency acceptance remain required. No production activation.

## Scoped text history preview UI

Web and native membership panels mount a separately default-off read-only text preview only for a confirmed current member. Refresh and pagination replace the visible page; unmount, membership verification/mutation, scope changes and auth invalidation clear or cancel history. No author profile lookup, legacy route, media, moderation or post/comment write is enabled. Both flags plus reviewed database authorization and full acceptance are required before activation.

## Text submission queue (review-only)

Caller-bound posts and comments enter a private pending queue with idempotent request IDs, member/session/MFA checks, exact group/parent binding, actor/group locking and a provisional 12-per-hour limit. No legacy content writes, publication, notification, media or client grants. Text-only single-line submissions are the current rehearsal scope. Moderator review/publication, retention and full account-erasure integration, committed-shape migration/rollback, client UI and production schema/concurrency tests remain mandatory. The queue is not a live group system.

## Text composer preview

Web/native text submission requires membership, history and separate submission flags. Pending receipts are never presented as published posts. Ambiguous responses can retry the exact draft/request ID while the composer remains mounted; cross-navigation and durable retry recovery remain unaccepted. All database grants remain revoked. Moderation, publication, complete retention/erasure and actual-schema/device acceptance are still required.

## Pending submission review (review-only)

The bounded queue and immutable approval/rejection decisions are restricted to current exact club claim owners or platform admins; ordinary fans, legacy moderators and delegated/co-moderator content grants are not authorized in this increment. Approval records eligibility for a later publication step, not publication. No legacy writes or application grants. Full moderator interface, co-moderator policy, publication-time authorization/parent/block checks, privacy/erasure lifecycle, concurrency and actual-schema acceptance remain mandatory.

## Moderator review interface candidate

Web and native can request a bounded review queue by exact club; the server resolves independent group identity and checks current owner/admin authorization without requiring a fan membership. Decisions bind to the returned group and submission, never imply publication, and are not available through legacy routes. Separate default-off review flag; no new grants. Co-moderator content authority, actual publication, lifecycle/erasure and real-schema/device acceptance remain held.

## Fresh co-moderator content review (review-only)

The candidate extends pending-text review to a currently eligible fan with a fresh exact-group appointment, still backed by a current authorized club claim or platform administrator. The issuer must be normal and not deletion-pending. Legacy moderator rows, staff grants, former members, withdrawn appointments and self-review confer no authority. Approvals remain non-publishing decisions. This provisional permission model requires owner/security acceptance before activation; publication, concurrent revocation testing, retention and real-schema acceptance remain held.

## Scoped text publication marker (review-only)

A private publication record refers to the exact approved submission without copying text or touching legacy content. Publication requires a current club owner/platform admin who recorded the approval, or the current issuing owner/admin of the still-valid co-moderator appointment that recorded it. Co-moderators cannot publish directly. Author membership, deletion state, parent scope/status, actual author-parent block pair and retry identity are rechecked. The receipt is a publication marker, not proof of visibility: no public RPC or reader cutover is provided in this increment. Before release, integrate approved-only history, new parent identity, author recovery, decision provenance across role reinstatement, removal and retention/erasure, committed migration/rollback, concurrency (including block changes and account freeze), media/notification and real-schema acceptance. No grants or activation.

## Published text history (review-only)

Existing history RPCs retain their signatures and privacy checks while combining mapped legacy rows with explicitly approved and publication-recorded submissions. New rows sort by publication timestamp; pending/rejected/approval-only rows remain invisible. New post IDs resolve as comment-history parents, but submitting comments on new IDs remains held pending the parent foreign-key redesign. No application grants. The added read fixture uses a savepoint; the existing exact membership timestamp restoration remains unchanged. Real schema, concurrency, complete lifecycle and cutover acceptance remain held.

## Comments on newly published scoped posts

The candidate binds each queued comment to exactly one legacy or scoped parent through typed foreign keys; a scoped parent must be a same-group post and retain a publication marker. All three submission/review/publication stages revalidate the actual author pair, scope, parent visibility and deletion state. Ambiguous IDs fail closed. Removing a parent marker cascades dependent scoped comments in this review-only rehearsal; the production retention and erasure policy remains unaccepted. Synthetic tests cover new-parent replies, retry, pending and nested denial, block changes, readback, cascades and ACLs. No grants, live writes or release authorization.

## Parent identity collision hardening

History denies both sources when legacy/scoped post IDs collide, excludes conflicting legacy/scoped comment IDs, and binds newly published comments to the stored parent source. A rollback-only forced collision fixture verifies no parent read, child reattachment or reply is possible; parent-FK indexes support cascade checks. No grants or live changes.

## Visible post reporting (review-only)

The private report queue accepts current member reports for visible, non-self legacy or scoped posts. Exact source identity, duplicate suppression, a provisional 12-per-hour actor quota and categorical reasons are enforced. No automatic hiding or moderator disclosure; source erasure cascades these provisional records. Review policy, comment reports, report UI, removal, preservation/retention and real-schema/concurrency tests remain held. No grants or activation.

## Visible comment reporting (review-only)

Comment reports require a visible exact parent and comment, current membership and non-self target. Typed source foreign keys bind legacy and scoped reports to group, content kind and parent. The provisional actor quota is shared across post and comment reporting; no automatic removal, application grants or activation. Moderator queue, decisions, removal, UI, retention and real-schema/concurrent acceptance remain outstanding.

## Report review and resolution (review-only)

Current exact club owners and platform admins can inspect a bounded pending queue without reporter identifiers and record immutable dismissal or escalation decisions. Co-moderators are provisionally excluded; report escalation never removes content. Decision cleanup follows source-report erasure in the rehearsal. Final retention policy, actual removal, moderator/client UI, concurrency and production-equivalent acceptance remain outstanding. No grants or activation.

## Scoped moderation removal (review-only)

An exact current owner/admin who recorded an escalation can hide the exact reported item with a typed private removal record. It excludes the item from scoped history, denies new replies to removed parents and denies publication replay. Source content and decisions are retained; deleting a report cannot restore visibility. No restoration API, legacy route change, application grant or activation. Evidence retention, actual erasure, legacy cutover, concurrent checks and UI remain held.

## Report composer preview

Web and native visible non-self posts/comments mount a separate default-off reason picker. Receipts must match exact actor, directory, club, group, parent and target. Unconfirmed attempts can retry the same reason; sign-out, account changes and unmount cancel requests. Reports never imply removal. RPC grants, report reviewer/removal interfaces, real device/production-schema acceptance and retention remain held.

## Report moderation client preview

A separate default-off pending/escalated queue provides content previews without reporter identity. Current owner/admin decisions and an explicit removal confirmation use exact scoped receipts. Escalation is not removal; the removal flag is independent. No grants, production activation, legacy cutover or retention approval.

## Reply notification intent (review-only)

New published comments may record one private intent for the exact parent author, only for current eligible same-group members, excluding self, blocked pairs and deletion-pending recipients. No payload copy or provider delivery. Source publication and recipient deletion cascade. The synthetic fixture covers exact recipient, retry, ACL and rollback. Future delivery requires current visibility, author and recipient eligibility, notification preferences and erasure checks. Other group notification types, delivery, production-equivalent and physical-device acceptance remain held.

## Scoped media reservation and cleanup (review-only)

Private caller-owned post reservations bind exact group, author and post, with provisional 4 MiB image/50 MiB video limits and four reservations per hour. Reserved media cannot publish until actual provider moderation and playback are accepted. Deleting a reservation creates a private cleanup locator, not an erasure receipt. Actual uploads, media moderation, signing, playback, provider cleanup, retention, full account deletion and device acceptance remain held. No application grants or activation.

## Group notification inbox (review-only)

Caller-bound inbox returns own submission approval/rejection, publication/removal and eligible reply events without payload copies. Reply events revalidate current source visibility, author membership, account status and block pairs. Exact recipient read markers are idempotent and cascade on source or profile erasure. No external push, legacy alert fallback, client grants or activation. Delivery preferences, web/native inbox UI, provider and actual-schema/device acceptance remain outstanding.

## Private photo provider adapter (candidate)

The server-only adapter verifies a private fixed bucket, immutable scoped path, bounded signature and moderation digest, durable one-shot attempt, no-overwrite upload and exact byte readback. Authorized server-proxy read checks permissions before and after retrieval; fenced cleanup verifies exact catalog absence before acknowledgement. No route or database worker grants, no signed URLs, no public activation. Actual image decoder/malware scanning, durable attempt/receipt RPCs, private bucket acceptance, upload UI, playback and account-wide provider cleanup still require integration and real provider acceptance. The video path remains separate.

## Atomic photo submission and durable provider attempt (review-only)

Caption and attachment reservation share a database transaction. A prior text request cannot become a photo request, digest retries cannot change bytes, and the trusted worker consumes one attempt only. The durable record remains for reconciliation after content erasure. The current publication fence is deliberately retained; actual provider review, authenticated media preview, delivery, physical cleanup and real-schema/device acceptance remain required. No grants or activation.

## Scoped photo upload route candidate

The separately disabled server route authenticates the bearer, bounds multipart bytes, checks file signature and submits an atomic caption/photo reservation. A caller-bound proof is rechecked before each trusted worker operation; exact scope, immutable digest and one-shot state prevent replay writes. The server adapter moderates bytes and verifies storage readback. The receipt is staged, not published. No grants, bucket creation, actual provider operation, device UI or publication activation. The route requires both release flags plus independently accepted database and provider permissions.

## Scoped post pinning (review-only)

Current exact owners and platform admins can pin one visible post per independent group, replace it or unpin its target. A separate member-only projection preserves chronological history. Typed foreign keys, blocking and deletion checks, removal-trigger cleanup, stale-unpin protection and revoked RPC grants are rehearsed. No legacy writes, automatic pin migration, client controls or activation. Real-schema, concurrency and device acceptance remain held.

## Native photo staging preview

The iOS/Android composer uses existing local image preparation, bounded photo metadata, caller-bound staged receipts and an HTTPS API origin. It never claims publication, locks ambiguous attempts, invalidates late picker results on account change, and discards temporary prepared images without deleting the source. Default-off; native typecheck, actual device/provider acceptance, durable retry reconciliation and publication/read access remain required.

## Verified photo publication and read candidate

The isolated publication guard permits exact staged-verified photo records only, and prevents premature photo approvals. The candidate read proof distinguishes member-visible published posts from authorized review previews. The default-off HTTP proxy authenticates a caller, validates exact proof, checks authorization again after digest-verified private storage download and returns only bytes without caching. No grants or production acceptance; native/web image rendering and moderator preview controls, real storage tests, retention and erasure remain held.

## Member pinned-post display

Web and native history previews can request a separately gated pinned-post projection for the exact confirmed member and group. The strict receipt carries no media URL; history pagination remains independent. Reload/navigation unmounts and cancels the preview. No moderator pin management UI or client grants in this increment; actual-schema/device acceptance and cutover remain held.

## Owner/admin pin management preview

Web and native moderation panels use bounded, cursor-based published-post lists, explicit confirmation and a version-bound change RPC. Exact current owner/admin authorization is revalidated on every request; a stale pin version cannot overwrite another current pin. No application grants or activation. Real schema, concurrency and device acceptance remain required.

## Scoped video attempt boundary (review-only)

Atomic MP4 caption and reservation bind exact actor, group, byte count and immutable SHA-256. A separately restricted worker advances one-shot compare-and-set upload/moderation states, retaining provider identities on source erasure for cleanup reconciliation. Videos remain blocked from approval/publication until actual inspected source upload, group-specific provider adapter, human review and authorized playback are accepted. No provider calls, grants, routes or activation. Provisional 50 MiB cap; device and production-schema acceptance remain held.

## Dedicated group video provider worker

A separate group-scoped Mux adapter uses distinct media IDs and release flags. The dedicated-host worker validates the exact live reservation, immutable bytes, MP4 inspection, provisional 60-second/1080p limits, one-shot CAS before provider calls, signed-only asset identity and moderation receipts. Tests use injected fixtures. The result is human review or flagged, never publication. A lost provider write remains fenced. No client transfer route, live provider calls, grants, human review, signing/playback, cleanup worker or activation.

## Private video source authorization

Default-off authenticated endpoint binds a source upload token to the exact immutable digest reservation and a separate durable one-shot issuance fence. Requires a private MP4-only size-limited bucket. No provider URL is accepted from the caller. Ticket issuance is not transfer, inspection, moderation or publication. No live storage or grants; source download integration, composer, provider reconciliation after token expiry, physical cleanup and acceptance remain held.

The dedicated source-processing entry point checks issued-ticket readiness before and after a bounded private source download, verifies exact SHA-256 and size, then invokes the existing one-shot inspected Mux worker. No scheduled worker, live bucket, provider calls or acceptance is implied.
