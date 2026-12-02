import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, access } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';

// Build a tiny independent ustar fixture: no registry, network, shell or tar
// package needed to generate the test input.
function entry(name, body) {
  const data = Buffer.from(body);
  const header = Buffer.alloc(512);
  const put = (value, offset, size) => header.write(value, offset, size, 'ascii');
  put(name, 0, 100);
  put('0000644\0', 100, 8);
  put('0000000\0', 108, 8);
  put('0000000\0', 116, 8);
  put(data.length.toString(8).padStart(11, '0') + '\0', 124, 12);
  put('00000000000\0', 136, 12);
  header.fill(32, 148, 156);
  put('0', 156, 1);
  put('ustar\0', 257, 6);
  put('00', 263, 2);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  put(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return Buffer.concat([header, data, Buffer.alloc((512 - data.length % 512) % 512)]);
}

test('installed Expo CLI preserves template project path transforms and gitignore', { timeout: 15000 }, async () => {
  const require = createRequire(import.meta.url);
  // Resolve from Expo itself, not from an unrelated hoisted CLI or tar.
  const expoRequire = createRequire(require.resolve('expo/package.json'));
  const cliRoot = dirname(expoRequire.resolve('@expo/cli/package.json'));
  const { extractNpmTarballAsync } = expoRequire(join(cliRoot, 'build/src/utils/npm.js'));
  assert.equal(typeof extractNpmTarballAsync, 'function');
  const archive = gzipSync(Buffer.concat([
    entry('package/HelloWorld/gitignore', 'HoopCheck fixture'),
    entry('package/ignored.txt', 'must not extract'),
    Buffer.alloc(1024),
  ]));
  const cwd = await mkdtemp(join(tmpdir(), 'hoopcheck-expo-extract-'));
  try {
    const checksum = await extractNpmTarballAsync(Readable.from([archive]), {
      name: 'HoopCheckFixture',
      cwd,
      strip: 1,
      checksumAlgorithm: 'sha256',
      filter: path => !path.endsWith('/ignored.txt') && path !== 'ignored.txt',
    });
    assert.equal(checksum, createHash('sha256').update(archive).digest('hex'));
    assert.equal(await readFile(join(cwd, 'HoopCheckFixture', '.gitignore'), 'utf8'), 'HoopCheck fixture');
    await assert.rejects(access(join(cwd, 'ignored.txt')), { code: 'ENOENT' });
    await assert.rejects(access(join(cwd, 'package')), { code: 'ENOENT' });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
