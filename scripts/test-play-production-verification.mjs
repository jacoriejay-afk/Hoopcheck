import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, verify } from "node:crypto";
import ts from "typescript";
const load = (path, requires = {}) => { const exports = {}; new Function("exports", "require", ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, (key) => { if (Object.hasOwn(requires, key)) return requires[key]; throw Error("Unexpected import " + key); }); return exports; };
const crypto = await import("node:crypto");
const products = load("../lib/billing/play-products.ts");
const classifier = load("../lib/billing/play-subscription.ts", { "./play-products": products });
const verification = load("../lib/server/play/verification.ts", { "server-only": {}, "node:crypto": crypto, "../../billing/play-products": products, "../../billing/play-subscription": classifier });
const prod = load("../lib/server/play/production-verification.ts", { "server-only": {}, "node:crypto": crypto, "../../billing/play-products": products, "../../billing/play-subscription": classifier, "./verification": verification });
const fulfillment = load("../lib/server/play/production-fulfillment.ts", { "server-only": {}, "../../billing/play-products": products });
const vault = load("../lib/server/play/token-vault.ts", { "server-only": {}, "node:crypto": crypto, "../../billing/play-products": products });

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const owner = "11111111-1111-4111-8111-111111111111", token = ["synthetic","purchase","token","0123456789"].join("-"), now = Date.parse("2026-12-10T00:00:00Z");
const env = {
  HOOPCHECK_PLAY_PRODUCTION_VERIFICATION_ENABLED: "true", HOOPCHECK_PLAY_ENVIRONMENT: "production", VERCEL_ENV: "production",
  NEXT_PUBLIC_SUPABASE_URL: "https://ucbdceaieyenljcwlhnj.supabase.co",
  HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL: "fixture@fixture.iam.gserviceaccount.com",
  HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
  HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY: "ab".repeat(32),
};
const json = (v) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
const payload = (ack = "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED") => ({
  externalAccountIdentifiers: { obfuscatedExternalAccountId: verification.playAccountId(owner, env.HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY) },
  subscriptionState: "SUBSCRIPTION_STATE_ACTIVE", acknowledgementState: ack,
  lineItems: [{ productId: "hoopcheck.pro", offerDetails: { basePlanId: "monthly" }, autoRenewingPlan: { autoRenewEnabled: true }, expiryTime: "2027-01-10T00:00:00Z" }],
});
const oauth = () => json({ access_token: "synthetic-access-token", token_type: "Bearer", expires_in: 3600 });

