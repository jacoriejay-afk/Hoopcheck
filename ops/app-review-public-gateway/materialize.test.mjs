import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { gatewaySources, materializeGateway } from './materialize.mjs';
import { gatewayContract, gatewayContractSha256, gatewayRoutePaths, verifyGatewayManifest } from './contract.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const project = 'prj_ExampleGateway1234567890'; // synthetic, never deployed
const read = path => readFileSync(resolve(root, path), 'utf8');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

test('only a distinct project ID can be pinned', () => {
  for (const id of [undefined, '', 'main', 'prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz', 'prj_E9zgRLvBt6FcxgwNZ0q9USmrup7s', 'prj_TalEGlZgWszUAeot43ivOICtkbAZ'])
    assert.throws(() => gatewaySources(id));
  assert.equal(typeof gatewaySources(project), 'function');
});

test('the derived origin gate rejects protected, production, alias and wrong-project deployments', async () => {
  const transform = gatewaySources(project);
  const context = transform('lib/auth/apple-review-context.ts', read('lib/auth/apple-review-context.ts'));
  const admission = transform('lib/server/apple/review-admission.ts', read('lib/server/apple/review-admission.ts'));
  const originFunction = context.slice(context.indexOf('export function requireImmutableReviewOrigin'), context.indexOf('export function createAppleReviewContext'));
  const runtimeFunction = admission.slice(admission.indexOf('export function immutableReviewRuntimeOrigin'), admission.indexOf('// Home/Feed is an explicitly'));
  const source = `const unavailable=()=>{throw Error('denied')}; const deny=unavailable; const REVIEW_IMMUTABLE_ORIGIN_MODE='vercel-generated-deployment-v1';\n${originFunction}\n${runtimeFunction}`;
  const js = stripTypeScriptTypes(source);
  const { immutableReviewRuntimeOrigin } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
  const env = { HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:'vercel-generated-deployment-v1', VERCEL_ENV:'preview', VERCEL_TARGET_ENV:'preview',
    VERCEL_PROJECT_ID:project, VERCEL_DEPLOYMENT_ID:'dpl_Example123456789012', VERCEL_URL:'hoopcheck-review-gateway-abc123def-hoopcheck.vercel.app' };
  assert.equal(immutableReviewRuntimeOrigin(env), 'https://' + env.VERCEL_URL);
  for (const change of [{VERCEL_ENV:'production'}, {VERCEL_TARGET_ENV:'production'}, {VERCEL_PROJECT_ID:'prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz'},
    {VERCEL_URL:'hoopcheck-app-review-isolated-ozsl7f9hw-hoopcheck.vercel.app'}, {VERCEL_URL:'hoopcheck-review-gateway-preview-hoopcheck.vercel.app'},
    {VERCEL_URL:'hoopcheck.online'}, {HOOPCHECK_APP_REVIEW_API_ORIGIN:'https://example.com'}])
    assert.throws(() => immutableReviewRuntimeOrigin({...env, ...change}));
  const proxy = transform('lib/server/apple/review-only-proxy.ts', read('lib/server/apple/review-only-proxy.ts'));
  assert.doesNotMatch(proxy, /runtimeAttestation|x-hoopcheck-review-runtime|request\.method === "HEAD"/);
  assert.match(proxy, /reviewDeploymentGateway\(request, path, env, now\) !== "review"/);
  assert.match(proxy, /STRIPE_SECRET_KEY/);
  assert.throws(() => transform('lib/auth/apple-review-context.ts', 'unexpected source'));
});

test('materialization pins the complete output and leaves the source unchanged', () => {
  const revision = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
  const tmp = mkdtempSync(resolve(tmpdir(), 'hc-review-gateway-test-'));
  try {
    const output = resolve(tmp, 'gateway');
    assert.throws(() => materializeGateway(root, output, 'a'.repeat(40), project));
    assert.equal(existsSync(output), false);
    const link = resolve(tmp, 'source-link');
    symlinkSync(root, link, 'dir');
    assert.throws(() => materializeGateway(root, resolve(link, 'unexpected-gateway-output'), revision, project));
    assert.equal(existsSync(resolve(root, 'unexpected-gateway-output')), false);
    const manifest = materializeGateway(root, output, revision, project);
    assert.equal(manifest.deploymentAuthorized, false);
    assert.equal(manifest.projectId, project);
    assert.equal(manifest.routes.length, 8);
    assert.deepEqual([...manifest.routes].sort(), gatewayRoutePaths);
    assert.equal(manifest.gatewayContractSha256, gatewayContractSha256);
    assert.equal(gatewayContract.requiresServiceRole, true);
    const raw = JSON.stringify(manifest);
    const pin = {projectId:project,sourceRevision:revision,sourceManifestSha256:hash(raw)};
    assert.equal(verifyGatewayManifest(raw,pin).projectId,project);
    const reduced = JSON.stringify({...manifest,routes:manifest.routes.filter(p=>p.includes('/review/'))});
    assert.throws(()=>verifyGatewayManifest(reduced,{...pin,sourceManifestSha256:hash(reduced)}));
    for (const [path, digest] of Object.entries(manifest.files))
      assert.equal(hash(readFileSync(resolve(output, path))), digest, path);
    assert.equal(existsSync(resolve(output, 'vercel.json')), false);
    assert.throws(() => materializeGateway(root, output, revision, project));
    assert.equal(execFileSync('git', ['-C', root, 'status', '--porcelain', '--untracked-files=no'], {encoding:'utf8'}).trim(), '');
  } finally { rmSync(tmp, {recursive:true, force:true}); }
});

test('a modified external generator cannot materialize a reviewed checkout', async () => {
  const tmp = mkdtempSync(resolve(tmpdir(), 'hc-review-generator-test-'));
  try {
    const original = read('ops/app-review-public-gateway/materialize.mjs');
    const dependency = pathToFileURL(resolve(root, 'ops/apple-review-api-only/materialize.mjs')).href;
    const copy = resolve(tmp, 'modified.mjs');
    writeFileSync(copy, original.replace('../apple-review-api-only/materialize.mjs', dependency)
      .replace('./contract.mjs',pathToFileURL(resolve(root,'ops/app-review-public-gateway/contract.mjs')).href)
      + '\n// unreviewed change\n');
    const { materializeGateway: modified } = await import(pathToFileURL(copy).href);
    const revision = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
    assert.throws(() => modified(root, resolve(tmp, 'gateway'), revision, project), /materializer must match/);
    assert.equal(existsSync(resolve(tmp, 'gateway')), false);
  } finally { rmSync(tmp, {recursive:true, force:true}); }
});
