// Review-only SDK 54 compatibility adapter. Applies only to the exact reviewed CLI.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const expoRequire = createRequire(require.resolve('expo/package.json'));
const cliPackage = expoRequire.resolve('@expo/cli/package.json');
const cliRequire = createRequire(cliPackage);
assert.equal(cliRequire('./package.json').version, '54.0.28', 'Re-review Expo CLI before changing the pinned version');
assert.equal(cliRequire('tar/package.json').version, '8.0.4', 'Unexpected tar version');
const path = join(dirname(cliPackage), 'build/src/utils/npm.js');
const original = readFileSync(path, 'utf8');
const start = 'async function extractNpmTarballAsync(stream, props) {';
const marker = '// HoopCheck reviewed tar 8 streaming compatibility';
const legacyReplacement = start + '\n' + [
  '    ' + marker,
  '    const { cwd, strip, name, fileList = [], filter } = props;',
  '    await require("./dir").ensureDirectoryAsync(cwd);',
  '    const hash = require("node:crypto").createHash(props.checksumAlgorithm ?? "md5");',
  '    async function* hashedInput() {',
  '        for await (const chunk of stream) {',
  '            hash.update(chunk);',
  '            yield chunk;',
  '        }',
  '    }',
  '    await require("tar").extract({',
  '        cwd, input: hashedInput(), filter,',
  '        onEntry: require("./createFileTransform").createEntryResolver(name),',
  '        strip: strip ?? 1,',
  '    }, fileList);',
  '    return hash.digest("hex");',
  '}',
].join('\n');
const replacement = start + '\n' + [
  '    ' + marker,
  '    const { cwd, strip, name, fileList = [], filter } = props;',
  '    await require("./dir").ensureDirectoryAsync(cwd);',
  '    const hash = require("node:crypto").createHash(props.checksumAlgorithm ?? "md5");',
  '    const fs = require("node:fs");',
  '    const { mkdtemp, rm } = require("node:fs/promises");',
  '    const { join } = require("node:path");',
  '    const { tmpdir } = require("node:os");',
  '    const { Transform } = require("node:stream");',
  '    const { pipeline } = require("node:stream/promises");',
  '    const temporary = await mkdtemp(join(tmpdir(), "hoopcheck-expo-tar8-"));',
  '    try {',
  '        const archive = join(temporary, "archive.tgz");',
  '        const digest = new Transform({ transform(chunk, encoding, callback) {',
  '            try { hash.update(chunk); callback(null, chunk); } catch (error) { callback(error); }',
  '        } });',
  '        // Hash every incoming byte before tar can stop at the archive terminator.',
  '        await pipeline(stream, digest, fs.createWriteStream(archive, { flags: "wx", mode: 0o600 }));',
  '        await require("tar").extract({',
  '            cwd, input: fs.createReadStream(archive), filter,',
  '            onEntry: require("./createFileTransform").createEntryResolver(name),',
  '            strip: strip ?? 1,',
  '        }, fileList);',
  '        return hash.digest("hex");',
  '    } finally {',
  '        await rm(temporary, { recursive: true, force: true });',
  '    }',
  '}',
].join('\n');
const first = original.indexOf(start);
assert.ok(first >= 0 && first === original.lastIndexOf(start), 'Unknown compiled Expo extraction function');
const end = original.indexOf('\n}', first);
assert.ok(end > first, 'Unknown function boundary');
const body = original.slice(first, end + 2);
if (body === replacement) {
  console.log('Expo tar 8 adapter already applied');
} else {
  assert.ok(body === legacyReplacement || !original.includes(marker), 'Unexpected partial adapter');
  assert.ok(body === legacyReplacement || (body.includes('transformStream') && body.includes('hash.update(chunk)') && body.includes('onentry:') && body.includes('fileList') && body.includes('strip: strip ?? 1') && /return hash\.digest\(['"]hex['"]\)/.test(body)), 'Unreviewed extraction implementation; refusing patch');
  // Restrict replacement to this reviewed function. The normal file fallback remains unchanged.
  writeFileSync(path, original.slice(0, first) + replacement + original.slice(end + 2));
  console.log('Applied Expo SDK 54 tar 8 streaming adapter');
}
