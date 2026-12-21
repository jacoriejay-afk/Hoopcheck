// Source-only, Test-only defense in depth. Each mutation still needs an
// atomic epoch match in the broker's native DB function. Not an authorization issuer.
const test = 'synthetic_recovery_project';
const provider = 'fake-mux-test';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha = /^[a-f0-9]{40}$/;
const rid = /^[1-9][0-9]{0,19}$/;
const obj = /^[A-Za-z0-9_-]{8,120}$/;
const fixture = /^[a-f0-9]{64}$/;
const id = (v, re) => typeof v === 'string' && re.test(v);
const eq = (a, b, keys) => a != null && b != null && keys.every(k => a[k] === b[k]);
const held = () => Error('Protected recovery action held; reconcile exact state');
const fixed = ['epoch', 'retiredFence', 'fence', 'legacyRun', 'launchRun', 'launchSha', 'stopTask', 'cleanupRun', 'cleanupSha', 'reel', 'draft', 'owner', 'objectId', 'version', 'digest', 'expiresAt'];
const actionKeys = ['uploadId', 'assetId', 'moderationId', 'playbackId', 'cleanupFence', 'providerDisposition', 'providerDispositionReceipt'];
function base(p) {
  return p?.project === test && p.provider === provider && p.testOnly === true &&
    ['epoch', 'retiredFence', 'fence', 'reel', 'draft', 'owner', 'objectId', 'version'].every(k => id(p[k], uuid)) &&
    p.fence !== p.retiredFence && id(p.digest, fixture) &&
    ['legacyRun', 'launchRun', 'cleanupRun'].every(k => id(p[k], rid)) &&
    new Set([p.legacyRun, p.launchRun, p.cleanupRun]).size === 3 &&
    id(p.launchSha, sha) && id(p.cleanupSha, sha) && id(p.stopTask, obj) &&
    Number.isSafeInteger(p.expiresAt) && p.publicationOff === true;
}
function match(p, proof, mode, t) {
  if (!base(p) || !Number.isSafeInteger(t) || proof?.verified !== true ||
      proof.mode !== mode || proof.project !== test || proof.epoch !== p.epoch ||
      proof.reel !== p.reel || proof.fence !== p.fence) return false;
  if (mode === 'expiry-stop') {
    return proof.task === p.stopTask && proof.launchRun === p.launchRun &&
      proof.launchSha === p.launchSha && proof.expiresAt === p.expiresAt &&
      t >= p.expiresAt && t - p.expiresAt <= 1200;
  }
  if (!['mux-cleanup', 'storage-cleanup'].includes(mode) ||
      proof.run !== p.cleanupRun || proof.sha !== p.cleanupSha || proof.adminBypass !== false ||
      !Number.isSafeInteger(proof.startsAt) || !Number.isSafeInteger(proof.endsAt) ||
      proof.endsAt - proof.startsAt > 1800 || t < proof.startsAt || t >= proof.endsAt ||
      p.processingOff !== true || p.newWorkOff !== true || p.activePermit !== false || p.withdrawn !== true) return false;
  if (mode === 'storage-cleanup') {
    return p.rawReady === true && id(p.providerDispositionReceipt, uuid) &&
      ['absent-confirmed', 'never-dispatched'].includes(p.providerDisposition);
  }
  return ['uploadId', 'assetId', 'moderationId', 'playbackId'].every(k => id(p[k], obj)) &&
    id(p.cleanupFence, uuid) && p.providerDisposition === 'exact-terminal-asset';
}
export function recoveryClosureFence({ read, apply, now = () => Math.floor(Date.now() / 1000) } = {}) {
  if (![read, apply, now].every(f => typeof f === 'function')) throw held();
  return async function authorizeThenApply(mode, serverProof) {
    // serverProof comes from the independent verified review or scheduler, not request fields.
    const proof = Object.freeze({ ...serverProof });
    const a = await read(proof);
    if (!match(a, proof, mode, now())) throw held();
    const p = Object.freeze({ ...a });
    const b = await read(proof);
    if (!match(b, proof, mode, now()) || !eq(p, b, fixed) || !eq(p, b, actionKeys)) throw held();
    const expected = Object.freeze(Object.fromEntries([...fixed, ...actionKeys].map(k => [k, p[k] ?? null])));
    // The adapter must compare expected in the same native transaction as its one-use action.
    const result = await apply(mode, expected);
    if (!eq(result, expected, ['epoch', 'fence', 'reel']) || result.mode !== mode || result.state !== 'confirmed' ||
        (mode === 'expiry-stop' && (result.processingOff !== true || result.newWorkOff !== true || result.publicationOff !== true)) ||
        (mode === 'mux-cleanup' && (result.assetId !== expected.assetId || result.providerAbsent !== true)) ||
        (mode === 'storage-cleanup' && (result.version !== expected.version || result.storageAbsent !== true))) throw held();
    return Object.freeze({ epoch: result.epoch, state: result.state });
  };
}
