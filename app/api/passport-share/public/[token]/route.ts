import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { passportShareLinksEnabled } from "../../../../../lib/social-release";
import {
  isShareTokenShape, hashShareToken, tokenIsLive, buildPublicPassportView,
} from "../../../../../lib/passport-share-tokens.mjs";

import { publicShareOwnerAllowed } from "../../../../../lib/server/follow-content-privacy";

// AT-3 public resolve: unauthenticated, verified-entries-only.
// Every failure mode returns the same 404 shape — the endpoint is not an
// existence oracle. The token row is re-read on every request and responses
// are no-store, so revocation and expiry take effect immediately.
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };
const notFound = () => NextResponse.json({ error: "This share link is unavailable." }, { status: 404, headers });

// Best-effort per-instance fixed-window abuse limit (per token hash and per
// caller address). Malformed tokens are rejected before any database work.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;
const hits = new Map<string, { count: number; windowStart: number }>();
function rateLimited(key: string, now: number): boolean {
  const entry = hits.get(key);
  if (!entry || now - entry.windowStart >= WINDOW_MS) {
    hits.set(key, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  if (!passportShareLinksEnabled()) return notFound();
  const { token } = await context.params;
  if (!isShareTokenShape(token)) return notFound();
  const now = Date.now();
  const caller = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const tokenHash = hashShareToken(token);
  if (rateLimited(`t:${tokenHash}`, now) || rateLimited(`i:${caller}`, now)) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429, headers });
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return notFound();
  const service = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const tokenResult = await service.from("passport_share_tokens")
    .select("id,player_id,scope,expires_at,revoked_at")
    .eq("token_hash", tokenHash).maybeSingle();
  if (tokenResult.error || !tokenResult.data || tokenResult.data.scope !== "verified_entries"
    || !tokenIsLive(tokenResult.data, now)) {
    return notFound();
  }
  const playerId = tokenResult.data.player_id as string;
  if (!await publicShareOwnerAllowed(service, playerId)) return notFound();
  const [profileResult, stopsResult, affiliationsResult] = await Promise.all([
    service.from("profiles")
      .select("account_type,moderation_status,profile_visibility,display_name,position,player_verified")
      .eq("id", playerId).maybeSingle(),
    service.from("player_career_stops")
      .select("team_id,team_name,league_name,country,seasons,is_public,stop_order,created_at")
      .eq("player_id", playerId).eq("is_public", true)
      .order("stop_order", { ascending: true }).order("created_at", { ascending: true }),
    service.from("player_team_affiliations")
      .select("team_id").eq("user_id", playerId).eq("verified", true),
  ]);
  if (profileResult.error || stopsResult.error || affiliationsResult.error) return notFound();
  const view = buildPublicPassportView({
    profile: profileResult.data,
    stops: stopsResult.data,
    verifiedTeamIds: (affiliationsResult.data ?? []).map(row => row.team_id as string),
    expiresAt: tokenResult.data.expires_at as string,
  });
  if (!view || !await publicShareOwnerAllowed(service, playerId)) return notFound();
  const finalToken = await service.from("passport_share_tokens").select("id,player_id,scope,expires_at,revoked_at").eq("token_hash",tokenHash).maybeSingle();
  if (finalToken.error || !finalToken.data || JSON.stringify(finalToken.data)!==JSON.stringify(tokenResult.data) || !tokenIsLive(finalToken.data,Date.now())) return notFound();
  return NextResponse.json(view, { headers });
}
