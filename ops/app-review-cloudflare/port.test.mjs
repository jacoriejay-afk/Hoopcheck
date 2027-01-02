import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import { cloudflareContext, cloudflareAdmission, materializeCloudflare, validWorkerIdentity } from "./materialize.mjs";
import { planCloudflareNativeOverlay } from "./native-overlay.mjs";
import { verifyCloudflareManifest } from "./native-contract.mjs";
import { approvedWorker } from "./approved-worker.mjs";
import { gatewayContractSha256, gatewayRoutePaths } from "../app-review-public-gateway/contract.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = path => readFileSync(resolve(root,path),"utf8");
const hash = value => createHash("sha256").update(value).digest("hex");
const identity = {accountId:"a".repeat(32),subdomain:"hoopcheck-test"};
const version = "12345678-1234-1234-1234-123456789abc";
const origin = "https://12345678-hoopcheck-review-gateway.hoopcheck-test.workers.dev";
const moduleFromTs = async source => import("data:text/javascript;base64," +
  Buffer.from(stripTypeScriptTypes(source)).toString("base64"));
const git = (...args) => execFileSync("git",["-C",root,...args],{encoding:"utf8"});

test("version identity is explicit, canonical and fails closed without a pin", async () => {
  const source = read("ops/app-review-cloudflare/runtime.template.ts");
  const unpinned = await moduleFromTs(source);
  assert.throws(()=>unpinned.withCloudflareReviewRuntime(new Request(origin),{id:version},async()=>true));
  assert.equal(validWorkerIdentity(identity),true);
  for (const bad of [null,{}, {...identity,subdomain:"evil.example"}, {...identity,accountId:"bad"}])
    assert.equal(validWorkerIdentity(bad),false);
  assert.equal(unpinned.cloudflareVersionOrigin(identity,{id:version}),origin);
  for (const metadata of [null,{}, {id:"12345678"}, {id:version.toUpperCase()}])
    assert.throws(()=>unpinned.cloudflareVersionOrigin(identity,metadata));
  const pinned = await moduleFromTs(source.replace("/* APPROVED_WORKER_IDENTITY */ null",JSON.stringify(identity)));
  assert.equal(await pinned.withCloudflareReviewRuntime(new Request(origin),{id:version},
    async()=>pinned.currentCloudflareReviewOrigin()),origin);
  assert.throws(()=>pinned.currentCloudflareReviewOrigin());
  for (const url of [origin+"?x=1","https://hoopcheck-review-gateway.hoopcheck-test.workers.dev",
    origin.replace("12345678","87654321"),origin.replace("hoopcheck-test","other")])
    assert.throws(()=>pinned.withCloudflareReviewRuntime(new Request(url),{id:version},async()=>true));
  await Promise.all([version,"87654321-1234-1234-1234-123456789abc"].map(async id=>{
    const url = pinned.cloudflareVersionOrigin(identity,{id});
    await pinned.withCloudflareReviewRuntime(new Request(url),{id},async()=>{
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(pinned.currentCloudflareReviewOrigin(),url);
    });
  }));
});

test("portable context accepts only version-shaped Worker origins", async () => {
  const context = cloudflareContext(read("lib/auth/apple-review-context.ts"));
  const mod = await moduleFromTs(context);
  assert.equal(mod.requireImmutableReviewOrigin(origin),origin);
  for (const bad of ["https://hoopcheck-review-gateway.hoopcheck-test.workers.dev",
    "https://hoopcheck-review-gateway-abc123-hoopcheck.vercel.app",origin+"/",
    origin.replace(".workers.dev",".workers.dev.evil.test")])
    assert.throws(()=>mod.requireImmutableReviewOrigin(bad));
  const admission = cloudflareAdmission(read("lib/server/apple/review-admission.ts"));
  assert.match(admission,/currentCloudflareReviewOrigin\(\)/);
  assert.doesNotMatch(admission,/env\.VERCEL_ENV!=="preview"/);
  assert.throws(()=>cloudflareContext("changed"));
  assert.throws(()=>cloudflareAdmission("changed"));
});

