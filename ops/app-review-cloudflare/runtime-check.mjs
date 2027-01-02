// Offline, source-level execution in Node. This does not emulate workerd or
// measure Cloudflare CPU time. Network access is blocked for the entire run.
import assert from "node:assert/strict";
import { createHash, createHmac, generateKeyPairSync, randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import net from "node:net";
import { resolve, dirname, extname, sep } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const [artifactArg, dependencyRootArg, expectedHash] = process.argv.slice(2);
if (!artifactArg || !dependencyRootArg || !/^[a-f0-9]{64}$/.test(expectedHash ?? ""))
  throw Error("Usage: runtime-check.mjs ARTIFACT DEPENDENCY_ROOT MANIFEST_SHA256");
const artifact = resolve(artifactArg), dependencyRoot = resolve(dependencyRootArg);
const manifestName = "review-cloudflare-source-manifest.json";
const hash = value => createHash("sha256").update(value).digest("hex");
const raw = readFileSync(resolve(artifact, manifestName));
assert.equal(hash(raw), expectedHash, "manifest digest");
const manifest = JSON.parse(raw);
assert.equal(manifest.kind, "isolated-cloudflare-review-source");
assert.equal(manifest.deploymentAuthorized, false);
assert.equal(manifest.routes.length, 8);
function list(dir, prefix = "") {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const name = prefix + entry.name;
    if (entry.isDirectory()) return list(resolve(dir, entry.name), name + "/");
    assert.ok(entry.isFile(), "nonregular artifact entry");
    return [name];
  });
}
assert.deepEqual(list(artifact).filter(p => p !== manifestName).sort(), Object.keys(manifest.files).sort());
for (const [path, digest] of Object.entries(manifest.files)) {
  const file = resolve(artifact, path);
  assert.ok(file.startsWith(artifact + sep), "invalid artifact path");
  assert.equal(hash(readFileSync(file)), digest, path);
}

// Resolve extensionless TypeScript imports as the Worker bundler would,
// while Node executes TypeScript directly on demand. No bundle is produced.
registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier, context); } catch (original) {
      if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
        const base = fileURLToPath(new URL(specifier, context.parentURL));
        for (const suffix of [".ts", ".tsx", ".js", "/index.ts"]) {
          try { return next(pathToFileURL(base + suffix).href, context); } catch {}
        }
      } else if (!specifier.startsWith("node:") && !specifier.startsWith("/") && !extname(specifier)) {
        try { return next(specifier, { ...context, parentURL: pathToFileURL(resolve(dependencyRoot, "package.json")).href }); } catch {}
      }
      throw original;
    }
  },
});
let networkAttempts = 0;
const blockNetwork = () => { networkAttempts++; throw Error("Offline network blocked"); };
globalThis.fetch = async () => blockNetwork();
net.Socket.prototype.connect = blockNetwork;
process.env = {};
const origin = "https://12345678-hoopcheck-review-gateway." + manifest.workerIdentity.subdomain + ".workers.dev";
const metadata = { id: "12345678-1234-1234-1234-123456789abc" };
const worker = (await import(pathToFileURL(resolve(artifact, "cloudflare-review-worker.ts")).href)).default;
const paths = [
  ["/api/mobile/review/cohort","POST"], ["/api/mobile/review/home-feed","POST"],
  ["/api/mobile/bootstrap","GET"], ["/api/membership","GET"],
  ["/api/mobile/purchases/config","GET"], ["/api/mobile/purchases/intent","POST"],
  ["/api/mobile/purchases/sync","POST"], ["/auth/native-captcha","GET"],
];
for (const [path, method] of paths) {
  const response = await worker.fetch(new Request(origin + path, { method }), { CF_VERSION_METADATA: metadata });
  assert.equal(response.status, 403, path + " without configuration");
}
for (const url of ["https://hoopcheck-review-gateway." + manifest.workerIdentity.subdomain + ".workers.dev/api/membership",
  origin.replace("12345678", "87654321") + "/api/membership", origin + "/api/membership?x=1"])
  assert.equal((await worker.fetch(new Request(url), { CF_VERSION_METADATA: metadata })).status, 403);

