// Bridge only the reviewed SDK 54 legacy callers to security-patched glob.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const globPackage = require.resolve('glob/package.json');
assert.equal(require(globPackage).version, '15.0.5', 'Re-review glob compatibility before changing version');
const globRequire = createRequire(globPackage);
assert.equal(globRequire('path-scurry/package.json').version, '4.1.8', 'Re-review path-scurry compatibility before changing version');
assert.equal(globRequire('minimatch/package.json').version, '11.0.25', 'Re-review minimatch compatibility before changing version');
const expected = [['react-native','0.81.5'],['@react-native/codegen','0.81.5'],['rimraf','3.0.2'],['test-exclude','6.0.0']];
for (const [name, version] of expected) {
  const file = require.resolve(name + '/package.json');
  assert.equal(require(file).version, version, 'Unreviewed legacy glob caller: ' + name);
  const caller = createRequire(file);
  assert.equal(caller.resolve('glob/package.json'), globPackage, 'Unexpected glob copy: ' + name);
}
function patch(file, before, after) {
  const source = readFileSync(file, 'utf8');
  if (source.includes(after)) { assert.equal(source.split(after).length, 2); return; }
  assert.equal(source.split(before).length, 2, 'Unreviewed legacy glob call: ' + file);
  writeFileSync(file, source.replace(before, after));
}
// React Native/codegen use glob.sync, which remains an exported alias.
// rimraf 3 uses the callback overload and expects brace-only patterns to count as magic.
patch(require.resolve('rimraf'), 'glob = require("glob")', [
  'const modernGlob = require("glob")',
  '  glob = Object.assign((pattern, options, cb) => {',
  '    modernGlob.glob(pattern, options).then(matches => cb(null, matches), cb)',
  '  }, { sync: modernGlob.globSync, hasMagic: pattern => modernGlob.hasMagic(pattern, { magicalBraces: true }) })'
].join('\n'));
// test-exclude 6 promisifies the legacy callback API; use the existing Promise API.
patch(require.resolve('test-exclude'), "const glob = promisify(require('glob'));", "const glob = require('glob').glob;");
// Verify actual installed consumers on every install, not merely the manifest.
// The temporary fixture exercises the security advisory, sync and async
// discovery, and legacy callback removal without touching repository files.
const { glob, globSync, sync } = require('glob');
assert.equal(sync, globSync, 'React Native/codegen require glob.sync compatibility');
const rimraf = require('rimraf');
const TestExclude = require('test-exclude');
const temporary = mkdtempSync(join(tmpdir(), 'hoopcheck-glob15-'));
try {
  const cwd = join(temporary, 'root{7,8}');
  mkdirSync(cwd);
  for (const name of ['keep.js','skip.js']) writeFileSync(join(cwd,name), '');
  // An absolute ignore starts at the explicit root. A raw
  // caller-supplied pattern containing {7,8} is intentionally expanded;
  // the advisory concerns the library's interpolation of a literal root.
  const opts = { cwd, root:cwd, nodir:true };
  assert.deepEqual(globSync('*.js', opts).sort(), ['keep.js','skip.js'], 'Fixture control must discover both files');
  const ignored = { ...opts, ignore:['/skip.js'] };
  assert.deepEqual(globSync('*.js', ignored).sort(), ['keep.js'], 'Absolute ignore must preserve literal braces in root (sync)');
  assert.deepEqual((await glob('*.js', ignored)).sort(), ['keep.js'], 'Absolute ignore must preserve literal braces in root (async)');
  assert.deepEqual(globSync('*.js', { ...ignored, windowsPathsNoEscape:true }).sort(), ['keep.js'], 'Bundled absolute ignore must preserve braces in Windows-escape mode');
  // POSIX backslashes in path names are literal, not directory separators.
  if (process.platform !== 'win32') {
    const literalRoot = join(temporary, 'literal\\root');
    mkdirSync(literalRoot);
    for (const name of ['keep.js','skip.js']) writeFileSync(join(literalRoot,name), '');
    const literal = { cwd:literalRoot, root:literalRoot, nodir:true, ignore:['/skip.js'] };
    assert.deepEqual(globSync('*.js', literal).sort(), ['keep.js'], 'Absolute ignore must preserve literal POSIX root separators');
    assert.deepEqual((await glob('*.js', literal)).sort(), ['keep.js']);
  }
  // A matched directory with a literal metacharacter name must not leak
  // its descendants or suppress an unrelated sibling.
  const pruning = join(temporary, 'pruning');
  const names = ['board[1]', 'board1', 'plain', 'team{a,b}', 'teama'];
  for (const name of names) {
    mkdirSync(join(pruning,name), { recursive:true });
    writeFileSync(join(pruning,name,'child.js'), '');
  }
  const prune = { cwd:pruning, includeChildMatches:false };
  assert.deepEqual(globSync('**/*', prune).sort(), names.slice().sort(), 'Prune literal matches without hiding siblings (sync)');
  assert.deepEqual((await glob('**/*', prune)).sort(), names.slice().sort(), 'Prune literal matches without hiding siblings (async)');
  const exclude = new TestExclude({cwd, include:['**/*.js'], exclude:['**/skip.js'], extension:['.js'], excludeNodeModules:true});
  assert.deepEqual(exclude.globSync().sort(), ['keep.js']);
  assert.deepEqual((await exclude.glob()).sort(), ['keep.js']);
  for (const name of ['remove-a.tmp','remove-b.tmp','keep.tmp']) writeFileSync(join(temporary,name), '');
  await new Promise((done,reject) => rimraf(join(temporary,'remove-a*.tmp'), {}, error => error ? reject(error) : done()));
  rimraf.sync(join(temporary,'remove-b*.tmp'));
  assert.ok(!existsSync(join(temporary,'remove-a.tmp')) && !existsSync(join(temporary,'remove-b.tmp')) && existsSync(join(temporary,'keep.tmp')), 'Legacy removal glob compatibility failed');
} finally {
  rmSync(temporary,{ recursive:true, force:true });
}
console.log('PASS patched glob 15 security regressions and SDK 54 legacy caller compatibility');
