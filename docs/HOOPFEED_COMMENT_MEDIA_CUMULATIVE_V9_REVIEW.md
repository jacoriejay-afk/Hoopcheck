# Held comment-media export lane

The deployed account export remains on **owned-records-v5-comment-checks**.
The optional v9 lane adds the owner's approved comment attachments to the
same active v5 record projection. It does not set the singleton to v9,
activate dormant badge, DM or Story exports, or relabel a saved artifact.

## Candidate order and invariants

1. Rehearse the exact comment authorization baseline, disabled journal,
   the no-bucket inline baseline, and transactional inline media. The server
   uses only inline media; do not install the old Storage publication candidate.
2. Rehearse the inline original manifest and exact binary receipt, then the
   V5 bridge. Its source fingerprint protects the deployed v5 worker: only
   the v9 queue exclusion changes. Existing v5 jobs remain readable and
   complete/cancel through their original lane, including when resumed
   from the new client. No more than one active job per owner.
3. Rehearse legacy media compatibility with the existing body fingerprints.
   The exact v9 opt-in can use already-approved owned originals; media
   discovery still cannot approve files or broaden bucket permissions.
4. Rehearse the protected scheduler wrapper. With all v9 gates off, the
   existing worker behavior is unchanged. Once accepted, the same worker
   tick may dispatch at most one additional job, without rolling back a
   successfully processed v5 job. No new cron is registered by these files.
5. Validate signed owner request, status, cancellation, bounded manifest and
   exact byte delivery for the supported clients before any release switches.
   The candidates don't grant the authenticated v9 job wrapper. The approved
   installation must bind that grant, the exact public media RPC wrappers,
   the existing worker, and acceptance flags in the reviewed order. Missing
   readiness fails closed for new v9 jobs and comment-media publication.

## Verification and limits

The held fixtures rehearse the real deployed V5 source through its existing
lifecycles, scope-compatible V9, automatic exact-job media receipts,
preservation of previously owned sections, retry with no partial records,
signed upload and receipt lookup, legacy media isolation, and ordinary and
account erasure. Synthetic fixture accounts and source rows are not proof
of production activation or physical-device acceptance.

Only approved owned metadata is included in the job snapshot. The separate
new download route returns one digest-verified file under 2 MiB over the
caller-authenticated connection. The regular generic media route remains
separate. These exports intentionally remain partial. No store build,
production policy, scheduler or hosted setting is changed by the draft.


## Required pre-cutover original-media lane fence (24 Dec 2026)

Production read-only catalog verifies C3 public inline RPCs and C6 release policy, readiness helper and scheduler are already installed; do not repeat installation. Installed scheduler body `16e462bd46a44b504dcbc621d326ffce` matches reviewed C6 statements (comments differ), ready helper `18dccd5b0054e1b4478f40b0a3238c77` is exact and V9 job wrapper `a2368b940b09b403e8cd561540e9bcbe` includes the expected V5 resume and V9 readiness guard. All V9 lane/release acceptance flags remain false, generic media policy is disabled with null limits, original-media bucket rules/items/inventories and V9 jobs are zero. V5 main record-only scope remains enabled, seven-day TTL, and the existing single ready V5 job still expires naturally on Dec 28 09:56:12.150653 UTC. No actual object, owner record or payload was accessed.

The merged #1810 artifact enables the existing global `media_policy`. Without an additional fence, the installed four legacy original-media functions admit `ep.scope_version=j.scope_version OR ...`: because main policy stays V5, an existing V5 record artifact becomes eligible for media inventory even before any approved bucket; future exact reviewed objects could also become deliverable through V5's already-granted manifest/resolve RPCs. This would change the currently enabled record-only lane without separately approved V5 media activation. V9 worker/legacy flags alone also do not bind these four functions to the full signed release gate. There is presently no exposure because the media policy is off.

Before #1810's final cutover, use the reviewed `hoopfeed_comment_attachment_v9_legacy_media_lane_fence_review_only.sql` **only after** C6 and isolated exact-schema acceptance. It requires the original dark media policy, no prior V5 media inventories, all V9 gates still dark, precise current hashes/owner/ACL/search-path of all four legacy functions and pinned existing readiness, legacy-eligibility and Storage version-matching helpers. It replaces only the four scope predicates, requiring the exact V9 release readiness and V9-aware owner/legacy guard while the singleton remains V5 record scope. Original-media discovery, per-item approval, exact approved bucket/owner/object path/version/byte matching, ACLs and actual V5 record worker/download/expiry functions are unchanged. No policy or row changes occur. A separately authorized V5-media activation would require its own reviewed decision and source. The updated #1810 cutover now refuses an unfenced, already/partially activated or independently changed media state and verifies V5 preservation/V9 readiness before commit. Do not apply either artifact until mandatory genuine signed transport/client compatibility are independently accepted.

The revised disconnected existing V5→V9 fixture reproduced the unintended old V5 media inventory inside an intentionally rolled-back synthetic transaction, then proved the pre-fence cutover denial. After fence plus actual staged cutover statements, V5 signed record download and unchanged synthetic expiry remained functional, all V5 original-media calls refused even a synthetically inserted exact approved locator regardless of V9 release enabled/paused state, and ready V9 discovered but did not approve a caller's original. Explicit synthetic reviewed item approval permitted only the exact owner/version; foreign, disabled bucket and changed version failed. The fixture also verified old V5 natural expiry still scrubs records and inventory through its unchanged owner action. This is synthetic PostgreSQL behavior, not real signed Supabase acceptance, not an approval to enable V9, and no production expiry was forced.

Remaining activation prerequisites: reviewed exact isolated schema fixture, genuine signed owner/nonowner transport compatibility, operator confirmation of #1810's legacy limits, this default-dark scoped fence installation and separate approved final cutover. Do not re-deploy C3/C6, modify the V5 policy/expiry, or assume zero legacy bucket rules means approved originals exist.
