# HoopGroups photo reservation: review only

Neither SQL candidate is for hosted installation. The first lane is an original pending post in an authorized public space and public channel, never an approved post or private channel. The current caller, exact hierarchy, stable request ID, MIME, byte count, and SHA-256 are bound to one reservation. Admission is rechecked after locking the actor quota and existing post row. All browser and service invocation/table grants remain revoked. The test's synthetic invoker grants are not deployment guidance.

The proposed 15-minute expiry, four live reservations, 8 MiB active bytes and 12 rolling-day admissions are not shipped policy. An exact retry is read-only and idempotent; expired requests provide no credential and never renew. Different bytes/scope or a new request on the same post conflicts. Post and author deletion cascade metadata. No expiry purge or byte storage is included; retention, rate windows, erasure/export and worker cleanup still need review. Current text approval remains unchanged; any future staging or publishing must re-lock and require exact pending state, bytes and moderation proof, never attach after approval.

The PGlite fixture checks convergence and uniqueness within one disposable connection. The separate loopback PostgreSQL fixture observes real lock blocking across connections. Neither fixture establishes hosted-schema acceptance, signed production accounts, storage policy, or device acceptance. No upload, attachment, URL, moderation or publication action exists in this candidate.

Do not copy the fixture's `UPDATE` grant on `hoop_group_posts` into production. The actual lock/publish boundary must preserve existing caller RLS and restrict moderation effects to the authorization-reviewed server path. Do not mount any client action until exact database contention and private data lifecycle rehearsal pass.

## Lock and exact-byte receipt follow-up

The ungranted internal lock helper checks current signed actor/MFA, normal profile, public space/channel, exact independently authorized pending post, scope, membership, bans and bilateral owner blocks. It locks only that post, returns a boolean, and only the invoker preflight is allowed to produce the opaque reservation. The caller has no post UPDATE permission. Before proposing a deployment adapter, revalidate the owner of the definer and its least-privilege catalog on the actual isolated schema; do not grant it or its raw tables to browser or service roles.

The receipt binder is pure review-only code. It requires a future independently verified worker proof over a fixed purpose, reserved author/group/channel/post/request, sealed immutable object id/version, MIME, byte length, digest, policy and review time; it recomputes SHA-256 over exactly those bounded bytes. The test key is synthetic only. No configured signer, object provider, policy, storage lease or worker exists in this draft. A valid receipt is neither upload, approval UI, nor publication; unknown, replaced, rejected and expired objects stay unavailable. A production adapter must independently establish the immutable storage version and policy under the same reservation/current authorization, atomically consume the proof, check roster changes/blocks/removal before publication, and use reviewed cleanup/export/erasure. This helper can be called repeatedly but cannot cause a replay or write by itself.

Disposable verification:
- node hoopgroups-photo-pending-scope-isolated.mjs (PGlite 0.3.15)
- node --test hoopgroups-photo-receipt-binding.test.mjs
- node hoopgroups-photo-postgres-contention.mjs (embedded-postgres 19.0.0-beta.20 and pg 8.23.1, localhost TCP only; isolated proof, not the hosted PostgreSQL schema)
