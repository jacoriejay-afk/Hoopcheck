# Isolated legacy Storage ACL bleed containment — review only

No hosted application, account cleanup, new permit, retry, deployment, or production change authorized.

## Root cause and complete policy ACL audit

Protected run 51979857441 reached genuine AAL2 synthetic actors and the exact five-minute permit. The first signed POST to the separate private `hoopcheck-dm-version-proof` bucket returned 400; PostgreSQL permission denied for public.player_contact_requests. Runner stopped/retired, both signed sessions revoked, no object survived, no role grants, original DM holds unchanged. Two synthetic identity records remain for separately reviewed exact cleanup.

Read-only Test catalog: 42 existing Storage policies, aggregate MD5 82de8e35f66e258d1bcd07399af18eb6; 8 separate fixture policies MD5 32e218a65fbcc682c25eb23fec918669. All direct policy relation dependencies audited via pg_depend. **Only these two** reference a relation outside storage.objects:
- `hoopchat attachment sender upload`: authenticated permissive INSERT, exact preimage d81a49f1d18915edef06fb0c90ed8615, direct requests subquery.
- `hoopchat attachment participant read`: authenticated permissive SELECT, exact preimage 1abcbe8eeb394dd9ed7de094a913d2ad, direct messages + requests join.

Both public tables have RLS enabled, and both anon/authenticated have no table SELECT/INSERT/UPDATE/DELETE and no column SELECT. PostgreSQL checks the referenced relation ACL during planning even for a row in another bucket, before the bucket Boolean guard can protect it. This is not an RLS allow decision, provider version behavior, or OAuth problem.

All 66 recorded direct function policy dependencies audited for role EXECUTE and security mode: remaining invoker auth.uid(), storage.foldername(text), and public.is_current_user_admin_or_moderator() have no external relation dependency (Test admin helper actual body is select false). Other policy functions execute as postgres-owned SECURITY DEFINER, with EXECUTE present for their addressed policy role. No other direct inaccessible referenced relation or function EXECUTE mismatch identified. This does not assert all hosted provider operations or internal function business behavior were live tested.

## Minimal correction, deliberately dark

Current Test legacy `hoopchat-attachments` is private with zero objects and zero legacy message attachment_path rows. Both Build25 restrictive attachment INSERT/UPDATE holds are installed. Preserve the current effective legacy media denial rather than accidentally reopening it through SECURITY DEFINER or a broad table grant. Replace only the exact two permissive policy expressions with false using ALTER POLICY, keeping names, role authenticated, command and mode unchanged. No helper function, table ACL, other policy, direct message RLS, moderation, membership, block, freeze, existing DM master/media/machine, or provider fixture switch is changed. Legacy attachment reads/uploads remain denied; normal existing unrelated bucket authorization remains governed by its own policies. This is not legacy media activation. Any future separately approved legacy reactivation would require exact caller/session/MFA/block/freeze/participant/path/owner/moderation and retention semantics; do not use this repair as permission.

Exact original other 40 MD5 04880715d1ff938884df7b45da425723 must remain; resulting original 42 MD5 5400ed8683dc13c853d49462caccfe3f; fixture 8 policy hash unchanged. Candidate rollback-only, guard no active D5 lease, fixture scope terminal/empty, exact old ACL, existing legacy hold/absence, original policy hashes. No assertion of hosted permission or actual provider version proof yet. Apply only after a separately approved exact isolated rollback and verified pre/post readback. Production untouched.

## Offline validation

The fixture recreates all 42 original policy expressions as actual PostgreSQL policies; original deparse digest matches. It loads the **actual** existing provider fixture and bootstrap candidate SQL in a disconnected PG17 model, with synthetic local actor sessions and non-contact policy helpers stubbed. It reproduces actual signed unrelated fixture INSERT planner permission denied for requests and unrelated SELECT permission denied for legacy relations. Rehearses exact correction ROLLBACK then commits only in disposable PG, verifies unchanged other40+fixture policy digests, no table grants, no Storage policy dependency to old relations. Existing profile-avatar owner succeeds; peer/frozen caller denied. Legacy accepted participant upload/read remains denied, including simulated historical approved object; actual DM emergency hold remains denied. Actual new local fixture permit succeeds for exact signed INSERT/UPDATE/DELETE RETURNING and scoped reads, denies wrong path, peer, anon and replay, proves writer fence and catalog absence. This models provider database authorization only; actual hosted Storage request/versions remain unproven.

## Next independent scope still held

The real run consumed its exact singleton bootstrap and provider permit: stopped/retired records are immutable and cannot be reset, reused or replayed. No second test permit in this patch. Any future independently approved fixture attempt must use a fresh protected run/permit/bucket and a separately reviewed monotonic ledger design preserving the prior terminal evidence, plus safe cleanup of the two marked ordinary identities only after exact D5/retention review. Do not delete them by broad Auth action. Keep all Mux/Apple/Group/etc holds and no spend.
