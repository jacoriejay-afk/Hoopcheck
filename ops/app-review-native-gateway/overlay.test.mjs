import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { planNativeGatewayOverlay } from "./overlay.mjs";
import policy from "./policy.cjs";
import { gatewayContractSha256, gatewayRoutePaths } from "../app-review-public-gateway/contract.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const paths = ["apps/mobile/package.json", "apps/mobile/src/lib/runtimeEnvironment.ts",
  "apps/mobile/src/lib/runtimeEnvironmentCore.ts", "lib/auth/apple-review-context.ts", "apps/mobile/app/sign-in.tsx",
  "apps/mobile/src/lib/reviewSupabaseFetch.ts", "apps/mobile/app/dashboard.tsx"];
const extraPaths = ["apps/mobile/src/native/useNativeAccount.ts", "apps/mobile/src/native/accountClient.ts", "apps/mobile/src/native/storekit.tsx", "apps/mobile/src/native/storekitClient.ts", "apps/mobile/src/native/reviewCohortClient.ts", "apps/mobile/src/native/reviewHomeTextFeed.ts", "apps/mobile/src/native/reviewDirectory.ts", "lib/auth/mfa-core.ts", "lib/billing/membership.ts"];
const files = Object.fromEntries([...paths, ...extraPaths].map(path => [path,
  execFileSync("git", ["-C", root, "show", "HEAD:" + path], {encoding:"utf8"})]));
const key = "sb_publishable_ePBBG6CRJAQmC0CQkYqUCQ_4KpbXSDz";
const manifest = JSON.stringify({kind:"isolated-app-authenticated-review-gateway-source",
  projectName:"hoopcheck-review-gateway", projectId:"prj_ExampleGateway1234567890", sourceRevision:"a".repeat(40),
  deploymentAuthorized:false, gatewayContractSha256, routes:gatewayRoutePaths,
  files:Object.fromEntries(gatewayRoutePaths.map(path=>[path,"e".repeat(64)]))});
const pin = { version:1, projectId:"prj_ExampleGateway1234567890",
  origin:"https://hoopcheck-review-gateway-abc123def-hoopcheck.vercel.app",
  deploymentId:"dpl_Example123456789012", sourceRevision:"a".repeat(40),
  sourceManifestSha256:createHash("sha256").update(manifest).digest("hex"), securityReviewSha256:"c".repeat(64),
  hostingCoverageSha256:"d".repeat(64), publishableKeySha256:createHash("sha256").update(key).digest("hex") };

test("launch links and stored selection are exact and cannot select another origin", () => {
  assert.equal(policy.selectReviewLaunch(null, null), "ordinary");
  assert.equal(policy.selectReviewLaunch("hoopcheck://app-review", null), "review");
  assert.equal(policy.selectReviewLaunch("hoopcheck://app-review/", null), "review");
  assert.equal(policy.selectReviewLaunch(null, policy.REVIEW_MODE_VALUE), "review");
  for (const url of ["https://app-review", "hoopcheck://app-review?api=https://evil.test",
    "hoopcheck://app-review.evil", "hoopcheck://app-review/other", "hoopcheck://APP-REVIEW"])
    assert.equal(policy.selectReviewLaunch(url, null), "ordinary");
  assert.throws(() => policy.selectReviewLaunch(null, "unknown"));
});

test("overlay is held without an independent pin and rejects unsafe or changed inputs", () => {
  assert.throws(() => planNativeGatewayOverlay(files));
  for (const change of [{projectId:"prj_E9zgRLvBt6FcxgwNZ0q9USmrup7s"},
    {origin:"https://hoopcheck-review-gateway-preview-hoopcheck.vercel.app"},
    {origin:"https://hoopcheck.online"}, {securityReviewSha256:"0".repeat(64)},
    {publishableKeySha256:"f".repeat(64)}, {deploymentId:"bad"}])
    assert.throws(() => planNativeGatewayOverlay(files, {...pin, ...change}, manifest));
  assert.throws(() => planNativeGatewayOverlay({...files, [paths[0]]:"changed"}, pin, manifest));
});


test("two-route #2088 and altered gateway manifests cannot authorize the eight-route native candidate", () => {
  const original = JSON.parse(manifest);
  for (const changes of [
    {projectName:"hoopcheck-review-app-gateway"},
    {routes:gatewayRoutePaths.filter(path=>path.includes("/review/"))},
    {gatewayContractSha256:"0".repeat(64)},
    {sourceRevision:"f".repeat(40)},
    {projectId:"prj_OtherGateway1234567890"},
    {deploymentAuthorized:true},
    {files:{}},
  ]) {
    const raw = JSON.stringify({...original,...changes});
    const rebound = {...pin,sourceManifestSha256:createHash("sha256").update(raw).digest("hex")};
    assert.throws(()=>planNativeGatewayOverlay(files,rebound,raw));
  }
  assert.throws(()=>planNativeGatewayOverlay(files,pin,manifest+" "));
  assert.throws(()=>planNativeGatewayOverlay(files,pin,null));
});

