# Private chat export coverage

Production read-only inspection found V5 already includes group text and group attachment metadata. Its legacy DM attachment projection reads player_contact_messages, which does not cover hoop_dm_private messages or attachments.

The V10 review-only candidate preserves the V5 worker behavior and adds a cumulative scope for owner-authored HoopChat DM text (including the existing owner archive) and bounded attachment metadata. It does not export counterparties' text, storage paths, signed URLs, classifier evidence or original bytes. The existing V5 group and comment projections are retained. A failed inventory or receipt check prevents publication of partial records.

## Release dependencies

- Rehearse the exact worker on a disposable schema, including V5 comparison, blocked/frozen accounts, archived messages, mismatched ownership, row/byte limits and worker retry. The projection fixture alone does not qualify the full worker.
- Reconcile private media Storage deletion and orphan cleanup with the installed DM and group providers. The existing group bucket is covered by the guarded deletion catalog and the DM bucket uses the separate DM cleanup bridge. Prove exact object removal and account erasure on the approved isolated environment.
- Add a versioned authenticated request wrapper and client response validation before enabling V10. Preserve and drain existing V5 jobs; older clients must never receive V10 responses. The current policy constraint remains unchanged and cannot select V10.
- Review and activate the separate private-media SQL from #2002 only after Storage identity, access, blocking and removal checks pass. Keep content classification disabled for private media. Public moderation remains unchanged.

No production policy, worker schedule, client flags, deployment or media provider is changed by this candidate.

## Versioned API admission

The API recognizes an explicit V10 scope and rejects it while
`ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED` is off. When separately released,
it dispatches only to `account_export_job_v10` with the exact supported scope.
The database wrapper is not installed by this source change. It must enforce
verified ownership, preserve existing V5 jobs, reject V10 through legacy RPCs,
and remain disabled until the full worker and private-media cleanup qualify.
No production switch, SQL installation or deployment is included.

The staged worker recognizes the separate V10 gate while retaining the isolated
Test scheduler fence whenever its tables exist. V10 can be exercised with V5
still disabled in Test. Both Test permits must remain sealed and the Test fence
must be released. The V10 switch defaults off and no scheduler is added.

## Review-only V10 admission

The companion admission candidate requires the exact staged V10 worker and
keeps the existing V5 policy and V9 lane unchanged. Its separate V10 switch
starts off. Legacy responses are restricted to V5, and the versioned RPC
drains an existing V5 job before admitting V10. The local synthetic fixture
exercises the staged worker, owner boundaries, expiry, cancellation and
switch revocation with mocked source projections.

This is source preparation only. Before installation or activation, qualify
the exact worker against the complete production-equivalent schema, prove
private-media deletion and orphan cleanup, and verify client compatibility.
No production policy, deployment, provider or shared Test is changed.

## Expanded V10 account-record projection

The review-only worker candidate now adds one owner-scoped account-record projection to the cumulative private-chat scope. It covers Auth contact fields through a strict allowlist (email and phone plus confirmation/creation timestamps), safe profile fields and profile notification preferences, user preferences, all owned Feed and FanFeed post details that contain no storage locators, post-media presence/count metadata, authored comments and reviews, Checks, likes, archives, poll votes and own story reactions, notifications, memberships, support and privacy requests, group/chat preferences and own messages, travel settings, watchlists, and owner-submitted verification or team requests. It reuses the existing V5/V9 rows for their original scope and replaces only V10's legacy subscription row with safe provider summaries from membership_sources and Google Play membership records. It never selects password hashes, Auth metadata, reviewer notes, payment tokens, transaction identifiers, arbitrary paths, signed URLs or media bytes.

Owned media record metadata covers Feed and FanFeed presence/counts, HoopStories upload type/size/duration/state, HoopCam highlight state and limited identity-video timestamps. Original media remains excluded. Private DM and group attachment metadata stays separate from its original media bytes.

The worker receipt now distinguishes the private-chat sub-scope from the approved account-record scope. A successful V10 job includes an account-scope receipt marked complete for that allowlisted record set. Any job exceeding the existing 1,000-row or 16 MiB bounds fails without publishing a partial export.

Some owner-owned relations are present only in Production and are added by fixed dynamic SQL when the relation exists. They include team-feed posts, fan connection requests, season claims, team affiliations, coach and directory requests, and game picks. A present but incompatible relation causes the job to fail closed. Volume 01 rewards are included through the existing owner-scoped `hoopcheck_rewards.export_owned` snapshot when all five reward tables and that function are installed. The snapshot remains independent of the season's operational enable flag. A wholly absent reward schema is reported as absent, and a partial schema fails closed.

## Current qualification boundary

The production and Test schema audit is not yet parity-safe for a live V10 request. Production has the complete team_fanfeed_posts schema. Test has a partial relation with only id and image_url. Test also lacks several of the production-only owner relations listed above. The new projection code does not silently skip a partial relation, so an actual Test job would fail rather than export incomplete data. No source schema was changed to mask that mismatch.

The V10 projection and account-admission candidates remain review-only. V10 production admission and the production worker are unchanged. The actual Test request still requires a signed, confirmed, active owner session with MFA. No production or Test write was made during this source pass.
