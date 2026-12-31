// Reviewed production scope registration for the account-deletion worker.
//
// This module binds the exact owner-approved erasure/retention policy
// (docs/account-deletion-owner-approval-2026-12-16.md) to the production
// adapter (account-deletion-production-adapter.ts) and, through it, to the
// composer (account-deletion-public-launch.ts) and the 12-step orchestrator
// (account-deletion-orchestrator.ts). Registering the scope in code does NOT
// enable the worker: the adapter and the private scheduler still require
// every production switch, the matching environment policy binding and the
// bound project/service-key configuration before any tick can claim work,
// and the database worker_config row remains a separate owner decision.
//
// Design rules (fail closed everywhere):
// - Importing this module reads no credentials and performs no work. Every
//   effect and guard builds its service client lazily, per invocation, from
//   the private runtime environment only, re-validating the exact project,
//   URL, policy and switch binding the private scheduler requires. Any
//   missing or changed binding throws and the step is not confirmed.
// - Every effect is scoped to the exact lease (request, owner, fence) and
//   the exact step idempotency key ("<requestId>:<step>"), and requires the
//   exact ordered checkpoint prefix for its step, so a duplicate, replayed
//   or out-of-order dispatch is refused instead of re-executed.
// - No effect ever touches another account's rows. The only cross-account
//   transforms are the approved ones already encoded in the composed
//   sub-effects and RPCs: shared-group ownership succession to the exact
//   approved eligible admin, retained-review minimization, and removal of
//   block rows that reference the subject (both directions are part of the
//   reviewed cascade-clear contract). Unresolved holds (open support
//   tickets, shared-group holds enforced inside the shared-groups RPC,
//   inconsistent group-media ownership enforced inside the Storage catalog)
//   stop the scope; nothing here bypasses a hold.
// - Retained categories are excluded by construction: no effect in this
//   scope deletes or mutates billing/tax records, retained minimized
//   reviews, moderation evidence, security logs or the minimized
//   completion log. verifyFullErasure verifies absence of erasable data
//   only; it never asserts absence of retained records.
import {createClient, type SupabaseClient} from "@supabase/supabase-js";
import {createDeletionStorageCatalog} from "./account-deletion-storage-catalog.ts";
import {gatherBillingReconciliation} from "./account-deletion-billing-evidence.ts";
import {assertNative2AssetsAbsent} from "./account-deletion-native2-absence.ts";
import {createReelCleanupProvider} from "../hoopreels/provider-cleanup.mjs";
import type {DeletionLease} from "./account-deletion-orchestrator.ts";
import type {ProductionDeletionScope} from "./account-deletion-production-adapter.ts";

// The exact policy identifier approved by the owner on 2026-12-16. The
// environment binding (ACCOUNT_DELETION_APPROVED_POLICY_VERSION) and the
// database worker_config policy must match this string before any claim.
const POLICY_VERSION = "hoopcheck-deletion-v1-owner-approved";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Effect = ProductionDeletionScope["approveScope"];
type Lease = DeletionLease;
// Legacy sibling proof adapters retain the four-field callback type. Real
// composition and cleanup pass the full immutable DeletionLease, including
// its validated checkpoint prefix; these guards still require that prefix.
type GuardLease<G extends "assertLease" | "assertFrozen" | "assertReadyForAuthDeletion"> =
  Parameters<ProductionDeletionScope["guards"][G]>[0];

const fail = (message: string) => new Error(message);

// ---------------------------------------------------------------------------
// Private runtime binding. Mirrors account-deletion-private-scheduler.ts:
// the same switches, project ref, URL and policy must all be present and
// mutually consistent, or no client is ever constructed.
// ---------------------------------------------------------------------------
function adminClient(): SupabaseClient {
  const env = process.env;
  if (env.ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED !== "true" ||
      env.ACCOUNT_DELETION_WORKER_ENABLED !== "true" ||
      env.ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED !== "true")
    throw fail("Deletion scope unavailable.");
  if (env.ACCOUNT_DELETION_APPROVED_POLICY_VERSION !== POLICY_VERSION)
    throw fail("Deletion scope policy binding mismatch.");
  const ref = env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF;
  const key = env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY;
  if (!ref || !/^[a-z0-9]{20}$/.test(ref) || !key || !/^\S{1,16384}$/.test(key))
    throw fail("Deletion scope binding unavailable.");
  const url = "https://" + ref + ".supabase.co";
  if (env.NEXT_PUBLIC_SUPABASE_URL !== url && env.NEXT_PUBLIC_SUPABASE_URL !== url + "/")
    throw fail("Deletion scope binding unavailable.");
  return createClient(url, key, {
    auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false},
    // Resolve the current global fetch per call so a binding change in the
    // private runtime is honored instead of a stale captured transport.
    global: {fetch: (input, init) => globalThis.fetch(input, init)},
  });
}

