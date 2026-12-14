import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import ts from "typescript";
const load = (path, requires = {}) => { const exports = {}; new Function("exports", "require", ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, (key) => { if (Object.hasOwn(requires, key)) return requires[key]; throw Error("Unexpected import " + key); }); return exports; };
const crypto = await import("node:crypto");
const products = load("../lib/billing/play-products.ts");
const classifier = load("../lib/billing/play-subscription.ts", { "./play-products": products });
const verification = load("../lib/server/play/verification.ts", { "server-only": {}, "node:crypto": crypto, "../../billing/play-products": products, "../../billing/play-subscription": classifier });
const prodVerification = load("../lib/server/play/production-verification.ts", { "server-only": {}, "node:crypto": crypto, "../../billing/play-products": products, "../../billing/play-subscription": classifier, "./verification": verification });
const vaultModule = load("../lib/server/play/token-vault.ts", { "server-only": {}, "node:crypto": crypto, "../../billing/play-products": products });
const fulfillment = load("../lib/server/play/production-fulfillment.ts", { "server-only": {}, "../../billing/play-products": products });
const intentRequest = load("../lib/server/play/production-intent-request.ts", { "server-only": {}, "../../billing/play-products": products });
const dbModule = load("../lib/server/play/production-db.ts", { "server-only": {} });
const replacement = load("../lib/server/play/production-replacement.ts", { "server-only": {}, "../../billing/play-products": products });
const runtimeModule = load("../lib/server/play/production-runtime.ts", { "server-only": {}, "../../billing/play-products": products, "./production-intent-request": intentRequest, "./production-fulfillment": fulfillment, "./production-replacement": replacement });

const owner = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";
const now = Date.parse("2026-12-10T00:00:00Z");
const expiresAt = "2027-01-10T00:00:00Z";
const token = ["synthetic", "purchase", "token", "0123456789"].join("-");
const product = products.playProduct("hoopcheck.pro", "monthly");
const vault = vaultModule.createPlayTokenVault("cd".repeat(32), "ef".repeat(32));
const accountId = vault.fingerprint(token, "production") && "a".repeat(64);

/** In-memory driver with the exact claim/fulfill semantics of migration
 * 20261210150000: claim is insert-or-conflict (synchronous, so concurrent
 * callers cannot both win), fulfill is idempotent per expiry. */
function fakeDb() {
  const claims = new Map(), receipts = new Map(), grants = new Map(), intents = new Map();
  const client = {
    async rpc(name, args) {
      if (name === "play_issue_production_intent") {
        const intentId = "44444444-4444-4444-8444-444444444444";
        intents.set(intentId, { ...args, consumed: false, p_expiry_ms: now + 30000 });
        return { data: { intentId, expiresAt: now + 30000 }, error: null };
      }
      if (name === "play_consume_production_intent") {
        const row = intents.get(args.p_id);
        const ok = !!row && !row.consumed && row.p_owner === args.p_owner && row.p_session === args.p_session && row.p_expiry_ms === args.p_expiry_ms;
        if (ok) row.consumed = true;
        return { data: ok, error: null };
      }
      if (name === "play_claim_production_purchase") {
        const existing = claims.get(args.p_fingerprint);
        if (!existing) { claims.set(args.p_fingerprint, { owner: args.p_owner, productId: args.p_product, basePlanId: args.p_plan }); return { data: "claimed", error: null }; }
        if (existing.owner !== args.p_owner) return { data: "foreign_owner", error: null };
        if (existing.productId !== args.p_product || existing.basePlanId !== args.p_plan) return { data: "catalog_conflict", error: null };
        return { data: "already_claimed", error: null };
      }
      if (name === "play_fulfill_production_purchase") {
        const claim = claims.get(args.p_fingerprint);
        if (!claim || claim.owner !== args.p_owner) return { data: null, error: null };
        const key = args.p_fingerprint;
        const prior = [...receipts.values()].filter(r => r.fingerprint === key && r.expiresAt === args.p_expires_at);
        if (prior.length) return { data: prior[0], error: null };
        const generation = [...receipts.values()].filter(r => r.fingerprint === key).length + 1;
        const receipt = { owner: args.p_owner, fingerprint: key, productId: claim.productId, basePlanId: claim.basePlanId, generation, expiresAt: args.p_expires_at };
        receipts.set(key + ":" + generation, receipt);
        grants.set(key, { owner: args.p_owner, productId: claim.productId, expiresAt: args.p_expires_at });
        return { data: receipt, error: null };
      }
      if (name === "play_confirm_production_fulfillment" || name === "play_reconcile_production_purchase") {
        const r = receipts.get(args.p_fingerprint + ":" + args.p_generation);
        return { data: !!r && r.owner === args.p_owner && r.expiresAt === args.p_expires_at, error: null };
      }
      return { data: null, error: new Error("unknown rpc " + name) };
    },
    from() { throw Error("not used in these tests"); },
  };
  return { client, claims, receipts, grants, db: dbModule.createPlayProductionAdapters(client, () => true) };
}

