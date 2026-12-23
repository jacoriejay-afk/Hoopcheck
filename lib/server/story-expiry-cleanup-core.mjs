// Worker core for automatic expired HoopStories media cleanup.
// Mirrors the reviewed Feed withdrawal cleanup core: a durable claim is
// the only deletion authorization, the single Storage remove happens
// only after the durable "issued" transition, a lost or unconfirmed
// remove response is never retried, and an already-'issued' claim can
// only be settled against proven absence — never re-deleted.
// The claim's object set is exact (id + version pinned by the database
// contract in hoop_story_expired_media_cleanup_review_only.sql); the
// grace is the established 3 hours after the Story's own expiry.
const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const uuidRe = new RegExp('^' + uuid + '$');
const GRACE_MS = 3 * 60 * 60 * 1000;
const unavailable = () => new Error('Expired Story cleanup requires reconciliation');

export function validateExpiredStoryProof(proof) {
  if (!proof || typeof proof !== 'object') throw unavailable();
  const { unitKey, kind, ownerId, bucket, fence, state } = proof;
  if (!uuidRe.test(ownerId ?? '') || !uuidRe.test(fence ?? '')) throw unavailable();
  if (!['claimed', 'issued'].includes(state)) throw unavailable();
  let prefix;
  if (kind === 'video') {
    if (bucket !== 'hoopfeed-private-videos' || !uuidRe.test(proof.jobId ?? '')) throw unavailable();
    if (unitKey !== 'video:' + proof.jobId) throw unavailable();
    prefix = null;
  } else if (kind === 'photo') {
    if (bucket !== 'hoopfeed-private-images' || !uuidRe.test(proof.postId ?? '')) throw unavailable();
    if (unitKey !== 'photo:' + proof.postId) throw unavailable();
    prefix = null;
  } else throw unavailable();
  const expires = Date.parse(proof.storyExpiresAt), notBefore = Date.parse(proof.notBefore);
  if (!Number.isFinite(expires) || !Number.isFinite(notBefore)) throw unavailable();
  if (notBefore < expires + GRACE_MS || Date.now() < notBefore) throw unavailable();
  if (!Array.isArray(proof.objects) || proof.objects.length > 128) throw unavailable();
  const seen = new Set();
  const source = new RegExp(`^story-quarantine/${ownerId}/${proof.jobId}\\.(?:mp4|mov|webm)$`);
  const output = new RegExp(`^story-processed/${ownerId}/${proof.jobId}/${uuid}/(?:video\\.mp4|thumbnail\\.jpg)$`);
  const photo = new RegExp(`^${ownerId}/${uuid}\\.jpg$`);
  for (const object of proof.objects) {
    if (!object || typeof object.path !== 'string' || !uuidRe.test(object.object_id ?? '') ||
      typeof object.version !== 'string' || object.version.length < 1 || object.version.length > 256 ||
      /\s/.test(object.version) || seen.has(object.path)) throw unavailable();
    const inScope = kind === 'video' ? (source.test(object.path) || output.test(object.path)) : photo.test(object.path);
    if (!inScope) throw unavailable();
    seen.add(object.path);
  }
  return Object.freeze({ ...proof, objects: Object.freeze(proof.objects.map(o => Object.freeze({ ...o }))) });
}

function state(observed, proof) {
  if (observed?.state === 'absent_confirmed') return 'absent_confirmed';
  if (observed?.state !== 'present' || !Array.isArray(observed.objects)) return 'unknown';
  // Every present object must be the exact pinned object; objects the
  // provider already reports absent are tolerated (partial prior delete).
  const byPath = new Map(proof.objects.map(o => [o.path, o]));
  for (const entry of observed.objects) {
    const expected = byPath.get(entry?.path);
    if (!expected || entry.objectId !== expected.object_id || entry.version !== expected.version) return 'unknown';
    byPath.delete(entry.path);
  }
  return 'exact';
}

export async function cleanupExpiredStoryUnit({ enabled = false, proof, storage, guards } = {}) {
  if (enabled !== true) return 'disabled';
  const p = validateExpiredStoryProof(proof);
  // guards.verify must recheck the durable fence, lapsed grace, no live
  // references and the account-erasure fence (database check RPC).
  const verify = async () => { if (await guards.verify(p) !== true) throw unavailable(); };
  // inspect must combine exact provider inventory and independent catalog
  // evidence per object. Any ambiguity is UNKNOWN, never absence.
  const inspect = async () => state(await guards.inspect(p), p);
  const confirm = async () => { await verify(); if (await guards.recordAbsent(p) !== true) throw unavailable(); return 'confirmed'; };
  await verify();
  const before = await inspect();
  if (before === 'absent_confirmed') return confirm();
  if (before !== 'exact' || p.state === 'issued') return 'reconciliation_required';
  // Atomic, one-time durable "issued" transition BEFORE the sole provider
  // call. A crash or lost transition receipt is never retried as a delete.
  if (await guards.markIssued(p) !== true) return 'reconciliation_required';
  await verify();
  const atDispatch = await inspect();
  if (atDispatch === 'absent_confirmed') return confirm();
  if (atDispatch !== 'exact') return 'reconciliation_required';
  if (p.objects.length > 0) {
    try { await storage.remove(p.objects.map(o => o.path)); } catch { /* A lost/unconfirmed response never permits another remove. */ }
  }
  await verify();
  if (await inspect() !== 'absent_confirmed') return 'reconciliation_required';
  return confirm();
}
