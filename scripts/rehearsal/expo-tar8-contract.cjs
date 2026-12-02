// Review-only experiment. Never loaded by app code or normal Expo startup.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { createRequire } = Module;
const { join, dirname, resolve } = require('node:path');
const { mkdtemp, mkdir, writeFile, readFile, rm, access } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { Readable, PassThrough, Writable } = require('node:stream');
const { createHash } = require('node:crypto');

async function main() {
  const mobileRequire = createRequire(resolve('apps/mobile/package.json'));
  const expoRequire = createRequire(mobileRequire.resolve('expo/package.json'));
  const cliPackage = expoRequire.resolve('@expo/cli/package.json');
  const cliRequire = createRequire(cliPackage);
  const cli = cliRequire('./package.json');
  assert.equal(cli.version, '54.0.28');
  assert.equal(cliRequire('tar/package.json').version, '8.0.4');
  const tar = cliRequire('tar');
  const consumer = join(dirname(cliPackage), 'build/src/utils/npm.js');
  let adapted = 0;
  // Scoped compatibility probe, not a release-time dependency patch.
  // Await extraction before reporting Node pipeline completion, propagate failures.
  function bridgeExtract(options, files) {
    assert.ok(options && !options.file && !options.input);
    assert.ok(!options.sync && !options.preservePaths);
    adapted++;
    const input = new PassThrough({ highWaterMark: 64 * 1024 });
    const reader = Readable.toWeb(input, {
      strategy: { highWaterMark: 64 * 1024, size: chunk => chunk.byteLength },
    });
    let sink;
    const completion = Promise.resolve().then(() =>
      tar.extract({ ...options, input: reader, preservePaths: false }, files));
    sink = new Writable({
      write(chunk, encoding, callback) { input.write(chunk, encoding, callback); },
      final(callback) { input.end(); completion.then(() => callback(), callback); },
      destroy(error, callback) { input.destroy(); callback(error); },
    });
    completion.catch(error => sink.destroy(error));
    return sink;
  }
  const load = Module._load;
  const root = await mkdtemp(join(tmpdir(), 'hoopcheck-tar8-contract-'));
  try {
    // Expo's transpiled require('tar') is lazy: keep the narrowly scoped hook
    // until the real consumer has completed extraction, not just import.
    Module._load = function(request, parent, isMain) {
      if (request === 'tar' && parent?.filename === consumer) {
        return { ...tar, extract: bridgeExtract };
      }
      return load.call(this, request, parent, isMain);
    };
    const npm = cliRequire(consumer);
    assert.equal(typeof npm.extractLocalNpmTarballAsync, 'function');
    const source = join(root, 'source'), target = join(root, 'target'), fallback = join(root, 'fallback');
    await Promise.all([source, target, fallback].map(path => mkdir(path)));
    await mkdir(join(source, 'package', 'HelloWorld'), { recursive: true });
    await writeFile(join(source, 'package', 'HelloWorld', 'gitignore'), 'fixture ignore');
    await writeFile(join(source, 'package', 'keep.txt'), 'fixture keep');
    await writeFile(join(source, 'package', 'excluded.txt'), 'fixture excluded');
    const archive = join(root, 'fixture.tgz');
    await tar.create({ cwd: source, file: archive, gzip: true }, ['package']);
    const expectedHash = createHash('sha256').update(await readFile(archive)).digest('hex');
    const actualHash = await npm.extractLocalNpmTarballAsync(archive, {
      name: 'HoopCheckFixture', cwd: target, strip: 1,
      checksumAlgorithm: 'sha256', filter: path => !path.endsWith('excluded.txt'),
    });
    assert.equal(adapted, 1, 'actual Expo CLI must use scoped bridge');
    assert.equal(actualHash, expectedHash, 'Expo checksum preserved');
    assert.equal(await readFile(join(target, 'HoopCheckFixture', '.gitignore'), 'utf8'), 'fixture ignore');
    assert.equal(await readFile(join(target, 'keep.txt'), 'utf8'), 'fixture keep');
    await assert.rejects(access(join(target, 'excluded.txt')), { code: 'ENOENT' });
    await tar.extract({ cwd: fallback, file: archive, strip: 1, preservePaths: false });
    assert.equal(await readFile(join(fallback, 'HelloWorld', 'gitignore'), 'utf8'), 'fixture ignore');
    console.log('PASS actual Expo CLI stream, checksum, strip, name rewrite, filter, and tar8 file extraction');
  } finally {
    Module._load = load;
    await rm(root, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
