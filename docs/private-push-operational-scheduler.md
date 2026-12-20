# Private HoopChat push operational entry point

The existing sender and receipt reconciler are now callable from the main-only GitHub Actions workflow. No provider, device token or credential is created by this change. Both environments are default-off. Use a protected environment with main-only deployment branch rules and reviewed environment secrets. Do not put service credentials in repository variables or public environments.

| Target | Protected environment | Repository opt-in |
| --- | --- | --- |
| isolated | hoopcheck-push-isolated | HOOPCHECK_PUSH_ISOLATED_RUN_ENABLED=true |
| production | hoopcheck-push-production | HOOPCHECK_PUSH_PRODUCTION_RUN_ENABLED=true |

Bind each environment's own PUSH_PRIVATE_SERVICE_ROLE_KEY and PUSH_EXPO_ACCESS_TOKEN secrets. On the guarded main workflow, choose `preflight` for the selected target to verify only local configuration shape and its fixed project match. `isolated` remains the default. This check runs without opening the database, touching the queue, contacting Expo, or requiring the worker switch or a registered device. This is not proof of credential validity, provider acceptance or delivery. After authorization, choose `isolated` + `deliver` explicitly to exercise the worker. The project origins are fixed in source. Confirm the existing Expo app credentials and device opt-ins, then manually dispatch the isolated target and verify send, receipt and actual signed-device delivery. Confirm revocation and no cross-account delivery before production. A receipt is not proof of OS delivery.

The production scheduled path additionally requires HOOPCHECK_PUSH_PRODUCTION_SCHEDULE_ENABLED=true; leave it unset until successful manual acceptance and confirmation of included Actions minutes. There are up to 48 scheduled opportunities per day, not a real-time guarantee. Each invocation reconciles up to five receipts before sending up to five messages, with shared per-environment concurrency and no automatic retry of uncertain sends. Stop by unsetting the run and schedule variables and disabling the reviewed database push policy. Reconcile in-flight work before retrying. No billing, release or public access change.

Deletion follow-up, 2026-12-15: exact forward/inverse/forward catalog SQL passed a rollback-only transaction in the existing isolated project with worker and revocation gates off. All five cascade foreign keys match production; the notifications checks are equivalent sets of allowed values, and Auth signup triggers differ. The existing test project is not a complete independently restored production schema. Production installation and worker activation remain held pending that boundary and ledger reconciliation.

**Replacement isolated project:** see [isolated worker project reconciliation](./isolated-worker-project-reconciliation.md). The retired test project is no longer a valid worker target. The existing feature approval gates remain independent.
