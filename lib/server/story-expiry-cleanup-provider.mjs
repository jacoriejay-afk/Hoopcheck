// Protected worker adapter for automatic expired HoopStories media
// cleanup. Never run from the application client. Mirrors the reviewed
// Feed media cleanup provider: project origin is pinned twice (worker
// env + approved env), the service-role credential is bound by its JWT
// claims to that exact project, and every state transition goes through
// the service-role-only database contract. Real isolated provider
// acceptance is required before enabling the environment flag.
import { cleanupExpiredStoryUnit, validateExpiredStoryProof } from './story-expiry-cleanup-core.mjs';
const unavailable = () => Error('Expired Story cleanup requires reconciliation');
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const missing = e => {
  const status = Number(e?.status), code = String(e?.statusCode);
  // The pinned Storage SDK can wrap the provider's missing key as HTTP 400.
  // Only the observed 400/404 reply qualifies; inspection also needs
  // independent catalog absence.
  return (status === 404 && ['404', 'NoSuchKey', 'not_found'].includes(code))
    || (status === 400 && code === '404' && e?.message === 'Object not found');
};
async function call(client, name, args) {
  const r = await client.rpc(name, args);
  if (r?.error || !r || !own(r, 'data')) throw unavailable();
  return r.data;
}
export async function runStoryExpiryCleanup({ env = process.env, createClient } = {}) {
  if (env.HOOPCHECK_STORY_EXPIRY_CLEANUP_ACCEPTED !== 'true') return 'disabled';
  // No NEXT_PUBLIC or alternate production credential fallback.
  const origin = env.HOOPCHECK_STORY_EXPIRY_CLEANUP_PROJECT_URL;
  const key = env.HOOPCHECK_STORY_EXPIRY_CLEANUP_SERVICE_ROLE_KEY;
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(origin ?? '') || origin !== env.HOOPCHECK_APPROVED_STORY_EXPIRY_CLEANUP_PROJECT_URL || typeof key !== 'string' || key.length < 20 || /\s/.test(key)) throw unavailable();
  try {
    const parts = key.split('.');
    if (key.length > 8192 || parts.length !== 3 || !parts.every(x => /^[A-Za-z0-9_-]+$/.test(x))) throw unavailable();
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (claims.role !== 'service_role' || claims.ref !== new URL(origin).hostname.split('.')[0]) throw unavailable();
  } catch { throw unavailable(); }
  const factory = createClient ?? (await import('@supabase/supabase-js')).createClient;
  const client = factory(origin, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (url, options) => fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(15000) }) } });
  const claimed = await call(client, 'expired_story_media_cleanup_claim');
  if (claimed === null) return 'idle';
  if (claimed.state === 'disabled') return 'disabled';
  if (claimed.state === 'idle') return 'idle';
  const proof = validateExpiredStoryProof(claimed);
  const args = { p_unit_key: proof.unitKey, p_fence: proof.fence };
  const storage = client.storage.from(proof.bucket);
  const check = async () => {
    const bucket = await client.storage.getBucket(proof.bucket);
    if (bucket?.error || bucket?.data?.id !== proof.bucket || bucket.data.public !== false || (bucket.data.versioningStatus ?? bucket.data.versioning_status) !== 'DISABLED') throw unavailable();
    const r = await call(client, 'expired_story_media_cleanup_check', args);
    if (r?.ok !== true || !['present', 'absent', 'unknown'].includes(r.catalogState)) return { ok: false, catalogState: 'unknown' };
    return r;
  };
  const inspect = async () => {
    const before = await check();
    if (!before.ok || before.catalogState === 'unknown') return { state: 'unknown' };
    const present = [];
    let absent = 0;
    for (const object of proof.objects) {
      const slash = object.path.lastIndexOf('/');
      const dir = object.path.slice(0, slash), name = object.path.slice(slash + 1);
      const info = await storage.info(object.path);
      const list = await storage.list(dir, { search: name, limit: 100, offset: 0, sortBy: { column: 'name', order: 'asc' } });
      // Do not interpret failed, incomplete, or ambiguous inventory as absence.
      if (list?.error || !Array.isArray(list?.data) || list.data.length >= 100) return { state: 'unknown' };
      const exact = list.data.filter(x => x?.name === name);
      if (missing(info?.error) && exact.length === 0) { absent++; continue; }
      const i = info?.data;
      if (!info?.error && i?.bucketId === proof.bucket && [name, object.path].includes(i.name) &&
        i.id === object.object_id && i.version === object.version && exact.length === 1 && exact[0].id === object.object_id) {
        present.push({ path: object.path, objectId: object.object_id, version: object.version });
        continue;
      }
      return { state: 'unknown' };
    }
    const after = await check();
    if (!after.ok || before.catalogState !== after.catalogState) return { state: 'unknown' };
    if (after.catalogState === 'absent' && absent === proof.objects.length) return { state: 'absent_confirmed' };
    if (after.catalogState === 'present' && present.length > 0 && present.length + absent === proof.objects.length)
      return { state: 'present', objects: present };
    return { state: 'unknown' };
  };
  return cleanupExpiredStoryUnit({
    enabled: true, proof, storage, guards: {
      verify: async () => { const c = await check(); return c.ok === true && c.catalogState !== 'unknown'; },
      inspect,
      markIssued: () => call(client, 'expired_story_media_cleanup_issue', args),
      recordAbsent: async () => {
        if ((await inspect()).state !== 'absent_confirmed') return false;
        const receipt = {
          receipt: 'media_verified', unit_key: proof.unitKey, kind: proof.kind,
          objects: proof.objects,
          verified_absent: proof.objects.map(o => ({ path: o.path, object_id: o.object_id, version: o.version, absent: true, checked_at: new Date().toISOString() })),
          completed_at: new Date().toISOString(),
        };
        return call(client, 'expired_story_media_cleanup_settle', { ...args, p_receipt: receipt });
      },
    },
  });
}
