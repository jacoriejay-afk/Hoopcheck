import "server-only";
import { createPrivateKey, sign } from "node:crypto";
import { PLAY_PACKAGE, PLAY_PRODUCTS, playProduct } from "../../billing/play-products";
import { classifyPlaySubscription, classifyPlayProductionLinkedSubscription, observeProductionPlayLifecycle, playLifecycle, playPayloadRegionCode } from "../../billing/play-subscription";
import { playAccountId } from "./verification";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_ORIGIN = "https://androidpublisher.googleapis.com";
const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const PRODUCTION_SUPABASE_HOST = "ucbdceaieyenljcwlhnj.supabase.co";
const MAX_BODY = 256 * 1024;
type Requester = typeof fetch;
type Env = Record<string, string | undefined>;
const unavailable = () => new Error("Google Play production verification is unavailable.");
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * ER-2: production counterpart of the test-only client in verification.ts.
 *
 * The existing client is deliberately pinned to a test environment and an
 * isolated Supabase project (validPlaySandbox rejects production outright),
 * so production purchases had no verification path at all. This client is
 * the mirror image and fails closed unless EVERY production gate holds:
 *  - HOOPCHECK_PLAY_PRODUCTION_VERIFICATION_ENABLED === "true"
 *  - HOOPCHECK_PLAY_ENVIRONMENT === "production"
 *  - VERCEL_ENV === "production"
 *  - NEXT_PUBLIC_SUPABASE_URL is exactly the production project host
 *  - service-account email / RSA private key / account HMAC key are present
 *    and well-formed in env (credentials are an owner/provider step; absent
 *    or malformed credentials mean unavailable, never a fallback).
 *
 * Verification is the real Google Play Developer API flow: a short-lived
 * RS256 JWT bearer exchange for an OAuth access token, then
 * purchases.subscriptionsv2.get for the purchase token, classified by the
 * shared classifier in "production" mode (which rejects license-test
 * purchases: a testPurchase object in production is invalid). No provider
 * response, credential or raw token is returned or logged.
 */
export function validPlayProduction(env: Env): boolean {
  if (env.HOOPCHECK_PLAY_PRODUCTION_VERIFICATION_ENABLED !== "true" ||
    env.HOOPCHECK_PLAY_ENVIRONMENT !== "production" ||
    env.VERCEL_ENV !== "production" ||
    !env.NEXT_PUBLIC_SUPABASE_URL) return false;
  try {
    const actual = new URL(env.NEXT_PUBLIC_SUPABASE_URL);
    return actual.protocol === "https:" && actual.hostname === PRODUCTION_SUPABASE_HOST &&
      actual.pathname === "/" && !actual.port && !actual.username && !actual.password && !actual.search && !actual.hash;
  } catch { return false; }
}

async function readJson(request: Requester, url: string, init: RequestInit): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await request(url, { ...init, signal: controller.signal, redirect: "error", cache: "no-store" });
    if (!response.ok || response.redirected || !response.body || Number(response.headers.get("content-length")) > MAX_BODY) throw unavailable();
    const reader = response.body.getReader(); let size = 0; const chunks: Uint8Array[] = [];
    try {
      for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BODY) { await reader.cancel(); throw unavailable(); } chunks.push(value); }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch { throw unavailable(); } finally { clearTimeout(timer); }
}

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");

/** Production mirror of parsePlayRegionalCatalog (verification.ts): same
 * strict shape checks, but rows are production-scoped evidence. The US
 * regional price must equal the canonical usdMinor in play-products.ts —
 * a console/code price disagreement fails the read, never silently
 * re-prices. */
export function parsePlayProductionRegionalCatalog(payload: unknown, productId: string, region: string, expiresAt: number) {
  if (!object(payload) || payload.packageName !== PLAY_PACKAGE || payload.productId !== productId || !Array.isArray(payload.basePlans) || payload.basePlans.length > 50 || !/^[A-Z]{2}$/.test(region) || !Number.isSafeInteger(expiresAt)) throw unavailable();
  const expected = PLAY_PRODUCTS.filter(p => p.productId === productId);
  if (expected.length !== 3) throw unavailable();
  return expected.map(p => {
    const found = payload.basePlans as unknown[];
    const plans = found.filter(v => object(v) && v.basePlanId === p.basePlanId);
    const plan = plans[0];
    if (plans.length !== 1 || !object(plan) || plan.state !== "ACTIVE" || !object(plan.autoRenewingBasePlanType) || Object.hasOwn(plan, "prepaidBasePlanType") || Object.hasOwn(plan, "installmentsBasePlanType") ||
      plan.autoRenewingBasePlanType.billingPeriodDuration !== ({ monthly: "P1M", "six-month": "P6M", annual: "P1Y" }[p.basePlanId]) || !Array.isArray(plan.regionalConfigs) || plan.regionalConfigs.length > 300) throw unavailable();
    const configs = plan.regionalConfigs.filter(v => object(v) && v.regionCode === region), config = configs[0];
    if (configs.length !== 1 || !object(config) || config.newSubscriberAvailability !== true || !object(config.price)) throw unavailable();
    const money = config.price, units = money.units ?? "0", nanos = money.nanos ?? 0;
    if (typeof units !== "string" || !/^(0|[1-9][0-9]{0,9})$/.test(units) || typeof nanos !== "number" || !Number.isInteger(nanos) || nanos < 0 || nanos >= 1000000000 || nanos % 1000 !== 0 || typeof money.currencyCode !== "string" || !/^[A-Z]{3}$/.test(money.currencyCode)) throw unavailable();
    const micros = BigInt(units) * BigInt(1000000) + BigInt(nanos / 1000);
    if (micros <= BigInt(0) || micros > BigInt("9999999999999999") || (region === "US" && (money.currencyCode !== "USD" || micros !== BigInt(p.usdMinor) * BigInt(10000)))) throw unavailable();
    return { productId: p.productId, basePlanId: p.basePlanId, priceMicros: micros.toString(), currency: money.currencyCode, environment: "production" as const, expiresAt };
  });
}

