# Private chat export coverage

Production read-only inspection found V5 already includes group text and group attachment metadata. Its legacy DM attachment projection reads player_contact_messages, which does not cover hoop_dm_private messages or attachments.

The V10 review-only candidate preserves the V5 worker behavior and adds a cumulative scope for owner-authored HoopChat DM text (including the existing owner archive) and bounded attachment metadata. It does not export counterparties' text, storage paths, signed URLs, classifier evidence or original bytes. The existing V5 group and comment projections are retained. A failed inventory or receipt check prevents publication of partial records.

## Release dependencies

- Rehearse the exact worker on a disposable schema, including V5 comparison, blocked/frozen accounts, archived messages, mismatched ownership, row/byte limits and worker retry. The projection fixture alone does not qualify the full worker.
- Reconcile private media Storage deletion and orphan cleanup with the installed DM and group providers. The existing group bucket is covered by the guarded deletion catalog and the DM bucket uses the separate DM cleanup bridge. Prove exact object removal and account erasure on the approved isolated environment.
- Add a versioned authenticated request wrapper and client response validation before enabling V10. Preserve and drain existing V5 jobs; older clients must never receive V10 responses. The current policy constraint remains unchanged and cannot select V10.
- Review and activate the separate private-media SQL from #2002 only after Storage identity, access, blocking and removal checks pass. Keep content classification disabled for private media. Public moderation remains unchanged.

No production policy, worker schedule, client flags, deployment or media provider is changed by this candidate.
