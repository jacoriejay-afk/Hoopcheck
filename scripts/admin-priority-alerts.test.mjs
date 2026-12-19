import test from 'node:test';
import assert from 'node:assert/strict';
import { priorityAlerts, alertDestination } from '../lib/admin-ops/priority-alerts.ts';
const row = (id, priority, status = 'open', category = 'security', created_at = '2026-12-13T09:00:00Z') => ({ id, priority, status, category, created_at });
test('urgent before high; most recent first within severity', () => {
  assert.deepEqual(priorityAlerts([row('high','high'),row('old','urgent'),row('new','urgent','open','billing','2026-12-13T10:00:00Z')]).map(r => r.id), ['new','old','high']);
});
test('normal, resolved, closed and unknown statuses are excluded', () => {
  assert.deepEqual(priorityAlerts([row('a','normal'),row('b','urgent','resolved'),row('c','high','closed'),row('d','high','unknown'),row('e','high','waiting_on_user')]).map(r=>r.id),['e']);
});
test('navigation is allowlisted, not constructed from untrusted data', () => {
  assert.equal(alertDestination('security'), '/admin/safety-center');
  assert.equal(alertDestination('billing'), '/admin/support');
  assert.equal(alertDestination('https://evil.example'), '/admin/support');
});
