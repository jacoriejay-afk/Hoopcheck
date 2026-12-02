import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
const require = createRequire(import.meta.url);
const expoRequire = createRequire(require.resolve('expo/package.json'));
const cliPackage = expoRequire.resolve('@expo/cli/package.json');
const cliRequire = createRequire(cliPackage);
test('Expo CLI uses pinned tar 8 and the installed adapter preserves actual template extraction', { timeout: 15000 }, async () => {
  assert.equal(cliRequire('tar/package.json').version, '8.0.4');
  assert.equal(cliRequire('./package.json').version, '54.0.28');
  const tar = cliRequire('tar');
  const { extractLocalNpmTarballAsync } = cliRequire(join(dirname(cliPackage), 'build/src/utils/npm.js'));
  const root = await mkdtemp(join(tmpdir(), 'hoopcheck-tar8-'));
  try {
    const source = join(root, 'source'), target = join(root, 'target'), fallback = join(root, 'fallback');
    await Promise.all([source, target, fallback].map(path => mkdir(path)));
    await mkdir(join(source, 'package', 'HelloWorld'), { recursive: true });
    await writeFile(join(source, 'package', 'HelloWorld', 'gitignore'), 'fixture ignore');
    await writeFile(join(source, 'package', 'keep.txt'), 'fixture keep');
    await writeFile(join(source, 'package', 'excluded.txt'), 'fixture excluded');
    const archive = join(root, 'fixture.tgz');
    await tar.create({ cwd: source, file: archive, gzip: true }, ['package']);
    const expected = createHash('sha256').update(await readFile(archive)).digest('hex');
    const hash = await extractLocalNpmTarballAsync(archive, {
      name: 'HoopCheckFixture', cwd: target, strip: 1, checksumAlgorithm: 'sha256',
      filter: path => !path.endsWith('excluded.txt'),
    });
    assert.equal(hash, expected);
    assert.equal(await readFile(join(target, 'HoopCheckFixture', '.gitignore'), 'utf8'), 'fixture ignore');
    assert.equal(await readFile(join(target, 'keep.txt'), 'utf8'), 'fixture keep');
    await assert.rejects(access(join(target, 'excluded.txt')), { code: 'ENOENT' });
    await tar.extract({ cwd: fallback, file: archive, strip: 1 });
    assert.equal(await readFile(join(fallback, 'HelloWorld', 'gitignore'), 'utf8'), 'fixture ignore');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Expo checksums the complete incoming archive and rejects a late source error', { timeout: 15000 }, async () => {
  const tar = cliRequire('tar');
  const { extractNpmTarballAsync } = cliRequire(join(dirname(cliPackage), 'build/src/utils/npm.js'));
  const root = await mkdtemp(join(tmpdir(), 'hoopcheck-tar8-integrity-'));
  try {
    const source = join(root, 'source'), target = join(root, 'target'), failed = join(root, 'failed');
    await Promise.all([source, target, failed].map(path => mkdir(path)));
    await writeFile(join(source, 'fixture.txt'), 'full stream');
    const archive = join(root, 'fixture.tar');
    await tar.create({ cwd: source, file: archive }, ['fixture.txt']);
    const bytes = await readFile(archive);
    const padding = Buffer.alloc(4096);
    async function* padded() { yield bytes; await new Promise(resolve => setImmediate(resolve)); yield padding; }
    const hash = await extractNpmTarballAsync(Readable.from(padded()), {
      name: '', cwd: target, strip: 0, checksumAlgorithm: 'sha256',
    });
    assert.equal(hash, createHash('sha256').update(bytes).update(padding).digest('hex'));
    assert.equal(await readFile(join(target, 'fixture.txt'), 'utf8'), 'full stream');
    async function* broken() { yield bytes; await new Promise(resolve => setImmediate(resolve)); throw Error('late fixture source failure'); }
    await assert.rejects(extractNpmTarballAsync(Readable.from(broken()), {
      name: '', cwd: failed, strip: 0, checksumAlgorithm: 'sha256',
    }), /late fixture source failure/);
    await assert.rejects(access(join(failed, 'fixture.txt')), { code: 'ENOENT' });
  } finally { await rm(root, { recursive: true, force: true }); }
});