function fixture(overrides = {}) {
  const fake = fakeDb();
  let ackState = "pending_ack";
  const provider = {
    accountId: () => accountId,
    verify: async () => ({ state: ackState, product, expiresAt }),
    acknowledge: async () => { ackState = "eligible_for_reconciliation"; return true; },
    ...overrides.provider,
  };
  const session = { owner, sessionId, role: "player" };
  const runtime = runtimeModule.createPlayProductionRuntime({
    enabled: overrides.enabled ?? (() => true),
    authorize: overrides.authorize ?? (async () => session),
    catalog: overrides.catalog ?? (async () => [{ productId: "hoopcheck.pro", basePlanId: "monthly", priceMicros: "4990000", currency: "USD", environment: "production", expiresAt: now + 30000 }]),
    db: fake.db, vault, provider, now: () => now,
  });
  return { runtime, fake, session, setAck: (s) => { ackState = s; } };
}
const req = (path = "https://hoopcheck.online/api/mobile/play/runtime/sync", body = {}) => new Request(path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer fixture" }, body: JSON.stringify(body) });

test("reconcile-on-purchase: sync confirms through the claim path exactly once; replay does not double-fulfill", async () => {
  const { runtime, fake } = fixture();
  const first = await runtime.sync(req(), "hoopcheck.pro", token, null);
  assert.equal(first.outcome, "production_fulfillment_confirmed");
  assert.equal(fake.grants.size, 1);
  assert.equal(fake.receipts.size, 1);
  // Replay of the same purchase token (reconcile-on-launch shape).
  const replay = await runtime.sync(req(), "hoopcheck.pro", token, null);
  assert.equal(replay.outcome, "production_fulfillment_confirmed");
  assert.equal(fake.grants.size, 1);
  assert.equal(fake.receipts.size, 1);
});

test("plain runtime passes the exact receipt and checks current owner and durable confirmation before acknowledgment",async()=>{
 for(const fault of ["session-ended","receipt-revoked"]){
  let live=true,ackChecks=0;
  const f=fixture({
   authorize:async()=>live?{owner,sessionId,role:"player"}:null,
   provider:{
    acknowledge:async(o,t,receipt,current)=>{
     assert.equal(o,owner);assert.equal(t,token);
     assert.deepEqual(receipt,{productId:"hoopcheck.pro",basePlanId:"monthly",expiresAt,regionCode:null});
     assert.equal(await current(),true);
     if(fault==="session-ended")live=false;
     else f.fake.receipts.clear();
     ackChecks++;
     assert.equal(await current(),false);
     return false;
    },
   },
  });
  const result=await f.runtime.sync(req(),"hoopcheck.pro",token,null);
  assert.equal(ackChecks,1);
  if(fault==="session-ended")assert.equal(result,null);
  else assert.equal(result.outcome,"pending_acknowledgment");
 }
});

test("claim conflicts: a foreign owner replaying the token gets ownership_conflict and no grant", async () => {
  const { runtime, fake } = fixture();
  assert.equal((await runtime.sync(req(), "hoopcheck.pro", token, null)).outcome, "production_fulfillment_confirmed");
  const foreign = fixture({ authorize: async () => ({ owner: other, sessionId, role: "player" }) });
  // Share the same claim store: point the foreign runtime at the same db.
  const shared = runtimeModule.createPlayProductionRuntime({
    enabled: () => true, authorize: async () => ({ owner: other, sessionId, role: "player" }),
    catalog: async () => [], db: fake.db, vault,
    provider: { accountId: () => accountId, verify: async () => ({ state: "eligible_for_reconciliation", product, expiresAt }), acknowledge: async () => true },
    now: () => now,
  });
  assert.equal((await shared.sync(req(), "hoopcheck.pro", token, null)).outcome, "ownership_conflict");
  assert.equal(fake.grants.size, 1);
  void foreign;
});

test("concurrent claims of the same token: one winner, one already_claimed, exactly one grant", async () => {
  const { runtime, fake } = fixture();
  const [a, b] = await Promise.all([runtime.sync(req(), "hoopcheck.pro", token, null), runtime.sync(req(), "hoopcheck.pro", token, null)]);
  assert.deepEqual([a.outcome, b.outcome].sort(), ["production_fulfillment_confirmed", "production_fulfillment_confirmed"]);
  assert.equal(fake.claims.size, 1);
  assert.equal(fake.grants.size, 1);
  assert.equal(fake.receipts.size, 1);
});

test("verification failure modes fail closed: invalid state, expired, wrong product, malformed token", async () => {
  const invalid = fixture({ provider: { verify: async () => ({ state: "invalid" }) } });
  assert.equal(await invalid.runtime.sync(req(), "hoopcheck.pro", token, null), null);
  const expired = fixture({ provider: { verify: async () => ({ state: "eligible_for_reconciliation", product, expiresAt: "2026-01-10T00:00:00Z" }) } });
  assert.equal((await expired.runtime.sync(req(), "hoopcheck.pro", token, null)).outcome, "verification_unavailable");
  const wrongProduct = fixture({ provider: { verify: async () => ({ state: "eligible_for_reconciliation", product: products.playProduct("hoopcheck.premium", "monthly"), expiresAt }) } });
  assert.equal(await wrongProduct.runtime.sync(req(), "hoopcheck.pro", token, null), null);
  const { runtime } = fixture();
  assert.equal(await runtime.sync(req(), "hoopcheck.pro", "short", null), null);
  assert.equal(await runtime.sync(req(), "hoopcheck.pro", token, "not-a-uuid"), null);
});

test("fail-closed gates: disabled runtime and a throwing (absent) production transport never fall back", async () => {
  const off = fixture({ enabled: () => false });
  assert.equal(await off.runtime.identity(req("https://hoopcheck.online/api/mobile/play/runtime/identity")), null);
  assert.equal(await off.runtime.sync(req(), "hoopcheck.pro", token, null), null);
  const broken = fixture({ provider: { verify: async () => { throw Error("Google Play production verification is unavailable."); } } });
  assert.equal(await broken.runtime.sync(req(), "hoopcheck.pro", token, null), null);
  // The real production client refuses to construct under test gates.
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = {
    HOOPCHECK_PLAY_PRODUCTION_VERIFICATION_ENABLED: "true", HOOPCHECK_PLAY_ENVIRONMENT: "test", VERCEL_ENV: "production",
    NEXT_PUBLIC_SUPABASE_URL: "https://ucbdceaieyenljcwlhnj.supabase.co",
    HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL: "fixture@fixture.iam.gserviceaccount.com",
    HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY: "ab".repeat(32),
  };
  assert.throws(() => prodVerification.createPlayProductionVerificationClient(env, () => { throw Error("unexpected request"); }, () => now), { message: "Google Play production verification is unavailable." });
});

test("intent issue/consume: production-scoped evidence only; sandbox quotes are rejected", async () => {
  const { runtime } = fixture();
  const issueBody = { productId: "hoopcheck.pro", basePlanId: "monthly", priceMicros: "4990000", currency: "USD" };
  const issued = await runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/issue", issueBody), "issue");
  assert.equal(issued.status, 200);
  const issuedJson = await issued.json();
  assert.equal(issuedJson.environment, "production");
  const consumed = await runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/consume", { ...issueBody, intentId: issuedJson.intentId, expiresAt: issuedJson.expiresAt }), "consume");
  assert.equal(consumed.status, 200);
  assert.equal((await consumed.json()).outcome, "production_launch_authorized");
  // Re-consuming the same intent fails.
  const again = await runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/consume", { ...issueBody, intentId: issuedJson.intentId, expiresAt: issuedJson.expiresAt }), "consume");
  assert.equal(again.status, 409);
  // A sandbox-scoped catalog quote can never issue a production intent.
  const sandbox = fixture({ catalog: async () => [{ ...issueBody, environment: "test", expiresAt: now + 30000 }] });
  const heldIssue = await sandbox.runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/issue", issueBody), "issue");
  assert.equal(heldIssue.status, 409);
});

test("production handler: exact paths, production origin, strict bodies", async () => {
  const { runtime } = fixture();
  const handler = runtimeModule.createPlayProductionHandler(runtime);
  const identity = await handler(req("https://hoopcheck.online/api/mobile/play/runtime/identity"));
  assert.equal(identity.status, 200);
  assert.deepEqual(await identity.json(), { owner, accountId, environment: "production" });
  assert.equal((await handler(req("https://hoopcheck.online/api/mobile/play/runtime/nope"))).status, 400);
  assert.equal((await handler(req("https://evil.example.com/api/mobile/play/runtime/identity"))).status, 404);
  assert.equal((await handler(req("https://hoopcheck.online/api/mobile/play/runtime/sync", { productId: "hoopcheck.pro", purchaseToken: token, intentId: null, extra: 1 }))).status, 400);
  const sync = await handler(req("https://hoopcheck.online/api/mobile/play/runtime/sync", { productId: "hoopcheck.pro", purchaseToken: token, intentId: null }));
  assert.equal(sync.status, 200);
  assert.equal((await sync.json()).outcome, "production_fulfillment_confirmed");
  assert.throws(() => runtimeModule.createPlayProductionHandler(runtime, "https://fixture.invalid"), { message: "Production runtime origin required" });
});

test("production regional catalog parser: canonical US prices required, wrong six-month price fails closed", () => {
  const payload = (minor) => ({
    packageName: "online.hoopcheck.app", productId: "hoopcheck.pro",
    basePlans: ["monthly", "six-month", "annual"].map(basePlanId => ({
      basePlanId, state: "ACTIVE",
      autoRenewingBasePlanType: { billingPeriodDuration: { monthly: "P1M", "six-month": "P6M", annual: "P1Y" }[basePlanId] },
      regionalConfigs: [{ regionCode: "US", newSubscriberAvailability: true, price: { currencyCode: "USD", units: String(Math.floor(minor[basePlanId] / 100)), nanos: (minor[basePlanId] % 100) * 10000000 } }],
    })),
  });
  const good = prodVerification.parsePlayProductionRegionalCatalog(payload({ monthly: 499, "six-month": 2695, annual: 5090 }), "hoopcheck.pro", "US", now + 30000);
  assert.equal(good.find(r => r.basePlanId === "six-month").priceMicros, "26950000");
  assert.equal(good[0].environment, "production");
  assert.throws(() => prodVerification.parsePlayProductionRegionalCatalog(payload({ monthly: 499, "six-month": 2699, annual: 5090 }), "hoopcheck.pro", "US", now + 30000), { message: "Google Play production verification is unavailable." });
});
