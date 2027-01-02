# Reel production pilot switch rehearsal

The SQL candidate rehearses only the three Reel worker and delivery switches in one transaction ending in ROLLBACK. Never promote it by replacing ROLLBACK with COMMIT. It is not a production activation procedure and does not issue an allowance, qualify cleanup, or drain external workers.

The candidate requires the pinned production cluster, seven reviewed routine fingerprints, no config triggers or rewrite rules, empty Reel work tables, an enabled Mux worker, and disabled Storage worker and delivery. It requires previously qualified cleanup and exactly one remaining worker claim and one remaining delivery issuance in an unexpired allowance. It preserves all counters and checks the full config postimage. Lock contention or any drift aborts the rehearsal.

## Evidence still needed

A dashboard usage snapshot can lag and average storage is not current inventory. A plan or spend cap alone does not establish safe production capacity.

Before any live rollout, verify current organization-wide inventory, all relevant writers and their drain, provider-cycle limits, and bounded worst-case storage and egress. A signed URL can be fetched repeatedly during its lifetime, so a delivery issuance counter alone cannot bound egress. Verify actual exact-version cleanup receipts and independent object absence. The preflight's fingerprint and a digest-shaped allowance reference do not authenticate these external facts.

The live cutover needs a separately reviewed procedure for admission, compatible client delivery, worker handover and rollback. Stop new Storage admissions and delivery, reconcile in-flight effects, retain receipts and consumed budgets, and restore the prior worker only after verifying there is no overlapping fence. Restore the exact approved configuration and deployment through the reviewed procedure. Never reset counters to create capacity.

Story's production hard constraint and disabled budget remain unchanged. Story activation needs its own reviewed procedure and current provider evidence. No provider calls, Test qualification, production changes or deployment are part of this source candidate.

## Verification

The CI test creates a unique synthetic database on the GitHub Actions loopback PostgreSQL service. It substitutes fixture-only cluster and routine fingerprints, exercises the rollback and refusal paths, and removes only its own database. This does not establish production cleanup, provider capacity or worker drain.
