import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { materialize as materializeProtected } from '../apple-review-api-only/materialize.mjs';
import { gatewayName, gatewayContractSha256, gatewayRoutePaths } from './contract.mjs';

// Source preparation only. The caller must independently establish the new
// project's identity before supplying its ID. This never creates a project,
// changes protection, provisions secrets, or deploys anything.
export const projectName = gatewayName;
const excludedProjects = new Set([
  'prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz', // existing protected reviewer project
  'prj_E9zgRLvBt6FcxgwNZ0q9USmrup7s', // production
  'prj_TalEGlZgWszUAeot43ivOICtkbAZ', // Stripe sandbox
]);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const replaceOnce = (source, before, after) => {
  const pieces = source.split(before);
  if (pieces.length !== 2) throw Error('Unexpected protected source shape.');
  return pieces[0] + after + pieces[1];
};

export function gatewaySources(projectId) {
  if (typeof projectId !== 'string' || !/^prj_[A-Za-z0-9]{20,40}$/.test(projectId) || excludedProjects.has(projectId))
    throw Error('A distinct, independently verified gateway project ID is required.');
  return function transform(path, source) {
    if (path === 'lib/auth/apple-review-context.ts') {
      source = replaceOnce(source,
        String.raw`/^https:\/\/hoopcheck-app-review-isolated-[a-z0-9]+-hoopcheck\.vercel\.app$/`,
        String.raw`/^https:\/\/hoopcheck-review-gateway-[a-z0-9]+-hoopcheck\.vercel\.app$/`);
      return replaceOnce(source, 'https://hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app',
        'https://hoopcheck-review-gateway-preview-hoopcheck.vercel.app');
    }
    if (path === 'lib/server/apple/review-admission.ts') {
      return replaceOnce(source, '"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz"', JSON.stringify(projectId));
    }
    if (path === 'lib/server/apple/review-only-proxy.ts') {
      // The public gateway has no unauthenticated runtime attestation endpoint.
      const start = source.indexOf('// One bodyless readiness challenge');
      const end = source.indexOf('// Only the dedicated deployment wrapper');
      if (start < 0 || end <= start) throw Error('Unexpected attestation source.');
      source = source.slice(0, start) + source.slice(end);
      source = replaceOnce(source, 'import { createHash } from "node:crypto";\n', '');
      source = replaceOnce(source,
        'import { immutableReviewRuntimeOrigin, reviewAdmission,',
        'import { reviewAdmission,');
      source = replaceOnce(source,
        '  if (request.method === "HEAD" && path === reviewHomeFeedPath) return runtimeAttestation(request, env);\n', '');
      source = replaceOnce(source, ', reviewHomeFeedPath }', ' }');
      return source;
    }
    return source;
  };
}

export function materializeGateway(sourceDir, outputDir, revision, projectId) {
  const source = resolve(sourceDir), output = resolve(outputDir);
  const outside = (a, b) => {
    const rel = relative(a, b);
    return rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel);
  };
  // Reject symlinked parents and ancestor destinations before creating staging
  // files. A lexical path outside the checkout can otherwise resolve inside it.
  if (realpathSync(source) !== source || realpathSync(dirname(output)) !== dirname(output) ||
      !outside(source, output) || !outside(output, source) || existsSync(output))
    throw Error('A new output directory outside the source is required.');
  if (typeof revision !== 'string' || !/^[a-f0-9]{40}$/.test(revision))
    throw Error('An exact source revision is required.');
  const git = (...args) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  const generator = 'ops/app-review-public-gateway/materialize.mjs';
  if (git('rev-parse', '--show-toplevel').trim() !== source ||
      git('rev-parse', 'HEAD').trim() !== revision ||
      git('show', revision + ':' + generator) !== readFileSync(fileURLToPath(import.meta.url), 'utf8'))
    throw Error('Gateway materializer must match the exact source revision.');
  if (git('rev-parse', revision + ':ops/app-review-public-gateway/contract.mjs').trim() !==
      createHash('sha1').update('blob ' + readFileSync(new URL('./contract.mjs', import.meta.url)).length + '\0')
        .update(readFileSync(new URL('./contract.mjs', import.meta.url))).digest('hex'))
    throw Error('Gateway contract must match the exact source revision.');
  const transform = gatewaySources(projectId);
  const staging = mkdtempSync(resolve(dirname(output), '.review-gateway-'));
  try {
    const artifact = resolve(staging, 'source');
    const base = materializeProtected(source, artifact, revision);
    if ([...base.routes].sort().join('\n') !== gatewayRoutePaths.join('\n'))
      throw Error('Gateway route contract mismatch.');
    const files = { ...base.files };
    for (const path of ['lib/auth/apple-review-context.ts', 'lib/server/apple/review-admission.ts', 'lib/server/apple/review-only-proxy.ts']) {
      const target = resolve(artifact, path);
      if (!lstatSync(target).isFile()) throw Error('Unexpected generated file.');
      const updated = transform(path, readFileSync(target, 'utf8'));
      writeFileSync(target, updated);
      files[path] = hash(updated);
    }
    const manifest = {
      kind: 'isolated-app-authenticated-review-gateway-source', sourceRevision: revision,
      projectName, projectId, deploymentAuthorized: false, gatewayContractSha256,
      baseMaterializerGitBlob: base.materializerGitBlob, routes: base.routes, files,
    };
    const oldManifest = resolve(artifact, 'review-api-only-source-manifest.json');
    rmSync(oldManifest);
    writeFileSync(resolve(artifact, 'review-public-gateway-source-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    if (existsSync(output)) throw Error('Output already exists.');
    renameSync(artifact, output);
    return manifest;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 6) throw Error('Usage: node materialize.mjs <source> <new-output> <exact-revision> <new-project-id>');
  const m = materializeGateway(...process.argv.slice(2));
  console.log(JSON.stringify({ kind: m.kind, sourceRevision: m.sourceRevision, routeCount: m.routes.length, deploymentAuthorized: false }));
}
