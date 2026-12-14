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
const regionModule = load("../lib/server/play/production-region.ts", { "server-only": {} });
const replacementModule = load("../lib/server/play/production-replacement.ts", { "server-only": {}, "../../billing/play-products": products });
const runtimeModule = load("../lib/server/play/production-runtime.ts", { "server-only": {}, "../../billing/play-products": products, "./production-intent-request": intentRequest, "./production-fulfillment": fulfillment, "./production-replacement": replacementModule });

const owner = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";
const now = Date.parse("2026-12-11T00:00:00Z");
const expiresAt = "2027-01-10T00:00:00Z", expiresAt2 = "2027-02-10T00:00:00Z";
const vault = vaultModule.createPlayTokenVault("cd".repeat(32), "ef".repeat(32));
const accountId = "a".repeat(64);
const fp = (t) => vault.fingerprint(t, "production");
const proMonthly = products.playProduct("hoopcheck.pro", "monthly");
const premiumMonthly = products.playProduct("hoopcheck.premium", "monthly");

/* ---------- H1: approvedRegion resolver ---------- */

test("H1 resolver: region of record wins; storefront hint is fallback only; absence/conflict fails closed", async () => {
  const withRecord = regionModule.createPlayApprovedRegionResolver({ regionOfRecord: async () => "DE" });
  assert.equal(await withRecord({ owner, sessionId, role: "player" }, { storefrontCountry: "US" }), "DE");
  const noRecord = regionModule.createPlayApprovedRegionResolver({ regionOfRecord: async () => null });
  assert.equal(await noRecord({ owner, sessionId, role: "player" }, { storefrontCountry: "US" }), "US");
  assert.equal(await noRecord({ owner, sessionId, role: "player" }, { storefrontCountry: "usa" }), null);
  assert.equal(await noRecord({ owner, sessionId, role: "player" }, { storefrontCountry: "U1" }), null);
  assert.equal(await noRecord({ owner, sessionId, role: "player" }, { storefrontCountry: 42 }), null);
  assert.equal(await noRecord({ owner, sessionId, role: "player" }), null);
  const broken = regionModule.createPlayApprovedRegionResolver({ regionOfRecord: async () => { throw Error("db down"); } });
  assert.equal(await broken({ owner, sessionId, role: "player" }, { storefrontCountry: "FR" }), "FR");
  assert.equal(await broken({ owner, sessionId, role: "player" }), null);
  const malformedRecord = regionModule.createPlayApprovedRegionResolver({ regionOfRecord: async () => "us" });
  assert.equal(await malformedRecord({ owner, sessionId, role: "player" }), null);
});

/* ---------- H2: replacement pair matrix ---------- */

test("H2 matrix: cross-tier and same-tier interval moves allowed; identical pair and unknown pairs are not replacements", () => {
  const ok = replacementModule.isAllowedPlayReplacementPair;
  assert.equal(ok({ productId: "hoopcheck.pro", basePlanId: "monthly" }, premiumMonthly), true);
  assert.equal(ok({ productId: "hoopcheck.premium", basePlanId: "annual" }, proMonthly), true);
  assert.equal(ok({ productId: "hoopcheck.pro", basePlanId: "monthly" }, products.playProduct("hoopcheck.pro", "annual")), true);
  assert.equal(ok({ productId: "hoopcheck.pro", basePlanId: "six-month" }, proMonthly), true);
  assert.equal(ok({ productId: "hoopcheck.pro", basePlanId: "monthly" }, proMonthly), false);
  assert.equal(ok({ productId: "hoopcheck.pro", basePlanId: "bogus" }, premiumMonthly), false);
});

/* ---------- H2: five-rule classifier ---------- */

const receipt = { scope: "production", owner, fingerprint: "f".repeat(64), productId: "hoopcheck.premium", basePlanId: "monthly", generation: 1, expiresAt: expiresAt2, committed: true };
const sealedNew = { version: 1, fingerprint: "f".repeat(64), envelope: "v1.x.y.z" };
const baseInput = { owner, product: premiumMonthly, expiresAt: expiresAt2, sealed: sealedNew, previousFingerprint: "e".repeat(64), linkAttested: true, oldState: "grantable" };
const ownClaim = { owner, productId: "hoopcheck.pro", basePlanId: "monthly", fingerprint: "e".repeat(64) };

