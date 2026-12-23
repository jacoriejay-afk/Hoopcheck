import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanupExpiredStoryUnit, validateExpiredStoryProof } from '../lib/server/story-expiry-cleanup-core.mjs';
import { runBatch } from './run-story-expiry-cleanup-worker.mjs';
const owner = '11111111-2222-4333-8444-555555555551', job = '11111111-2222-4333-8444-555555555552',
  fence = '11111111-2222-4333-8444-555555555553', transcodeFence = '11111111-2222-4333-8444-555555555554';
const srcObj = '11111111-2222-4333-8444-555555555555', vidObj = '11111111-2222-4333-8444-555555555556';
const srcPath = `story-quarantine/${owner}/${job}.mp4`;
const vidPath = `story-processed/${owner}/${job}/${transcodeFence}/video.mp4`;
const objects = [{ path: srcPath, object_id: srcObj, version: 'v1' }, { path: vidPath, object_id: vidObj, version: 'v2' }];
const proof = {
  unitKey: 'video:' + job, kind: 'video', jobId: job, postId: null, ownerId: owner,
  bucket: 'hoopfeed-private-videos', objects, fence, state: 'claimed',
  storyExpiresAt: '2020-01-01T00:00:00Z', notBefore: '2020-01-01T03:00:00Z',
};
const exact = { state: 'present', objects: objects.map(o => ({ path: o.path, objectId: o.object_id, version: o.version })) };
function fixture({ observed = exact, lost = false, verify = true, issued = false, mark = true, remain = false } = {}) {
  let removes = 0, marks = 0, receipts = 0; let current = observed; let isIssued = issued;
  const guards = {
    verify: async () => verify,
    inspect: async () => current,
    markIssued: async () => { marks++; if (isIssued || !mark) return false; isIssued = true; return true; },
    recordAbsent: async () => { receipts++; return true; },
  };
  const storage = {
    remove: async paths => {
      assert.deepEqual(paths, [srcPath, vidPath]); assert.equal(isIssued, true); removes++;
      if (!remain) current = { state: 'absent_confirmed' };
      if (lost) throw Error('network');
      return { error: null };
    },
  };
  return { guards, storage, counts: () => ({ removes, marks, receipts }) };
}
async function run(f, patch = {}) { return cleanupExpiredStoryUnit({ enabled: true, proof, ...f, ...patch }); }
test('off does not touch providers', async () => { const f = fixture(); assert.equal(await run(f, { enabled: false }), 'disabled'); assert.deepEqual(f.counts(), { removes: 0, marks: 0, receipts: 0 }); });
test('exact claimed unit removes the exact set once then confirms absence', async () => { const f = fixture(); assert.equal(await run(f), 'confirmed'); assert.deepEqual(f.counts(), { removes: 1, marks: 1, receipts: 1 }); });
test('lost response reconciles absent without a repeated remove', async () => {
  const f = fixture({ lost: true }); assert.equal(await run(f), 'confirmed');
  assert.equal(await run(f, { proof: { ...proof, state: 'issued' } }), 'confirmed');
  assert.deepEqual(f.counts(), { removes: 1, marks: 1, receipts: 2 });
});
test('issued but objects still present is held, never re-deleted', async () => { const f = fixture({ issued: true }); assert.equal(await run(f, { proof: { ...proof, state: 'issued' } }), 'reconciliation_required'); assert.deepEqual(f.counts(), { removes: 0, marks: 0, receipts: 0 }); });
test('lost response with bytes remaining is held and not retried', async () => {
  const f = fixture({ lost: true, remain: true }); assert.equal(await run(f), 'reconciliation_required');
  assert.equal(await run(f, { proof: { ...proof, state: 'issued' } }), 'reconciliation_required');
  assert.deepEqual(f.counts(), { removes: 1, marks: 1, receipts: 0 });
});
test('partial prior absence is tolerated: only present objects must be exact', async () => {
  const f = fixture({ observed: { state: 'present', objects: [exact.objects[0]] } });
  assert.equal(await run(f), 'confirmed'); assert.deepEqual(f.counts(), { removes: 1, marks: 1, receipts: 1 });
});
test('different version or identity and ambiguous inventory never remove', async () => {
  for (const observed of [
    { state: 'present', objects: [{ ...exact.objects[0], version: 'v9' }, exact.objects[1]] },
    { state: 'present', objects: [{ ...exact.objects[0], objectId: job }, exact.objects[1]] },
    { state: 'unknown' },
  ]) { const f = fixture({ observed }); assert.equal(await run(f), 'reconciliation_required'); assert.deepEqual(f.counts(), { removes: 0, marks: 0, receipts: 0 }); }
});
test('absence before delete needs receipt only', async () => { const f = fixture({ observed: { state: 'absent_confirmed' } }); assert.equal(await run(f), 'confirmed'); assert.deepEqual(f.counts(), { removes: 0, marks: 0, receipts: 1 }); });
test('failed scope verification never removes', async () => { const f = fixture({ verify: false }); await assert.rejects(run(f)); assert.deepEqual(f.counts(), { removes: 0, marks: 0, receipts: 0 }); });
test('foreign buckets, foreign owners and non-Story paths are rejected', async () => {
  for (const bad of [
    { bucket: 'hoopfeed-private-images' },
    { bucket: 'hoopreels-private-drafts' },
    { unitKey: 'video:' + owner },
    { objects: [{ path: `story-quarantine/${job}/${job}.mp4`, object_id: srcObj, version: 'v1' }] },
    { objects: [{ path: `${owner}/${job}.mp4`, object_id: srcObj, version: 'v1' }] },
    { objects: [{ path: vidPath, object_id: vidObj, version: 'v2' }, { path: vidPath, object_id: vidObj, version: 'v2' }] },
  ]) { const f = fixture(); await assert.rejects(run(f, { proof: { ...proof, ...bad } })); assert.equal(f.counts().removes, 0); }
});
test('photo units accept only the exact owner photo path', async () => {
  const photoId = '11111111-2222-4333-8444-555555555557', post = '11111111-2222-4333-8444-555555555558';
  const photoProof = {
    unitKey: 'photo:' + post, kind: 'photo', jobId: null, postId: post, ownerId: owner,
    bucket: 'hoopfeed-private-images', objects: [{ path: `${owner}/${photoId}.jpg`, object_id: photoId, version: 'v1' }],
    fence, state: 'claimed', storyExpiresAt: '2020-01-01T00:00:00Z', notBefore: '2020-01-01T03:00:00Z',
  };
  assert.equal(validateExpiredStoryProof(photoProof).kind, 'photo');
  assert.throws(() => validateExpiredStoryProof({ ...photoProof, objects: [{ path: `${job}/${photoId}.jpg`, object_id: photoId, version: 'v1' }] }));
  assert.throws(() => validateExpiredStoryProof({ ...photoProof, bucket: 'hoopfeed-private-videos' }));
});
test('grace shorter than 3 hours after expiry, or not yet lapsed, is rejected', async () => {
  for (const bad of [{ notBefore: '2020-01-01T02:59:59Z' }, { storyExpiresAt: '2999-01-01T00:00:00Z', notBefore: '2999-01-01T03:00:00Z' }]) {
    const f = fixture(); await assert.rejects(run(f, { proof: { ...proof, ...bad } })); assert.equal(f.counts().removes, 0);
  }
});
test('uncertain durable dispatch never reaches provider', async () => { const f = fixture({ mark: false }); assert.equal(await run(f), 'reconciliation_required'); assert.deepEqual(f.counts(), { removes: 0, marks: 1, receipts: 0 }); });
test('batch runner stops at idle and reports held units', async () => {
  const env = { HOOPCHECK_STORY_EXPIRY_CLEANUP_ACCEPTED: 'true' };
  const seq = ['confirmed', 'reconciliation_required', 'confirmed'];
  let i = 0;
  const r = await runBatch({ env, run: async () => seq[i++] ?? 'idle' });
  assert.deepEqual(r, { status: 'reconciliation_required', confirmed: 2, held: 1 });
  assert.deepEqual(await runBatch({ env: {}, run: async () => 'confirmed' }), { status: 'disabled', confirmed: 0, held: 0 });
});
