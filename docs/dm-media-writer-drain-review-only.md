# Disconnected DM media writer and drain qualification (review only)

This candidate is an owner-only, terminal-rollback fixture. It does not install a hosted ledger, modify Storage or app gates, expose an RPC, make provider requests, change a worker or authorize media delivery. It is NOT ready to be deployed. The review branch and `main` are disabled in both Vercel deployment maps.

## Exact evidence (2026-12-28)

- Base main `3f0992686998b669f14fa74a7f830d2235df9eb6`; existing read candidate Git blob `5ec6dd72720f2f1fe823d87a1c11ea5383215b66`.
- New SQL SHA-256 `27d20844379fe8b51ed6f689a16b9cba38323726d1f328b0f3492a3d05ce53a6`; disconnected test SHA-256 `c2747a1d8ece3ba68b9cc679682193aea72a360352a245f5051f15a529ced262`.
- Disposable PGlite 0.3.14 / PostgreSQL 17.5: 13/13 checks passed, including terminal rollback, role/ACL/RLS denial, one-write reservation, unknown hold, mismatched physical receipt, exact existing read-proof check, epoch invalidation, independent per-range ack, consumer revocation and cleanup fence. Only the snapshot source is synthetic. No production schema/feed/Storage rows are read or changed.
- Independent disposable native PostgreSQL 17.12: 5/5 separate-session races passed with observed lock waits; revoke wins against dispatch/admission, dispatch/admission wins then revocation prevents new effects, rolled-back admission leaves no phantom receipt. Scratch native harness SHA-256 `d1665e9eabb4b09b8978f0cb18f26f1b9c2b513884fc94214325d314d8a12d0e`. Native cluster stopped; no hosted Test or production mutation.

Run the disconnected test with a locally installed, exactly pinned `@electric-sql/pglite@0.3.14` package in a disposable checkout; it creates its own in-process database. No normal application dependency, lockfile or CI workflow is changed by this candidate.

```sh
node supabase/candidates/tests/dm_media_writer_drain_disconnected.mjs
```

## Remaining gates (do not broaden current authorization)

- Trusted, independently verified version-specific writer terminal outcomes and producer/consumer drain receipts. Raw digest parameters in this fixture are **not** cryptographic verification. Unknown outcomes must remain held.
- Exact legitimate managed-Storage insert epoch transition. Current candidate deliberately refuses mismatched epochs; do not add a global bypass. Qualify real provider identity and managed object/version bindings in isolated hosted Test, only after its exclusive V9 reservation is released.
- Actual bounded 100 MiB transfer, independent private visual/audio classification and destination verification, retention and cleanup integration. Existing 69-byte reader is unchanged. No new route, provider credential, build, OTA, public submission or paid usage is approved by this review.