test("H2 classifier: legitimate chains fulfill; same-pair replay is idempotent, never a second grant", async () => {
  let fulfillCalls = 0;
  const deps = { lookupClaim: async () => ownClaim, fulfillReplacement: async () => { fulfillCalls++; return { outcome: "fulfilled", receipt }; } };
  const first = await replacementModule.classifyPlayReplacement(deps, baseInput);
  assert.equal(first.kind, "legitimate_replacement"); assert.equal(first.idempotent, false);
  const replayDeps = { lookupClaim: async () => ownClaim, fulfillReplacement: async () => ({ outcome: "already_fulfilled", receipt }) };
  const replay = await replacementModule.classifyPlayReplacement(replayDeps, baseInput);
  assert.equal(replay.kind, "legitimate_replacement"); assert.equal(replay.idempotent, true);
  // Same-tier interval move also classifies legitimate.
  const interval = await replacementModule.classifyPlayReplacement(deps, { ...baseInput, product: products.playProduct("hoopcheck.pro", "annual") });
  assert.equal(interval.kind, "legitimate_replacement");
  assert.equal(fulfillCalls, 2);
});

test("H2 classifier: every rule failure is held_review and performs NO fulfillment write", async () => {
  let fulfillCalls = 0, lookupCalls = 0;
  const deps = { lookupClaim: async () => { lookupCalls++; return ownClaim; }, fulfillReplacement: async () => { fulfillCalls++; return { outcome: "fulfilled", receipt }; } };
  const heldCases = [
    [{ ...baseInput, linkAttested: false }, "link_not_provider_attested"],
    [{ ...baseInput, previousFingerprint: "not-hex" }, "link_not_provider_attested"],
    [{ ...baseInput, sealed: { ...sealedNew, fingerprint: "e".repeat(64) } }, "self_referential_chain"],
    [{ ...baseInput, product: proMonthly }, "pair_not_in_replacement_matrix"],
    [{ ...baseInput, oldState: "invalid" }, "predecessor_failed_verification"],
    [{ ...baseInput, oldState: "unavailable" }, "predecessor_verification_unavailable"],
    [{ ...baseInput, oldState: "not_checked" }, "predecessor_verification_unavailable"],
  ];
  for (const [input, reason] of heldCases) {
    const r = await replacementModule.classifyPlayReplacement(deps, input);
    assert.equal(r.kind, "held_review", reason); assert.ok(r.reasons.includes(reason), reason);
  }
  const noClaim = await replacementModule.classifyPlayReplacement({ lookupClaim: async () => null, fulfillReplacement: deps.fulfillReplacement }, baseInput);
  assert.equal(noClaim.kind, "held_review"); assert.ok(noClaim.reasons.includes("predecessor_not_claimed"));
  const crossAccount = await replacementModule.classifyPlayReplacement({ lookupClaim: async () => ({ ...ownClaim, owner: other }), fulfillReplacement: deps.fulfillReplacement }, baseInput);
  assert.equal(crossAccount.kind, "held_review"); assert.ok(crossAccount.reasons.includes("cross_account_chain"));
  assert.equal(fulfillCalls, 0); // held paths never write
  // Exactly the three cases that reach rule 1 performed a claim lookup;
  // the link/self/pair-shape failures short-circuit before any read.
  assert.equal(lookupCalls, 4);
});

test("H2 classifier: fork is rejected_replay; claim conflicts and unavailability are held_review", async () => {
  const withOutcome = (outcome) => ({ lookupClaim: async () => ownClaim, fulfillReplacement: async () => ({ outcome }) });
  assert.equal((await replacementModule.classifyPlayReplacement(withOutcome("fork_conflict"), baseInput)).kind, "rejected_replay");
  for (const [outcome, reason] of [["foreign_owner", "successor_claimed_by_another_account"], ["catalog_conflict", "successor_catalog_conflict"], ["predecessor_not_claimable", "predecessor_not_claimable"], ["retry", "fulfillment_unavailable"]]) {
    const r = await replacementModule.classifyPlayReplacement(withOutcome(outcome), baseInput);
    assert.equal(r.kind, "held_review", outcome); assert.ok(r.reasons.includes(reason), reason);
  }
  const throwing = { lookupClaim: async () => ownClaim, fulfillReplacement: async () => { throw Error("db down"); } };
  assert.equal((await replacementModule.classifyPlayReplacement(throwing, baseInput)).kind, "held_review");
});