test("native overlay requires an exact reviewed Worker manifest and version", async () => {
  const inputSource = read("ops/app-review-cloudflare/native-overlay.mjs").split("const database =")[0];
  const paths = [...inputSource.matchAll(/['"]([^'"\n]+)['"]:\s*"[a-f0-9]{40}"/g)].map(m=>m[1]);
  const files = Object.fromEntries(paths.map(path=>[path,git("show","HEAD:"+path)]));
  assert.ok(paths.length >= 16);
  const manifest = JSON.stringify({kind:"isolated-cloudflare-review-source",workerIdentity:identity,
    sourceRevision:"b".repeat(40),gatewayContractSha256,deploymentAuthorized:false,routes:gatewayRoutePaths,
    files:Object.fromEntries([...gatewayRoutePaths,"cloudflare-review-worker.ts",
      "lib/server/apple/cloudflare-review-runtime.ts","wrangler.jsonc"].map(p=>[p,"c".repeat(64)]))});
  const pin = {version:1,projectId:identity.accountId,origin,deploymentId:version,sourceRevision:"b".repeat(40),
    sourceManifestSha256:hash(manifest),securityReviewSha256:"d".repeat(64),hostingCoverageSha256:"e".repeat(64),
    publishableKeySha256:hash("sb_publishable_ePBBG6CRJAQmC0CQkYqUCQ_4KpbXSDz")};
  assert.throws(()=>planCloudflareNativeOverlay(files));
  const overlay = planCloudflareNativeOverlay(files,pin,manifest);
  assert.match(overlay["lib/auth/apple-review-context.ts"],/workers\\\.dev/);
  assert.match(overlay["apps/mobile/src/lib/runtimeEnvironmentCore.ts"],/12345678-1234-1234-1234-123456789abc/);
  const tmp = mkdtempSync(resolve(tmpdir(),"hc-cf-native-"));
  try {
    for (const path of ["lib/auth/apple-review-context.ts","apps/mobile/src/lib/runtimeEnvironmentCore.ts"]) {
      const out = resolve(tmp,path);
      mkdirSync(dirname(out),{recursive:true});
      writeFileSync(out,overlay[path]);
    }
    const {createNativeRuntimeLatch} = await import(pathToFileURL(resolve(tmp,"apps/mobile/src/lib/runtimeEnvironmentCore.ts")).href);
    const config = {database:"https://oibsppyngtbfaitlxlvl.supabase.co",api:origin,approvedApi:origin,
      publishableKey:"sb_publishable_ePBBG6CRJAQmC0CQkYqUCQ_4KpbXSDz",
      approvedPublishableKey:"sb_publishable_ePBBG6CRJAQmC0CQkYqUCQ_4KpbXSDz"};
    const latch = createNativeRuntimeLatch({supabaseUrl:"https://ordinary.example",supabaseKey:"ordinary"},config);
    assert.equal(latch.selectReviewBeforeImport().review.api,origin);
    const mismatch = createNativeRuntimeLatch({}, {...config,api:"https://hoopcheck.online"});
    assert.throws(()=>mismatch.selectReviewBeforeImport());
  } finally { rmSync(tmp,{recursive:true,force:true}); }
  assert.throws(()=>planCloudflareNativeOverlay(files,pin,manifest+" "));
  for (const change of [{deploymentId:"87654321-1234-1234-1234-123456789abc"},
    {projectId:"f".repeat(32)}, {hostingCoverageSha256:"0".repeat(64)}])
    assert.throws(()=>planCloudflareNativeOverlay(files,{...pin,...change},manifest));
  const reduced = JSON.stringify({...JSON.parse(manifest),routes:gatewayRoutePaths.slice(0,2)});
  assert.throws(()=>verifyCloudflareManifest(reduced,{...pin,sourceManifestSha256:hash(reduced)}));
});

