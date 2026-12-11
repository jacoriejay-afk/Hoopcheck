// AT-3 Career Passport share tokens — pure lifecycle logic.
// Spec: docs/at3-passport-sharing-spec-2026-12-10.md
// The raw token is a 256-bit bearer secret; only its SHA-256 hash is stored.
import { createHash, randomBytes } from "node:crypto";

export const PASSPORT_SHARE_SCOPE = "verified_entries";
export const MIN_EXPIRY_MS = 3_600_000; // 1 hour
export const MAX_EXPIRY_MS = 90 * 24 * 3_600_000; // 90 days
export const DEFAULT_EXPIRY_MS = 30 * 24 * 3_600_000; // 30 days

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
const HASH_SHAPE = /^[0-9a-f]{64}$/;

export function generateShareToken() {
  return randomBytes(32).toString("base64url");
}

export function isShareTokenShape(value) {
  return typeof value === "string" && TOKEN_SHAPE.test(value);
}

export function hashShareToken(token) {
  if (!isShareTokenShape(token)) throw Error("Invalid share token");
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isTokenHashShape(value) {
  return typeof value === "string" && HASH_SHAPE.test(value);
}

/** Validate a requested expiry and return the absolute expiry instant. */
export function resolveExpiry(nowMs, expiresInHours) {
  if (!Number.isFinite(nowMs)) throw Error("Invalid issue time");
  const hours = expiresInHours === undefined ? DEFAULT_EXPIRY_MS / 3_600_000 : expiresInHours;
  if (typeof hours !== "number" || !Number.isFinite(hours)) throw Error("Invalid expiry");
  const ms = Math.round(hours * 3_600_000);
  if (ms < MIN_EXPIRY_MS || ms > MAX_EXPIRY_MS) {
    throw Error("Share links expire between 1 hour and 90 days from issue");
  }
  return new Date(nowMs + ms).toISOString();
}

/** The resolve predicate, mirrored by public.passport_share_token_is_live. */
export function tokenIsLive(row, nowMs) {
  if (!row || typeof row !== "object") return false;
  if (row.revoked_at !== null && row.revoked_at !== undefined) return false;
  const expires = Date.parse(row.expires_at);
  return Number.isFinite(expires) && expires > nowMs;
}

/**
 * The public view builder: verified entries only. A stop is included iff it
 * is owner-public (is_public) and a verified affiliation exists for its team
 * — the PASSPORT-M "verified" state (passportEntries.ts clubConfirmed),
 * sourced from player_team_affiliations.verified.
 */
export function buildPublicPassportView({ profile, stops, verifiedTeamIds, expiresAt }) {
  if (!profile || profile.account_type !== "player") return null;
  if (profile.moderation_status === "suspended") return null;
  if (profile.profile_visibility !== "public") return null;
  const verified = new Set((verifiedTeamIds ?? []).map(v => String(v).toLowerCase()));
  const entries = [];
  for (const stop of stops ?? []) {
    if (!stop || stop.is_public !== true || !stop.team_id) continue;
    if (!verified.has(String(stop.team_id).toLowerCase())) continue;
    entries.push({
      team: String(stop.team_name ?? "").slice(0, 160),
      league: stop.league_name ? String(stop.league_name).slice(0, 160) : null,
      country: stop.country ? String(stop.country).slice(0, 100) : null,
      seasons: String(stop.seasons ?? "").slice(0, 80),
      state: "verified",
    });
  }
  return {
    player: {
      name: String(profile.display_name ?? "HoopCheck player").slice(0, 100),
      position: profile.position ? String(profile.position).slice(0, 30) : null,
      verified: profile.player_verified === true,
    },
    entries,
    expiresAt,
  };
}
