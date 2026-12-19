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
