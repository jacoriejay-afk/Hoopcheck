# Isolated DM exact-version read: review only

Candidate base is #1799 exact 253ccfda552af9c75e0e1e9066ca09dded0cffb3.
No source push, worker, login, key, issuer, policy, Storage object or provider operation
is introduced live. The two existing immutable machine-role RPC grants remain
exactly unchanged. The new adapter is intentionally unconfigured pending a separately
reviewed claim-bound Storage issuer, object permit and independent catalog confirmation.
No other user may read a pending object. The existing anon/authenticated emergency
restrictive policy must remain exact; no production path exists.

## Provider contract (read only)
The official hosted Storage docs and current public service source describe
the version-specific GET and info routes:
- https://supabase.com/docs/guides/storage/buckets/object-versioning
- https://raw.githubusercontent.com/supabase/storage/master/src/http/routes/object/getObject.ts
- https://raw.githubusercontent.com/supabase/storage/master/src/http/routes/object/getObjectInfo.ts
- https://raw.githubusercontent.com/supabase/storage/master/src/storage/renderer/info.ts
- https://github.com/supabase/storage/blob/master/src/storage/database/pg.ts

The exact query parameter is `versionId`: current source supplies it to
`findObject`, which adds equality on the version even with object versioning
DISABLED. The provider GET uses that exact row's version for the backend read;
the info action exposes id, path, version, size, MIME, ETag and lifecycle state,
not owner_id. For DISABLED buckets, a replacement destroys the older version,
which must fail rather than read the replacement. Do not enable bucket versioning:
DISABLED cannot be restored after enabling, and #1799 treats versioned or
archived objects as ineligible. This is source evidence, not hosted acceptance.

## Independent authority required before real use
The adapter accepts only an explicitly injected issuer and confirmer. Neither
is implemented here. An actual isolated issuer must NOT give the worker a
service-role key, unrestricted signed URL minting, arbitrary GET or general
Storage access. Suggested supported custom-role approach:
https://supabase.com/docs/guides/storage/schema/custom-roles

A reviewed separate NOLOGIN Storage reader role (not inherited from anon,
authenticated, service_role, or the immutable database login/executor) would use
an RLS-visible signed token containing top-level exact attachment UUID, scan UUID,
sender UUID, object ID/version/path/slot, claim expiry and a 60-second maximum
token lifetime with an independent one-use permit UUID. Issuer must obtain
provider-authorized scoped JWT signing through official supported mechanisms.
No signing secret read, replacement, generated JWT, or grant here. A role name
or decoding JWT payload locally is not proof of authorization; the hosted
Storage service must verify the signature and apply exact RLS.

Before issuing a token, the trusted broker must atomically reserve a single
permit per scan + slot (including denied/ambiguous burns; no replay), and verify
the existing exact live `claimed` scan, pending attachment, unexpired fence,
enabled reviewed gate, current eligible participants, no block/freeze,
matching source or rendition metadata and exact private current object id/version.
Reuse #1799 metadata lookup and scan_objects_match checks; no broad row access.
RLS must require role, authentic issuer, permit id/claim scope, server expiry,
current live claim and currently bound row. Other roles remain denied by
existing policies; deny all inserts, updates, deletes, other bucket reads,
and claims not in the permit. Read-side SQL grant must be separately reviewed
and verified with signed actual Storage. Direct machine/login permissions
remain the two existing RPCs only. The confirmer consumes the permit and
rechecks the same exact current catalog and live scan after GET, independently
of provider response; any ambiguity fails closed. The one-use mint/read
reservation is not a promise that an issued credential can never be replayed
by a network adversary before expiry; use internal in-memory token, short TTL,
no token logs and ensure issuer revocation/terminal fence. No general service
role is accepted by the reader, and no credential reaches local classifier.

The separate issuer is a hard blocker: current exact #1799 source does not
provision that custom role or authorized signing mechanism, and the Test
system has not proven it. Do not create a project-wide signing key or use
existing admin signing material as a shortcut.

## Minimal signed Test acceptance, if explicitly authorized after review
Actual Test bucket private, DISABLED, zero objects; no pre-existing eligible
object or current authorized upload exists. A "not found" response on the
empty bucket cannot distinguish version-aware from version-ignoring endpoints.
One exact, artificial 1×1 PNG at a pinned disposable path can prove current
exact-version positive access + mismatched-version rejection without enabling
versioning. To prove replacement and cleanup semantics, a second distinct tiny
variant of that *same logical path* and exact current-version cleanup may be
needed; no unbounded upload, routine retries, user media or other bucket.
The permission must cover only the two disposable signed Test actors, one
logical path, at most two allowed PNG writes with known digests, exact-version
read pairs and exact permitted version cleanup with independent absence.
No worker, moderation provider, media processing, production, scope or quota
changes. Preflight the actual free allowance first and pin an expiring one-use
permit to exact Test project/source/run. If the safe fixture lane cannot be
sealed without loosening DM/hold policy, remain held. A separate isolated
transport bucket could establish provider behavior only, not actual DM RLS.

Acceptance is not granted by this candidate. Signed Test must prove either
exact publishable-key/role JWT response contract or hold, real v1/v2 rows/
owner identity and wrong-version denial, bounded bytes with known hash, current
claim failure on drift/replay/expiry, unauthenticated/nonparticipant/pending
client denial, no cross-object read, exact final cleanup and unchanged Test
dark switches. Do not claim complete DM acceptance from transport-only proof.
Classifier policy/model/key and D5/V9 retirement remain independent blockers.
