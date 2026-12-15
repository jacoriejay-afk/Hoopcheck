// Reviewed production scope registration for the account-deletion worker.
//
// No reviewed scope is registered in this repository. Binding one is the
// activation step described in docs/account-deletion-private-scheduler.md:
// the owner first approves the exact erasure and retention policy version,
// then reviewed code supplies the writes-freeze proof, lawful billing
// retention, provider media handling, remaining relational erasure,
// independent residual proof, Apple revocation/vault configuration, and the
// verified completion-delivery configuration.
//
// Until that separate decision is made, this registration stays null and
// the production adapter (account-deletion-production-adapter.ts) fails
// closed: the private worker reports an error instead of claiming work if
// it is ever switched on without a registered scope. Nothing in this file
// enables the worker, sets a policy version, or touches production config.
import type {ProductionDeletionScope} from "./account-deletion-production-adapter.ts";

export const productionDeletionScope: ProductionDeletionScope | null = null;