function validLease(lease: Lease): Lease {
  if (!lease || typeof lease !== "object" ||
      !uuid.test(lease.requestId) || !uuid.test(lease.ownerId) || !uuid.test(lease.fence) ||
      lease.policyVersion !== POLICY_VERSION || !Array.isArray(lease.completed))
    throw fail("Invalid deletion lease.");
  return lease;
}

// An effect may run only for its exact step, with the exact idempotency key
// the orchestrator derived for that step and the exact checkpoint prefix of
// already-completed steps. Anything else is a duplicate or out-of-order
// dispatch and is refused before any write.
function effectLease(lease: Lease, key: string, step: string, completedCount: number): Lease {
  validLease(lease);
  if (key !== lease.requestId + ":" + step) throw fail("Invalid deletion step key.");
  if (lease.completed.length !== completedCount) throw fail("Deletion checkpoint sequence invalid.");
  return lease;
}

const bindings = (lease: Lease) => ({p_request: lease.requestId, p_owner: lease.ownerId, p_fence: lease.fence});
const policyBindings = (lease: Lease) => ({...bindings(lease), p_policy: lease.policyVersion});

async function rpcTrue(admin: SupabaseClient, name: string, args: Record<string, unknown>): Promise<void> {
  const result = await admin.rpc(name, args);
  if (result.error || result.data !== true) throw fail("Deletion proof unavailable: " + name + ".");
}

// ---------------------------------------------------------------------------
// Guards. These are the composer's assertLease / assertFrozen /
// assertReadyForAuthDeletion proofs. Each one re-derives the service client
// and re-checks the durable lease in the database, so a stale in-process
// snapshot can never substitute for the fenced worker record.
// ---------------------------------------------------------------------------
function ordinaryZeroFinancialOnly(): boolean {
  return process.env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED === "true";
}

async function assertZeroFinancial(lease: Lease): Promise<void> {
  // A database-owned proof, never a client-supplied zero or a financial waiver.
  const zeroArena = process.env.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED === "true";
  const zeroReview = process.env.ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED === "true";
  if (zeroReview && !zeroArena) throw fail("Conflicting ordinary review scope.");
  if (zeroArena && (!ordinaryZeroFinancialOnly() || process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED === "true" || process.env.ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED === "true")) throw fail("Conflicting ordinary Arena scope.");
  const catalog = process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED === "true";
  if (catalog && (!ordinaryZeroFinancialOnly() || !zeroReview || !zeroArena)) throw fail("Ordinary Apple absence scope unavailable.");
  if (!ordinaryZeroFinancialOnly() || lease.completed.length >= 10) return;
  if (catalog) {
    // The new database-owned proof wraps the existing combined guard. An
    // absent RPC, ineligible identity, stale lease or unknown state holds at
    // Step1, before any freeze; every later pre-Auth boundary rechecks it.
    await rpcTrue(adminClient(), "deletion_ordinary_apple_absence_guard", {...policyBindings(lease),p_step6:false});
  } else if (zeroReview) {
    await rpcTrue(adminClient(), "deletion_ordinary_zero_review_guard", {...policyBindings(lease),p_require_receipt:false});
  } else {
    await rpcTrue(adminClient(), zeroArena ? "deletion_ordinary_zero_arena_guard" : "deletion_zero_financial_worker_clear", policyBindings(lease));
  }
}

async function assertLease(lease: Lease): Promise<void> {
  validLease(lease);
  const admin = adminClient();
  await rpcTrue(admin, "assert_account_deletion_worker", bindings(lease));
  await assertZeroFinancial(lease);
}

