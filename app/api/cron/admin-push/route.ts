import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { authorizeAdminPushTick } from '../../../../lib/admin-ops/push-scheduler';
import { runAdminPushTick } from '../../../../lib/admin-ops/push-worker';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;
const reply = (status: number, payload: Record<string, unknown>) => NextResponse.json(payload, {status, headers:{'Cache-Control':'no-store'}});
// POST only. No schedule is registered by this candidate.
export async function POST(request: NextRequest) {
  const authorization = authorizeAdminPushTick(process.env.HOOPCHECK_ADMIN_PUSH_WORKER_ENABLED, process.env.HOOPCHECK_ADMIN_PUSH_CRON_SECRET, request.headers.get('authorization'));
  if (authorization !== 200) return reply(authorization, {state: authorization === 401 ? 'unauthorized' : 'disabled'});
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, expo = process.env.HOOPCHECK_ADMIN_EXPO_ACCESS_TOKEN;
  if (!url || !key || !expo?.trim()) return reply(503, {state:'not_configured'});
  try {
    const db = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.any([AbortSignal.timeout(5000),...(init?.signal?[init.signal]:[])])})}});
    // Limit work to leave room for the final queue acknowledgment. Leases fence concurrent ticks.
    const result = await runAdminPushTick((name,args)=>db.rpc(name,args),expo,fetch,1);
    return reply(200,result);
  } catch { return reply(503,{state:'tick_unconfirmed'}); }
}
