import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { PassThrough } from 'node:stream';
const require = createRequire(import.meta.url);
const expoRequire = createRequire(require.resolve('expo/package.json'));
const cliRequire = createRequire(expoRequire.resolve('@expo/cli/package.json'));
test('Expo CLI resolves held tar 7.x and supports its streaming and file extraction contracts', async () => {
  const tar = cliRequire('tar');
  assert.equal(cliRequire('tar/package.json').version, '7.5.21');
  const root = await mkdtemp(join(tmpdir(), 'hoopcheck-tar-'));
  try {
    const source = join(root, 'source'), streaming = join(root, 'streaming'), file = join(root, 'file');
    await Promise.all([source, streaming, file].map(path => mkdir(path)));
    await mkdir(join(source, 'package'));
    await writeFile(join(source, 'package', 'fixture.txt'), 'HoopCheck synthetic extraction fixture');
    const archive = join(root, 'fixture.tgz');
    await tar.create({ cwd: source, gzip: true, file: archive }, ['package']);
    // Equivalent to Expo SDK 54 utils/npm.ts streaming extraction.
    await pipeline(createReadStream(archive), new PassThrough(), tar.extract({ cwd: streaming, strip: 1 }, []));
    // Equivalent to Expo SDK 54 utils/tar.ts file fallback.
    await tar.extract({ cwd: file, file: archive, strip: 1 });
    for (const dir of [streaming, file]) {
      assert.equal(await readFile(join(dir, 'fixture.txt'), 'utf8'), 'HoopCheck synthetic extraction fixture');
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
