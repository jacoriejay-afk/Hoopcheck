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
