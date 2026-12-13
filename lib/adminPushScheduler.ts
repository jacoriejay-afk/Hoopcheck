import { timingSafeEqual } from 'node:crypto';
/** Disabled until both explicit rollout and independent scheduler credentials are configured. */
export function authorizeAdminPushTick(enabled: string | undefined, secret: string | undefined, authorization: string | null): 200 | 401 | 503 {
  if (enabled !== 'true' || !secret || secret.length < 32 || /\s/.test(secret)) return 503;
  const expected = Buffer.from('Bearer ' + secret), supplied = Buffer.from(authorization ?? '');
  return expected.length === supplied.length && timingSafeEqual(expected, supplied) ? 200 : 401;
}
