# Private account export scheduler

The existing Node export worker can run on GitHub Actions using the reviewed private export workflow. No additional infrastructure or public HTTP endpoint is required.

Both repository run-enable variables default to unset (disabled). Do not enable a run merely because this workflow has merged. Confirm included Actions minutes and existing plan limits, create protected environments with deployment branch restricted to main, and bind each environment's own private credential. The isolated and production project URLs and references are fixed in the workflow, not caller-supplied. Do not store the credential as a public or client-side variable.

| Environment | Repository opt-in | Environment-only secret |
| --- | --- | --- |
| hoopcheck-privacy-isolated | HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED | ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY (isolated project only) |
| hoopcheck-privacy-production | HOOPCHECK_ACCOUNT_EXPORT_PRODUCTION_RUN_ENABLED | ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY (production project only) |

Run the isolated dispatch after the scope and policy are approved and a synthetic eligible job is queued. Independently confirm delivery, ownership isolation, bounded retries, seven-day expiry, and media hold behavior. Keep the production run switch unset until independent acceptance and the existing retention/activation decision. Media inventory is independently opt-in through the environment variable ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED; leave it unset until the media scope and per-object approval path are accepted. The worker never claims full legal fulfillment.

Production scheduling, when explicitly enabled, runs once every six hours, with one in-flight invocation per environment. This is an initial bounded cadence, not a fulfillment SLA; confirm the included-minute budget and queue volume before activation. A held media inventory is surfaced as a nonzero worker exit, not an automatic retry. No user IDs, records or raw provider errors are printed.

Emergency stop: unset both repository run-enable variables, disable SQL export and media policies under the reviewed operator procedure, and cancel the affected workflow run. A previously dispatched operation may finish; reconcile the existing durable job receipt before retrying. This workflow does not register the deletion worker, send mail, change retention settings, enable public request intake, or authorize a release build.

The 2026-12-14 isolated SQL worker exercise created a synthetic owner's v4 export, verified one owner profile, one attachment scope receipt, no unrelated-owner identity match and a seven-day expiry, and rolled the transaction back. This is not hosted scheduler or real delivery evidence.

**Replacement isolated project:** see [isolated worker project reconciliation](./isolated-worker-project-reconciliation.md). The retired test project is no longer a valid worker target. The existing feature approval gates remain independent.