test("production gates fail closed: any missing or wrong gate throws before network", () => {
  for (const patch of [
    { HOOPCHECK_PLAY_PRODUCTION_VERIFICATION_ENABLED: "false" },
    { HOOPCHECK_PLAY_ENVIRONMENT: "test" },
    { VERCEL_ENV: "preview" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co" },
    { HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY: "not-a-key" },
    { HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY: "bad" },
    { HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL: "fixture@example.com" },
  ]) assert.throws(() => prod.createPlayProductionVerificationClient({ ...env, ...patch }, () => { throw Error("unexpected request"); }, () => now), { message: "Google Play production verification is unavailable." });
  assert.equal(prod.validPlayProduction(env), true);
  assert.equal(prod.validPlayProduction({ ...env, VERCEL_ENV: "development" }), false);
});

test("verify performs the real Developer API flow and classifies in production mode", async () => {
  const calls = [];
  const request = async (url, init) => {
    calls.push(url);
    if (calls.length % 2 === 1) {
      assert.equal(url, "https://oauth2.googleapis.com/token");
      const form = new URLSearchParams(init.body); const [h, p, s] = form.get("assertion").split(".");
      const claim = JSON.parse(Buffer.from(p, "base64url"));
      assert.equal(claim.scope, "https://www.googleapis.com/auth/androidpublisher");
      assert.equal(verify("RSA-SHA256", Buffer.from(h + "." + p), publicKey, Buffer.from(s, "base64url")), true);
      return oauth();
    }
    assert.equal(url, "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/online.hoopcheck.app/purchases/subscriptionsv2/tokens/" + token);
    assert.equal(init.headers.Authorization, "Bearer " + "synthetic-access-token");
    return json(payload());
  };
  const client = prod.createPlayProductionVerificationClient(env, request, () => now);
  const result = await client.verify(owner, token);
  assert.equal(result.state, "eligible_for_reconciliation");
  assert.equal(result.product.productId, "hoopcheck.pro");
  assert.equal(result.lifecycle.providerState, "SUBSCRIPTION_STATE_ACTIVE");
  assert.doesNotMatch(JSON.stringify(result), /synthetic-token|synthetic-access/);
});

test("license-test purchases are invalid in production; account mismatch fails closed", async () => {
  let n = 0;
  const withTest = { ...payload(), testPurchase: {} };
  const client = prod.createPlayProductionVerificationClient(env, async () => (++n % 2 === 1 ? oauth() : json(withTest)), () => now);
  assert.equal((await client.verify(owner, token)).state, "invalid");
  n = 0;
  const wrongAccount = payload(); wrongAccount.externalAccountIdentifiers.obfuscatedExternalAccountId = "c".repeat(64);
  const client2 = prod.createPlayProductionVerificationClient(env, async () => (++n % 2 === 1 ? oauth() : json(wrongAccount)), () => now);
  assert.equal((await client2.verify(owner, token)).state, "invalid");
});

test("acknowledge re-verifies, then POSTs the exact acknowledge URL only while pending_ack", async () => {
  const calls = [];
  const request = async (url, init) => {
    calls.push([url, init.method]);
    if (url === "https://oauth2.googleapis.com/token") return json({ access_token: "synthetic-access-token", token_type: "Bearer", expires_in: 3600 });
    if (url.endsWith(":acknowledge")) { assert.equal(init.method, "POST"); return new Response(null, { status: 200 }); }
    return json(payload("ACKNOWLEDGEMENT_STATE_PENDING"));
  };
  const client = prod.createPlayProductionVerificationClient(env, request, () => now);
  const receipt={productId:"hoopcheck.pro",basePlanId:"monthly",expiresAt:"2027-01-10T00:00:00Z",regionCode:null};
  assert.equal(await client.acknowledge(owner,token,receipt,async()=>true),true);
  assert.equal(calls.filter(([u]) => u.endsWith(":acknowledge")).length, 1);
  assert.match(calls.find(([u]) => u.endsWith(":acknowledge"))[0], /purchases\/subscriptions\/hoopcheck\.pro\/tokens\/synthetic-purchase-token-0123456789:acknowledge$/);
  // Already acknowledged: no POST is issued.
  const calls2 = [];
  const client2 = prod.createPlayProductionVerificationClient(env, async (url) => { calls2.push(url); if (url === "https://oauth2.googleapis.com/token") return json({ access_token: "synthetic-access-token", token_type: "Bearer", expires_in: 3600 }); return json(payload()); }, () => now);
  assert.equal(await client2.acknowledge(owner,token,receipt,async()=>true), false);
  assert.equal(calls2.some((u) => u.endsWith(":acknowledge")), false);
});

test("plain acknowledgment sends no write if the exact receipt or live fence changes",async()=>{
 const binding={productId:"hoopcheck.pro",basePlanId:"monthly",expiresAt:"2027-01-10T00:00:00Z",regionCode:"US"};
 for(const fault of ["none","changed-plan","changed-period","changed-region","revoked-at-oauth","expired-at-oauth"]){
  const row={...payload("ACKNOWLEDGEMENT_STATE_PENDING"),regionCode:fault==="changed-region"?"DE":"US"};
  if(fault==="changed-plan")row.lineItems[0].offerDetails.basePlanId="annual";
  if(fault==="changed-period")row.lineItems[0].expiryTime="2027-01-11T00:00:00Z";
  let oauthCalls=0,posts=0,clock=now,live=true,checks=0;
  const client=prod.createPlayProductionVerificationClient(env,async(url,init)=>{
   if(url==="https://oauth2.googleapis.com/token"){
    if(++oauthCalls===2){
     if(fault==="revoked-at-oauth")live=false;
     if(fault==="expired-at-oauth")clock=Date.parse(binding.expiresAt);
    }
    return oauth();
   }
   if(url.endsWith(":acknowledge")){assert.equal(init.method,"POST");posts++;return new Response(null,{status:204});}
   return json(row);
  },()=>clock);
  const result=await client.acknowledge(owner,token,binding,async()=>{checks++;return live;});
  assert.equal(result,fault==="none",fault);
  assert.equal(posts,fault==="none"?1:0,fault);
  if(fault.endsWith("-at-oauth"))assert.equal(checks,2,fault);
 }
});

test("production fulfillment orchestration confirms only after claim, grant, ack and reconciliation", async () => {
  const v = vault.createPlayTokenVault("cd".repeat(32), "ef".repeat(32));
  const product = products.playProduct("hoopcheck.pro", "monthly");
  const expiresAt = "2027-01-10T00:00:00Z";
  let ackState = "pending_ack";
  const deps = {
    authorize: async () => true,
    verify: async () => ({ state: ackState, product, expiresAt }),
    seal: (t, o, scope) => v.seal(t, o, scope),
    claim: async () => "claimed",
    fulfill: async (o, p, sealed, exp) => ({ scope: "production", owner: o, fingerprint: sealed.fingerprint, productId: p.productId, basePlanId: p.basePlanId, generation: 1, expiresAt: exp, committed: true }),
    confirmFulfillment: async () => true,
    acknowledge: async () => { ackState = "eligible_for_reconciliation"; return true; },
    reconcile: async () => true,
    now: () => now,
  };
  const outcome = await fulfillment.reconcileProductionPurchase({ owner, role: "player", productId: "hoopcheck.pro", basePlanId: "monthly", token }, deps);
  assert.equal(outcome, "production_fulfillment_confirmed");
  // Foreign claim blocks before fulfillment.
  const blocked = await fulfillment.reconcileProductionPurchase({ owner, role: "player", productId: "hoopcheck.pro", basePlanId: "monthly", token }, { ...deps, claim: async () => "foreign_owner", fulfill: async () => { throw Error("must not fulfill"); } });
  assert.equal(blocked, "ownership_conflict");
  // A fan role cannot purchase at all.
  const fan = await fulfillment.reconcileProductionPurchase({ owner, role: "fan", productId: "hoopcheck.pro", basePlanId: "monthly", token }, deps);
  assert.equal(fan, "held");
  // Test-scope receipts are rejected by the production matcher.
  const wrongScope = await fulfillment.reconcileProductionPurchase({ owner, role: "player", productId: "hoopcheck.pro", basePlanId: "monthly", token }, { ...deps, fulfill: async (o, p, sealed, exp) => ({ scope: "test", owner: o, fingerprint: sealed.fingerprint, productId: p.productId, basePlanId: p.basePlanId, generation: 1, expiresAt: exp, committed: true }) });
  assert.equal(wrongScope, "pending_fulfillment");
});

test("linked acknowledgment uses the exact receipt, verified owner and predecessor rather than the plain verifier",async()=>{
 const predecessor="synthetic-old-token-fixture-20123456789",idx=vault.createPlayTokenVault("cd".repeat(32),"ef".repeat(32));
 const fingerprint=t=>idx.fingerprint(t,"production");
 const binding={productId:"hoopcheck.pro",basePlanId:"monthly",expiresAt:"2027-01-10T00:00:00Z",previousFingerprint:fingerprint(predecessor),regionCode:"US"};
 for(const variant of ["match","wrong-chain","wrong-region","wrong-plan","revoked-before-post","already-acknowledged","test"]){
  const row={...payload(variant==="already-acknowledged"?"ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED":"ACKNOWLEDGEMENT_STATE_PENDING"),linkedPurchaseToken:variant==="wrong-chain"?"synthetic-different-predecessor-0123456789":predecessor,regionCode:variant==="wrong-region"?"DE":"US"};
  if(variant==="wrong-plan")row.lineItems[0].offerDetails.basePlanId="annual";
  if(variant==="test")row.testPurchase={};
  let posts=0,checks=0;
  const client=prod.createPlayProductionVerificationClient(env,async(url,init)=>{
   if(url==="https://oauth2.googleapis.com/token")return oauth();
   if(url.endsWith(":acknowledge")){assert.equal(init.method,"POST");assert.ok(url.includes("/subscriptions/hoopcheck.pro/tokens/"));posts++;return new Response(null,{status:204});}
   return json(row);
  },()=>now);
  const ack=await client.acknowledgeLinked(owner,token,binding,fingerprint,async()=>++checks===1||variant!=="revoked-before-post");
  assert.equal(ack,variant==="match",variant);
  assert.equal(posts,variant==="match"?1:0,variant);
 }
 assert.equal(prod.validPlayProduction({...env,NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co:8181"}),false);
});

test("production predecessor lifecycle requires a recognized terminal state and retains exact catalog binding", async () => {
  let subscriptionState;
  const client=prod.createPlayProductionVerificationClient(env, async (url) => String(url).startsWith("https://oauth2.")?oauth():json({
    ...payload(),subscriptionState
  }),()=>now);
  for(const value of ["SUBSCRIPTION_STATE_EXPIRED"]){
    subscriptionState=value;
    const observed=await client.verify(owner,token);
    assert.equal(observed.state,"inactive");
    assert.equal(observed.product?.productId,"hoopcheck.pro");
    assert.equal(observed.product?.basePlanId,"monthly");
  }
  for(const value of [undefined,"SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED","SUBSCRIPTION_STATE_PENDING","SUBSCRIPTION_STATE_PAUSED","SUBSCRIPTION_STATE_ON_HOLD","NEW_UNKNOWN_STATE"]){
    subscriptionState=value;
    assert.equal((await client.verify(owner,token)).state,"unsupported");
  }
  subscriptionState="SUBSCRIPTION_STATE_CANCELED";
  assert.equal((await client.verify(owner,token)).state,"eligible_for_reconciliation");
});