test("overlay preserves ordinary configuration and selects the pinned Test runtime", async () => {
  const overlay = planNativeGatewayOverlay(files, pin, manifest);
  assert.equal(JSON.parse(overlay[paths[0]]).main, "./review-bootstrap-entry.js");
  assert.match(overlay["apps/mobile/app/sign-in.tsx"], /<ReviewExitControl \/>/);
  assert.match(overlay["apps/mobile/review-exit-control.tsx"], /result.data.session/);
  assert.doesNotMatch(overlay["apps/mobile/review-bootstrap-entry.js"], /supabase|service.role|bypass/i);
  const tmp = mkdtempSync(resolve(tmpdir(), "hc-native-review-test-"));
  try {
    for (const path of ["apps/mobile/src/lib/runtimeEnvironmentCore.ts", "lib/auth/apple-review-context.ts",
      "apps/mobile/src/lib/reviewSupabaseFetch.ts"]) {
      const target = resolve(tmp, path);
      mkdirSync(dirname(target), {recursive:true});
      writeFileSync(target, overlay[path]);
    }
    const { createNativeRuntimeLatch } = await import(pathToFileURL(resolve(tmp, paths[2])).href);
    const ordinary = {supabaseUrl:"https://ordinary.example", supabaseKey:"ordinary", apiOrigin:"https://ordinary.example"};
    const config = {database:"https://oibsppyngtbfaitlxlvl.supabase.co", api:pin.origin, approvedApi:pin.origin,
      publishableKey:key, approvedPublishableKey:key};
    const regular = createNativeRuntimeLatch(ordinary, config);
    assert.equal(regular.read().mode, "ordinary");
    assert.throws(() => regular.selectReviewBeforeImport());
    const review = createNativeRuntimeLatch(ordinary, config);
    const runtime = review.selectReviewBeforeImport();
    assert.equal(runtime.review.api, pin.origin);
    assert.equal(review.read().supabaseKey, key);
    const { createReviewSupabaseFetch } = await import(pathToFileURL(resolve(tmp, paths[5])).href);
    const now = Math.floor(Date.now()/1000);
    const claims = {iss:config.database+"/auth/v1", aud:"authenticated", role:"authenticated", is_anonymous:false,
      sub:"11111111-1111-1111-1111-111111111111", session_id:"22222222-2222-2222-2222-222222222222",
      iat:now-10, exp:now+600, aal:"aal1"};
    const token = "e30."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".signature";
    let calls = 0;
    const transport = createReviewSupabaseFetch(runtime, async url => { calls++; return {url, redirected:false}; });
    const headers = {apikey:key, Authorization:"Bearer "+token};
    const logout = config.database+"/auth/v1/logout";
    for (const scope of ["", "?scope=global", "?scope=others"])
      await assert.rejects(transport(logout+scope, {method:"POST",headers}));
    await transport(logout+"?scope=local", {method:"POST",headers});
    assert.equal(calls, 1);
    assert.match(overlay[paths[6]], /signOut\(nativeEnvironment\(\)\.review \? \{ scope: "local" \} : undefined\)/);
    const mismatch = createNativeRuntimeLatch(ordinary, {...config, api:"https://hoopcheck.online"});
    assert.throws(() => mismatch.selectReviewBeforeImport());
    assert.throws(() => mismatch.read());
  } finally { rmSync(tmp, {recursive:true, force:true}); }
});

test("entry selects before router import and fails closed on storage or pin errors", async () => {
  const source = readFileSync(resolve(root, "ops/app-review-native-gateway/entry.template.txt"), "utf8");
  async function run(url, stored, fail) {
    const events = [];
    const require = name => {
      if (name === "react-native-url-polyfill/auto") return {};
      if (name === "react-native") return {Platform:{OS:"ios"}, Linking:{getInitialURL:async()=>url}};
      if (name === "./review-bootstrap-policy.cjs") return policy;
      if (name === "expo-secure-store") return {
        getItemAsync:async()=>{ if(fail==="read") throw Error(); return stored; },
        setItemAsync:async()=>{ if(fail==="write") throw Error(); events.push("save"); }
      };
      if (name === "./src/lib/runtimeEnvironment") return {
        selectReviewBeforeImport:()=>{ if(fail==="pin") throw Error(); events.push("select"); }
      };
      if (name === "expo-router/entry") { events.push("router"); return {}; }
      if (name === "react") return {createElement:()=>null};
      if (name === "expo") return {registerRootComponent:()=>events.push("error")};
      throw Error("Unexpected import");
    };
    runInNewContext(source, {require, Promise});
    await new Promise(resolve => setImmediate(resolve));
    return events;
  }
  assert.deepEqual(await run(null, null), ["router"]);
  assert.deepEqual(await run("hoopcheck://app-review", null), ["select","save","router"]);
  assert.deepEqual(await run(null, policy.REVIEW_MODE_VALUE), ["select","router"]);
  for (const fail of ["read","write","pin"])
    assert.equal((await run("hoopcheck://app-review", null, fail)).includes("router"), false);
});
