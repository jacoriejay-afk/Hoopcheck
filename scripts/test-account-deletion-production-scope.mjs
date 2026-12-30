import nodeTest from "node:test";
// Shared process env and a global fetch stub require strictly sequential cases.
let chain = Promise.resolve();
const test = (name, fn) => nodeTest(name, async (t) => { let release; const gate = new Promise(r => release = r); const prev = chain; chain = gate; await prev; try { return await fn(t); } finally { release(); } });
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {productionDeletionScope} from "../lib/server/account-deletion-production-scope.ts";
import {composePublicLaunchDeletionWorker} from "../lib/server/account-deletion-public-launch.ts";
import {productionDeletionScopeComplete} from "../lib/server/account-deletion-production-adapter.ts";
import {deletionSteps} from "../lib/server/account-deletion-orchestrator.ts";

const POLICY = "hoopcheck-deletion-v1-owner-approved";
const requestId = "11111111-1111-4111-8111-111111111111";
const ownerId = "22222222-2222-4222-8222-222222222222";
const otherId = "99999999-9999-4999-8999-999999999999";
const fence = "33333333-3333-4333-8333-333333333333";
const REF = "abcdefghijklmnopqrst";
const ORIGIN = "https://" + REF + ".supabase.co";

const ENV_KEYS = [
  "ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED", "ACCOUNT_DELETION_WORKER_ENABLED",
  "ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED", "ACCOUNT_DELETION_APPROVED_POLICY_VERSION",
  "ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED",
  "ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED",
  "ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED",
  "ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED",
  "ACCOUNT_DELETION_EXPECTED_PROJECT_REF", "ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
];

// Mutable fake database state, driven through a global fetch stub so the
// real Supabase client, RPC names, table names and query filters are all
// exercised exactly as the scope issues them.
const state = {
  rpc: new Map(),        // name -> data value (default true)
  rpcError: new Set(),   // names that return a PostgREST error
  counts: new Map(),     // "table.column" -> row count for the lease owner
  headErrors: new Set(), // unavailable/denied exact HEAD count
  requests: [],          // {method, url} log
};

function resetState() {
  state.rpc.clear(); state.rpcError.clear(); state.counts.clear(); state.headErrors.clear(); state.requests = [];
  state.rpc.set("deletion_billing_inventory", {
    stripe: {subscriptions: 1, trial_claims: 0},
    apple: {memberships: 1, owners: 1, transactions: 2, intents: 0, trials: 0, payment_history: 2},
    play: {memberships: 0, claims: 0, intents: 0, replacements: 0, fulfillments: 0, supersessions: 0, regions: 0},
    ambassador: {grants: 0, attributions: 0, commissions: 0, payouts: 0, audit: 0},
    complete_retention_proof: false, provider_reconciliation_required: true,
  });
  state.rpc.set("deletion_billing_retention_preserve", {recorded: true, inventory_digest: "a".repeat(32), streams: {stripe: {status: "unreconciled", count: 1}, apple: {status: "unreconciled", count: 0}, play: {status: "empty_attested", count: 0}, ambassador: {status: "empty_attested", count: 0}}});
  // Default proof posture is fail-closed: unverified. Tests opt into a
  // verified proof explicitly via verifiedProof().
  state.rpc.set("deletion_billing_retention_proof", {verified: false, policy_version: POLICY, retention_policy_version: "hoopcheck-billing-retention-v1-owner-approved-20261225", retention_rule: "F5-20261225", inventory_digest: "a".repeat(32), streams: {stripe: {status: "unreconciled", retained: 1}, apple: {status: "unreconciled", retained: 0}, play: {status: "empty_attested", retained: 0}, ambassador: {status: "empty_attested", retained: 0}}});
}

const json = (value, status = 200, headers = {}) =>
  new Response(JSON.stringify(value), {status, headers: {"content-type": "application/json", ...headers}});

async function fakeFetch(input, init = {}) {
  const url = typeof input === "string" ? input : input.url;
  const method = (init.method ?? (typeof input === "string" ? "GET" : input.method) ?? "GET").toUpperCase();
  state.requests.push({method, url});
  const u = new URL(url);
  assert.equal(u.origin, ORIGIN, "scope must only call the bound project origin");
  const rpcMatch = u.pathname.match(/^\/rest\/v1\/rpc\/(.+)$/);
  if (rpcMatch) {
    const name = rpcMatch[1];
    if (state.rpcError.has(name)) return json({message: "rpc unavailable", code: "PGRST000"}, 400);
    if (name === "read_approved_deletion_storage") {
      const body = JSON.parse(init.body);
      return json({requestId, ownerId, policyVersion: POLICY, action: body.p_action, absent: true});
    }
    return json(state.rpc.has(name) ? state.rpc.get(name) : true);
  }
  const tableMatch = u.pathname.match(/^\/rest\/v1\/(.+)$/);
  if (tableMatch) {
    const table = tableMatch[1];
    const filters = [...u.searchParams.entries()].filter(([, v]) => v.startsWith("eq."));
    assert.equal(filters.length, 1, "every table operation must carry exactly one equality filter");
    const [column, raw] = [filters[0][0], filters[0][1].slice(3)];
    assert.equal(raw, ownerId, "every table operation must be scoped to the exact lease owner");
    const key = table + "." + column;
    if (method === "DELETE") { state.counts.set(key, 0); return new Response(null, {status: 204}); }
    if (state.headErrors.has(key)) return json({message:"count unavailable",code:"42501"},403);
    const count = state.counts.get(key) ?? 0;
    return new Response(null, {status: 200, headers: {"content-range": count === 0 ? "*/0" : `0-${count - 1}/${count}`}});
  }
  const authMatch = u.pathname.match(/^\/auth\/v1\/admin\/users\/(.+)$/);
  if (authMatch) {
    if (authMatch[1] !== ownerId) return json({message: "User not found", code: "user_not_found"}, 404);
    return json({id: ownerId, email: "owner@example.com", email_confirmed_at: "2026-01-01T00:00:00Z"});
  }
  throw Error("unexpected request: " + method + " " + url);
}

