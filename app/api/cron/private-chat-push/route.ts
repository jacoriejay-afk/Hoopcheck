import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

// Source-only fallback: no cron is registered by this route.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 55;

const ref = 'ucbdceaieyenljcwlhnj';
const origin = 'https://' + ref + '.supabase.co';
const respond = (status: number, code: string) =>
  NextResponse.json({ code }, { status, headers: { 'Cache-Control': 'no-store' } });

function equal(a: string, b: string): boolean {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function exactServiceRole(key: string): boolean {
  try {
    const parts = key.split('.');
    if (parts.length !== 3 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return false;
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return claims.role === 'service_role' && claims.ref === ref;
  } catch { return false; }
}

export async function GET(request: NextRequest) {
  // Independent launch/allowance expiry. The cron, if ever authorized, is
  // registered separately; the existing GitHub worker must first be drained.
  const expiry = Date.parse(process.env.HOOPCHECK_PRIVATE_CHAT_PUSH_VERCEL_WAKE_EXPIRES_UTC ?? '');
  const now = Date.now();
  const cronSecret = process.env.CRON_SECRET ?? '';
  const hmac = process.env.HOOPCHECK_PRIVATE_CHAT_PUSH_SCHEDULER_SECRET ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (process.env.VERCEL_ENV !== 'production' ||
      process.env.HOOPCHECK_PRIVATE_CHAT_PUSH_VERCEL_WAKE_ENABLED !== 'true' ||
      !Number.isFinite(expiry) || expiry <= now || expiry > now + 31 * 24 * 60 * 60 * 1000 ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== origin ||
      cronSecret.length < 32 || /\s/.test(cronSecret) ||
      !/^[a-f0-9]{64}$/.test(hmac) || key.length > 8192 || !exactServiceRole(key))
    return respond(503, 'held');
  if (!equal(request.headers.get('authorization') ?? '', 'Bearer ' + cronSecret))
    return respond(401, 'unauthorized');
  try {
    // No user or provider identifiers are returned by this narrowly scoped RPC.
    const due = await fetch(origin + '/rest/v1/rpc/private_chat_push_wake_due', {
      method: 'POST', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: '{}'
    });
    if (!due.ok) return respond(503, 'due_unavailable');
    const mode: unknown = await due.json();
    if (mode === 'none') return respond(200, 'idle');
    if (mode !== 'send' && mode !== 'receipt' && mode !== 'both')
      return respond(503, 'due_unavailable');
    if (Date.now() >= expiry) return respond(503, 'held');
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHmac('sha256', hmac).update('v1:' + ref + ':' + mode + ':' + timestamp).digest('hex');
    // Exact Supabase origin; no redirects, no keys or user records in payload.
    const wake = await fetch(origin + '/functions/v1/private-chat-push-scheduler', {
      method: 'POST', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(35000),
      headers: { 'Content-Type': 'application/json', 'x-hoopcheck-mode': mode,
        'x-hoopcheck-timestamp': timestamp, 'x-hoopcheck-signature': signature },
      body: '{}'
    });
    if (!wake.ok) return respond(503, 'wake_unconfirmed');
    const result = await wake.json();
    return result?.code === 'completed' ? respond(200, 'completed') : respond(503, 'wake_unconfirmed');
  } catch { return respond(503, 'wake_unconfirmed'); }
}