/* ---------- Shared classifier: production linked path + regionCode ---------- */

const payloadBase = (over = {}) => ({
  externalAccountIdentifiers: { obfuscatedExternalAccountId: accountId },
  subscriptionState: "SUBSCRIPTION_STATE_ACTIVE", acknowledgementState: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
  regionCode: "US",
  lineItems: [{ productId: "hoopcheck.premium", offerDetails: { basePlanId: "monthly" }, autoRenewingPlan: { autoRenewEnabled: true }, expiryTime: expiresAt2 }],
  ...over,
});

test("linked classifier: provider-attested predecessor surfaces only in production linked path; regionCode is strict", () => {
  const prev = "synthetic-previous-token-0123456789", next = "synthetic-successor-token-0123456789";
  const linked = classifier.classifyPlayProductionLinkedSubscription(payloadBase({ linkedPurchaseToken: prev }), accountId, next, fp, now);
  assert.equal(linked.state, "eligible_for_reconciliation");
  assert.equal(linked.previousFingerprint, fp(prev));
  assert.equal(linked.providerState, "SUBSCRIPTION_STATE_ACTIVE");
  // Plain production classification of the same payload stays unsupported.
  assert.equal(classifier.classifyPlaySubscription(payloadBase({ linkedPurchaseToken: prev }), accountId, "production", now).state, "unsupported");
  // No link -> plain decision, no predecessor.
  const plain = classifier.classifyPlayProductionLinkedSubscription(payloadBase(), accountId, next, fp, now);
  assert.equal(plain.state, "eligible_for_reconciliation"); assert.equal(plain.previousFingerprint, undefined);
  // Self-link and test purchases fail closed in production.
  assert.equal(classifier.classifyPlayProductionLinkedSubscription(payloadBase({ linkedPurchaseToken: next }), accountId, next, fp, now).state, "unsupported");
  assert.equal(classifier.classifyPlayProductionLinkedSubscription(payloadBase({ linkedPurchaseToken: prev, testPurchase: {} }), accountId, next, fp, now).state, "invalid");
  assert.equal(classifier.playPayloadRegionCode(payloadBase()), "US");
  assert.equal(classifier.playPayloadRegionCode(payloadBase({ regionCode: "usa" })), null);
  assert.equal(classifier.playPayloadRegionCode({}), null);
});

/* ---------- Real production client: verifyLinked + regionCode ---------- */

test("production client verifyLinked: returns provider-attested predecessor fingerprint and region from Google's payload only", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = {
    HOOPCHECK_PLAY_PRODUCTION_VERIFICATION_ENABLED: "true", HOOPCHECK_PLAY_ENVIRONMENT: "production", VERCEL_ENV: "production",
    NEXT_PUBLIC_SUPABASE_URL: "https://ucbdceaieyenljcwlhnj.supabase.co",
    HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL: "fixture@fixture.iam.gserviceaccount.com",
    HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY: "ab".repeat(32),
  };
  const prev = "synthetic-previous-token-0123456789", next = "synthetic-successor-token-0123456789";
  const payload = payloadBase({ linkedPurchaseToken: prev, externalAccountIdentifiers: { obfuscatedExternalAccountId: verification.playAccountId(owner, env.HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY) } });
  const json = (v) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
  const request = async (url) => url.includes("oauth2.googleapis.com")
    ? json({ access_token: ["fixture", "access", "token"].join("-"), token_type: "Bearer", expires_in: 3600 })
    : json(payload);
  const client = prodVerification.createPlayProductionVerificationClient(env, request, () => now);
  const linked = await client.verifyLinked(owner, next, (t) => vault.fingerprint(t, "production"));
  assert.equal(linked.state, "eligible_for_reconciliation");
  assert.equal(linked.previousFingerprint, vault.fingerprint(prev, "production"));
  assert.equal(linked.previousToken, prev);
  assert.equal(linked.regionCode, "US");
  const plain = await client.verify(owner, next);
  assert.equal(plain.state, "unsupported"); assert.equal(plain.regionCode, "US");
});