test("source artifact preserves eight routes and has no deploy authorization", () => {
  const revision = git("rev-parse","HEAD").trim();
  const tmp = mkdtempSync(resolve(tmpdir(),"hc-cf-source-"));
  try {
    const out = resolve(tmp,"source");
    const m = materializeCloudflare(root,out,revision);
  assert.deepEqual(m.workerIdentity,approvedWorker);
  assert.equal(validWorkerIdentity(m.workerIdentity),true);
    assert.equal(m.deploymentAuthorized,false);
    assert.deepEqual(m.routes,gatewayRoutePaths);
    for (const [path,digest] of Object.entries(m.files))
      assert.equal(hash(readFileSync(resolve(out,path))),digest,path);
    const worker = readFileSync(resolve(out,"cloudflare-review-worker.ts"),"utf8");
    const config = JSON.parse(readFileSync(resolve(out,"wrangler.jsonc"),"utf8"));
    assert.equal(config.main,"cloudflare-review-worker.ts");
    assert.deepEqual([...worker.matchAll(/\["(\/[^"]+)", \{ method: "(GET|POST)"/g)].map(m=>[m[1],m[2]]).sort(),
      gatewayRoutePaths.map(p=>["/"+p.slice(4,-9), /(?:cohort|home-feed|intent|sync)\/route\.ts$/.test(p)?"POST":"GET"]).sort());
    assert.equal(existsSync(resolve(out,"proxy.ts")),false);
    assert.throws(()=>materializeCloudflare(root,out,revision));
  } finally { rmSync(tmp,{recursive:true,force:true}); }
});

test("Worker dispatch rejects aliases, extra routes, credentials and wrong methods", async () => {
  const runtimeSource = read("ops/app-review-cloudflare/runtime.template.ts")
    .replace("/* APPROVED_WORKER_IDENTITY */ null",JSON.stringify(identity));
  const runtime = await moduleFromTs(runtimeSource);
  const calls = [];
  const fixture = {
    withCloudflareReviewRuntime:runtime.withCloudflareReviewRuntime,
    reviewAdmission:()=>({}), reviewCohortFor:()=>true, requireReviewDatabaseKey:()=>true,
    reviewDeploymentGateway:request=>request.headers.has("authorization")?"review":"deny",
    handler:async()=>{calls.push(true);return new Response("ok");}
  };
  globalThis.__cfPortFixture = fixture;
  try {
    let source = read("ops/app-review-cloudflare/worker.template.ts").replace(/^import .+;$/gm, line=>{
      if (line.includes("cloudflare-review-runtime")) return 'const {withCloudflareReviewRuntime}=globalThis.__cfPortFixture;';
      if (line.includes("review-admission")) return 'const {reviewAdmission,reviewCohortFor,reviewDeploymentGateway,requireReviewDatabaseKey}=globalThis.__cfPortFixture;';
      const name = line.match(/(?:GET|POST) as (\w+)/)?.[1];
      if (!name) throw Error("Unexpected import");
      return "const " + name + "=globalThis.__cfPortFixture.handler;";
    });
    const worker = (await moduleFromTs(source)).default;
    const env = {CF_VERSION_METADATA:{id:version}};
    const call = (path,method,headers={}) => worker.fetch(new Request(origin+path,{method,headers}),env);
    for (const [path,method] of [["/api/mobile/review/cohort","POST"],["/api/mobile/review/home-feed","POST"],
      ["/api/mobile/bootstrap","GET"],["/api/membership","GET"],["/api/mobile/purchases/config","GET"],
      ["/api/mobile/purchases/intent","POST"],["/api/mobile/purchases/sync","POST"]]) {
      assert.equal((await call(path,method)).status,403);
      assert.equal((await call(path,method,{authorization:"Bearer test"})).status,200);
    }
    assert.equal((await call("/auth/native-captcha","GET")).status,403);
    assert.equal((await call("/api/membership","POST",{authorization:"Bearer test"})).status,403);
    assert.equal((await call("/api/membership","GET",{authorization:"Bearer test",cookie:"session=x"})).status,403);
    assert.equal((await call("/api/other","GET",{authorization:"Bearer test"})).status,403);
    assert.equal(calls.length,7);
  } finally { delete globalThis.__cfPortFixture; }
});
