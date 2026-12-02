// Review-only deterministic Expo SDK 54 tar 8 compatibility adapter.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const hash = value => createHash('sha256').update(value).digest('hex');
const require = createRequire(import.meta.url);
const expoRequire = createRequire(require.resolve('expo/package.json'));
const cli = expoRequire.resolve('@expo/cli/package.json');
const cliRequire = createRequire(cli);
const expectedOriginal = '2d2e70e60b45b7a6f5e5ca8b950a7daa40ca2004632bedf77f1f78323d84ebc7';
const expectedAdapted = '4444d132afed46a07940d945c3a540e2f1e1c5549aa1e72ca3bd121e0d8afccf';
if (Number(process.versions.node.split('.')[0]) < 22 ||
    cliRequire(cli).version !== '54.0.28' ||
    cliRequire('tar/package.json').version !== '8.0.4') {
  throw Error('Unexpected Node/Expo/tar version; adapter requires review');
}
const target = join(dirname(cli), 'build/src/utils/npm.js');
const original = readFileSync(target, 'utf8');
const digest = hash(original);
if (digest === expectedAdapted) {
  console.log('PASS exact reviewed Expo tar adapter already installed');
} else {
  if (digest !== expectedOriginal) throw Error('Unreviewed Expo extraction source; no modification made');
  const start = /await\s+pipeline\(\s*stream\s*,\s*transformStream\s*,\s*/g;
  const entry = /\bonentry\s*:/g;
  if ([...original.matchAll(start)].length !== 1 || [...original.matchAll(entry)].length !== 1) {
    throw Error('Unexpected extraction structure; no modification made');
  }
  const adapted = original.replace(start, 'await pipeline(stream, transformStream, async (input) => ').replace(entry, 'input, onEntry:');
  if (hash(adapted) !== expectedAdapted) throw Error('Adapter output differs from reviewed hash; no modification made');
  writeFileSync(target, adapted);
  if (hash(readFileSync(target)) !== expectedAdapted) throw Error('Adapter readback failed');
  console.log('PASS exact reviewed Expo tar adapter installed');
}