const proofs = await import(pathToFileURL(resolve(artifact, "lib/server/apple/proofs.ts")).href);
const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const config = {
  APPLE_IAP_ENABLED: "true", APPLE_IAP_ENVIRONMENT: "Sandbox",
  APPLE_IAP_KEY_ID: "TESTKEY001", APPLE_IAP_ISSUER_ID: randomUUID(),
  APPLE_IAP_PRIVATE_KEY: pem, NEXT_PUBLIC_SUPABASE_URL: "https://oibsppyngtbfaitlxlvl.supabase.co",
};
assert.equal(proofs.appleConfiguration(config).environment, "Sandbox");
assert.throws(() => proofs.appleConfiguration({ ...config, VERCEL_ENV: "production" }));
assert.throws(() => proofs.appleConfiguration({ ...config, NEXT_PUBLIC_SUPABASE_URL: "https://ucbdceaieyenljcwlhnj.supabase.co" }));
assert.equal(proofs.appleTrustRoots().length, 3);
const service = proofs.appleServices(proofs.appleConfiguration(config));
const forged = Buffer.from('{"alg":"ES256","x5c":[]}').toString("base64url") + "." +
  Buffer.from('{"transactionId":"12345"}').toString("base64url") + "." + Buffer.alloc(64).toString("base64url");
await assert.rejects(service.verifyTransaction(forged, randomUUID()));
await assert.rejects(service.verifyApp(forged));
const receiptOwner = randomUUID(), receiptNow = Date.now();
const transaction = {bundleId:"online.hoopcheck.app",environment:"Sandbox",
  type:"Auto-Renewable Subscription",inAppOwnershipType:"PURCHASED",
  transactionId:"10001",originalTransactionId:"10000",appAccountToken:receiptOwner,
  productId:"hoopcheck.pro.monthly",purchaseDate:receiptNow-1000,expiresDate:receiptNow+86400000,signedDate:receiptNow};
assert.equal(proofs.checkedTransaction(transaction,"Sandbox",receiptOwner).productId,"hoopcheck.pro.monthly");
for (const change of [{environment:"Production"},{appAccountToken:randomUUID()},
  {bundleId:"other.app"},{productId:"unknown"},{expiresDate:1},{inAppOwnershipType:"FAMILY_SHARED"}])
  assert.throws(() => proofs.checkedTransaction({...transaction,...change},"Sandbox",receiptOwner));
assert.equal(networkAttempts, 0, "invalid requests must not contact any provider");

// Exercise the real generated handlers with a signed synthetic session and
// read-only in-memory Auth/Data responses. No Supabase or Apple endpoint is used.
const owner = randomUUID(), session = randomUUID(), signingKey = Buffer.alloc(32, 7);
const publishable = "sb_publishable_fixture", secret = "sb_secret_fixture";
const cohortKey = Buffer.alloc(32, 9).toString("base64");
const now = Math.floor(Date.now() / 1000);
const claims = { iss: config.NEXT_PUBLIC_SUPABASE_URL + "/auth/v1", aud:"authenticated",
  role:"authenticated", is_anonymous:false, sub:owner, session_id:session,
  iat:now-10, exp:now+3600, aal:"aal1" };
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const mac = value => createHmac("sha256", signingKey).update(value).digest();
const unsigned = encode({alg:"HS256",typ:"JWT"}) + "." + encode(claims);
const token = unsigned + "." + mac(unsigned).toString("base64url");
Object.assign(process.env, config, {
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publishable, SUPABASE_SERVICE_ROLE_KEY:secret,
  HOOPCHECK_APP_REVIEW_BILLING_ENABLED:"true", HOOPCHECK_APP_REVIEW_ACCOUNT_ID:owner,
  HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(Date.now()+3600000).toISOString(),
  HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:"cloudflare-version-url-v1",
  HOOPCHECK_APP_REVIEW_HOME_FEED_ENABLED:"true",
  HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256:"a".repeat(64),
  HOOPCHECK_APP_REVIEW_COHORT_READY:"true", HOOPCHECK_APP_REVIEW_COHORT_GENERATION:"fixture_generation_0001",
  HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY:cohortKey,
  HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256:hash(publishable), HOOPCHECK_APP_REVIEW_SERVICE_KEY_SHA256:hash(secret),
});
const moduleAt = path => import(pathToFileURL(resolve(artifact, path)).href);
const contextModule = await moduleAt("lib/auth/apple-review-context.ts");
const cohortModule = await moduleAt("lib/server/apple/review-cohort-proof.ts");
// The origin scope is normally established by the Worker. Construct the same
// context explicitly for this fixture without bypassing any request checks.
const context = contextModule.createAppleReviewContext({enabled:true,
  database:config.NEXT_PUBLIC_SUPABASE_URL,api:origin,approvedApi:origin});
const cohort = {context,owner,generation:process.env.HOOPCHECK_APP_REVIEW_COHORT_GENERATION,
  key:Buffer.from(cohortKey,"base64"),expiresAt:Date.parse(process.env.HOOPCHECK_APP_REVIEW_EXPIRES_AT)};
