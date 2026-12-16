/** Server-only delivery contract. Never pass ticket contents or account identifiers to Expo. */
export type PushOutcome = { state: 'accepted'; ticket: string } | { state: 'retry' | 'invalid_token' | 'uncertain' | 'cancelled' };
export type ReceiptOutcome = 'pending' | 'provider_received' | 'provider_error' | 'invalid_token';
const tokenPattern = /^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{16,256}\]$/;
const ticketPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function adminPushPayload(token: string) {
  if (!tokenPattern.test(token)) throw Error('Invalid push destination');
  return { to: token, title: 'HoopCheck', body: 'Open HoopCheck to check your alerts.', data: { kind: 'admin_alert' }, ttl: 300, channelId: 'hoopcheck-admin' };
}
export async function sendAdminPush(token: string, secret: string, transport: typeof fetch = fetch): Promise<PushOutcome> {
  if (!secret.trim() || !tokenPattern.test(token)) return {state:'cancelled'};
  try {
    const res = await transport('https://exp.host/--/api/v2/push/send', {method:'POST',headers:{Authorization:`Bearer ${secret}`, 'Content-Type':'application/json'},body:JSON.stringify(adminPushPayload(token)),signal:AbortSignal.timeout(10000),redirect:'error'});
    // An ambiguous response must not cause duplicate notifications.
    if (res.status === 429) return {state:'retry'};
    if (!res.ok) return {state:res.status >= 500 ? 'uncertain' : 'cancelled'};
    const raw = await res.json();
    const result = Array.isArray(raw?.data) && raw.data.length === 1 ? raw.data[0] : raw?.data;
    if (result?.status === 'ok' && typeof result.id === 'string' && ticketPattern.test(result.id)) return {state:'accepted',ticket:result.id};
    if (result?.status === 'error') {
      if (result.details?.error === 'DeviceNotRegistered') return {state:'invalid_token'};
      if (result.details?.error === 'MessageRateExceeded') return {state:'retry'};
      return {state:'cancelled'};
    }
    return {state:'uncertain'};
  } catch { return {state:'uncertain'}; }
}
export async function checkAdminPushReceipt(ticket: string, secret: string, transport: typeof fetch = fetch): Promise<ReceiptOutcome> {
  if (!secret.trim() || !ticketPattern.test(ticket)) return 'provider_error';
  try {
    const res = await transport('https://exp.host/--/api/v2/push/getReceipts',{method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify({ids:[ticket]}),signal:AbortSignal.timeout(10000),redirect:'error'});
    if (!res.ok) return 'pending';
    const result = (await res.json())?.data?.[ticket];
    if (result?.status === 'ok') return 'provider_received';
    if (result?.status === 'error') return result.details?.error === 'DeviceNotRegistered' ? 'invalid_token' : 'provider_error';
    return 'pending';
  } catch { return 'pending'; }
}
