import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { passportShareLinksEnabled } from "../../../lib/social-release";
import {
  generateShareToken, hashShareToken, resolveExpiry,
} from "../../../lib/passport-share-tokens.mjs";

// AT-3: issue and revoke Career Passport share links.
// Spec: docs/at3-passport-sharing-spec-2026-12-10.md
// Auth discipline follows app/api/review-access: bearer shape-checked,
// identity resolved through a scoped anon-key client, fail closed.
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };
const denied = (error: string, status: number) => NextResponse.json({ error }, { status, headers });
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function authenticatedClient(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return { error: denied("Passport sharing is not configured.", 503) };
  const authorization = request.headers.get("authorization");
  const bearer = authorization?.match(/^Bearer\s+(\S{1,16384})$/i)?.[1];
  if (!bearer) return { error: denied("Sign in again.", 401) };
  const client = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${bearer}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const identity = await client.auth.getUser(bearer);
  const user = identity.data.user;
  if (identity.error || !user?.email_confirmed_at) return { error: denied("Sign in again.", 401) };
  return { client, user };
}

export async function POST(request: Request) {
  if (!passportShareLinksEnabled()) return denied("Not found.", 404);
  const auth = await authenticatedClient(request);
  if ("error" in auth) return auth.error;
  let body: { expiresInHours?: unknown };
  try { body = await request.json(); } catch { return denied("Invalid request.", 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return denied("Invalid request.", 400);
  let expiresAt: string;
  try {
    expiresAt = resolveExpiry(Date.now(),
      body.expiresInHours === undefined ? undefined : body.expiresInHours as number);
  } catch { return denied("Share links expire between 1 hour and 90 days from issue.", 400); }
  // The raw token exists only here and in the response; the database
  // receives and stores only its SHA-256 hash (issue function + log entry).
  const token = generateShareToken();
  const { data, error } = await auth.client.rpc("issue_passport_share_token", {
    p_token_hash: hashShareToken(token),
    p_expires_at: expiresAt,
  });
  if (error || typeof data !== "string" || !uuid.test(data)) {
    return denied("Share link could not be created.", 403);
  }
  const origin = new URL(request.url).origin;
  return NextResponse.json({
    tokenId: data,
    token,
    expiresAt,
    shareUrl: `${origin}/api/passport-share/public/${token}`,
  }, { headers });
}

export async function DELETE(request: Request) {
  if (!passportShareLinksEnabled()) return denied("Not found.", 404);
  const auth = await authenticatedClient(request);
  if ("error" in auth) return auth.error;
  let body: { tokenId?: unknown };
  try { body = await request.json(); } catch { return denied("Invalid request.", 400); }
  if (!body || typeof body.tokenId !== "string" || !uuid.test(body.tokenId)) {
    return denied("Invalid share link.", 400);
  }
  // Revocation is immediate and append-only logged inside the function.
  const { data, error } = await auth.client.rpc("revoke_passport_share_token", {
    p_token_id: body.tokenId,
  });
  if (error || data !== true) return denied("Share link could not be revoked.", 403);
  return NextResponse.json({ revoked: true }, { headers });
}