function bindEnv(t) {
  const prior = ENV_KEYS.map(k => process.env[k]);
  const priorFetch = globalThis.fetch;
  process.env.ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED = "true";
  process.env.ACCOUNT_DELETION_WORKER_ENABLED = "true";
  process.env.ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED = "true";
  process.env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED = "false";
  process.env.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED = "false";
  process.env.ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED = "false";
  process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED = "false";
  process.env.ACCOUNT_DELETION_APPROVED_POLICY_VERSION = POLICY;
  process.env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF = REF;
  process.env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY = "test-service-key";
  process.env.NEXT_PUBLIC_SUPABASE_URL = ORIGIN;
  globalThis.fetch = fakeFetch;
  resetState();
  t.after(() => {
    ENV_KEYS.forEach((k, i) => prior[i] === undefined ? delete process.env[k] : process.env[k] = prior[i]);
    globalThis.fetch = priorFetch;
  });
}

const lease = (completedCount, overrides = {}) => ({
  requestId, ownerId, fence, policyVersion: POLICY,
  completed: deletionSteps.slice(0, completedCount), ...overrides,
});
const keyFor = step => requestId + ":" + step;

function verifiedProof() {
  state.rpc.set("deletion_billing_retention_proof", {verified: true, policy_version: POLICY, retention_policy_version: "hoopcheck-billing-retention-v1-owner-approved-20261225", retention_rule: "F5-20261225", inventory_digest: "b".repeat(32), streams: {stripe: {status: "preserved_reconciled", retained: 1}, apple: {status: "preserved_reconciled", retained: 0}, play: {status: "empty_attested", retained: 0}, ambassador: {status: "empty_attested", retained: 0}}});
}

test("reviewed scope is registered, complete and policy-bound", () => {
  assert.notEqual(productionDeletionScope, null);
  assert.equal(productionDeletionScope.policyVersion, POLICY);
  assert.equal(productionDeletionScopeComplete(productionDeletionScope), true);
  for (const name of ["approveScope", "freezeAllWrites", "preserveBilling", "removeProviderMedia", "removeRemainingRows", "verifyFullErasure", "readUser"])
    assert.equal(typeof productionDeletionScope[name], "function", name);
  for (const name of ["assertLease", "assertFrozen", "assertReadyForAuthDeletion"])
    assert.equal(typeof productionDeletionScope.guards[name], "function", name);
  assert.equal(typeof productionDeletionScope.reelCleanupProvider.remove, "function");
});

test("effects fail closed with no private runtime binding, before any request", async (t) => {
  const prior = ENV_KEYS.map(k => process.env[k]);
  ENV_KEYS.forEach(k => delete process.env[k]);
  t.after(() => ENV_KEYS.forEach((k, i) => prior[i] === undefined ? delete process.env[k] : process.env[k] = prior[i]));
  await assert.rejects(productionDeletionScope.approveScope(lease(0), keyFor("approve_scope")), /unavailable/);
  await assert.rejects(productionDeletionScope.guards.assertLease(lease(0)), /unavailable/);
});

test("approveScope confirms only the exact first-step lease and key", async (t) => {
  bindEnv(t);
  assert.deepEqual(await productionDeletionScope.approveScope(lease(0), keyFor("approve_scope")),
    {confirmed: true, receipt: "approved_full_deletion_scope"});
  // Duplicate / replayed dispatch: step already checkpointed.
  await assert.rejects(productionDeletionScope.approveScope(lease(1), keyFor("approve_scope")), /checkpoint sequence/);
  // Wrong step key.
  await assert.rejects(productionDeletionScope.approveScope(lease(0), keyFor("freeze_account_writes")), /step key/);
  // Cross-account / wrong-policy leases are refused.
  await assert.rejects(productionDeletionScope.approveScope(lease(0, {policyVersion: "other-v9"}), keyFor("approve_scope")), /lease/);
  // A dead lease in the database refuses approval.
  state.rpc.set("assert_account_deletion_worker", false);
  await assert.rejects(productionDeletionScope.approveScope(lease(0), keyFor("approve_scope")), /proof unavailable/);
});