/* ---------- Runtime integration over an in-memory production driver ---------- */

/** In-memory driver implementing the semantics of migrations
 * 20261210150000 + 20261211120000: claim is insert-or-conflict
 * (synchronous, so concurrent callers cannot both win), fulfillment is
 * idempotent per expiry, replacement fulfillment is one atomic step
 * with fork checks against the supersession ledger. */
function fakePolicyDb() {
  const claims = new Map(), receipts = new Map(), grants = new Map(), intents = new Map(), regions = new Map(), supersessions = new Map(), rpcCalls = [];
  const receiptFor = (claim, fingerprint, expiry) => {
    const prior = [...receipts.values()].filter(r => r.fingerprint === fingerprint && r.expiresAt === expiry);
    if (prior.length) return prior[0];
    const generation = [...receipts.values()].filter(r => r.fingerprint === fingerprint).length + 1;
    const r = { owner: claim.owner, fingerprint, productId: claim.productId, basePlanId: claim.basePlanId, generation, expiresAt: expiry };
    receipts.set(fingerprint + ":" + generation, r);
    grants.set(fingerprint, { owner: claim.owner, productId: claim.productId, expiresAt: expiry, superseded: false });
    return r;
  };
  const client = {
    async rpc(name, args) {
      rpcCalls.push(name);
      if (name === "play_issue_production_intent") {
        if (!args.p_region) return { data: null, error: null };
        const intentId = "44444444-4444-4444-8444-444444444444";
        intents.set(intentId, { ...args, consumed: false });
        return { data: { intentId, expiresAt: now + 30000 }, error: null };
      }
      if (name === "play_consume_production_intent") {
        const row = intents.get(args.p_id);
        const ok = !!row && !row.consumed && row.p_owner === args.p_owner && row.p_session === args.p_session;
        if (ok) row.consumed = true;
        return { data: ok, error: null };
      }
      if (name === "play_region_of_record") return { data: regions.get(args.p_owner) ?? null, error: null };
      if (name === "play_record_region_of_record") { regions.set(args.p_owner, args.p_region); return { data: true, error: null }; }
      if (name === "play_get_production_intent_region") {
        const row = intents.get(args.p_intent);
        return { data: row && row.p_owner === args.p_owner ? row.p_region ?? null : null, error: null };
      }
      if (name === "play_claim_production_purchase") {
        const existing = claims.get(args.p_fingerprint);
        if (!existing) { claims.set(args.p_fingerprint, { owner: args.p_owner, accountId: args.p_account, productId: args.p_product, basePlanId: args.p_plan, envelope: args.p_envelope }); return { data: "claimed", error: null }; }
        if (existing.owner !== args.p_owner) return { data: "foreign_owner", error: null };
        if (existing.productId !== args.p_product || existing.basePlanId !== args.p_plan) return { data: "catalog_conflict", error: null };
        return { data: "already_claimed", error: null };
      }
      if (name === "play_fulfill_production_purchase") {
        const claim = claims.get(args.p_fingerprint);
        if (!claim || claim.owner !== args.p_owner) return { data: null, error: null };
        return { data: receiptFor(claim, args.p_fingerprint, args.p_expires_at), error: null };
      }
      if (name === "play_confirm_production_fulfillment" || name === "play_reconcile_production_purchase") {
        const r = receipts.get(args.p_fingerprint + ":" + args.p_generation);
        return { data: !!r && r.owner === args.p_owner && r.expiresAt === args.p_expires_at, error: null };
      }
      if (name === "play_fulfill_production_replacement") {
        const old = claims.get(args.p_previous_fingerprint);
        if (!old || old.owner !== args.p_owner || old.accountId !== args.p_account) return { data: { outcome: "predecessor_not_claimable" }, error: null };
        const priorSuccessor = supersessions.get(args.p_previous_fingerprint);
        if (priorSuccessor && priorSuccessor !== args.p_new_fingerprint) return { data: { outcome: "fork_conflict" }, error: null };
        const reverse = [...supersessions.entries()].find(([, s]) => s === args.p_new_fingerprint);
        if (reverse && reverse[0] !== args.p_previous_fingerprint) return { data: { outcome: "fork_conflict" }, error: null };
        let claim = claims.get(args.p_new_fingerprint);
        if (!claim) { claim = { owner: args.p_owner, accountId: args.p_account, productId: args.p_product, basePlanId: args.p_plan, envelope: args.p_envelope }; claims.set(args.p_new_fingerprint, claim); }
        else if (claim.owner !== args.p_owner) return { data: { outcome: "foreign_owner" }, error: null };
        else if (claim.productId !== args.p_product || claim.basePlanId !== args.p_plan) return { data: { outcome: "catalog_conflict" }, error: null };
        const r = receiptFor(claim, args.p_new_fingerprint, args.p_expires_at);
        const oldGrant = grants.get(args.p_previous_fingerprint);
        if (oldGrant) oldGrant.superseded = true;
        const isNew = !priorSuccessor;
        supersessions.set(args.p_previous_fingerprint, args.p_new_fingerprint);
        return { data: { outcome: isNew ? "fulfilled" : "already_fulfilled", receipt: r }, error: null };
      }
      return { data: null, error: new Error("unknown rpc " + name) };
    },
    from() {
      let wanted = null;
      const chain = {
        select: () => chain,
        eq: (k, v) => { if (k === "fingerprint") wanted = v; return chain; },
        maybeSingle: async () => {
          const claim = wanted ? claims.get(wanted) : undefined;
          return { data: claim ? { owner_id: claim.owner, product_id: claim.productId, base_plan_id: claim.basePlanId, fingerprint: wanted, account_id: claim.accountId, credential_version: 1, credential_envelope: claim.envelope } : null, error: null };
        },
      };
      return chain;
    },
  };
  return { client, claims, receipts, grants, intents, regions, supersessions, rpcCalls, db: dbModule.createPlayProductionAdapters(client, () => true) };
}