const anchor = contextModule.readReviewSession(context,token);
const proof = cohortModule.issueVerifiedReviewCohort(cohort,anchor);
assert.equal(cohortModule.verifyReviewCohort(cohort,anchor,proof).owner,owner);
const membership = {plan:"pro",status:"active",access_status:"active",current_period_end:new Date(Date.now()+86400000).toISOString(),
  cancel_at_period_end:false,billing_interval:"month",provider:"apple"};
const reads = [];
const readOnlyRpcs = new Set(["confirm_active_account_session","get_current_user_admin_role",
  "app_review_has_session_lease","app_review_home_text_feed_read","app_review_own_billing_read"]);
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init), url = new URL(req.url), path = url.pathname;
  assert.equal(url.origin,config.NEXT_PUBLIC_SUPABASE_URL,"unexpected upstream");
  const supplied = req.headers.get("authorization")?.replace(/^Bearer /,"");
  if (path === "/auth/v1/user") {
    assert.equal(req.method,"GET");
    const parts = (supplied ?? "").split(".");
    const expected = mac(parts.slice(0,2).join("."));
    const actual = Buffer.from(parts[2] ?? "","base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual,expected))
      return Response.json({message:"Invalid JWT"},{status:401});
    reads.push("auth");
    return Response.json({id:owner,email_confirmed_at:new Date().toISOString(),is_anonymous:false,factors:[]});
  }
  const rpc = path.match(/^\/rest\/v1\/rpc\/([^/]+)$/)?.[1];
  if (rpc) {
    assert.equal(req.method,"POST");
    assert.ok(readOnlyRpcs.has(rpc),"write or unrecognized RPC blocked");
    reads.push(rpc);
    const body = await req.json();
    if (rpc === "get_current_user_admin_role") return Response.json(null);
    if (rpc === "app_review_home_text_feed_read") return Response.json({club:null,post:null});
    if (rpc === "app_review_own_billing_read") {
      const values = {config:{enabled:true,environment:"Sandbox"},profile:{account_type:"player",
        display_name:"Fixture Player",player_verified:true,moderation_status:"normal"},membership};
      assert.ok(Object.hasOwn(values,body.p_kind));
      return Response.json(values[body.p_kind]);
    }
    return Response.json(true);
  }
  if (req.method === "GET" && ["/rest/v1/apple_billing_config","/rest/v1/apple_memberships"].includes(path)) {
    reads.push(path);
    return Response.json(path.endsWith("apple_billing_config") ? [{enabled:true,environment:"Sandbox"}] : []);
  }
  return blockNetwork();
};
const headers = {authorization:"Bearer " + token,"x-hoopcheck-review-cohort":proof};
const invoke = (path,method,overrides={}) => worker.fetch(new Request(origin+path,{method,headers:{...headers,...overrides}}),
  {CF_VERSION_METADATA:metadata});
const home = await invoke("/api/mobile/review/home-feed","POST");
assert.equal(home.status,200,"signed fixture Home/Feed");
assert.deepEqual(await home.json(),{club:null,post:null});
const bootstrap = await invoke("/api/mobile/bootstrap","GET");
assert.equal(bootstrap.status,200,"signed fixture bootstrap");
const bootstrapData = await bootstrap.json();
assert.equal(bootstrapData.user.id,owner);
assert.equal(bootstrapData.entitlements.tier,"pro");
const member = await invoke("/api/membership","GET");
assert.equal(member.status,200,"signed fixture membership");
assert.equal((await member.json()).subscription.plan,"pro");
assert.equal((await invoke("/api/mobile/review/home-feed","POST",{"x-hoopcheck-review-cohort":"invalid"})).status,403);
const badToken = token.slice(0,-2) + (token.at(-2)==="A"?"B":"A") + token.at(-1);
assert.equal((await invoke("/api/mobile/review/home-feed","POST",{authorization:"Bearer "+badToken})).status,403);
assert.equal(networkAttempts,0,"no external network or write requests");
console.log(JSON.stringify({ runtime:"Node source execution", manifestSha256:expectedHash,
  sourceRevision:manifest.sourceRevision, artifactFiles:Object.keys(manifest.files).length,
  rejectedUnconfiguredRoutes:paths.length, rejectedAliases:3, appleTrustRoots:3,
  forgedAppleProofsRejected:2, appleTransactionPolicyChecks:7, syntheticSignedReads:["Home/Feed","bootstrap","membership"],
  invalidSessionAndCohortRejected:true, readOnlyFixtureCalls:reads.length, networkAttempts, cloudflareRuntimeVerified:false,
  genuineAppleReceiptVerified:false, deploymentAuthorized:false }));
