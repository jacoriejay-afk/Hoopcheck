# Recipient-owned ordinary text comment / reply alerts

**Review-only, default dark.** Separate additive candidate dependent on exact #1803 Check subject helpers and #1804 signed receipt publication. Neither dependency is installed by this change. Both current candidate category switches are false; the review SQL ends in ROLLBACK. No live notifications, provider operations, database changes, deployment, OTA, or build.

## Functional contract
- A top-level ordinary text discussion comment can notify only the original post owner. A reply can notify only the actual same-post parent comment author, never a second post-owner recipient. No alert for a self-comment/reply.
- The source is the genuine current actor's signed #1804 consumed claim in the same transaction: actor, active session and opted-in MFA, exact post and parent, text SHA-256, explicit provider-clean digest and consumed comment identity. Deferred trigger verifies exact source still exists unchanged, with current claim proof; the existing legacy service-role insertion cannot generate an alert. No synthetic actor or signed identity substitution.
- Recipient eligibility uses the exact #1803 explicit-subject membership/post visibility helpers, bilateral block and frozen/account/member protection. Recipient then uses their own true session/MFA/current RLS reads via a restrictive notification policy. Generic notice contains only existing post target + generic title/body, independent random notice ID and no actor, comment ID, raw content or provider identity.
- **Separate explicit consent for each of comment and reply**, not inferred from existing profile default true or Check or DM chat push consent. Signed RPC checks current owner/session/MFA, active gate and actual master/category settings. Revoke remains available when dark. No OS push/device registration operation, no new periodic client calls, no background send.
- Exact private derivative map binds comment/post/parent, original owner/recipient, receipt UUID and source text hash/time. Receipt naturally expires after five minutes independently; still-current derived notice can remain visible without retaining provider evidence in its payload. Source/parent/post mutation or withdrawal, actor/recipient erasure, opt-out, or block retires only its exact mapped notice; unrelated notices and Check notices remain. Existing Check immutable update guard covers all feed_post types; only allowlists/pair constraint/Check restrictive predicate are composed into the additive set.
- Shared pair lock from signed publication plus consent row lock and FK synchronize block and revoke; actual concurrent signed-session acceptance required before enable. Never replay an ambiguous source.

## Isolated verification
The PGlite offline test consumes the exact held dependency SQL hashes, runs the candidate unchanged rollback then commit on a fully disposable test fixture with actual previously captured helper definitions, synthetic principal claims, no real provider, no real user records. It proves dark/default denial, independent consent, exact signed top-level/parent recipient, duplicate/self/service direct denial, active session/MFA/freeze/entitlement/block checks, immutable notice, natural receipt-only expiry, parent detach/post withdrawal/actor deletion, exact opt-out and existing Check and unrelated notices preserved. Neither a synthetic principal nor source checks establish genuine hosted signed acceptance.

Run with COMMENT_ALERT_PGLITE pointing to the existing local PGlite dist/index.js entrypoint. During separately held review, CHECK_CANDIDATE, RECEIPT_CANDIDATE and RECEIPT_HELPERS point to exact local #1803/#1804 candidate paths. Once dependencies are merged, default sibling paths work. Run node supabase/candidates/tests/hoopfeed_comment_reply_alert_isolated.mjs.

## Remaining mandatory launch requirements
- Compose #1786/#1803 notification allowlists in a single reviewed exact order. This candidate intentionally fails its catalog guard if the prior constraints/policy differ. Review all RLS/ACL, signed actual actor and recipient, exact source/session/MFA/provider eligibility and concurrent block/consent/deletion/expiry acceptance.
- Extend D5/V9 source accounting and absence/export/retention to comment/reply consent and exact derivative maps (including other-recipient notices). Extend #1804 protected bounded receipt expiration worker. No claim or notification activation until this passes.
- Native/web integration must expose truthful explicit category opt-in and localized generic comment/reply labels in a single authorized compatible client delivery. Until then no category enable. Backend-first candidate does not publish a UI update or change existing notification settings, chat push, groups, Check consent, or other categories. No new owner action requested during review.

### Existing inbox client

Both existing inboxes expose separate explicit Comment and Reply status, allow,
and disable actions only when their platform's
`NEXT_PUBLIC_HOOPCHECK_FEED_COMMENT_ALERTS_ENABLED` or
`EXPO_PUBLIC_HOOPCHECK_FEED_COMMENT_ALERTS_ENABLED` is literally `true`.
No startup/poll status request, no implicit value from device push or Check
preferences, no actor identifier in the RPC. The existing verified owner bearer,
deadline and account-generation fence are reused. A confirmed false immediately
removes only that category from the loaded inbox and refreshes the existing
unread badge; dark/unavailable or uncertain results cannot report enable success.
An explicit Disable is available even when a category is currently dark.
Generic notice title/body, category and loaded search use all 19 existing locales
and the existing authorized post link; no new deep link or visual styling.

Companion draft #1803 overlaps two inbox files. Its Check-only control,
`FEED_CHECK_ALERTS_ENABLED` flag, independent consent RPC and exact
`feed_post_check` presentation must survive alongside this draft's Comment and
Reply controls, type union, reset/signed-account fences and common operation lock.
Do not copy the companion migration or enable its flag in this PR. First review
and integrate the exact #1803 Check boundary and #1804 signed text receipt,
compose the #1786 notice allowlist with these reviewed constraints, and only
then apply this candidate after signed retention/privacy/concurrency acceptance.
No new OS push support is added.
