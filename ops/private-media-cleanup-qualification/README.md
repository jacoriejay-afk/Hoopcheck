# Private media cleanup qualification

Source-only orchestration and offline tests. This package is not a hosted
qualification or a deployable privileged worker. It has no credentials,
network client, workflow dispatch or default adapter.

Run the offline tests with `node --test ops/private-media-cleanup-qualification/runner.test.mjs`.

## Protected adapter requirements

Before any hosted run, independently review and pin an adapter that:

- Verifies the protected, single-use permit against the exact isolated project,
  synthetic owner and run, exclusive Test ownership and zero spending.
  Consume the permit durably and reject replay.
- Verifies frozen writes and drained writers at the actual effect boundary.
  The adapter must enforce this even if the process stalls after a guard.
- Inventories the exact synthetic owner's DM and group Storage objects,
  including unreferenced uploads. Bind each object to the run and verify its
  catalog identity, owner and non-null version. Never accept client paths.
- Removes only the exact identity/version under a still-current fence. A
  path-only Storage remove is insufficient. If the provider cannot enforce
  this condition, hold the run until a reviewed write fence and identity
  guarantee are available.
- Uses independent catalog and Storage readback for absence, and checks the
  full inventory again for orphan objects. No signed URLs or paths in logs.
- Maintains a durable, restricted recovery record for partial failure and
  restores temporary grants and gates on success or failure. Independently
  verifies cleanup before releasing Test. No automatic retry or historical
  deletion requests.

The adapter must be reviewed and installed through the existing protected
environment. Offline fixture results do not establish provider behavior.
V5/V9 remain unchanged and V10 backend activation is outside this package.
