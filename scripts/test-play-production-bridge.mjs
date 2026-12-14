import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const load = (path, requires = {}) => { const exports = {}; new Function("exports", "require", ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, (key) => { if (Object.hasOwn(requires, key)) return requires[key]; throw Error("Unexpected import " + key); }); return exports; };
const products = load("../lib/billing/play-products.ts");
const journalModule = load("../apps/mobile/src/native/playRecoveryJournal.ts");
const coordinatorModule = load("../apps/mobile/src/native/playPurchaseCoordinator.ts", { "../../../../lib/billing/play-products": products });
const bridgeModule = load("../apps/mobile/src/native/playProductionBridge.ts", { "./playPurchaseCoordinator": coordinatorModule });
const transportModule = load("../apps/mobile/src/native/playProductionTransport.ts");

const owner = "11111111-1111-4111-8111-111111111111", accountId = "a".repeat(64), now = Date.parse("2026-12-10T00:00:00Z");
const quote = { productId: "hoopcheck.pro", basePlanId: "monthly", priceMicros: "4990000", currency: "USD" };
const intentId = "22222222-2222-4222-8222-222222222222";
const purchaseToken = ["synthetic", "purchase", "token", "0123456789"].join("-");

function memoryStorage() { let value = null; return { read: async () => value, write: async (v) => { value = v; }, remove: async () => { value = null; }, peek: () => value }; }

function fixture(overrides = {}) {
  const storage = memoryStorage();
  const journal = journalModule.createPlayRecoveryJournal(storage, "production");
  const calls = [];
  const bodies = [];
  const deps = {
    enabled: () => true, available: () => true,
    session: async () => ({ owner, token: "<redacted>", role: "player" }),
    now: () => now, journal,
    request: async (action, token, body) => {
      calls.push(action);
      bodies.push({ action, body });
      if (action === "issue") return { owner, accountId, intentId, environment: "production", ...quote, expiresAt: now + 30000 };
      if (action === "consume") return { owner, intentId, environment: "production", outcome: "production_launch_authorized", membershipGranted: false };
      if (action === "identity") return { owner, accountId, environment: "production" };
      if (action === "sync") return { owner, environment: "production", outcome: "production_fulfillment_confirmed" };
      return null;
    },
    native: {
      launch: async () => "launched",
      restore: async () => ({ accountId, candidates: [{ productId: "hoopcheck.pro", accountId, token: purchaseToken }], pendingCount: 0 }),
    },
    ...overrides,
  };
  return { client: bridgeModule.createPlayProductionBridge(deps), calls, bodies, storage };
}

test("H1 storefront hint reaches the issue request only when well-formed", async () => {
  const good = fixture({ storefrontCountry: async () => "DE" });
  good.client.setOwner(owner);
  assert.equal(await good.client.prepare(quote), true);
  const issue = good.bodies.find(b => b.action === "issue");
  assert.equal(issue.body.storefrontCountry, "DE");
  assert.equal(issue.body.productId, quote.productId);
  assert.equal(await good.client.launch(), "launched");
  const consume = good.bodies.find(b => b.action === "consume");
  assert.equal("storefrontCountry" in consume.body, false);
});

test("H1 storefront hint is omitted when absent, malformed or failing", async () => {
  for (const supplier of [undefined, async () => null, async () => "de", async () => "DEU", async () => 42, async () => { throw Error("native unavailable"); }]) {
    const f = fixture(supplier === undefined ? {} : { storefrontCountry: supplier });
    f.client.setOwner(owner);
    assert.equal(await f.client.prepare(quote), true);
    const issue = f.bodies.find(b => b.action === "issue");
    assert.deepEqual(Object.keys(issue.body).sort(), ["basePlanId", "currency", "priceMicros", "productId"]);
  }
});

test("production bridge completes prepare + launch with production-scoped evidence", async () => {
  const f = fixture();
  f.client.setOwner(owner);
  assert.equal(await f.client.prepare(quote), true);
  assert.equal(await f.client.launch(), "launched");
  assert.deepEqual(f.calls, ["issue", "consume"]);
  // The recovery marker is production-scoped.
  assert.equal(JSON.parse(f.storage.peek()).environment, "production");
});

test("sandbox evidence can never authorize a production launch", async () => {
  const f = fixture({ request: async (action) => {
    if (action === "issue") return { owner, accountId, intentId, environment: "test", ...quote, expiresAt: now + 30000 };
    return null;
  } });
  f.client.setOwner(owner);
  assert.equal(await f.client.prepare(quote), false);
  const g = fixture({ request: async (action) => {
    if (action === "issue") return { owner, accountId, intentId, environment: "production", ...quote, expiresAt: now + 30000 };
    if (action === "consume") return { owner, intentId, environment: "production", outcome: "sandbox_launch_authorized", membershipGranted: false };
    return null;
  } });
  g.client.setOwner(owner);
  assert.equal(await g.client.prepare(quote), true);
  assert.equal(await g.client.launch(), "held");
});

test("production recovery counts only production-confirmed sync outcomes", async () => {
  const f = fixture();
  f.client.setOwner(owner);
  assert.deepEqual(await f.client.recover(accountId), { verified: 1, pending: 0, failed: 0 });
  const g = fixture({ request: async (action) => {
    if (action === "identity") return { owner, accountId, environment: "production" };
    if (action === "sync") return { owner, environment: "test", outcome: "test_fulfillment_confirmed" };
    return null;
  } });
  g.client.setOwner(owner);
  assert.deepEqual(await g.client.recover(accountId), { verified: 0, pending: 0, failed: 1 });
});

test("journals are environment-isolated: a test marker blocks, never converts", async () => {
  const storage = memoryStorage();
  const testJournal = journalModule.createPlayRecoveryJournal(storage, "test");
  await testJournal.mark(owner, accountId);
  const prodJournal = journalModule.createPlayRecoveryJournal(storage, "production");
  await assert.rejects(prodJournal.read(), { message: "Recovery unavailable" });
  assert.equal(JSON.parse(storage.peek()).environment, "test");
});

test("production transport only reaches hoopcheck.online over https", async () => {
  const seen = [];
  const request = async (url) => { seen.push(String(url)); return { ok: true, redirected: false, headers: { get: () => null }, text: async () => "{}" }; };
  for (const bad of ["https://fixture.supabase.co", "https://evil.example.com", "http://hoopcheck.online", "https://hoopcheck.online.evil.com", "https://user@hoopcheck.online", "https://foo.hoopcheck.online", "https://hoopcheck.online:8080"]) {
    const t = transportModule.createPlayProductionTransport(bad, () => true, request);
    assert.equal(await t("identity", "token"), null, bad);
  }
  assert.equal(seen.length, 0);
  const good = transportModule.createPlayProductionTransport("https://hoopcheck.online", () => true, request);
  assert.deepEqual(await good("identity", "token"), {});
  assert.equal(seen[0], "https://hoopcheck.online/api/mobile/play/runtime/identity");
  const off = transportModule.createPlayProductionTransport("https://hoopcheck.online", () => false, request);
  assert.equal(await off("identity", "token"), null);
});