async function assertFrozen(lease: Lease): Promise<void> {
  validLease(lease);
  const admin = adminClient();
  await rpcTrue(admin, "assert_account_deletion_worker", bindings(lease));
  // Dedicated freeze proof: the exact owner must be present in the frozen
  // set for this exact request under the approved policy. Candidate-only
  // RPC (freeze candidate family); absent = fail closed.
  await rpcTrue(admin, "verify_approved_deletion_account_frozen", policyBindings(lease));
  await assertZeroFinancial(lease);
  await rpcTrue(admin, "assert_account_deletion_worker", bindings(lease));
}

async function assertReadyForAuthDeletion(lease: Lease): Promise<void> {
  validLease(lease);
  const admin = adminClient();
  await assertLease(lease);
  await assertFrozen(lease);
  // Every pre-Auth proof the reviewed scope is responsible for. The composer
  // additionally re-runs owner-residual, export, shared-group, feed-media,
  // Storage pre-auth and provider-catalog proofs around this guard.
  await rpcTrue(admin, "verify_approved_deletion_owner_residuals_before_auth", policyBindings(lease));
  await rpcTrue(admin, "verify_approved_deletion_shared_groups_before_auth", policyBindings(lease));
  await rpcTrue(admin, "verify_approved_deletion_provider_catalog_absent", policyBindings(lease));
  const storage = createDeletionStorageCatalog(admin);
  await storage.assertPreAuthStorageAbsence(lease);
  await assertFrozen(lease);
}

// ---------------------------------------------------------------------------
// Remaining relational erasure (step 8 scope effect). The composer has
// already run, in order: Reel record scrub, export-copy removal with
// retained-review minimization, preference erasure, private-row erasure
// (notifications, feed bookmarks/archives, group memberships), owner
// residuals, shared-group succession/erasure and feed-comment erasure.
// What remains is the fixed
// owner-linked surface from the reviewed cascade-clear contract
// (hoopcheck_deletion_private.known_shared_cascade_clear) plus the
// owner-only rows the known-absence proof requires. The mapping is fixed
// in code; no table or column name is ever taken from a caller.
// ---------------------------------------------------------------------------
const remainingRows = Object.freeze([
  // HoopFeed / fan feed authorship (subject's own posts only).
  {table: "feed_posts", column: "author_id"},
  {table: "fan_feed_posts", column: "author_id"},
  // HoopGroups authorship. Group succession itself is handled by the
  // shared-groups RPC before this effect runs; this removes only the
  // subject's own group posts.
  {table: "hoop_group_posts", column: "author_id"},
  // HoopChat / player contact: the subject's own requests (either side of
  // their own request) and only messages the subject authored. A surviving
  // participant's own authored text/timestamps are never selected here:
  // every delete is keyed to the subject as sender/requester/player.
  {table: "player_contact_requests", column: "requester_id"},
  {table: "player_contact_requests", column: "player_id"},
  {table: "player_contact_messages", column: "sender_id"},
  // Identity verification sessions owned by the subject.
  {table: "identity_verification_sessions", column: "user_id"},
  // Native2 assets are independently proved absent; these SELECT-only
  // relations never occur in the mapped DELETE list.
  // Live-chat controls that target the subject (the subject's own controls
  // are erased by the owner-residuals RPC).
  {table: "fan_live_chat_user_controls", column: "target_user_id"},
  // Blocks in both directions are part of the reviewed cascade-clear
  // contract: the subject's own block list and records that exist only to
  // reference the subject.
  {table: "user_blocks", column: "blocker_id"},
  {table: "user_blocks", column: "blocked_id"},
  // Owner-only rows required absent by the known-absence proof.
  {table: "fan_feed_archives", column: "user_id"},
  {table: "fan_live_game_reminders", column: "user_id"},
  {table: "user_watchlists", column: "user_id"},
  // Profile last: retained reviews have already been minimized/rotated by
  // the export-review sub-effect, so no retained record references it.
  {table: "profiles", column: "id"},
] as const);

