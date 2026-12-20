import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAnnouncement, announcementUpdate } from '../lib/admin-ops/announcement.ts';
const base = { enabled: false, title: '', body: '', revision: 0 };
test('disabled empty announcement is valid',()=>assert.equal(validateAnnouncement(base),null));
test('publishing requires nonblank title and message',()=>assert.ok(validateAnnouncement({...base, enabled:true,title:' ',body:'message'})));
test('bounded text and revision',()=>{ assert.ok(validateAnnouncement({...base,title:'a'.repeat(101)})); assert.ok(validateAnnouncement({...base,body:'a'.repeat(501)})); assert.ok(validateAnnouncement({...base,revision:-1})); });
test('update trims fields and advances exactly one revision',()=>assert.deepEqual(announcementUpdate({...base,enabled:true,title:' Hello ',body:' News ',revision:5}),{enabled:true,title:'Hello',body:'News',revision:6}));
import { publicAnnouncement } from '../lib/admin-ops/announcement.ts';
test('hidden announcement never renders even for an owner',()=>assert.equal(publicAnnouncement({...base,title:'Draft',body:'Private'}),null));
test('public projection rejects malformed rows',()=>{for(const value of [null,{}, {enabled:true,title:7,body:'ok',revision:0},{...base,enabled:true,title:' ',body:'x'},{...base,enabled:true,title:'x',body:'y',revision:'0'}]) assert.equal(publicAnnouncement(value),null);});
test('published valid row is displayed as plain text',()=>assert.deepEqual(publicAnnouncement({...base,enabled:true,title:'<script>',body:'News'}),{...base,enabled:true,title:'<script>',body:'News'}));

import { createAnnouncementRefreshGate } from '../apps/mobile/src/native/announcementRefreshGate.ts';
import { awaitAbortable } from '../apps/mobile/src/native/awaitAbortable.ts';

test('duplicate active events and refresh ticks do not replace a healthy read', () => {
  const gate = createAnnouncementRefreshGate('active');
  const first = gate.begin();
  assert.ok(first);
  for (let i = 0; i < 30; i++) {
    assert.equal(gate.transition('active'), 'none');
    assert.equal(gate.begin(), null);
  }
  assert.equal(first.signal.aborted, false);
  assert.equal(gate.current(first), true);
  gate.finish(first);
  assert.ok(gate.begin());
});
test('inactive/background transitions cancel once and resume starts a fresh read', () => {
  const gate = createAnnouncementRefreshGate('active');
  const first = gate.begin();
  assert.equal(gate.transition('inactive'), 'suspend');
  assert.equal(first.signal.aborted, true);
  assert.equal(gate.transition('background'), 'none');
  assert.equal(gate.begin(), null);
  assert.equal(gate.transition('active'), 'resume');
  const second = gate.begin();
  assert.ok(second);
  assert.equal(gate.current(first), false);
  gate.finish(first);
  assert.equal(gate.current(second), true);
  assert.equal(gate.transition('active'), 'none');
});
test('unknown initial state and closed screen cannot start reads', () => {
  const gate = createAnnouncementRefreshGate(null);
  assert.equal(gate.begin(), null);
  assert.equal(gate.transition('active'), 'resume');
  const first = gate.begin();
  gate.close();
  assert.equal(first.signal.aborted, true);
  assert.equal(gate.current(first), false);
  assert.equal(gate.transition('active'), 'none');
  assert.equal(gate.begin(), null);
});
test('deadline settles even an uncancellable native read and releases the slot', async () => {
  const gate = createAnnouncementRefreshGate('active');
  const first = gate.begin();
  const read = awaitAbortable(() => new Promise(() => {}), first.signal, 'timeout');
  await Promise.resolve(); // let the uncancellable read start
  first.abort();
  await assert.rejects(read, /timeout/);
  assert.equal(gate.current(first), true);
  gate.finish(first);
  assert.ok(gate.begin());
});
