# Exact isolated notification qualification scope (review only)
This source-only generator is a prerequisite, not a protected runner or live install.
It emits a single rollback rehearsal for Test oibsppyngtbfaitlxlvl only.
It checks all eleven real installed notification RLS policy fingerprints, existing
postgres-only table and column ACLs, dark producer/group gates and idle deletion,
and rejects unrelated notification rows. No Auth creation, credential access,
network, activation, or production operation is implemented.

Input is a protected operator manifest (never commit/log this actual manifest):
project, fresh permit UUID, UTC expiresAt (at most 15 minutes at SQL execution),
three distinct A/B/C fresh synthetic owner + real AAL2 session UUID pairs, and at
most 24 exact notice owner/id/target/type tuples. Only A/B may own notice rows;
C must be independently denied. Real Auth admin-confirmed identities must carry
the exact trusted app_metadata permit/slot marker, have a single actual session
and ordinary adult normal profile, no admin role, no frozen account before scope.
The source never fabricates JWT claims. The operator must verify real Auth user,
token and MFA, project origin, protected workflow/run/revision/attempt and owner
approval, not merely accept a manifest. No actual actor has been created.

The candidate installs an independent restrictive all-operation exact
owner/session/notice/target/type/expiry fence, retains the original legacy branch
in isolated_conversation_only, and temporarily denies legacy conversation
visibility (its raw contact table dependency is inaccessible to authenticated).
All nine other policy hashes stay unchanged. Narrow SELECT columns and
UPDATE(read_at) only; no notification INSERT/DELETE or follow/contact table
grants. No legacy or private-group test claim. Even during an active scope,
unrelated or expired sessions cannot see rows. Flags remain dark.
Rollback must leave the original ACL and all eleven policies unchanged.

Before any persistent adaptation: review actual protected fixture provisioning,
writer isolation, exact source reservation/creation, needed signed source
write grants, bounded activation and separately reviewed cleanup. Existing
notification/DM/provider permits must not be reused. No global producer gate
changes until only the exact synthetic writers can act. Restore both original
legacy and isolation policies byte-equivalent to existing catalog, revoke the
exact column grants, drop the temporary fence, turn all new gates off, prove
fixture notice/source absence and revoke actual signed sessions; ambiguous
outcome stops without retry. A future terminal-COMMIT setup plus cleanup packet
must be pinned and separately approved; this rollback generator does not
authorize either. No Expo/provider call, new build, paid service, group
activation, production change or Apple lane reacquisition.

Run the disconnected structural tests with:
```sh
node --test ops/notification-signed-qualification/scope-review.test.mjs
```
This does not prove PostgreSQL execution or genuine signed HTTP acceptance.

The separate signed-read-review.mjs component is callable only by a future
approved protected runner; no CLI or credential discovery. It pins Test origin,
legacy anon key shape (never service role), actual Auth user responses and
AAL2 owner/session claims, requires a designated B-recipient nonlegacy notice,
queries the actual signed list and HEAD unread count, checks A/C foreign
denials, marks only the exact unread B row, and verifies a one-count decrement
and readback. Failure/ambiguous PATCH is never retried. The protected runner
still must provision/verify actors, fence active writers, produce real notices,
run positive/negative producer cases, disarm/clean up and retain evidence.
The three client mock cases use local fake JWT-shaped strings solely with
injected offline responses. No hosted call or signing proof is claimed.