test("freezeAllWrites freezes via the established RPC and proves the freeze", async (t) => {
  bindEnv(t);
  assert.deepEqual(await productionDeletionScope.freezeAllWrites(lease(2), keyFor("freeze_account_writes")),
    {confirmed: true, receipt: "full_account_write_freeze_verified"});
  const names = state.requests.map(r => r.url);
  assert.ok(names.some(u => u.includes("freeze_approved_deletion_account")));
  assert.ok(names.some(u => u.includes("verify_approved_deletion_account_frozen")));
  // Premature: freeze cannot run before steps 1-2 checkpoint.
  await assert.rejects(productionDeletionScope.freezeAllWrites(lease(0), keyFor("freeze_account_writes")), /checkpoint sequence/);
  // Freeze RPC absent / not confirmed fails closed.
  state.rpcError.add("freeze_approved_deletion_account");
  await assert.rejects(productionDeletionScope.freezeAllWrites(lease(2), keyFor("freeze_account_writes")), /proof unavailable/);
});

test("guards refuse a lost lease and an unfrozen account", async (t) => {
  bindEnv(t);
  await productionDeletionScope.guards.assertLease(lease(3));
  await productionDeletionScope.guards.assertFrozen(lease(3));
  state.rpc.set("verify_approved_deletion_account_frozen", false);
  await assert.rejects(productionDeletionScope.guards.assertFrozen(lease(3)), /proof unavailable/);
  state.rpc.set("assert_account_deletion_worker", false);
  await assert.rejects(productionDeletionScope.guards.assertLease(lease(3)), /proof unavailable/);
});

test("preserveBilling holds count-only evidence without deleting or issuing a receipt", async (t) => {
  bindEnv(t);
  await assert.rejects(productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")),
    /not a verified lawful retention and provider reconciliation proof/);
  assert.ok(!state.requests.some(r => r.method === "DELETE"), "billing step must not delete anything");
  const calls = state.requests.filter(r => r.url.includes("/rpc/")).map(r => new URL(r.url).pathname.split("/").at(-1));
  assert.equal(calls.filter(name => name === "deletion_billing_inventory").length, 1);
  assert.equal(calls.filter(name => name === "deletion_billing_retention_preserve").length, 1);
  assert.equal(calls.filter(name => name === "deletion_billing_retention_proof").length, 1);
  assert.deepEqual(calls.slice(0, 3), ["assert_account_deletion_worker", "verify_approved_deletion_account_frozen", "assert_account_deletion_worker"], "fence and freeze proven before the billing step");
});

test("preserveBilling confirms only on a verified retention proof", async (t) => {
  bindEnv(t);
  verifiedProof();
  assert.deepEqual(await productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")),
    {confirmed: true, receipt: "lawful_billing_retention_proof_verified"});
  const calls = state.requests.filter(r => r.url.includes("/rpc/")).map(r => new URL(r.url).pathname.split("/").at(-1));
  assert.deepEqual(calls.slice(-3), ["assert_account_deletion_worker", "verify_approved_deletion_account_frozen", "assert_account_deletion_worker"], "fence and freeze rechecked before confirmation");
});

