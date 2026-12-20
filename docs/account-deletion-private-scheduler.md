# Private account deletion scheduler registration

`registerReviewedDeletionScheduler` returns a single-flight authorized worker tick for a private scheduler process. There is no public route, automatic cron setup, or private deployment in this candidate. Importing does not read credentials or act on account records. Do not add a Vercel public-route or public cron wrapper.

Before an operator registers the function:

1. Approve the exact erasure and retention policy version. Bind the existing composer to reviewed scope code for writes freeze and proof, lawful billing retention, complete provider media handling, remaining relational erasure, and independent residual proof. Keep optional catalog session revocation off unless separately reviewed. Configure Apple revocation/vault and verified completion email on the private runtime only; fail closed if a required provider, lawful retention decision, or completion proof is unavailable.
2. Use the existing private scheduler and isolated project for a consenting synthetic acceptance run first. Confirm the deletion intake, worker, Apple-vault, Storage, export cleanup and completion RPCs/grants, current migrations, and rollback/stop procedures. Worker fixture success is not proof of hosted execution.
3. In that private runtime only, bind `NEXT_PUBLIC_SUPABASE_URL` to the approved HTTPS project origin, set matching `ACCOUNT_DELETION_EXPECTED_PROJECT_REF`, and populate `ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY` from the existing approved server-side secret binding. Never publish it, inherit it from a mobile/web bundle, or paste it into chat. Set `ACCOUNT_DELETION_APPROVED_POLICY_VERSION` to the same version supplied in reviewed scope code.
4. Only under a separate release decision, set `ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED`, `ACCOUNT_DELETION_WORKER_ENABLED`, and `ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED` to `true` in that private runtime. Start with the default one-job bound; use a controlled aggregate status monitor and do not log account IDs, error bodies, receipts, or credentials. Leave public request intake and Android/iOS release switches subject to separate authorization.

While the worker runs, a flag or target/key/policy change prevents subsequent database requests. It does not cancel an external operation already sent. Existing durable leases, proof checkpoints, and reviewed idempotency govern recovery. The scheduler registration is not a claim that data export or account deletion has been fulfilled.

**Replacement isolated project:** see [isolated worker project reconciliation](./isolated-worker-project-reconciliation.md). The retired test project is no longer a valid worker target. The existing feature approval gates remain independent.
