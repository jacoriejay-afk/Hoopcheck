import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { readBoundedAccountJson } from "../../../../lib/server/account-export-input";
import { assuranceForVerifiedUser } from "../../../../lib/auth/mfa-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Vary":"Authorization"};
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers });
const enabled = () => process.env.ACCOUNT_DELETION_WORKFLOW_ENABLED === "true";
const unavailable = () => fail("Account deletion is temporarily unavailable. No changes were made.", 503);
const unconfirmed = () => fail("The request could not be confirmed. Check your existing request before trying again.", 503);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  // Never enable until the ledger, full fulfillment/retention workflow,
  // completion notices, provider revocation and end-to-end tests are approved.
  if (process.env.ACCOUNT_DELETION_WORKFLOW_ENABLED !== "true")
    return unavailable();
  if (new URL(request.url).search) return fail("Invalid request.", 400);
  const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
  if (!token) return fail("Sign in again to request deletion.", 401);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return fail("Account deletion is unavailable.", 503);
  try {
    const deadline = AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]);
    let value: unknown;
    try { value = await readBoundedAccountJson(request, deadline, 512); }
    catch { return fail("Invalid request.", 400); }
    if (!enabled()) return unavailable();
    if (deadline.aborted || !value || typeof value !== "object" || Array.isArray(value)) return fail("Invalid request.", 400);
    const body = value as Record<string, unknown>;
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !["confirm", "mode"].includes(k)) ||
      body.confirm !== "DELETE" || (body.mode !== "as_soon_as_possible" && body.mode !== "after_30_days"))
      return fail("Confirm the account deletion request.", 400);
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: { Authorization: `Bearer ${token}` },
        fetch: (input, init) => fetch(input, { ...init, redirect:"error", cache:"no-store", signal: init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline }),
      },
    });
    if (!enabled()) return unavailable();
    if (deadline.aborted) return unconfirmed();
    const verified = await client.auth.getUser(token);
    if (verified.error || !verified.data.user || !verified.data.user.email_confirmed_at || verified.data.user.is_anonymous) return fail("Verify your account first.", 401);
    const owner = verified.data.user;
    if (!enabled()) return unavailable();
    if (deadline.aborted) return unconfirmed();
    const claims = await client.auth.getClaims(token);
    const c = claims.data?.claims;
    if (claims.error || !c || c.sub !== owner.id || c.role !== "authenticated" ||
      typeof c.session_id !== "string" || !uuid.test(c.session_id) || !uuid.test(owner.id) || (c.is_anonymous !== undefined && c.is_anonymous !== false) || "client_id" in c)
      return fail("Verify your account first.", 401);
    if (assuranceForVerifiedUser(token, owner).required) return fail("Verify your authenticator first.", 403);
    const now = Math.floor(Date.now() / 1000);
    const recent = Array.isArray(c.amr) && c.amr.some(entry =>
      entry && ["password", "oauth"].includes(entry.method) && Number.isFinite(entry.timestamp) &&
      entry.timestamp <= now + 5 && entry.timestamp >= now - 300);
    if (!recent) return fail("Sign in again using your original sign-in method, then return here.", 403);
    // The database independently checks signed owner, live session, MFA and fresh AMR.
    if (!enabled()) return unavailable();
    if (deadline.aborted) return unconfirmed();
    const { data, error } = await client.rpc("record_verified_account_deletion_request", {
      p_confirm: body.confirm, p_mode: body.mode,
    }).abortSignal(deadline);
    const row = Array.isArray(data) && data.length === 1 ? data[0] : null;
    const validDate = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));
    // Once a request has been sent, do not claim that no changes were made.
    if (!enabled() || deadline.aborted || error || !row || typeof row.request_id !== "string" || !uuid.test(row.request_id) ||
        !["pending", "processing", "failed"].includes(row.request_status) || !validDate(row.requested_at) ||
        !validDate(row.scheduled_for) || Date.parse(row.scheduled_for) < Date.parse(row.requested_at)) return unconfirmed();
    return NextResponse.json({ requestId: row.request_id, status: row.request_status, requestedAt: row.requested_at, scheduledFor: row.scheduled_for }, { status: 202, headers });
  } catch { return unconfirmed(); }
}