test("preserveBilling rejects malformed or unverified proof evidence", async (t) => {
  bindEnv(t);
  const goodProof = {verified: true, policy_version: POLICY, retention_policy_version: "hoopcheck-billing-retention-v1-owner-approved-20261225", retention_rule: "F5-20261225", inventory_digest: "b".repeat(32), streams: {stripe: {status: "preserved_reconciled", retained: 1}, apple: {status: "preserved_reconciled", retained: 0}, play: {status: "empty_attested", retained: 0}, ambassador: {status: "empty_attested", retained: 0}}};
  const {ambassador: _ambassador, ...streamsWithoutAmbassador} = goodProof.streams;
  const malformed = [
    null,
    {},
    {...goodProof, verified: "true"},
    {...goodProof, retention_policy_version: "other-v9"},
    {...goodProof, retention_rule: "F5-OTHER"},
    {...goodProof, inventory_digest: "xyz"},
    {...goodProof, streams: streamsWithoutAmbassador},
    {...goodProof, streams: {...goodProof.streams, extra: {status: "empty_attested", retained: 0}}},
    {...goodProof, streams: {...goodProof.streams, stripe: {status: "bogus", retained: 1}}},
    {...goodProof, streams: {...goodProof.streams, stripe: {status: "preserved_reconciled", retained: -1}}},
  ];
  for (const value of malformed) {
    state.rpc.set("deletion_billing_retention_proof", value);
    await assert.rejects(productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")), /incomplete/);
  }
  // A well-formed but unverified proof still refuses with the standing hold.
  state.rpc.set("deletion_billing_retention_proof", {...goodProof, verified: false});
  await assert.rejects(productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")), /not a verified/);
  state.rpcError.add("deletion_billing_retention_preserve");
  await assert.rejects(productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")), /unavailable/);
  state.rpcError.delete("deletion_billing_retention_preserve");
  state.rpcError.add("deletion_billing_retention_proof");
  await assert.rejects(productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")), /unavailable/);
  assert.ok(!state.requests.some(r => r.method === "DELETE"), "no proof failure may trigger deletion");
});

test("protected ordinary-only worker opt-in remains absent-by-default and scoped to the existing runtime step", async () => {
  const workflow = readFileSync(new URL("../.github/workflows/account-deletion-private-worker.yml", import.meta.url), "utf8");
  const ordinaryFlag = workflow.split("\n").filter(line => line.trimStart().startsWith("ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED:"));
  assert.deepEqual(ordinaryFlag, ["          ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED: ${{ vars.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED == 'true' && 'true' || 'false' }}"]);
  const zeroArenaFlag = workflow.split("\n").filter(line => line.trimStart().startsWith("ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED:"));
  assert.deepEqual(zeroArenaFlag, ["          ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED: ${{ vars.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED == 'true' && 'true' || 'false' }}"]);
  for (const flag of ["ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED","ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED"]) {
    const lines=workflow.split("\n").filter(line=>line.trimStart().startsWith(flag+":"));
    assert.deepEqual(lines,["          "+flag+": ${{ vars."+flag+" == 'true' && 'true' || 'false' }}"]);
  }
  const reviewedRuntime = workflow.slice(workflow.indexOf("      - name: Run the reviewed private deletion worker"), workflow.indexOf("      - name: Exact isolated Apple Step6 transport qualification only"));
  assert.ok(reviewedRuntime.includes(ordinaryFlag[0]));
});

test("ordinary zero-financial lane refuses an unresolved subject before freeze or billing confirmation", async (t) => {
  bindEnv(t);
  process.env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED = "true";
  state.rpc.set("deletion_zero_financial_worker_clear", false);
  await assert.rejects(productionDeletionScope.approveScope(lease(0), keyFor("approve_scope")));
  await assert.rejects(productionDeletionScope.freezeAllWrites(lease(2), keyFor("freeze_account_writes")));
  await assert.rejects(productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")));
  const calls = state.requests.map(r => r.url);
  assert.ok(!calls.some(x => x.includes("/rpc/freeze_approved_deletion_account")));
  assert.ok(!calls.some(x => x.includes("/rpc/deletion_billing_retention_preserve")));
  assert.ok(!state.requests.some(r => r.method === "DELETE"));
});
test("ordinary zero-financial lane uses only the fresh owner-bound database proof and no F5 retention writer", async (t) => {
  bindEnv(t);
  process.env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED = "true";
  state.rpc.set("deletion_zero_financial_worker_clear", true);
  assert.deepEqual(await productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")),
    {confirmed: true, receipt: "lawful_billing_retention_proof_verified"});
  const calls = state.requests.map(r => r.url);
  assert.ok(calls.some(x => x.includes("/rpc/deletion_zero_financial_worker_clear")));
  assert.ok(!calls.some(x => x.includes("/rpc/deletion_billing_inventory") || x.includes("/rpc/deletion_billing_retention_preserve") || x.includes("/rpc/deletion_billing_retention_proof")));
  state.rpcError.add("deletion_zero_financial_worker_clear");
  await assert.rejects(productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")));
});
test("ordinary zero-Arena holds before any early erasure or freeze and uses combined proof", async (t) => {
  bindEnv(t);
  const flags=["ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED"];
  const prior=flags.map(k=>process.env[k]);flags.forEach(k=>delete process.env[k]);
  t.after(()=>flags.forEach((k,i)=>prior[i]===undefined?delete process.env[k]:process.env[k]=prior[i]));
  process.env.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED="true";
  await assert.rejects(productionDeletionScope.approveScope(lease(0),keyFor("approve_scope")));
  process.env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED="true";
  state.rpc.set("deletion_ordinary_zero_arena_guard",false);
  await assert.rejects(productionDeletionScope.approveScope(lease(0),keyFor("approve_scope")));
  await assert.rejects(productionDeletionScope.freezeAllWrites(lease(2),keyFor("freeze_account_writes")));
  assert.ok(!state.requests.some(r=>r.url.includes("/rpc/freeze_approved_deletion_account") || r.method==="DELETE"));
  state.rpc.set("deletion_ordinary_zero_arena_guard",true);
  assert.deepEqual(await productionDeletionScope.preserveBilling(lease(4),keyFor("preserve_lawful_billing_records")),{confirmed:true,receipt:"lawful_billing_retention_proof_verified"});
  assert.ok(state.requests.some(r=>r.url.includes("/rpc/deletion_ordinary_zero_arena_guard")));
  assert.ok(!state.requests.some(r=>r.url.includes("/rpc/deletion_zero_financial_worker_clear")||r.url.includes("/rpc/deletion_billing_retention_preserve")));
  process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED="true";
  await assert.rejects(productionDeletionScope.approveScope(lease(0),keyFor("approve_scope")));
});
test("ordinary zero-review holds before early erasure and never calls separate retention", async (t) => {
  bindEnv(t);
  const flags=["ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED"];
  const prior=flags.map(k=>process.env[k]);flags.forEach(k=>delete process.env[k]);
  t.after(()=>flags.forEach((k,i)=>prior[i]===undefined?delete process.env[k]:process.env[k]=prior[i]));
  process.env.ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED="true";
  await assert.rejects(productionDeletionScope.approveScope(lease(0),keyFor("approve_scope")));
  process.env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED="true";
  process.env.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED="true";
  state.rpc.set("deletion_ordinary_zero_review_guard",false);
  await assert.rejects(productionDeletionScope.approveScope(lease(0),keyFor("approve_scope")));
  await assert.rejects(productionDeletionScope.freezeAllWrites(lease(2),keyFor("freeze_account_writes")));
  assert.ok(!state.requests.some(r=>r.url.includes("/rpc/freeze_approved_deletion_account") || r.method==="DELETE"));
  state.rpc.set("deletion_ordinary_zero_review_guard",true);
  assert.deepEqual(await productionDeletionScope.preserveBilling(lease(4),keyFor("preserve_lawful_billing_records")),{confirmed:true,receipt:"lawful_billing_retention_proof_verified"});
  assert.ok(state.requests.some(r=>r.url.includes("/rpc/deletion_ordinary_zero_review_guard")));
  assert.ok(!state.requests.some(r=>r.url.includes("/rpc/deletion_ordinary_zero_arena_guard")||r.url.includes("/rpc/deletion_zero_financial_worker_clear")||r.url.includes("/rpc/deletion_billing_retention_preserve")));
});
test("ordinary Apple absence proof is mandatory before Step1 or freeze, never legacy fallback", async (t) => {
  bindEnv(t);
  const flags=["ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED"];
  const prior=flags.map(k=>process.env[k]);flags.forEach(k=>delete process.env[k]);
  t.after(()=>flags.forEach((k,i)=>prior[i]===undefined?delete process.env[k]:process.env[k]=prior[i]));
  for(const k of ["ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED","ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED","ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED","ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED"])process.env[k]="true";
  state.rpc.set("deletion_ordinary_apple_absence_guard",false);
  await assert.rejects(productionDeletionScope.approveScope(lease(0),keyFor("approve_scope")),/deletion_ordinary_apple_absence_guard/);
  await assert.rejects(productionDeletionScope.freezeAllWrites(lease(2),keyFor("freeze_account_writes")),/deletion_ordinary_apple_absence_guard/);
  assert.ok(!state.requests.some(r=>r.url.includes("/rpc/freeze_approved_deletion_account")||r.method==="DELETE"));
  state.rpcError.add("deletion_ordinary_apple_absence_guard");
  await assert.rejects(productionDeletionScope.approveScope(lease(0),keyFor("approve_scope")),/deletion_ordinary_apple_absence_guard/);
  state.rpcError.delete("deletion_ordinary_apple_absence_guard");
  state.rpc.set("deletion_ordinary_apple_absence_guard",true);
  assert.deepEqual(await productionDeletionScope.approveScope(lease(0),keyFor("approve_scope")),{confirmed:true,receipt:"approved_full_deletion_scope"});
  assert.ok(!state.requests.some(r=>r.url.includes("list_account_deletion_apple_revocations")||r.url.includes("ack_account_deletion_apple_revocation")||r.url.includes("/rpc/deletion_ordinary_zero_review_guard")));
});
test("preserveBilling rejects malformed or unreviewed inventory evidence", async (t) => {
  bindEnv(t);
  const good = state.rpc.get("deletion_billing_inventory");
  const {intents, ...appleWithoutIntents} = good.apple;
  const cases = [
    {stripe: {subscriptions: "many"}},
    {...good, stripe: {}},
    {...good, apple: appleWithoutIntents},
    {...good, play: {...good.play, extra: 0}},
    {...good, ambassador: {...good.ambassador, payouts: -1}},
    {...good, stripe: {...good.stripe, subscriptions: 0.1}},
    {...good, unexpected: 0},
    {...good, complete_retention_proof: true},
    {...good, provider_reconciliation_required: false},
  ];
  assert.equal(intents, 0);
  for (const value of cases) {
    state.rpc.set("deletion_billing_inventory", value);
    await assert.rejects(productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")), /incomplete/);
  }
  state.rpcError.add("deletion_billing_inventory");
  await assert.rejects(productionDeletionScope.preserveBilling(lease(4), keyFor("preserve_lawful_billing_records")), /unavailable/);
  assert.ok(!state.requests.some(r => r.method === "DELETE"), "no malformed inventory may trigger deletion");
});

test("Step 7 requires fenced media absence before Step 8 catalog scrub", async (t) => {
  bindEnv(t);
  state.rpc.set("prepare_approved_deletion_reels", {ok:true,provider_cleanup_required:false,storage_cleanup_required:false});
  state.rpc.set("verify_approved_deletion_provider_catalog_absent", false); // valid only at Steps 9/10
  assert.deepEqual(await productionDeletionScope.removeProviderMedia(lease(6), keyFor("remove_user_media")),
    {confirmed: true, receipt: "all_approved_external_media_absent"});
  assert.ok(state.requests.some(r=>r.url.includes("/rpc/prepare_approved_deletion_reels")));
  assert.ok(!state.requests.some(r=>r.url.includes("/rpc/verify_approved_deletion_provider_catalog_absent")));
  for (const value of [
    {ok:true,provider_cleanup_required:true,storage_cleanup_required:false},
    {ok:true,provider_cleanup_required:false,storage_cleanup_required:true},
    {ok:true,provider_cleanup_required:false}, {ok:false}, null
  ]) {
    state.rpc.set("prepare_approved_deletion_reels", value);
    await assert.rejects(productionDeletionScope.removeProviderMedia(lease(6), keyFor("remove_user_media")), /proof unavailable/);
  }
  state.rpcError.add("prepare_approved_deletion_reels");
  await assert.rejects(productionDeletionScope.removeProviderMedia(lease(6), keyFor("remove_user_media")), /proof unavailable/);
});

test("removeRemainingRows erases only the subject's rows and holds on support tickets", async (t) => {
  bindEnv(t);
  state.counts.set("feed_posts.author_id", 3);
  state.counts.set("profiles.id", 1);
  assert.deepEqual(await productionDeletionScope.removeRemainingRows(lease(7), keyFor("remove_or_anonymize_user_data")),
    {confirmed: true, receipt: "all_remaining_approved_relational_rows_resolved"});
  const deletes = state.requests.filter(r => r.method === "DELETE");
  assert.equal(deletes.length, 14, "only reviewed mapped writable surfaces are erased");
  for (const relation of ["native2_highlight_assets","native2_verification_video_assets"]) {
    assert.ok(state.requests.some(r=>r.method==="HEAD"&&new URL(r.url).pathname==="/rest/v1/"+relation));
    assert.ok(!deletes.some(r=>new URL(r.url).pathname==="/rest/v1/"+relation));
  }
  // The fetch stub already asserts every delete is eq-filtered to the owner;
  // retained surfaces are never targeted.
  for (const retained of ["reviews", "womens_team_reviews", "subscriptions", "support_tickets"])
    assert.ok(!deletes.some(r => r.url.includes("/rest/v1/" + retained)), retained + " must be retained");
  // Hold: an open support ticket blocks the whole scope before any delete.
  resetState();
  state.counts.set("support_tickets.requester_id", 1);
  await assert.rejects(productionDeletionScope.removeRemainingRows(lease(7), keyFor("remove_or_anonymize_user_data")), /held/);
  assert.ok(!state.requests.some(r => r.method === "DELETE"));
});

test("assertReadyForAuthDeletion holds when shared-group succession proof fails", async (t) => {
  bindEnv(t);
  await productionDeletionScope.guards.assertReadyForAuthDeletion(lease(8));
  // Succession hold conditions: active invitations / third-party reactions /
  // inconsistent group media all surface as this proof returning false.
  state.rpc.set("verify_approved_deletion_shared_groups_before_auth", false);
  await assert.rejects(productionDeletionScope.guards.assertReadyForAuthDeletion(lease(8)), /proof unavailable/);
  state.rpc.set("verify_approved_deletion_shared_groups_before_auth", true);
  state.rpc.set("verify_approved_deletion_owner_residuals_before_auth", false);
  await assert.rejects(productionDeletionScope.guards.assertReadyForAuthDeletion(lease(8)), /proof unavailable/);
});

test("verifyFullErasure re-proves every surface and excludes retained records", async (t) => {
  bindEnv(t);
  assert.deepEqual(await productionDeletionScope.verifyFullErasure(lease(9), keyFor("verify_erasure")),
    {confirmed: true, receipt: "full_non_arena_erasure_verified"});
  for (const name of ["verify_approved_deletion_known_absence", "verify_approved_deletion_owner_residuals_absent",
    "verify_approved_deletion_shared_groups_absent", "verify_approved_deletion_exports_absent",
    "verify_approved_deletion_private_rows_absent", "verify_approved_deletion_provider_catalog_absent"])
    assert.ok(state.requests.some(r => r.url.includes(name)), name);
  // Premature completion: verification before step 9 checkpoints is refused.
  await assert.rejects(productionDeletionScope.verifyFullErasure(lease(7), keyFor("verify_erasure")), /checkpoint sequence/);
  // Any single missing proof blocks the full-erasure receipt.
  state.rpc.set("verify_approved_deletion_known_absence", false);
  await assert.rejects(productionDeletionScope.verifyFullErasure(lease(9), keyFor("verify_erasure")), /proof unavailable/);
  // Retained reviews are checked only for subject authorship, never deleted.
  resetState();
  state.counts.set("reviews.author_id", 1);
  await assert.rejects(productionDeletionScope.verifyFullErasure(lease(9), keyFor("verify_erasure")), /remain/);
  assert.ok(!state.requests.some(r => r.method === "DELETE"));
});

test("readUser returns only the exact Auth user and refuses others", async (t) => {
  bindEnv(t);
  const user = await productionDeletionScope.readUser(ownerId);
  assert.equal(user.id, ownerId);
  assert.equal(user.email, "owner@example.com");
  await assert.rejects(productionDeletionScope.readUser(otherId), /unavailable/);
  await assert.rejects(productionDeletionScope.readUser("not-a-uuid"), /unavailable/);
});

test("cross-account lease cannot borrow another owner's fence", async (t) => {
  bindEnv(t);
  // Database lease assertion is keyed by (request, owner, fence); a lease
  // naming a different owner fails the RPC proof in the stubbed database.
  state.rpc.set("assert_account_deletion_worker", false);
  await assert.rejects(productionDeletionScope.guards.assertFrozen(lease(3, {ownerId: otherId})), /proof unavailable/);
  assert.ok(state.requests.every(r => !r.url.includes(otherId) || r.url.includes("rpc")));
});

test("actual production guards reject a four-field lease without the checkpoint prefix before any RPC",async(t)=>{
 bindEnv(t);
 const {completed,...withoutPrefix}=lease(6);
 assert.equal(completed.length,6);
 for(const guard of ["assertLease","assertFrozen","assertReadyForAuthDeletion"])
  await assert.rejects(productionDeletionScope.guards[guard](withoutPrefix),/Invalid deletion lease/);
 assert.deepEqual(state.requests,[]);
});

test("actual composer plus production guards preserve exact lease prefix through steps 4, 7 and 9",async(t)=>{
 bindEnv(t);
 const names=["ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED","HOOPCHECK_FEED_MEDIA_CLEANUP_CAPTURE_REQUIRED"];
 const old=names.map(k=>process.env[k]);names.slice(0,2).forEach(k=>process.env[k]="true");delete process.env[names[2]];
 t.after(()=>names.forEach((k,i)=>old[i]===undefined?delete process.env[k]:process.env[k]=old[i]));
 const obj={id:"44444444-4444-4444-8444-444444444444",bucket:"profile-avatars",path:ownerId+"/fixture.png",ownerId,version:"v1"};
 for(const [step,withObject,stale,badPrefix] of [[3,false,false,false],[6,false,false,false],[6,true,false,false],[8,false,false,false],[6,true,true,false],[6,true,false,true]]){
  resetState();let current=withObject?obj:null,user=true,active=true;const checkpoints=[],effects=[],diagnostics=[];
  state.rpc.set("prepare_approved_deletion_reels",{ok:true,provider_cleanup_required:false,storage_cleanup_required:false}); // independent production-scope fetch client
  if(stale)state.rpc.set("assert_account_deletion_worker",false);
  const completed=deletionSteps.slice(0,step);if(badPrefix)completed[0]=deletionSteps[1];
  const ok=data=>({data,error:null});
  const admin={
   rpc(name,args){
    if(name==="claim_account_deletion_worker")return Promise.resolve(ok([{request_id:requestId,owner_id:ownerId,fence,policy_version:POLICY,completed}]));
    if(name==="assert_account_deletion_worker")return Promise.resolve(ok(active));
    if(name==="checkpoint_account_deletion_worker"){
     checkpoints.push([args.p_step,args.p_receipt]);active=false;state.rpc.set("assert_account_deletion_worker",false);return Promise.resolve(ok(true));
    }
    if(name==="prepare_approved_deletion_reels")return Promise.resolve(ok({ok:true,provider_cleanup_required:false,storage_cleanup_required:false}));
    if(name==="deletion_dm_media_cleanup_bridge")return Promise.resolve(ok(args.p_action==="confirm"?{confirmed:true,paths:[]}:[]));
    if(name==="read_approved_deletion_storage")return {abortSignal:async()=>{
     if(args.p_action==="plan")return ok({requestId,ownerId,policyVersion:POLICY,objects:current?[current]:[]});
     if(args.p_action==="object")return ok(current);
     return ok({requestId,ownerId,policyVersion:POLICY,action:args.p_action,absent:!current});
    }};
    return Promise.resolve(ok(true));
   },
   storage:{from:bucket=>({remove:async paths=>{assert.equal(bucket,obj.bucket);assert.deepEqual(paths,[obj.path]);effects.push("storage-remove");current=null;return ok([]);}})},
   auth:{admin:{getUserById:async()=>user?ok({user:{id:ownerId}}):{data:{user:null},error:{status:404,code:"user_not_found"}},deleteUser:async(id,soft)=>{assert.equal(id,ownerId);assert.equal(soft,false);effects.push("auth-delete");user=false;return ok({});}}}
  };
  const scope={...productionDeletionScope,apple:{encryptionKey:"fixture",config:{}},completion:{key:Buffer.alloc(32),apiKey:"fixture",from:"privacy@hoopcheck.online"}};
  const tick=composePublicLaunchDeletionWorker(admin,scope,{enabled:true,onDiagnostic:d=>diagnostics.push(d)});
  const result=await tick();
  if(stale||badPrefix){assert.deepEqual(checkpoints,[]);assert.deepEqual(effects,[]);assert.ok(["retry","error"].includes(result.status));continue;}
  const receipt={3:"auth_sessions_absent_and_login_blocked",6:"approved_storage_and_provider_media_absent",8:"auth_absence_verified"}[step];
  assert.deepEqual(checkpoints,[[deletionSteps[step],receipt]],JSON.stringify(diagnostics));
  assert.deepEqual(effects,step===8?["auth-delete"]:withObject?["storage-remove"]:[]);
  assert.ok(state.requests.some(r=>r.url.endsWith("/assert_account_deletion_worker")), "real production guards ran");
  assert.equal(result.status,"retry","fixture ends exact lease after its one verified checkpoint");
 }
});


test("isolated restricted remaining-row lane refuses a non-Test project before any mapped erasure",async(t)=>{
 bindEnv(t);
 const old=process.env.HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED;
 process.env.HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED="true";
 t.after(()=>old===undefined?delete process.env.HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED:process.env.HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED=old);
 await assert.rejects(productionDeletionScope.removeRemainingRows(lease(7),keyFor("remove_or_anonymize_user_data")),/Isolated restricted remaining-row scope unavailable/);
 assert.deepEqual(state.requests,[]);
});

test("exact isolated scoped helper replaces only restricted mappings and independently rechecks Step10",async(t)=>{
 bindEnv(t);
 const key="HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED",old=process.env[key],testOrigin="https://oibsppyngtbfaitlxlvl.supabase.co";
 process.env[key]="true";process.env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF="oibsppyngtbfaitlxlvl";process.env.NEXT_PUBLIC_SUPABASE_URL=testOrigin;
 t.after(()=>old===undefined?delete process.env[key]:process.env[key]=old);
 const calls=[],restricted=["feed_posts","fan_feed_posts","player_contact_requests","player_contact_messages"];
 globalThis.fetch=async(input,init={})=>{
  const u=new URL(typeof input==="string"?input:input.url);assert.equal(u.origin,testOrigin);
  if(/(?:erase_isolated_approved_restricted_remaining_rows|verify_isolated_approved_restricted_remaining_rows_absent)$/.test(u.pathname)){
   assert.deepEqual(JSON.parse(init.body),{p_request:requestId,p_owner:ownerId,p_fence:fence,p_policy:POLICY});calls.push(u.pathname.split("/").at(-1));
  }
  return fakeFetch(ORIGIN+u.pathname+u.search,init);
 };
 state.rpc.set("erase_isolated_approved_restricted_remaining_rows",false);
 await assert.rejects(productionDeletionScope.removeRemainingRows(lease(7),keyFor("remove_or_anonymize_user_data")),/proof unavailable/);
 assert.ok(!state.requests.some(r=>r.method==="DELETE"));
 resetState();state.rpc.set("erase_isolated_approved_restricted_remaining_rows",true);calls.length=0;
 assert.equal((await productionDeletionScope.removeRemainingRows(lease(7),keyFor("remove_or_anonymize_user_data"))).confirmed,true);
 assert.deepEqual(calls,["erase_isolated_approved_restricted_remaining_rows"]);
 assert.ok(!state.requests.some(r=>restricted.some(tab=>new URL(r.url).pathname==="/rest/v1/"+tab)));
 assert.ok(state.requests.some(r=>r.method==="DELETE"&&new URL(r.url).pathname==="/rest/v1/profiles"));
 resetState();calls.length=0;state.rpc.set("verify_isolated_approved_restricted_remaining_rows_absent",false);
 await assert.rejects(productionDeletionScope.verifyFullErasure(lease(9),keyFor("verify_erasure")),/proof unavailable/);
 resetState();calls.length=0;state.rpc.set("verify_isolated_approved_restricted_remaining_rows_absent",true);
 assert.equal((await productionDeletionScope.verifyFullErasure(lease(9),keyFor("verify_erasure"))).confirmed,true);
 assert.deepEqual(calls,["verify_isolated_approved_restricted_remaining_rows_absent"]);
 assert.ok(!state.requests.some(r=>restricted.some(tab=>new URL(r.url).pathname==="/rest/v1/"+tab)));
 assert.ok(state.requests.some(r=>new URL(r.url).pathname==="/rest/v1/profiles"));
});

test("Native2 assets remain SELECT-only: prior absence required, bad counts/leases fail before mapped deletes, Step10 re-proves",async(t)=>{
 bindEnv(t);const relation="native2_highlight_assets",key=relation+".owner_id";
 async function held(){
  await assert.rejects(productionDeletionScope.removeRemainingRows(lease(7),keyFor("remove_or_anonymize_user_data")),/Native2 asset absence|Deletion proof unavailable/);
  assert.ok(!state.requests.some(r=>r.method==="DELETE"));
 }
 for(const count of [1,Number.MAX_SAFE_INTEGER+1,-1,NaN]){
  resetState();state.counts.set(key,count);await held();
 }
 resetState();state.headErrors.add(key);await held();
 resetState();const wrongPrefix=deletionSteps.slice(0,7);wrongPrefix[0]=deletionSteps[1];
 await assert.rejects(productionDeletionScope.removeRemainingRows(lease(7,{completed:wrongPrefix}),keyFor("remove_or_anonymize_user_data")),/Native2 asset absence lease unavailable/);
 assert.ok(!state.requests.some(r=>r.method==="DELETE"));
 resetState();globalThis.fetch=async(input,init)=>{
  const r=await fakeFetch(input,init);
  if(init?.method==="HEAD"&&new URL(typeof input==="string"?input:input.url).pathname==="/rest/v1/"+relation)
   state.rpc.set("assert_account_deletion_worker",false);
  return r;
 };
 await held();globalThis.fetch=fakeFetch;
 resetState();assert.equal((await productionDeletionScope.removeRemainingRows(lease(7),keyFor("remove_or_anonymize_user_data"))).confirmed,true);
 assert.ok(!state.requests.some(r=>r.method==="DELETE"&&new URL(r.url).pathname.includes("native2_")));
 resetState();state.counts.set("native2_verification_video_assets.owner_id",1);
 await assert.rejects(productionDeletionScope.verifyFullErasure(lease(9),keyFor("verify_erasure")),/Native2 asset absence not confirmed/);
 assert.ok(!state.requests.some(r=>r.method==="DELETE"));
});
