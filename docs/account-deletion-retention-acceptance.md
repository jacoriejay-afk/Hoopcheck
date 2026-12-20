# Account deletion: approved retention and acceptance gates

The owner approved the retention rule below. This is a release acceptance contract for the existing private account-deletion worker, not a worker registration, production migration, provider approval or activation. The policy identifiers used by the environment, reviewed production scope and database remain unassigned until their implementations are independently approved.

## Approved limits

- Retain only a minimum deletion completion log for 90 days after verified completion, then delete it. Use a worker-generated per-completion opaque receipt ID (not a user ID, request foreign key, email, handle or stable account hash), UTC completion timestamp, and a bounded policy-version identifier. Completion is implicit in the existence of the row. No indefinite backup or duplicate with broader retention may serve as a shadow completion log; explicitly reconcile restore handling and backup expiry.
- Never put message bodies, media, credentials, links, private provider errors or raw receipts into completion, worker or operator logs. Do not copy the working deletion record or completion-notification envelope into the 90-day log. Verify removal of transient working data, private delivery payloads and any linkage separately.
- Export links expire after seven days. Deletion must invalidate existing links and remove owned export artifacts and residual queued work independently of TTL. With the worker off, existing scoped export access is unchanged.
- Document legal/safety holds separately with reviewed reason, expiry or review date, authorized scope and access. An active hold is not a reason to retain the completion log indefinitely or to silently retain every record. Reject unreviewed, expired, inconsistent or ambiguous dispositions. Retain permitted reviewed/redacted evidence only; retain originals solely under an active justified hold and purge them when that hold ends.
- Existing survivor-message rule is unchanged: preserve only the surviving participant's own authored text/timestamp in the private read-only, owner-scoped archive. No counterpart identity, received text, receipts, inbox resurrection or reply permissions. The archived content is not a completion log.

## Integrate with the existing worker, not a competing one

Use the existing fenced claim, assertions, checkpoint, finalization and protected scheduler. Freeze related writes first; verify active-session invalidation and prevention of new sessions for the bound owner before irreversible work. Never set the optional Auth catalog revocation switch just to get a passing status: verify the actual Auth/session scope, old JWT behavior, and handling of concurrently minted sessions in isolation first. Auth finalization must not bypass the reviewed report disposition or owner-only survivor archive; archive failure must prevent original deletion.

Record the minimized completion only after independent proof and under the verified completion transition; prove one durable record under lost responses, concurrent lease attempts and retry. Purge only due completion records in bounded idempotent batches on the existing private maintenance/worker path, without broadening grants or retaining identifiers in logs. Verify expiry around the 90-day boundary and ensure an overdue/unproven purge fails readiness rather than being silently ignored. Do not schedule a second deletion worker.

## Required isolated evidence before registration

Use synthetic identities only, on the approved isolated project or a schema-matched disposable fixture. Do not run production job or provider deletion to test.

| Check | Pass evidence |
| --- | --- |
| Intake and fail-closed scope | Unverified MFA/session, wrong owner, policy mismatch, crossed target and lost lease do not claim or mutate any work. Verified cancellation prevents later start. |
| Freeze and session revocation | Old JWT, refresh token, new sign-in and concurrent writes fail for the frozen account; unrelated signed account remains untouched. No advance when the independent session-absence proof fails. |
| DM and hold isolation | Owner and survivor exports remain authored-only; signed third account and blocked account cannot see archive data. The original thread is removed with correct transactional archive semantics. Unreviewed/expired holds prevent finalization; a valid documented hold keeps narrowly approved material in the restricted case lane only; expiry removes the original material. |
| Provider and relational cleanup | Signed fake/isolated receipts plus independent absence checks for Auth, Apple vault, Storage, Reel provider/catalog, export artifacts, groups, reviews, arena and remaining owner rows. Missing provider proof or scoped legal retention decision stops work. |
| Completion and TTL | One unlinked allowlisted audit row only after completion proof, no sensitive output on failure or success, tenable repeat/recovery behavior, and repeatable cleanup at 90 days. Test seven-day export link expiry and immediate deletion revocation separately. |
| Scheduler and rollback | Explicit project-bound preflight then private signed isolated execution only; confirm single-flight, safe retry and stop flags. Disabling intake does not imply deleting pending requests or losing proofs. |

## Source and activation evidence

- Existing source: [private scheduler](account-deletion-private-scheduler.md), [offline preflight](account-privacy-worker-offline-preflight.md), [DM-1 account privacy and report dispositions](HOOPCHECK_DM_1.md), and `lib/server/account-deletion-production-scope.ts`.
- Read-only production inspection against source `b97f8ecfccccb611f4ce030669f6de5d4e8b93e0`: deletion intake and worker disabled; no DB policy assigned; optional Auth revocation, retained-review and review-expiry switches off; no matching deletion/retention cron. The source scope registration is null and fails closed. Existing export uses scoped v5 with seven-day links and its separate active worker. Neither the scheduler nor this approval proves production deletion.
- The existing Supabase deletion schema and DM migrations provide parts of the contract. They do not establish the exact independent 90-day minimized completion log/purge, reviewed production scope, or signed end-to-end proof. Do not bind the policy version, arm intake/worker or enable review expiry or DM retention solely because this document exists. Activation and physical device acceptance stay separately evidenced.