export function createPlayProductionVerificationClient(env: Env = process.env, request: Requester = fetch, clock = Date.now) {
  if (!validPlayProduction(env)) throw unavailable();
  const email = env.HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL;
  const pem = env.HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY;
  const keyHex = env.HOOPCHECK_PLAY_ACCOUNT_HMAC_KEY;
  if (!email || email.length > 254 || !/^[a-z0-9._-]+@[a-z0-9.-]+\.iam\.gserviceaccount\.com$/i.test(email) ||
    !pem || pem.length > 16000 || !keyHex || !/^[a-f0-9]{64}$/i.test(keyHex)) throw unavailable();
  let privateKey: ReturnType<typeof createPrivateKey>;
  try { privateKey = createPrivateKey(pem); if (privateKey.asymmetricKeyType !== "rsa" || (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw unavailable(); } catch { throw unavailable(); }
  const serviceEmail = email, accountKey = keyHex;

  async function accessToken() {
    try {
      const now = Math.floor(clock() / 1000);
      if (!Number.isSafeInteger(now) || now <= 0) throw unavailable();
      const input = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({ iss: serviceEmail, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 300 });
      const assertion = input + "." + sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url");
      const result = await readJson(request, TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString() });
      if (!object(result) || typeof result.access_token !== "string" || !/^[A-Za-z0-9._~+\\/-]{1,8192}={0,2}$/.test(result.access_token) || typeof result.token_type !== "string" || result.token_type.toLowerCase() !== "bearer" || typeof result.expires_in !== "number" || !Number.isSafeInteger(result.expires_in) || result.expires_in <= 0) throw unavailable();
      return result.access_token;
    } catch { throw unavailable(); }
  }

  async function readSubscription(token: unknown) {
    if (typeof token !== "string" || !/^[A-Za-z0-9._~-]{16,4096}$/.test(token) || [".", ".."].includes(token)) throw unavailable();
    const auth = await accessToken();
    return readJson(request, API_ORIGIN + "/androidpublisher/v3/applications/" + PLAY_PACKAGE + "/purchases/subscriptionsv2/tokens/" + encodeURIComponent(token), { method: "GET", headers: { Authorization: "Bearer " + auth, Accept: "application/json" } });
  }

  async function postAcknowledgment(token:string,productId:string,current:()=>Promise<boolean>){
    const bearer=await accessToken();
    if(!validPlayProduction(env)||!(await current())||!validPlayProduction(env))return false;
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 10000);
    try {
      const url = API_ORIGIN + "/androidpublisher/v3/applications/" + PLAY_PACKAGE + "/purchases/subscriptions/" + encodeURIComponent(productId) + "/tokens/" + encodeURIComponent(token) + ":acknowledge";
      const response = await request(url, { method: "POST", headers: { Authorization: "Bearer " + bearer, "Content-Type": "application/json" }, body: "{}", redirect: "error", cache: "no-store", signal: controller.signal });
      await response.body?.cancel();
      return response.ok && !response.redirected;
    } catch { return false; } finally { clearTimeout(timer); }
  }

  return {
    /** Production regional catalog evidence for intent issuance: the same
     * Developer API subscriptions read as the test client, classified for
     * production. US prices must match the canonical catalog minors in
     * play-products.ts exactly or the whole read fails closed. */
    async readRegionalCatalog(region: string) {
      if (!validPlayProduction(env) || !/^[A-Z]{2}$/.test(region)) throw unavailable();
      const auth = await accessToken(), rows = [];
      const deadline = clock() + 30000;
      for (const productId of ["hoopcheck.pro", "hoopcheck.premium"]) {
        const payload = await readJson(request, API_ORIGIN + "/androidpublisher/v3/applications/" + PLAY_PACKAGE + "/subscriptions/" + productId, { method: "GET", headers: { Authorization: "Bearer " + auth, Accept: "application/json" } });
        rows.push(...parsePlayProductionRegionalCatalog(payload, productId, region, deadline));
      }
      if (!validPlayProduction(env) || clock() >= deadline) throw unavailable();
      return rows;
    },
    accountId(owner: string) { return playAccountId(owner, accountKey); },
    /** Verify a production purchase token for an authenticated owner.
     * Returns the shared classifier decision plus lifecycle metadata and
     * the payload's regionCode (H1: Google's billing country/region at
     * grant time — the fulfillment region gate and the region of record
     * are built from this server-response value only). */
    async observeLifecycle(owner: string, token: unknown) {
      if (!validPlayProduction(env)) throw unavailable();
      const payload=await readSubscription(token);
      if (!validPlayProduction(env)) throw unavailable();
      return observeProductionPlayLifecycle(payload,playAccountId(owner,accountKey),clock());
    },
    async verify(owner: string, token: unknown) {
      if (!validPlayProduction(env)) throw unavailable();
      const payload = await readSubscription(token);
      const decision = classifyPlaySubscription(payload, playAccountId(owner, accountKey), "production", clock());
      return { ...decision, lifecycle: playLifecycle(payload, decision), regionCode: playPayloadRegionCode(payload) };
    },
    /** H2 linked-token verification: the only production path that can
     * surface a replacement candidate. Returns the production linked
     * classifier's decision; on a grantable candidate it also carries
     * the predecessor's fingerprint and the raw predecessor token. The
     * predecessor token is server-to-server data: it is used solely to
     * open the predecessor's sealed claim and verify its state, and is
     * never returned to a client, persisted, or logged. Callers must
     * supply the token vault's fingerprint function so the predecessor
     * is identified in the same keyed namespace as the claim tables. */
    async verifyLinked(owner: string, token: unknown, fingerprint: (t: string) => string) {
      if (!validPlayProduction(env)) throw unavailable();
      const payload = await readSubscription(token);
      const decision = classifyPlayProductionLinkedSubscription(payload, playAccountId(owner, accountKey), token as string, fingerprint, clock());
      const linked = decision.previousFingerprint && typeof (payload as Record<string, unknown>).linkedPurchaseToken === "string"
        ? { previousFingerprint: decision.previousFingerprint, previousToken: (payload as Record<string, unknown>).linkedPurchaseToken as string, providerState: decision.providerState ?? null }
        : { previousFingerprint: null, previousToken: null, providerState: null };
      return { ...decision, ...linked, lifecycle: playLifecycle(payload, decision), regionCode: playPayloadRegionCode(payload) };
    },
    /** Acknowledge a production subscription via the Developer API
     * (purchases.subscriptions:acknowledge). Callers must only invoke this
     * after durable fulfillment is committed and a fresh verify() still
     * shows the purchase pending acknowledgement — see
     * production-fulfillment.ts. Returns true only on a clean 2xx. */
    async acknowledge(
      owner: string,
      token: string,
      receipt: { productId:string;basePlanId:string;expiresAt:string;regionCode:string|null },
      current: ()=>Promise<boolean>,
    ) {
      if (!validPlayProduction(env) || typeof token !== "string" || !/^[A-Za-z0-9._~-]{16,4096}$/.test(token) ||
          !playProduct(receipt.productId,receipt.basePlanId) || !(Date.parse(receipt.expiresAt)>clock()) || !await current()) return false;
      const decision = await this.verify(owner, token);
      if (decision.state !== "pending_ack" || decision.product?.productId !== receipt.productId ||
          decision.product.basePlanId !== receipt.basePlanId || decision.expiresAt !== receipt.expiresAt ||
          (receipt.regionCode!==null && decision.regionCode!==receipt.regionCode)) return false;
      // Credential exchange is asynchronous. Fence again after it and
      // immediately before the provider write; no acknowledgment on a stale
      // fulfillment receipt, account session, or expired subscription.
      return postAcknowledgment(token,receipt.productId,async()=>await current()&&Date.parse(receipt.expiresAt)>clock());
    },
    /** Linked tokens may be acknowledged only against a confirmed durable
     * successor receipt, never by weakening the plain classifier. Re-read
     * Google evidence immediately before attempting the write. */
    async acknowledgeLinked(
      owner: string,
      token: string,
      receipt: {productId:string;basePlanId:string;expiresAt:string;previousFingerprint:string;regionCode:string|null},
      fingerprint: (value:string)=>string,
      current: ()=>Promise<boolean>,
    ) {
      if(!validPlayProduction(env)||!playProduct(receipt.productId,receipt.basePlanId)||! /^[a-f0-9]{64}$/.test(receipt.previousFingerprint)||!await current())return false;
      const decision=await this.verifyLinked(owner,token,fingerprint);
      if(decision.state!=="pending_ack"||decision.product?.productId!==receipt.productId||
         decision.product.basePlanId!==receipt.basePlanId||decision.previousFingerprint!==receipt.previousFingerprint||
         decision.expiresAt!==receipt.expiresAt||decision.regionCode!==receipt.regionCode||Date.parse(receipt.expiresAt)<=clock())return false;
      return postAcknowledgment(token,receipt.productId,async()=>Date.parse(receipt.expiresAt)>clock()&&await current());
    },
  };
}
