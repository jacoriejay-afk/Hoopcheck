# Arena account-wide privacy extension — review-only release gates

Baseline: #1330 and #1339; stacked #1341. No hosted execution, activation or worker schedule.

## Unverified erasure

The candidate removes only the frozen account's Personal entries, listed Self records and their two quota rows. It requires an active step-8 fenced lease, exact policy-version approval with legal hold cleared, prior export-copy cleanup receipt and proof no owner export jobs remain. It returns a minimal retryable count receipt and refuses to claim the entire deletion step is complete. The adapter checks both worker feature gates and the frozen lease around each sub-operation. It must be composed into the approved complete worker effect only after all other categories are accepted. Existing export snapshots are scrubbed first.

## Venue/verified attendance is separately held

Venue check-ins, attestation event digests, reviewer links and decisions have a different evidence/replay role. Do not delete or anonymize them by adding them to the unverified allowlist. Before account erasure activation, classify pending/rejected/verified records, verify every FK and cascade (including profile deletion and reviewer references), decide how to preserve replay protection without retaining unnecessary personal data, approve retention and legal-hold policy, and independently test provider/operator re-import and erasure retries. This candidate does not permit reporting full account erasure while that work remains outstanding.

## Export and retention

V2 is disabled until independently authorized. No change to the existing v1 client contract. Upgrade and rollback require policy disabled and no active export jobs. Exact constraint metadata/owner/grant restoration and real-schema worker race acceptance are outstanding. Private history retained until owner removal/account erasure is a proposal, not an approved policy. Quota timestamps are limited to a rolling 24-hour purpose; cleanup functions exist for both modes, but scheduling and monitoring remain disabled pending retention approval. Expire derived export content using the approved export lifecycle; no raw evidence or quota timestamps in user export.

## Acceptance

Run both isolated SQL rehearsals, all web/mobile CI and real-schema forward/rollback and concurrency tests. Validate that a frozen owner cannot recreate either attendance mode or an export, other owners remain unchanged, and no step-8 checkpoint is written solely because this sub-operation succeeded. No live deletion requests, data, provider credentials, schedules, flags or builds may be touched by this review candidate.

## Replay reservation candidate

The private `hoopcheck_arena_replay.reservations` table retains domain-separated SHA-256 fingerprints of event IDs and issuer/digest pairs, plus reservation time. No raw owner, game, venue, issuer or event identifier is stored. These fingerprints may still be linkable and are pseudonymous, not guaranteed anonymous. A backfill and atomic AFTER INSERT trigger protect both preexisting and new evidence; immutable keys prevent rotation bypass. Detached replays fail closed, including after simulated evidence removal. No new operator/service/client grant or automatic expiry. Guarded rollback is allowed only if every reservation still matches live evidence; after actual erasure a forward correction is required. Retention expiry cannot be approved until signed evidence has a trustworthy maximum acceptance age, re-import/replay testing covers the complete operator pipeline, and an appropriate retention policy is approved. No verified evidence erasure or full step-8 checkpoint is authorized by this change.

## Venue erasure candidate (separate approval, disabled)

The review-only venue erasure SQL and adapter require a frozen step-8 worker lease, prior unverified erasure receipt, no remaining owner export jobs, legal-hold clearance and explicit replay retention approval. They check that all owned attestations have matching replay reservations, refuse cross-owner evidence relationships, erase owned venue records and decisions, and clear only the deleted reviewer's reference from other attendees' decisions. Replay reservations remain intact. Actual FK/trigger side effects, reviewer freeze races, snapshot cleanup concurrency, bounded evidence validity/retention policy, provider import behavior, and complete worker composition still require acceptance. No approval rows, schedules or hosted deletion are authorized. This is an irreversible data operation once approved; SQL schema rollback is not restoration of erased records.

## Bounded quota maintenance candidate

The quota-only maintenance extension is disabled by default at both the database policy and worker entry point. It uses the existing 24-hour anti-abuse window, deletes only rows whose timestamps have all expired, takes the shared per-owner 17001 lock without waiting, rechecks expiry after the lock, and caps each mode at 500 rows per transaction (entry point requests 100). It preserves active quotas, attendance histories, export records and replay reservations. It revokes the legacy unbounded self-quota cleanup RPC from service_role. The proposed worker emits aggregate counts only. No scheduler is registered. Before approval, test simultaneous submissions and account erasure against cleanup on the actual schema, prove ACL/rollback exactness, validate bounded work and backlog monitoring, and approve cadence, operator environment and privacy retention. The replay registry is deliberately excluded; no replay-expiry duration is inferred from the quota window. Full worker composition remains blocked on the other approved account-erasure categories and complete step-8 receipt proof.