// Exact isolated synthetic text-post correction; no production route or
// relaxation of the existing relational scope. An absent permit/RPC holds.
function isolatedRestrictedRowsEnabled(): boolean {
  if (process.env.HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED !== "true") return false;
  if (process.env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF !== "oibsppyngtbfaitlxlvl" ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://oibsppyngtbfaitlxlvl.supabase.co")
    throw fail("Isolated restricted remaining-row scope unavailable.");
  return true;
}
const isolatedRestrictedTables = new Set(["feed_posts", "fan_feed_posts", "player_contact_requests", "player_contact_messages"]);

async function countRows(admin: SupabaseClient, table: string, column: string, ownerId: string): Promise<number> {
  const result = await admin.from(table).select(column, {count: "exact", head: true}).eq(column, ownerId);
  if (result.error || typeof result.count !== "number") throw fail("Deletion row proof unavailable.");
  return result.count;
}

const removeRemainingRows: Effect = async (lease, key) => {
  effectLease(lease, key, "remove_or_anonymize_user_data", 7);
  const isolatedRestricted = isolatedRestrictedRowsEnabled();
  const admin = adminClient();
  await assertFrozen(lease);
  // Hold: open support tickets are security/legal evidence. Their presence
  // holds the whole scope for separate disposition; they are never deleted
  // or bypassed here.
  if (await countRows(admin, "support_tickets", "requester_id", lease.ownerId) !== 0)
    throw fail("Deletion held by unresolved support records.");
  await assertNative2AssetsAbsent(admin, lease, 7, () => assertFrozen(lease));
  if (isolatedRestricted) {
    await rpcTrue(admin, "erase_isolated_approved_restricted_remaining_rows", policyBindings(lease));
    await assertFrozen(lease);
  }
  for (const mapping of remainingRows) {
    if (isolatedRestricted && isolatedRestrictedTables.has(mapping.table)) continue;
    await assertFrozen(lease);
    const removed = await admin.from(mapping.table).delete().eq(mapping.column, lease.ownerId);
    if (removed.error) throw fail("Remaining row erasure not confirmed.");
    await assertFrozen(lease);
    if (await countRows(admin, mapping.table, mapping.column, lease.ownerId) !== 0)
      throw fail("Remaining rows still present.");
  }
  await assertFrozen(lease);
  return {confirmed: true as const, receipt: "all_remaining_approved_relational_rows_resolved"};
};

// ---------------------------------------------------------------------------
// Effects supplied to the composer. Receipts must match the composer's
// exact expected strings; the composer re-validates every one.
// ---------------------------------------------------------------------------
const approveScope: Effect = async (lease, key) => {
  // Step 1. Scope approval is compositional: the durable claim itself only
  // exists because an operator inserted the per-request approval row for
  // this exact policy (the worker cannot insert approvals), and the lease
  // assertion re-proves request/owner/fence/policy against that record.
  effectLease(lease, key, "approve_scope", 0);
  await assertLease(lease);
  return {confirmed: true as const, receipt: "approved_full_deletion_scope"};
};

const freezeAllWrites: Effect = async (lease, key) => {
  // Step 3. The freeze RPC only succeeds at exactly step 3 with steps 1-2
  // checkpointed, inserts the exact request/owner freeze row idempotently,
  // and returns whether that exact row exists.
  effectLease(lease, key, "freeze_account_writes", 2);
  if (ordinaryZeroFinancialOnly()) await assertLease(lease);
  const admin = adminClient();
  await rpcTrue(admin, "freeze_approved_deletion_account", bindings(lease));
  await assertFrozen(lease);
  return {confirmed: true as const, receipt: "full_account_write_freeze_verified"};
};

// F5 (owner decision 2026-12-25, F5-20261225): step 5 confirms only on a
// durable retention proof under this retention policy — never on the
// count-only inventory. The owner removed the discretionary counsel and
// accounting sign-off gate on 2026-12-31. See the amendment in
// docs/account-deletion-billing-retention-f5-decision-2026-12-25.md.
// This does not establish provider evidence or legal compliance.
const BILLING_RETENTION_POLICY_VERSION = "hoopcheck-billing-retention-v1-owner-approved-20261225";
const BILLING_RETENTION_RULE = "F5-20261225";

const preserveBilling: Effect = async (lease, key) => {
  // Step 5. The existing RPC is explicitly an inventory, not a lawful
  // retention or provider-reconciliation receipt. Preserve financial rows
  // by exclusion; a count-only result cannot authorize the next deletion
  // step. Keep the exact fenced worker held pending separately reviewed
  // legal retention and provider proof. Never mutate or log billing rows.
  effectLease(lease, key, "preserve_lawful_billing_records", 4);
  const admin = adminClient();
  await assertFrozen(lease);
  if (ordinaryZeroFinancialOnly()) {
    // The fresh frozen-account zero-financial proof passed within assertFrozen.
    // No billing rows exist in the approved scope; no retention period is used.
    return {confirmed: true as const, receipt: "lawful_billing_retention_proof_verified"};
  }
  const result = await admin.rpc("deletion_billing_inventory", policyBindings(lease));
  if (result.error || !result.data || typeof result.data !== "object" || Array.isArray(result.data))
    throw fail("Billing retention proof unavailable.");
  const inventory = result.data as Record<string, unknown>;
  const fields = {
    stripe: ["subscriptions", "trial_claims"],
    apple: ["memberships", "owners", "transactions", "intents", "trials", "payment_history"],
    play: ["memberships", "claims", "intents", "replacements", "fulfillments", "supersessions", "regions"],
    ambassador: ["grants", "attributions", "commissions", "payouts", "audit"],
  } as const;
  const exactKeys = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(field => Object.hasOwn(value, field));
  if (!exactKeys(inventory, [...Object.keys(fields), "complete_retention_proof", "provider_reconciliation_required"]))
    throw fail("Billing retention proof incomplete.");
  for (const group of ["stripe", "apple", "play", "ambassador"] as const) {
    const counts = inventory[group];
    if (!exactKeys(counts, fields[group])) throw fail("Billing retention proof incomplete.");
    for (const field of fields[group]) {
      const value = counts[field];
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
        throw fail("Billing retention proof incomplete.");
    }
  }
  // The reviewed inventory contract always marks proof incomplete. Unexpected
  // flag changes are not accepted as evidence of a newly completed legal review.
  if (inventory.complete_retention_proof !== false || inventory.provider_reconciliation_required !== true)
    throw fail("Billing retention proof incomplete.");
  // F5: preserve the minimized billing/tax records into the restricted
  // retention store and record per-stream reconciliation status. Provider
  // evidence is gathered fresh for this exact account by the billing
  // evidence module (account-deletion-billing-evidence.ts): a stream is
  // passed as reconciled only on genuine terminal provider state read in
  // this invocation, and any stream that cannot be evidenced — no bound
  // credential, provider unreachable, non-terminal or unknown objects, and
  // every non-empty Play stream while no Play provider check exists — is
  // simply absent, which the writer records as unreconciled and the proof
  // below refuses. Gathering is read-only, so the writer's idempotence and
  // this retry change nothing durable on a failed tick. The writer is
  // idempotent and digest-bound, so a retry after a partial failure never
  // duplicates retained records.
  const totals = (group: string, groupFields: readonly string[]) =>
    groupFields.reduce((sum, field) => sum + (inventory[group] as Record<string, number>)[field], 0);
  const reconciliation = await gatherBillingReconciliation(admin, lease.ownerId, {
    stripe: totals("stripe", fields.stripe),
    apple: totals("apple", fields.apple),
    play: totals("play", fields.play),
    ambassador: totals("ambassador", fields.ambassador),
  }).catch(() => null);
  const preservedResult = await admin.rpc("deletion_billing_retention_preserve", {...policyBindings(lease), p_reconciliation: reconciliation});
  if (preservedResult.error || !preservedResult.data || typeof preservedResult.data !== "object" || Array.isArray(preservedResult.data))
    throw fail("Billing retention proof unavailable.");
  const preserved = preservedResult.data as Record<string, unknown>;
  const streamKeys = ["stripe", "apple", "play", "ambassador"] as const;
  const preservedStreams = preserved.streams;
  if (preserved.recorded !== true || typeof preserved.inventory_digest !== "string" || !/^[0-9a-f]{32}$/.test(preserved.inventory_digest)
    || !exactKeys(preservedStreams, streamKeys)
    || !streamKeys.every((stream) => {
      const entry = (preservedStreams as Record<string, unknown>)[stream] as Record<string, unknown>;
      return exactKeys(entry, ["status", "count"]) && typeof entry.status === "string" &&
        Number.isInteger(entry.count) && (entry.count as number) >= 0;
    }))
    throw fail("Billing retention proof unavailable.");
  const proofResult = await admin.rpc("deletion_billing_retention_proof", policyBindings(lease));
  if (proofResult.error) throw fail("Billing retention proof unavailable.");
  if (!proofResult.data || typeof proofResult.data !== "object" || Array.isArray(proofResult.data))
    throw fail("Billing retention proof is incomplete.");
  const proof = proofResult.data as Record<string, unknown>;
  const proofStreams = proof.streams;
  const proofStatuses = ["preserved_reconciled", "empty_attested", "unreconciled", "missing", "count_mismatch", "clock_invalid"];
  if (!exactKeys(proof, ["verified", "policy_version", "retention_policy_version", "retention_rule", "inventory_digest", "streams"])
    || typeof proof.verified !== "boolean"
    || proof.policy_version !== POLICY_VERSION
    || proof.retention_policy_version !== BILLING_RETENTION_POLICY_VERSION
    || proof.retention_rule !== BILLING_RETENTION_RULE
    || typeof proof.inventory_digest !== "string" || !/^[0-9a-f]{32}$/.test(proof.inventory_digest)
    || !exactKeys(proofStreams, streamKeys)
    || !streamKeys.every((stream) => {
      const entry = (proofStreams as Record<string, unknown>)[stream] as Record<string, unknown>;
      return exactKeys(entry, ["status", "retained"]) && proofStatuses.includes(String(entry.status)) &&
        Number.isInteger(entry.retained) && (entry.retained as number) >= 0;
    }))
    throw fail("Billing retention proof is incomplete.");
  if (proof.verified !== true || !streamKeys.every((stream) => {
    const entry = (proofStreams as Record<string, unknown>)[stream] as Record<string, unknown>;
    return ["preserved_reconciled", "empty_attested"].includes(String(entry.status));
  }))
    throw fail("Billing inventory is not a verified lawful retention and provider reconciliation proof.");
  await assertFrozen(lease);
  return {confirmed: true as const, receipt: "lawful_billing_retention_proof_verified"};
};

const removeProviderMedia: Effect = async (lease, key) => {
  // Step 7 must prove the actual provider and processed Storage media absent,
  // before Step 8 scrubs withdrawn Reel catalog records. The final catalog
  // RPC requires that Step 8 receipt and is therefore valid only at Steps 9
  // and 10, where both independent checks remain mandatory.
  effectLease(lease, key, "remove_user_media", 6);
  const admin = adminClient();
  await assertFrozen(lease);
  const result = await admin.rpc("prepare_approved_deletion_reels", bindings(lease));
  // This fenced Step 7 RPC enforces the exact scope approval and derives
  // both outstanding-media predicates from the database. Missing or unknown
  // data is not absence. The composer also rechecks before the checkpoint.
  if (result.error || result.data?.ok !== true ||
      result.data.provider_cleanup_required !== false ||
      result.data.storage_cleanup_required !== false)
    throw fail("Deletion provider media proof unavailable.");
  await assertFrozen(lease);
  return {confirmed: true as const, receipt: "all_approved_external_media_absent"};
};

const verifyFullErasure: Effect = async (lease, key) => {
  // Step 10 (scope portion). Independent residual proof, re-derived through
  // this scope's own client after the composer's proofs: known-absence,
  // owner residuals, shared groups, exports, private rows and provider
  // catalog must all be absent, every fixed remaining-row surface must
  // read back empty for the exact subject, and no feed or fan-feed comment
  // may still carry the subject as its author. Retained records (minimized
  // reviews, billing/tax, moderation evidence, security logs, minimized
  // completion log) are deliberately NOT asserted absent: the only review
  // check is that no review still carries the subject as its author, which
  // is exactly what the approved minimization guarantees.
  effectLease(lease, key, "verify_erasure", 9);
  const isolatedRestricted = isolatedRestrictedRowsEnabled();
  const admin = adminClient();
  await assertLease(lease);
  await rpcTrue(admin, "verify_approved_deletion_known_absence", bindings(lease));
  await rpcTrue(admin, "verify_approved_deletion_owner_residuals_absent", policyBindings(lease));
  await rpcTrue(admin, "verify_approved_deletion_shared_groups_absent", policyBindings(lease));
  await rpcTrue(admin, "verify_approved_deletion_exports_absent", policyBindings(lease));
  await rpcTrue(admin, "verify_approved_deletion_private_rows_absent", policyBindings(lease));
  await rpcTrue(admin, "verify_approved_deletion_provider_catalog_absent", policyBindings(lease));
  if (isolatedRestricted) {
    await rpcTrue(admin, "verify_isolated_approved_restricted_remaining_rows_absent", policyBindings(lease));
    await assertLease(lease);
  }
  for (const mapping of remainingRows) {
    if (isolatedRestricted && isolatedRestrictedTables.has(mapping.table)) continue;
    if (await countRows(admin, mapping.table, mapping.column, lease.ownerId) !== 0)
      throw fail("Erasable rows remain.");
  }
  // Independent post-Auth Step 10 readback. Never trust the prior zero count.
  await assertNative2AssetsAbsent(admin, lease, 9, () => assertFrozen(lease));
  if (await countRows(admin, "reviews", "author_id", lease.ownerId) !== 0)
    throw fail("Erasable rows remain.");
  if (await countRows(admin, "womens_team_reviews", "author_id", lease.ownerId) !== 0)
    throw fail("Erasable rows remain.");
  if (await countRows(admin, "feed_post_comments", "author_id", lease.ownerId) !== 0)
    throw fail("Erasable rows remain.");
  if (await countRows(admin, "fan_feed_comments", "author_id", lease.ownerId) !== 0)
    throw fail("Erasable rows remain.");
  await assertLease(lease);
  return {confirmed: true as const, receipt: "full_non_arena_erasure_verified"};
};

// Completion contact source for createCompletionEffects: the exact Auth
// user, read through the bound service client. A mismatched or missing
// user fails closed; the composer additionally requires a confirmed,
// non-relay email before anything is captured.
const readUser: ProductionDeletionScope["readUser"] = async (id: string) => {
  if (!uuid.test(id)) throw fail("Completion user unavailable.");
  const admin = adminClient();
  const result = await admin.auth.admin.getUserById(id);
  if (result.error || result.data.user?.id !== id) throw fail("Completion user unavailable.");
  const user = result.data.user;
  return {id: user.id, email: user.email ?? undefined, email_confirmed_at: user.email_confirmed_at ?? undefined};
};

// Reel provider cleanup, bound lazily: the reviewed Mux provider factory
// throws unless its own provider switches and credentials are present in
// the private runtime, so constructing it per call keeps import and
// registration fail-closed instead of failing at module load.
type ReelProvider = ReturnType<typeof createReelCleanupProvider>;
const reelCleanupProvider = Object.freeze({
  remove: async (job: Parameters<ReelProvider["remove"]>[0], assertCurrent?: Parameters<ReelProvider["remove"]>[1]) =>
    createReelCleanupProvider().remove(job, assertCurrent),
});

// Provider configuration is read from the private runtime environment at
// registration time (getters), never hard-coded and never at import time.
// Missing values surface as invalid configuration inside the reviewed
// Apple/completion helpers, which fail closed before any provider call.
const envValue = (name: string) => process.env[name] ?? "";

export const productionDeletionScope: ProductionDeletionScope = {
  policyVersion: POLICY_VERSION,
  approveScope,
  freezeAllWrites,
  preserveBilling,
  removeProviderMedia,
  removeRemainingRows,
  verifyFullErasure,
  readUser,
  reelCleanupProvider,
  guards: Object.freeze({
    assertLease: (lease: GuardLease<"assertLease">) => assertLease(lease as Lease),
    assertFrozen: (lease: GuardLease<"assertFrozen">) => assertFrozen(lease as Lease),
    assertReadyForAuthDeletion: (lease: GuardLease<"assertReadyForAuthDeletion">) => assertReadyForAuthDeletion(lease as Lease),
  }),
  apple: Object.freeze({
    get encryptionKey() { return envValue("ACCOUNT_DELETION_APPLE_VAULT_ENCRYPTION_KEY"); },
    get config() {
      return {
        teamId: envValue("ACCOUNT_DELETION_APPLE_TEAM_ID"),
        keyId: envValue("ACCOUNT_DELETION_APPLE_KEY_ID"),
        privateKey: envValue("ACCOUNT_DELETION_APPLE_PRIVATE_KEY"),
      };
    },
  }),
  completion: Object.freeze({
    get key() { return Buffer.from(envValue("ACCOUNT_DELETION_COMPLETION_ENCRYPTION_KEY"), "base64"); },
    get apiKey() { return envValue("ACCOUNT_DELETION_COMPLETION_API_KEY"); },
    from: "privacy@hoopcheck.online",
    get signedDelivery() { return envValue("HOOPCHECK_D5_SIGNED_DELIVERY_WORKER_ENABLED") === "true"; },
  }),
};
