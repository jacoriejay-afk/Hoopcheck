import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { readPlayerDirectory, playerDirectoryNameTerm } from '../src/native/playerDirectory.ts';
function fixture(request) {
  return createClient('https://sandbox.example', 'test-key', { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: request } });
}
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
test('name search uses the page RPC and maps directory-card fields only (CF-8 SM-01)', async () => {
  const requests = [];
  const { data, error } = await readPlayerDirectory(fixture(async (input, options) => {
    requests.push({ url: new URL(String(input)), body: JSON.parse(options.body) });
    return Response.json([{ id: uuid(1), display_name: 'John Smith', username: null, country: 'USA', current_country: 'Spain', current_team: 'Fixture BC', player_position: 'Guard', years_pro: 4, avatar_url: null, player_verified: true }]);
  }), 'John Smith');
  assert.equal(error, null);
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.pathname.endsWith('/rpc/search_public_players_page'));
  assert.deepEqual(requests[0].body, { p_query: 'John Smith', p_country: '', p_position: '', p_verified_only: false, p_limit: 31, p_offset: 0 });
  assert.equal(data[0].position, 'Guard');
  assert.equal(data[0].username, null);
  assert.equal(data[0].player_verified, true);
});
test('country and verified-only filters reach the name RPC (CF-8 SM-03/SM-04)', async () => {
  let body;
  await readPlayerDirectory(fixture(async (input, options) => { body = JSON.parse(options.body); return Response.json([]); }), 'Smith', 0, 30, { country: 'Greece', verifiedOnly: true });
  assert.deepEqual(body, { p_query: 'Smith', p_country: 'Greece', p_position: '', p_verified_only: true, p_limit: 31, p_offset: 0 });
});
test('@handle search keeps the username RPC, forwards country and honors verified-only', async () => {
  const bodies = [];
  const client = fixture(async (input, options) => {
    bodies.push(JSON.parse(options.body));
    return Response.json([
      { id: uuid(1), display_name: 'Unverified', username: 'hooper_23', country: 'Spain', current_country: null, current_team: null, position: 'Guard', years_pro: 1, free_agent: false, avatar_url: null, player_verified: false },
      { id: uuid(2), display_name: 'Verified', username: 'hooper_23', country: 'Spain', current_country: null, current_team: null, position: 'Guard', years_pro: 2, free_agent: true, avatar_url: null, player_verified: true },
    ]);
  });
  const all = await readPlayerDirectory(client, '@Hooper_23', 0, 30, { country: 'Spain' });
  assert.equal(bodies[0].p_username, 'hooper_23');
  assert.equal(bodies[0].p_country, 'Spain');
  assert.equal(all.data.length, 2);
  const verified = await readPlayerDirectory(client, '@Hooper_23', 0, 30, { verifiedOnly: true });
  assert.deepEqual(verified.data.map(card => card.id), [uuid(2)]);
});
test('invalid handles, short names and bad paging never query the database', async () => {
  let calls = 0;
  const client = fixture(async () => { calls++; return Response.json([]); });
  for (const input of ['@bad!', 'a', '']) assert.deepEqual((await readPlayerDirectory(client, input)).data, []);
  assert.deepEqual((await readPlayerDirectory(client, 'Smith', -1)).data, []);
  assert.deepEqual((await readPlayerDirectory(client, 'Smith', 0, 0)).data, []);
  assert.equal(calls, 0);
  assert.equal(playerDirectoryNameTerm('  John   Smith! '), 'John Smith');
});

test('aborted directory transport settles even when native fetch ignores cancellation; re-entry succeeds', async () => {
  const controller = new AbortController();
  let calls = 0, observed, release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const client = fixture(async (input, options) => {
    calls++;
    if (calls === 1) {
      observed = options.signal;
      entered();
      return new Promise(resolve => { release = resolve; });
    }
    return Response.json([{ id: uuid(2), display_name: 'Current' }]);
  });
  const old = readPlayerDirectory(client, 'Previous', 0, 30, {}, controller.signal);
  await started;
  controller.abort();
  assert.equal(observed.aborted, true);
  assert.ok((await old).error);
  assert.equal((await readPlayerDirectory(client, 'New search', 0, 30)).data[0].id, uuid(2));
  release(Response.json([{ id: uuid(1) }]));
  assert.equal(calls, 2);
  assert.ok((await readPlayerDirectory(client, 'Already cancelled', 0, 30, {}, controller.signal)).error);
  assert.equal(calls, 2);
});
