import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

// lib/read-own-profile.ts binds the browser supabase singleton, so it is
// loaded transpiled with that module stubbed (the mfa-session.test.mjs
// pattern); the real lib/auth/mfa-core.ts is transpiled alongside it, never
// stubbed.
const require = createRequire(import.meta.url);
function loadTs(rel, stubs) {
  const source = readFileSync(new URL(rel, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: id => Object.hasOwn(stubs, id) ? stubs[id] : require(id), atob, Buffer, setTimeout, clearTimeout });
  return exports;
}
const mfaCore = loadTs('../../../lib/auth/mfa-core.ts', {});

const owner = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const sid = '55555555-5555-4555-8555-555555555555', otherSid = '66666666-6666-4666-8666-666666666666';
const jwt = (session_id, serial = 0) => 'header.' + Buffer.from(JSON.stringify({ session_id, serial })).toString('base64url') + '.fixture';

// The reader captures the session, runs the legacy projection with that
// token, then re-reads the session before returning the row. `next` is what
// that second read returns.
function loadReader(next, nextUser = owner) {
  const first = jwt(sid, 0);
  let reads = 0;
  const row = { id: owner, display_name: 'Fixture' };
  const chain = { eq: () => ({ setHeader: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }) };
  const supabase = {
    auth: { getSession: async () => {
      reads++;
      return reads === 1
        ? { data: { session: { user: { id: owner }, access_token: first } }, error: null }
        : { data: { session: { user: { id: nextUser }, access_token: next } }, error: null };
    } },
    from: () => ({ select: () => chain }),
    rpc: () => { throw new Error('RPC must not run when the legacy read succeeds'); },
  };
  return loadTs('../../../lib/read-own-profile.ts', { './supabase': { supabase }, './auth/mfa-core.ts': mfaCore });
}

test('legacy profile read tolerates same-session token rotation', async () => {
  const { readOwnProfile } = loadReader(jwt(sid, 1));
  const result = await readOwnProfile(owner, 'display_name');
  assert.equal(result.error, null);
  assert.equal(result.data.id, owner);
});

test('legacy profile read rejects replacement sessions and foreign accounts', async () => {
  for (const [next, nextUser] of [[jwt(otherSid, 1), owner], [jwt(sid, 1), other]]) {
    const { readOwnProfile } = loadReader(next, nextUser);
    const result = await readOwnProfile(owner, 'display_name');
    assert.equal(result.data, null);
    assert.match(result.error.message, /account changed/i);
  }
});