const req = (path, body = {}) => new Request(path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer fixture-session" }, body: JSON.stringify(body) });
const syncReq = () => req("https://hoopcheck.online/api/mobile/play/runtime/sync");
const oldToken = "synthetic-old-token-0123456789abcd", newToken = "synthetic-new-token-0123456789abcd", thirdToken = "synthetic-third-token-0123456789ab";

function policyFixture(overrides = {}) {
  const fake = fakePolicyDb();
  const decisions = {
    [oldToken]: { state: "eligible_for_reconciliation", product: proMonthly, expiresAt, regionCode: "US" },
    [newToken]: { state: "unsupported" },
    [thirdToken]: { state: "unsupported" },
    ...overrides.decisions,
  };
  const linkedDecisions = {
    [newToken]: { state: "eligible_for_reconciliation", product: premiumMonthly, expiresAt: expiresAt2, regionCode: "US", previousFingerprint: fp(oldToken), previousToken: oldToken, providerState: "SUBSCRIPTION_STATE_ACTIVE" },
    [thirdToken]: { state: "eligible_for_reconciliation", product: premiumMonthly, expiresAt: expiresAt2, regionCode: "US", previousFingerprint: fp(oldToken), previousToken: oldToken, providerState: "SUBSCRIPTION_STATE_ACTIVE" },
    ...overrides.linkedDecisions,
  };
  const provider = {
    accountId: () => accountId,
    verify: async (o, t) => decisions[t] ?? { state: "invalid" },
    verifyLinked: async (o, t) => linkedDecisions[t] ?? { state: "unsupported", previousFingerprint: null, previousToken: null },
    acknowledge: async () => true,
    ...overrides.provider,
  };
  const session = { owner, sessionId, role: "player" };
  const runtime = runtimeModule.createPlayProductionRuntime({
    enabled: () => true,
    authorize: overrides.authorize ?? (async () => session),
    catalog: overrides.catalog ?? (async () => [{ productId: "hoopcheck.pro", basePlanId: "monthly", priceMicros: "4990000", currency: "USD", region: "US", environment: "production", expiresAt: now + 30000 }]),
    db: fake.db, vault, provider, now: () => now,
  });
  return { runtime, fake };
}

test("H1 gate: intent-bound sync requires the verified token region to equal the intent's bound region", async () => {
  const { runtime, fake } = policyFixture();
  const issueBody = { productId: "hoopcheck.pro", basePlanId: "monthly", priceMicros: "4990000", currency: "USD" };
  const issued = await runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/issue", issueBody), "issue");
  assert.equal(issued.status, 200);
  const { intentId } = await issued.json();
  // Match: US token against the US-bound intent fulfills and writes the region of record.
  const matched = await runtime.sync(syncReq(), "hoopcheck.pro", oldToken, intentId);
  assert.equal(matched.outcome, "production_fulfillment_confirmed");
  assert.equal(fake.regions.get(owner), "US");
  // Mismatch and absence both fail closed with no new grant.
  const mismatchFixture = policyFixture({ decisions: { [oldToken]: { state: "eligible_for_reconciliation", product: proMonthly, expiresAt, regionCode: "DE" } } });
  const issued2 = await mismatchFixture.runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/issue", issueBody), "issue");
  const { intentId: intentId2 } = await issued2.json();
  const mismatched = await mismatchFixture.runtime.sync(syncReq(), "hoopcheck.pro", oldToken, intentId2);
  assert.equal(mismatched.outcome, "held");
  assert.equal(mismatchFixture.fake.grants.size, 0);
  const absentFixture = policyFixture({ decisions: { [oldToken]: { state: "eligible_for_reconciliation", product: proMonthly, expiresAt, regionCode: null } } });
  const issued3 = await absentFixture.runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/issue", issueBody), "issue");
  const { intentId: intentId3 } = await issued3.json();
  assert.equal((await absentFixture.runtime.sync(syncReq(), "hoopcheck.pro", oldToken, intentId3)).outcome, "held");
  assert.equal(absentFixture.fake.grants.size, 0);
});

test("intent region must still match every production verification before fulfillment",async()=>{
 let reads=0;
 const {runtime,fake}=policyFixture({provider:{
  verify:async()=>({state:"pending_ack",product:proMonthly,expiresAt,regionCode:++reads===1?"US":"DE"}),
  acknowledge:async()=>assert.fail("A changed region must not be acknowledged"),
 }});
 const issued=await runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/issue",{productId:"hoopcheck.pro",basePlanId:"monthly",priceMicros:"4990000",currency:"USD"}),"issue");
 assert.equal(issued.status,200);
 const {intentId}=await issued.json();
 const result=await runtime.sync(syncReq(),"hoopcheck.pro",oldToken,intentId);
 assert.equal(result.outcome,"verification_unavailable");
 assert.equal(fake.claims.size,0);
 assert.equal(fake.grants.size,0);
});

test("H1 fallback: storefrontCountry hint reaches the catalog resolver; malformed hints and consume-side hints are rejected", async () => {
  let seenHint;
  const { runtime } = policyFixture({ catalog: async (s, hint) => { seenHint = hint; return hint?.storefrontCountry === "DE" ? [{ productId: "hoopcheck.pro", basePlanId: "monthly", priceMicros: "4990000", currency: "EUR", region: "DE", environment: "production", expiresAt: now + 30000 }] : []; } });
  const issueBody = { productId: "hoopcheck.pro", basePlanId: "monthly", priceMicros: "4990000", currency: "EUR", storefrontCountry: "DE" };
  const issued = await runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/issue", issueBody), "issue");
  assert.equal(issued.status, 200);
  assert.equal(seenHint.storefrontCountry, "DE");
  const issuedJson = await issued.json();
  assert.equal(issuedJson.storefrontCountry, undefined); // hint never echoed back
  const malformed = await runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/issue", { ...issueBody, storefrontCountry: "de" }), "issue");
  assert.equal(malformed.status, 400);
  const consumeWithHint = await runtime.intent(req("https://hoopcheck.online/api/mobile/play/runtime/consume", { productId: "hoopcheck.pro", basePlanId: "monthly", priceMicros: "4990000", currency: "EUR", intentId: issuedJson.intentId, expiresAt: issuedJson.expiresAt, storefrontCountry: "DE" }), "consume");
  assert.equal(consumeWithHint.status, 400);
});

test("H2 sync: legitimate replacement fulfills atomically, retires the predecessor, and replays idempotently", async () => {
  const { runtime, fake } = policyFixture();
  assert.equal((await runtime.sync(syncReq(), "hoopcheck.pro", oldToken, null)).outcome, "production_fulfillment_confirmed");
  const replaced = await runtime.sync(syncReq(), "hoopcheck.premium", newToken, null);
  assert.equal(replaced.outcome, "production_fulfillment_confirmed");
  assert.equal(fake.supersessions.get(fp(oldToken)), fp(newToken));
  assert.equal(fake.grants.get(fp(oldToken)).superseded, true);
  assert.equal(fake.grants.get(fp(newToken)).superseded, false);
  assert.equal([...fake.receipts.values()].filter(r => r.fingerprint === fp(newToken)).length, 1);
  // Reconcile-on-launch replay of the successor: same outcome, no second grant or receipt.
  const replay = await runtime.sync(syncReq(), "hoopcheck.premium", newToken, null);
  assert.equal(replay.outcome, "production_fulfillment_confirmed");
  assert.equal([...fake.receipts.values()].filter(r => r.fingerprint === fp(newToken)).length, 1);
  assert.equal(fake.supersessions.size, 1);
});

test("H2 sync: forked chain is rejected (held outcome) with no grant; unclaimed predecessor and cross-account chains hold without writes", async () => {
  const { runtime, fake } = policyFixture();
  await runtime.sync(syncReq(), "hoopcheck.pro", oldToken, null);
  await runtime.sync(syncReq(), "hoopcheck.premium", newToken, null);
  const grantsBefore = fake.grants.size, claimsBefore = fake.claims.size;
  const fork = await runtime.sync(syncReq(), "hoopcheck.premium", thirdToken, null);
  assert.equal(fork.outcome, "held");
  assert.equal(fake.grants.size, grantsBefore);
  assert.equal(fake.claims.has(fp(thirdToken)), false);
  void claimsBefore;
  // Unclaimed predecessor: nothing is written at all.
  const fresh = policyFixture({ linkedDecisions: { [newToken]: { state: "eligible_for_reconciliation", product: premiumMonthly, expiresAt: expiresAt2, regionCode: "US", previousFingerprint: fp("never-claimed-token-0123456789"), previousToken: "never-claimed-token-0123456789", providerState: "SUBSCRIPTION_STATE_ACTIVE" } } });
  const heldUnclaimed = await fresh.runtime.sync(syncReq(), "hoopcheck.premium", newToken, null);
  assert.equal(heldUnclaimed.outcome, "held");
  assert.equal(fresh.fake.claims.size, 0);
  assert.equal(fresh.fake.rpcCalls.filter(n => n === "play_fulfill_production_replacement").length, 0);
  // Cross-account: the predecessor belongs to another owner.
  const cross = policyFixture();
  const foreignRuntime = runtimeModule.createPlayProductionRuntime({
    enabled: () => true, authorize: async () => ({ owner: other, sessionId, role: "player" }),
    catalog: async () => [], db: cross.fake.db, vault,
    provider: { accountId: () => accountId, verify: async () => ({ state: "eligible_for_reconciliation", product: proMonthly, expiresAt, regionCode: "US" }), verifyLinked: async () => ({ state: "unsupported", previousFingerprint: null, previousToken: null }), acknowledge: async () => true },
    now: () => now,
  });
  assert.equal((await foreignRuntime.sync(syncReq(), "hoopcheck.pro", oldToken, null)).outcome, "production_fulfillment_confirmed");
  const crossHeld = await cross.runtime.sync(syncReq(), "hoopcheck.premium", newToken, null);
  assert.equal(crossHeld.outcome, "held");
  assert.equal(cross.fake.grants.get(fp(oldToken)).superseded, false); // predecessor entitlement untouched
  assert.equal(cross.fake.claims.has(fp(newToken)), false);
});

test("H2 sync: concurrent supersession attempts on one predecessor produce exactly one fulfillment", async () => {
  const { runtime, fake } = policyFixture();
  await runtime.sync(syncReq(), "hoopcheck.pro", oldToken, null);
  const [a, b] = await Promise.all([
    runtime.sync(syncReq(), "hoopcheck.premium", newToken, null),
    runtime.sync(syncReq(), "hoopcheck.premium", thirdToken, null),
  ]);
  assert.deepEqual([a.outcome, b.outcome].sort(), ["held", "production_fulfillment_confirmed"]);
  assert.equal(fake.supersessions.size, 1);
  assert.equal([...fake.grants.values()].filter(g => !g.superseded && g.productId === "hoopcheck.premium").length, 1);
});

test("a linked replacement confirms only after the linked ACK and matching readback",async()=>{
 for(const fault of ["none","provider-still-pending","changed-link-after-ack","changed-expiry-before-ack"]){
  let acked=false,acks=0,linkedReads=0;
  const original={state:"pending_ack",product:premiumMonthly,expiresAt:expiresAt2,regionCode:"US",previousFingerprint:fp(oldToken),previousToken:oldToken};
  const {runtime,fake}=policyFixture({provider:{
   verifyLinked:async()=>{linkedReads++;
    if(fault==="changed-expiry-before-ack"&&linkedReads===2)return {...original,expiresAt};
    if(acked&&fault==="changed-link-after-ack")return {...original,state:"eligible_for_reconciliation",previousFingerprint:fp(thirdToken)};
    return {...original,state:acked&&fault!=="provider-still-pending"?"eligible_for_reconciliation":"pending_ack"};
   },
   acknowledge:async()=>{throw Error("linked tokens must not call the plain provider ACK");},
   acknowledgeLinked:async(o,t,binding,fingerprint,current)=>{
    acks++;assert.equal(o,owner);assert.equal(t,newToken);
    assert.equal(binding.previousFingerprint,fingerprint(oldToken));
    assert.equal(binding.expiresAt,expiresAt2);
    assert.equal(await current(),true);
    acked=true;return true;
   },
  }});
  assert.equal((await runtime.sync(syncReq(),"hoopcheck.pro",oldToken)).outcome,"production_fulfillment_confirmed");
  const receiptCalls=fake.rpcCalls.filter(n=>n==="play_reconcile_production_purchase").length;
  const result=await runtime.sync(syncReq(),"hoopcheck.premium",newToken);
  assert.equal(result.outcome,fault==="none"?"production_fulfillment_confirmed":"pending_reconciliation",fault);
  assert.equal(acks,fault==="changed-expiry-before-ack"?0:1,fault);
  assert.equal(fake.rpcCalls.filter(n=>n==="play_reconcile_production_purchase").length-receiptCalls,fault==="none"?1:0,fault);
 }
});

test("a newer linked subscription can be the verified predecessor for the next plan change",async()=>{
 const {runtime,fake}=policyFixture({linkedDecisions:{
  [thirdToken]:{state:"eligible_for_reconciliation",product:proMonthly,expiresAt:expiresAt2,regionCode:"US",previousFingerprint:fp(newToken),previousToken:newToken},
 }});
 assert.equal((await runtime.sync(syncReq(),"hoopcheck.pro",oldToken)).outcome,"production_fulfillment_confirmed");
 assert.equal((await runtime.sync(syncReq(),"hoopcheck.premium",newToken)).outcome,"production_fulfillment_confirmed");
 assert.equal((await runtime.sync(syncReq(),"hoopcheck.pro",thirdToken)).outcome,"production_fulfillment_confirmed");
 assert.equal(fake.supersessions.get(fp(newToken)),fp(thirdToken));
});

test("unrecognized intake intent cannot borrow the known account region",async()=>{
 const {runtime,fake}=policyFixture();
 assert.equal((await runtime.sync(syncReq(),"hoopcheck.pro",oldToken)).outcome,"production_fulfillment_confirmed");
 const before=fake.rpcCalls.length;
 const result=await runtime.sync(syncReq(),"hoopcheck.premium",newToken,"ffffffff-ffff-4fff-8fff-ffffffffffff");
 assert.equal(result.outcome,"held");
 assert.equal(fake.rpcCalls.slice(before).includes("play_fulfill_production_replacement"),false);
});
