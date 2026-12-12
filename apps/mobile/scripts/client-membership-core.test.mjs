import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMembershipReader } from '../../../lib/billing/client-membership-core.ts';

const owner = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const sid = '55555555-5555-4555-8555-555555555555', otherSid = '66666666-6666-4666-8666-666666666666';
const jwt = (session_id, serial = 0) => 'header.' + Buffer.from(JSON.stringify({ session_id, serial })).toString('base64url') + '.fixture';
const subscription = { plan: 'pro', status: 'active', access_status: 'active', current_period_end: null, cancel_at_period_end: false, billing_interval: 'month', provider: 'stripe' };

// The reader captures the session, calls /api/membership with that token, then
// re-reads the session before trusting the payload. `next` is what the second
// read returns.
function fixture(first, next, nextUser = owner) {
  let reads = 0;
  return createMembershipReader({
    session: async () => {
      reads++;
      return reads === 1
        ? { data: { session: { user: { id: owner }, access_token: first } }, error: null }
        : { data: { session: { user: { id: nextUser }, access_token: next } }, error: null };
    },
    request: async () => ({ ok: true, json: async () => ({ owner, subscription }) }),
  });
}

test('membership reads tolerate same-session token rotation', async () => {
  const result = await fixture(jwt(sid, 0), jwt(sid, 1)).read(owner);
  assert.equal(result.error, null);
  assert.equal(result.data.plan, 'pro');
});

test('membership reads reject replacement sessions, foreign accounts and unprovable rotation', async () => {
  for (const [first, next, nextUser] of [
    [jwt(sid, 0), jwt(otherSid, 1), owner],
    [jwt(sid, 0), jwt(sid, 1), other],
    ['legacy-a', 'legacy-b', owner],
  ]) {
    const result = await fixture(first, next, nextUser).read(owner);
    assert.equal(result.data, null);
    assert.match(result.error.message, /account changed/i);
  }
});
