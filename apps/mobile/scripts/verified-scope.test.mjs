import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

// lib/verified-scope.ts binds the browser supabase singleton, so it is loaded
// transpiled with that module stubbed (the mfa-session.test.mjs pattern); the
// real lib/auth/mfa-core.ts is transpiled alongside it, never stubbed.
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

// verified() reads the session, confirms it with getUser, then re-reads the
// session in assertCurrentScope. `next` is what that second read returns.
function loadScope(next, nextUser = owner) {
  const first = jwt(sid, 0);
  let reads = 0;
  const supabase = { auth: {
    getSession: async () => {
      reads++;
      return reads === 1
        ? { data: { session: { user: { id: owner }, access_token: first } }, error: null }
        : { data: { session: { user: { id: nextUser }, access_token: next } }, error: null };
    },
    getUser: async () => ({ data: { user: { id: owner } }, error: null }),
  } };
  return { ...loadTs('../../../lib/verified-scope.ts', { './supabase': { supabase }, './auth/mfa-core.ts': mfaCore }), first };
}

test('verified scope survives same-session token rotation', async () => {
  const { verified, first } = loadScope(jwt(sid, 1));
  const scope = await verified();
  assert.equal(scope.owner, owner);
  assert.equal(scope.bearer, 'Bearer ' + first);
});

test('verified scope rejects replacement sessions and foreign accounts', async () => {
  await assert.rejects(loadScope(jwt(otherSid, 1)).verified(), /Account verification failed/);
  await assert.rejects(loadScope(jwt(sid, 1), other).verified(), /Account verification failed/);
});
