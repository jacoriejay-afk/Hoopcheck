import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function compile(path, imports = require) {
  const compiled = {exports:{}};
  const js = ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('require','exports','module',js)(imports,compiled.exports,compiled);
  return compiled.exports;
}
const mfaCore = compile('../lib/auth/mfa-core.ts', () => { throw Error('Unexpected import'); });
const { inspectEvidenceFile, MAX_EVIDENCE_BYTES } = compile('../lib/security/evidence-file.ts');
const signatures = [
  ['application/pdf', 'pdf', [37,80,68,70,45]],
  ['image/jpeg', 'jpg', [255,216,255]],
  ['image/png', 'png', [137,80,78,71,13,10,26,10]],
  ['image/webp', 'webp', [82,73,70,70,0,0,0,0,87,69,66,80]],
];
for (const [mime, extension, signature] of signatures) {
  test(`recognizes ${mime} with correct and absent declared MIME`, async () => {
    const bytes = new Uint8Array(16); bytes.set(signature);
    for (const type of [mime, '', 'application/octet-stream']) assert.deepEqual(await inspectEvidenceFile(new Blob([bytes], {type})), {mime,extension});
    assert.equal(await inspectEvidenceFile(new Blob([bytes], {type:'text/html'})), null);
  });
}
test('rejects an HTML payload falsely labeled PDF', async () => {
  assert.equal(await inspectEvidenceFile(new Blob(['<html>invalid</html>'], {type:'application/pdf'})), null);
});
test('rejects SVG falsely labeled PNG', async () => {
  assert.equal(await inspectEvidenceFile(new Blob(['<svg onload=""></svg>'], {type:'image/png'})), null);
});
test('rejects empty, truncated and oversized input', async () => {
  assert.equal(await inspectEvidenceFile(new Blob([])), null);
  assert.equal(await inspectEvidenceFile(new Blob(['%PDF-'])), null);
  assert.equal(await inspectEvidenceFile(new Blob(['%PDF-1.7',new Uint8Array(MAX_EVIDENCE_BYTES)])), null);
});

const { safeExternalEvidenceUrl, evidenceDownloadName, sameEvidenceSession } = compile('../lib/security/evidence-download.ts', name => {
  if (name.endsWith('mfa-core.ts')) return mfaCore;
  throw Error(name);
});
test('external proof links must use credential-free HTTPS', () => {
  assert.equal(safeExternalEvidenceUrl('https://example.com/proof'), 'https://example.com/proof');
  for (const url of [null, '/relative', 'http://example.com/proof', 'javascript:alert(1)', 'data:text/html,hi', 'https://trusted.example@other.example/proof', 'https://example.com/'+'x'.repeat(4096)]) assert.equal(safeExternalEvidenceUrl(url), null);
});
test('evidence download filenames never preserve arbitrary uploaded names or executable suffixes', () => {
  assert.equal(evidenceDownloadName('user/custom.jpeg'), 'hoopcheck-evidence.jpg');
  assert.equal(evidenceDownloadName('user/a.PDF'), 'hoopcheck-evidence.pdf');
  assert.equal(evidenceDownloadName('user/a.pdf.html'), 'hoopcheck-evidence.bin');
  assert.equal(evidenceDownloadName('user/unknown.svg'), 'hoopcheck-evidence.bin');
});

test('private evidence download rejects missing and replaced sessions even for the same user', () => {
  const original = {user:{id:'staff'},access_token:'original'};
  assert.equal(sameEvidenceSession(original,{...original}),true);
  for (const changed of [null,{user:{id:'staff'},access_token:'replacement'},{user:{id:'other'},access_token:'original'},{user:{id:'staff'},access_token:''}]) assert.equal(sameEvidenceSession(original,changed),false);
  assert.equal(sameEvidenceSession(null,null),false);
});
